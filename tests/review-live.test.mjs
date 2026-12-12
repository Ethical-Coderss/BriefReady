import test from 'node:test';
import assert from 'node:assert/strict';

process.env.MOCK_MODE = 'false';
process.env.GEMINI_API_KEY = 'test-key';
process.env.GEMINI_MAX_RETRIES = '0';

const { createApp } = await import('../dist/server.js');

const request = 'Build a modern website quickly for a local bakery.';

function gemini(payload, status = 200) {
  return new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] }, finishReason: 'STOP' }]
  }), { status, headers: { 'Content-Type': 'application/json' } });
}

function field(key, label, status, value, evidence) {
  return { key, label, status, value, evidence, note: '' };
}

const extraction = {
  objective: field('objective', 'Project objective', 'confirmed', 'Website is required', 'website'),
  targetAudience: field('target_audience', 'Target audience', 'missing', null, null),
  features: [],
  deliverables: field('deliverables', 'Deliverables', 'missing', null, null),
  designExpectations: field('design_expectations', 'Design expectations', 'unclear', null, 'modern'),
  technicalPreferences: field('technical_preferences', 'Technical preferences', 'missing', null, null),
  budget: field('budget', 'Budget', 'missing', null, null),
  timeline: field('timeline', 'Timeline', 'unclear', null, 'quickly'),
  constraints: field('constraints', 'Constraints', 'missing', null, null)
};

test('a live review uses three model calls and does not invent a brief when the model fails', async (t) => {
  const realFetch = globalThis.fetch;
  let geminiCalls = 0;
  let mode = 'success';
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    if (!href.includes('generativelanguage.googleapis.com')) return realFetch(url, init);
    geminiCalls += 1;
    const user = JSON.parse(init.body).contents[0].parts[0].text;
    assert.doesNotMatch(user, /Generate the brief JSON/);
    if (mode === 'quota') {
      return new Response(JSON.stringify({ error: { message: 'quota exceeded' } }), { status: 429 });
    }
    if (mode === 'timeout') {
      const error = new Error('The operation was aborted');
      error.name = 'TimeoutError';
      throw error;
    }
    if (mode === 'invalid') {
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'not-json' }] }, finishReason: 'STOP' }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (user.includes('Keyword hints')) {
      return gemini({ category: 'website', confidence: 0.8, rationale: 'A website was requested.', signals: ['website'], knowledgeId: 'website' });
    }
    if (user.includes('Return the extraction JSON')) return gemini(extraction);
    if (user.includes('Already answered')) {
      return gemini({
        questions: [{ category: 'Budget', text: 'What budget range should the first version stay within?', priority: 'Critical', reason: 'Cost blocks the estimate.', relatedId: 'budget' }]
      });
    }
    throw new Error(`unexpected Gemini prompt: ${user.slice(0, 80)}`);
  };
  t.after(() => {
    globalThis.fetch = realFetch;
  });

  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const post = async (body) => {
    const response = await fetch(`${base}/api/project/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
  };

  geminiCalls = 0;
  const reviewed = await post({ request });
  assert.equal(reviewed.status, 200);
  assert.equal(geminiCalls, 3);
  assert.equal(reviewed.body.meta.mode, 'live');
  assert.equal(reviewed.body.meta.modelCalls, 3);
  assert.equal(reviewed.body.meta.steps.find((step) => step.name === 'draft').source, 'deterministic');
  assert.equal(reviewed.body.draft.budget, 'To be confirmed');
  assert.ok(reviewed.body.questions.length >= 1);
  assert.ok(reviewed.body.questions.length <= 8);

  mode = 'invalid';
  geminiCalls = 0;
  const invalid = await post({ request });
  assert.equal(invalid.status, 502);
  assert.equal(invalid.body.error.code, 'GEMINI_ERROR');
  assert.equal(invalid.body.draft, undefined);
  assert.equal(invalid.body.sessionId, undefined);

  mode = 'quota';
  const quota = await post({ request });
  assert.equal(quota.status, 429);
  assert.equal(quota.body.error.code, 'QUOTA_EXCEEDED');
  assert.equal(quota.body.draft, undefined);

  mode = 'timeout';
  const timeout = await post({ request });
  assert.equal(timeout.status, 502);
  assert.match(timeout.body.error.message, /Gemini|network|reach/i);
  assert.equal(timeout.body.draft, undefined);
});
