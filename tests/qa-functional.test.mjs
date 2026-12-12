import test from 'node:test';
import assert from 'node:assert/strict';

process.env.MOCK_MODE = 'true';
delete process.env.GEMINI_API_KEY;
delete process.env.GENERATION_RATE_LIMIT;

const { createApp } = await import('../dist/server.js');
const { ageSession, SESSION_TTL_MS } = await import('../dist/utils/sessionStore.js');

function listen(app) {
  const server = app.listen(0);
  return new Promise((resolve) => {
    server.once('listening', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

test('empty, short, long, repeated, concurrent and expired requests', async (t) => {
  const { server, base } = await listen(createApp());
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

  const empty = await post('/api/project/review', {});
  assert.equal(empty.status, 400);
  const blank = await post('/api/project/review', { request: '   ' });
  assert.equal(blank.status, 400);
  const short = await post('/api/project/review', { request: 'Hi' });
  assert.equal(short.status, 400);
  assert.match(short.body.error.message, /10 characters/);

  const longText = `Build a website with a contact form. ${'The page describes opening hours. '.repeat(400)}`;
  assert.ok(longText.length > 1000 && longText.length < 20000);
  const long = await post('/api/project/review', { request: longText });
  assert.equal(long.status, 200);
  assert.equal(long.body.originalRequest, longText.trim());
  assert.ok((long.body.confirmed || []).every((item) => {
    const quotation = item.evidence?.quotation;
    return quotation && longText.includes(quotation);
  }));

  const oversized = 'x'.repeat(20001);
  const tooBig = await post('/api/project/review', { request: oversized });
  assert.equal(tooBig.status, 400);

  const same = 'Build a website with a contact form and a budget of $4500.';
  const first = await post('/api/project/review', { request: same });
  const second = await post('/api/project/review', { request: same });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.notEqual(first.body.sessionId, second.body.sessionId);
  assert.equal(first.body.draft.budget, second.body.draft.budget);

  const [left, right] = await Promise.all([
    post('/api/project/review', { request: 'Build a website for a library with a contact form.' }),
    post('/api/project/review', { request: 'Build an ecommerce store with a shopping cart and a budget of $7000.' })
  ]);
  assert.equal(left.status, 200);
  assert.equal(right.status, 200);
  assert.notEqual(left.body.sessionId, right.body.sessionId);

  const question = left.body.questions[0];
  const answered = await post('/api/project/answer', {
    sessionId: left.body.sessionId,
    questionId: question.id,
    answer: 'The budget for the library site is $2222.'
  });
  assert.equal(answered.status, 200);
  const other = await post('/api/project/brief', { sessionId: right.body.sessionId });
  assert.equal(other.status, 200);
  assert.equal(JSON.stringify(other.body).includes('$2222'), false);

  ageSession(left.body.sessionId, SESSION_TTL_MS + 1000);
  const expired = await post('/api/project/questions', { sessionId: left.body.sessionId });
  assert.equal(expired.status, 404);
  assert.match(expired.body.error.message, /expired/);
  assert.equal(JSON.stringify(expired.body).includes(left.body.originalRequest), false);
});

test('an answer to a contradiction replaces the conflicting constraint', async (t) => {
  const { server, base } = await listen(createApp());
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const created = await fetch(`${base}/api/project/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      request: 'Build a booking website for a local clinic. The budget is $5000. We need the site to work entirely offline, but every action must require a live internet connection.'
    })
  });
  const review = await created.json();
  assert.equal(created.status, 200);
  assert.equal(review.draft.constraints, 'To be confirmed');
  const question = review.questions.find((item) => /offline use/i.test(item.text));
  assert.ok(question);
  const answered = await fetch(`${base}/api/project/answer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: review.sessionId,
      questionId: question.id,
      answer: 'The site must work offline.'
    })
  });
  const body = await answered.json();
  assert.equal(answered.status, 200);
  assert.equal(body.draft.constraints, 'The site must work offline.');
  assert.equal(body.contradictions[0].resolution, 'resolved');
  const constraint = [...body.confirmed, ...body.unclear].find((item) => item.key === 'constraints');
  assert.equal(constraint.evidence.sourceType, 'answer');
  assert.equal(constraint.evidence.quotation.includes('but every action'), false);
});

test('one address cannot generate an unbounded number of reviews', async (t) => {
  const { server, base } = await listen(createApp());
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const request = 'Build a small website with a contact form.';
  let limited = 0;
  for (let count = 0; count < 13; count += 1) {
    const response = await fetch(`${base}/api/project/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request })
    });
    if (response.status === 429) limited += 1;
  }
  assert.equal(limited, 1);
});
