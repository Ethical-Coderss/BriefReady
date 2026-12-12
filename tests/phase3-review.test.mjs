import test from 'node:test';
import assert from 'node:assert/strict';

process.env.MOCK_MODE = 'true';
delete process.env.GEMINI_API_KEY;

const { createApp } = await import('../dist/server.js');
const { ageSession, SESSION_TTL_MS } = await import('../dist/utils/sessionStore.js');
const { shouldApplyResponse } = await import('../dist/services/briefDocument.js');
const { reviewResponseSchema } = await import('../dist/schemas/review.schema.js');

function listen(app) {
  const server = app.listen(0);
  return new Promise((resolve) => {
    server.once('listening', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

test('one request returns a complete brief, and open questions stay relevant', async (t) => {
  const { server, base } = await listen(createApp());
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const post = async (path, body) => {
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : {} };
  };

  const request = 'Build an educational website for engineering students. Include a course catalogue and a contact form. The budget is ₹40,000.';
  const reviewed = await post('/api/project/review', { request });
  assert.equal(reviewed.status, 200);
  const body = reviewResponseSchema.parse(reviewed.body);
  assert.equal(body.originalRequest, request);
  assert.equal(body.meta.modelCalls, 0);
  assert.equal(body.draft.title, 'To be confirmed');
  assert.match(body.draft.budget, /40,000/);
  assert.equal(body.draft.timeline, 'To be confirmed');
  assert.equal(body.draft.responsibilities[0], 'To be confirmed');
  assert.ok(body.confirmed.some((item) => item.key === 'budget' && item.status === 'confirmed'));
  assert.equal(body.confirmed.find((item) => item.key === 'budget').value, body.draft.budget);
  assert.ok(body.questions.length < 8);
  assert.equal(new Set(body.questions.map((item) => item.id)).size, body.questions.length);
  assert.equal(new Set(body.questions.map((item) => item.text)).size, body.questions.length);
  assert.ok(!body.questions.some((item) => /which of these limits/i.test(item.text)));
  assert.ok(!body.questions.some((item) => /target audience|who is this for|primary audience|who will use/i.test(item.text)));
  const rank = { Critical: 0, Important: 1, Optional: 2 };
  const ranks = body.questions.map((item) => rank[item.priority]);
  assert.deepEqual(ranks, [...ranks].sort((left, right) => left - right));
  assert.ok(body.checklist.every((item) => item.id && item.description && (item.state === 'confirmed' || item.state === 'needs-confirmation')));
  assert.ok(body.suggestions.every((item) => item.startsWith('AI suggestion')));
  assert.ok(body.draft.confirmedFeatures.every((item) => !item.startsWith('AI suggestion')));

  const budgets = await post('/api/project/review', {
    request: 'Build a website. The budget is $5000. The budget is $9000.'
  });
  assert.equal(budgets.status, 200);
  assert.equal(budgets.body.draft.budget, 'To be confirmed');
  assert.ok(budgets.body.contradictions.some((item) => item.category === 'Budget' && item.resolution === 'unresolved'));
  assert.ok(!budgets.body.confirmed.some((item) => item.key === 'budget'));

  const declined = await post('/api/project/review', {
    request: 'Build a booking website for local clinics. We do not need online payments. Handover includes the source code.'
  });
  assert.equal(declined.status, 200);
  assert.ok(declined.body.draft.confirmedFeatures.every((item) => !/payment/i.test(item)));
  assert.ok(declined.body.checklist.filter((item) => item.state === 'confirmed').every((item) => !/payment/i.test(item.description)));

  const question = body.questions[0];
  assert.ok(question);
  const saved = await post('/api/project/answer', {
    sessionId: body.sessionId,
    questionId: question.id,
    answer: 'The first version needs four pages.'
  });
  assert.equal(saved.status, 200);
  assert.ok(Array.isArray(saved.body.questions));
  assert.equal(saved.body.draft.budget, body.draft.budget);
  assert.ok(!saved.body.questions.some((item) => /target audience|who is this for/i.test(item.text)));
  const stillOpen = saved.body.questions.find((item) => item.id === question.id);
  const settled = [...(saved.body.confirmed || []), ...(saved.body.unclear || [])].find((item) => item.key === question.relatedId);
  if (settled?.status === 'confirmed') assert.equal(stillOpen, undefined);

  const conflict = budgets.body.questions.find((item) => String(item.relatedId || '').startsWith('conflict-'));
  const tentative = await post('/api/project/answer', {
    sessionId: budgets.body.sessionId,
    questionId: conflict.id,
    answer: 'I am not sure yet about this.'
  });
  assert.equal(tentative.status, 200);
  assert.ok(tentative.body.questions.some((item) => item.id === conflict.id));
  assert.equal(tentative.body.draft.budget, 'To be confirmed');
  assert.equal(tentative.body.contradictions.find((item) => item.id === conflict.relatedId || item.category === 'Budget').resolution, 'unresolved');

  ageSession(body.sessionId, SESSION_TTL_MS + 1000);
  const expired = await post('/api/project/answer', {
    sessionId: body.sessionId,
    questionId: question.id,
    answer: 'Four pages, please.'
  });
  assert.equal(expired.status, 404);
  assert.match(expired.body.error.message, /expired|analyse/i);

  assert.equal(shouldApplyResponse('a', 'a', 1, 1), true);
  assert.equal(shouldApplyResponse('a', 'a', 1, 2), false);
  assert.equal(shouldApplyResponse('a', 'b', 1, 1), false);
});
