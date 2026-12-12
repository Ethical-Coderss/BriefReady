/**
 * Small live check of the unified review. Not part of npm test.
 * Prints status and finding labels only. Does not print the API key.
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
    id: 'audience',
    request: 'Build an educational website for engineering students. Include a course catalogue and a contact form. The budget is ₹40,000.',
    check(body) {
      const budget = (body.confirmed || []).find((item) => item.key === 'budget');
      const asksAudience = (body.questions || []).some((item) => /target audience|who is this for|primary audience|who will use/i.test(item.text));
      return Boolean(budget && /40,000/.test(budget.value || '') && body.draft?.budget === budget.value && !asksAudience && body.questions.length <= 8 && body.draft.title === 'To be confirmed');
    }
  },
  {
    id: 'two-budgets',
    request: 'Build a website. The budget is $5000. The budget is $9000.',
    check(body) {
      const open = (body.contradictions || []).some((item) => item.category === 'Budget' && item.resolution === 'unresolved');
      const settled = (body.confirmed || []).some((item) => item.key === 'budget');
      return Boolean(open && !settled && body.draft?.budget === 'To be confirmed' && body.questions.length <= 8);
    }
  }
];

const server = createApp().listen(0);
await new Promise((resolve) => server.once('listening', resolve));
console.log(`LIVE_CHECK model=${env.model}`);

for (const item of cases) {
  const started = Date.now();
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/project/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ request: item.request })
  });
  const text = await response.text();
  let body = {};
  try { body = JSON.parse(text); } catch { body = {}; }
  const passed = response.status === 200 && item.check(body);
  console.log(`LIVE_CASE ${item.id} status=${response.status} source=${body.meta?.source || body.error?.code || ''} calls=${body.meta?.modelCalls ?? ''} questions=${body.questions?.length ?? ''} ms=${Date.now() - started} pass=${passed}`);
  await new Promise((resolve) => setTimeout(resolve, 4000));
}

server.close();
