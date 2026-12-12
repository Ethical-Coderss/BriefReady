/**
 * Small live check for the Phase 2 gap cases. Not part of npm test.
 * Prints status, model, and finding labels only. Does not print the API key.
 */
process.env.MOCK_MODE = 'false';
process.env.GENERATION_RATE_LIMIT = '100';

const { createApp } = await import('../dist/server.js');
const { env } = await import('../dist/config/env.js');

if (!env.apiKey) {
  console.log('LIVE_CHECK skipped: no GEMINI_API_KEY');
  process.exit(0);
}

const cases = [
  {
    id: 'vague',
    request: 'Build a modern website quickly.',
    check(body) {
      const modern = (body.ambiguities || []).find((item) => item.quotation === 'modern');
      const quickly = (body.ambiguities || []).find((item) => item.quotation === 'quickly');
      return Boolean(modern && quickly && modern.evidence && body.originalRequest.slice(modern.evidence.start, modern.evidence.end) === 'modern');
    }
  },
  {
    id: 'range',
    request: 'Build a website. Budget is between ₹20,000 and ₹30,000.',
    check(body) {
      const budget = (body.confirmed || []).find((item) => item.key === 'budget');
      const conflict = (body.contradictions || []).some((item) => item.category === 'Budget');
      return Boolean(budget && /20,000/.test(budget.value) && /30,000/.test(budget.value) && !conflict);
    }
  },
  {
    id: 'offline-conflict',
    request: 'We need the application to work entirely offline, but every action must require a live internet connection.',
    check(body) {
      return (body.contradictions || []).some((item) => item.certainty === 'definite' && /offline/i.test(item.firstQuotation) && /internet|online/i.test(item.secondQuotation));
    }
  },
  {
    id: 'offline-sync',
    request: 'Build a mobile app. Users should be able to browse offline and sync when internet access returns.',
    check(body) {
      return !(body.contradictions || []).some((item) => item.category === 'Constraints');
    }
  }
];

const server = createApp().listen(0);
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
console.log(`LIVE_CHECK model=${env.model}`);

for (const item of cases) {
  const started = Date.now();
  const response = await fetch(`${base}/api/project/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ request: item.request })
  });
  const text = await response.text();
  let body = {};
  try { body = JSON.parse(text); } catch { body = {}; }
  const passed = response.status === 200 && item.check(body);
  const notice = body.meta?.source || body.error?.code || '';
  console.log(`LIVE_CASE ${item.id} status=${response.status} source=${notice} calls=${body.meta?.modelCalls ?? ''} ms=${Date.now() - started} pass=${passed}`);
  await new Promise((resolve) => setTimeout(resolve, 4000));
}

server.close();
