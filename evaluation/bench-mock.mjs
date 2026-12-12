/**
 * Mock-mode timings. Not part of npm test. Does not call Gemini.
 */
process.env.MOCK_MODE = 'true';
process.env.GENERATION_RATE_LIMIT = '100';
delete process.env.GEMINI_API_KEY;

const { createApp } = await import('../dist/server.js');
const { createSession, getSession } = await import('../dist/utils/sessionStore.js');

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

const server = createApp().listen(0);
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

async function post(path, body) {
  const started = performance.now();
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const payload = await response.json();
  return { status: response.status, ms: Math.round(performance.now() - started), body: payload };
}

const short = 'Build a modern website quickly.';
const long = `${'Build a clinic website with a contact form. '.repeat(400)}The budget is $4000. Launch in 6 weeks.`;
const shorts = [];
for (let i = 0; i < 8; i += 1) shorts.push(await post('/api/project/review', { request: short }));
const longResult = await post('/api/project/review', { request: long });
const concurrent = await Promise.all([
  post('/api/project/review', { request: 'Build a portfolio website with a contact form. The budget is $2000.' }),
  post('/api/project/review', { request: 'Build an iOS app for clinic appointments. The budget is $9000. Launch in 8 weeks.' })
]);
const same = await post('/api/project/review', { request: 'Build a website for the clinic. The budget is $5000. The budget is $9000.' });
const question = same.body.questions?.find((item) => /budget/i.test(item.text));
const pair = question
  ? await Promise.all([
    post('/api/project/answer', { sessionId: same.body.sessionId, questionId: question.id, answer: 'The budget is $9000.' }),
    post('/api/project/answer', { sessionId: same.body.sessionId, questionId: question.id, answer: 'The budget is $5000.' })
  ])
  : [];
const expired = await post('/api/project/answer', { sessionId: 'not-a-session', questionId: 'missing', answer: 'The budget is $9000.' });

const capacity = [];
for (let i = 0; i < 201; i += 1) {
  capacity.push(createSession(`Capacity sample ${i}`, same.body.classification, same.body.requirements));
}
let firstCapacitySessionStatus = 200;
try { getSession(capacity[0].id); } catch { firstCapacitySessionStatus = 404; }
let lastCapacitySessionStatus = 200;
try { getSession(capacity.at(-1).id); } catch { lastCapacitySessionStatus = 404; }

const times = shorts.map((item) => item.ms);
console.log(JSON.stringify({
  shortStatus: shorts.map((item) => item.status),
  shortMs: { min: Math.min(...times), median: median(times), max: Math.max(...times) },
  longStatus: longResult.status,
  longMs: longResult.ms,
  longChars: long.length,
  concurrentStatuses: concurrent.map((item) => item.status),
  concurrentSessions: concurrent.map((item) => item.body.sessionId),
  concurrentMs: concurrent.map((item) => item.ms),
  sameSessionStatuses: pair.map((item) => item.status),
  sameSessionMs: pair.map((item) => item.ms),
  expiredStatus: expired.status,
  expiredCode: expired.body.error?.code || null,
  capacityCreated: capacity.length,
  oldestCapacitySessionStatus: firstCapacitySessionStatus,
  newestCapacitySessionStatus: lastCapacitySessionStatus
}, null, 2));

server.close();
