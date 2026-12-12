import test from 'node:test';
import assert from 'node:assert/strict';

process.env.MOCK_MODE = 'true';
delete process.env.GEMINI_API_KEY;

const { createApp } = await import('../dist/server.js');

const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).includes('generativelanguage.googleapis.com')) {
    throw new Error('review must not call Gemini in mock mode');
  }
  return realFetch(url, init);
};

function quote(evidence) {
  if (!evidence) return '';
  return typeof evidence === 'string' ? evidence : evidence.quotation ?? '';
}

test('one review request returns a consistent draft without any answers', async (t) => {
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const post = async (path, body, raw) => {
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: raw ?? JSON.stringify(body)
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : {} };
  };

  const request = 'Build an ecommerce website for a small fashion brand. Customers need a product catalogue with size variants, a shopping cart, online payments through Stripe and user accounts so they can track orders. We want a modern mobile-friendly design. The budget is around $8000 and we need to launch in 8 weeks. Handover includes source code.';
  const reviewed = await post('/api/project/review', { request });
  assert.equal(reviewed.status, 200);
  const body = reviewed.body;
  assert.equal(body.originalRequest, request);
  assert.equal(body.classification.category, 'ecommerce');
  assert.ok(body.sessionId);
  assert.equal(body.meta.mode, 'mock');
  assert.equal(body.meta.source, 'deterministic');
  assert.equal(body.meta.modelCalls, 0);
  assert.deepEqual(body.meta.parallel, ['questions', 'draft']);
  assert.equal(body.meta.steps.find((step) => step.name === 'draft').source, 'deterministic');
  assert.ok(body.questions.length > 0);
  assert.ok(body.questions.length <= 8);
  assert.equal(body.draft.title, 'To be confirmed');
  assert.ok(body.questions.every((item) => item.text.trim()));
  assert.equal(new Set(body.questions.map((item) => item.id)).size, body.questions.length);
  assert.ok(!body.questions.some((item) => /who is this for|target audience|primary audience/i.test(item.text)));
  assert.notEqual(body.draft.budget, 'To be confirmed');
  assert.match(body.draft.budget, /8000/);
  assert.match(body.draft.timeline, /8 weeks/);
  assert.match(body.draft.objective, /ecommerce website/i);
  assert.ok(body.draft.confirmedFeatures.some((item) => /catalogue|catalog/i.test(item)));
  assert.ok(body.draft.confirmedFeatures.every((item) => !/inventory management|admin dashboard/i.test(item)));
  assert.ok(body.suggestions.every((item) => item.startsWith('AI suggestion')));
  assert.ok(body.draft.confirmedFeatures.every((item) => !item.startsWith('AI suggestion')));
  assert.deepEqual(body.draft.acceptanceCriteria, ['To be confirmed']);
  assert.ok(body.checklist.some((item) => item.state === 'confirmed' && /handover|source code/i.test(item.description)));
  assert.ok(body.checklist.filter((item) => item.state === 'confirmed').every((item) => quote(item.evidence) && request.includes(quote(item.evidence))));
  assert.ok(body.evidence.filter((item) => item.status === 'confirmed').every((item) => request.includes(quote(item.evidence))));
  assert.equal(request.slice(body.evidence[0].evidence.start, body.evidence[0].evidence.end), quote(body.evidence[0].evidence));

  const answered = await post('/api/project/answer', {
    sessionId: body.sessionId,
    questionId: body.questions[0].id,
    answer: 'The first version should stay within the stated budget.'
  });
  assert.equal(answered.status, 200);
  const followed = await post('/api/project/follow-up', { sessionId: body.sessionId });
  assert.equal(followed.status, 200);

  const vague = await post('/api/project/review', { request: 'Build a modern website quickly.' });
  assert.equal(vague.status, 200);
  assert.equal(vague.body.draft.budget, 'To be confirmed');
  assert.equal(vague.body.draft.timeline, 'To be confirmed');
  assert.equal(vague.body.draft.acceptanceCriteria[0], 'To be confirmed');
  assert.ok(vague.body.ambiguities.some((item) => item.quotation === 'modern'));
  assert.ok(vague.body.checklist.some((item) => item.state === 'needs-confirmation'));
  assert.ok(vague.body.checklist.every((item) => item.state !== 'confirmed'));
  assert.match(vague.body.draft.objective, /website is required/i);

  const declined = await post('/api/project/review', {
    request: 'Build a booking website for local clinics. We do not need online payments.'
  });
  assert.equal(declined.status, 200);
  assert.ok(declined.body.draft.confirmedFeatures.every((item) => !/payment/i.test(item)));

  const conflict = await post('/api/project/review', {
    request: 'We need the application to work entirely offline, but every action must require a live internet connection.'
  });
  assert.equal(conflict.status, 200);
  assert.ok(conflict.body.contradictions.some((item) => item.certainty === 'definite' && item.resolution === 'unresolved'));
  assert.equal(conflict.body.draft.constraints, 'To be confirmed');
  assert.ok(conflict.body.questions.some((item) => /offline|internet/i.test(item.text)));

  const named = await post('/api/project/review', {
    request: 'Build a website. The project is complete when the contact form sends an email to the office.'
  });
  assert.equal(named.status, 200);
  assert.match(named.body.draft.acceptanceCriteria.join(' '), /complete when/i);

  const invalid = await post('/api/project/review', { request: 'too short' });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
  assert.equal(invalid.body.draft, undefined);

  const arrayBody = await post('/api/project/review', null, '[1,2,3]');
  assert.equal(arrayBody.status, 400);

  const missing = await post('/api/project/review', { request, sessionId: 'does-not-exist' });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'NOT_FOUND');
  assert.match(missing.body.error.message, /expired|analyse/i);
});
