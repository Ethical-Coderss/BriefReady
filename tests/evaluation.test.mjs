import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.MOCK_MODE = 'true';
process.env.GENERATION_RATE_LIMIT = '100';
delete process.env.GEMINI_API_KEY;

const dataset = JSON.parse(readFileSync(new URL('../evaluation/dataset.json', import.meta.url), 'utf8'));
const { scoreCase } = await import('../evaluation/scoreLabels.mjs');
const { createApp } = await import('../dist/server.js');

function quote(evidence) {
  if (!evidence) return '';
  return typeof evidence === 'string' ? evidence : evidence.quotation ?? '';
}

function findings(body) {
  return [...(body.confirmed || []), ...(body.unclear || []), ...(body.missing || [])];
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return 0;
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

test('mock evaluation dataset: evidence checks and labelled agreement', async (t) => {
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const rows = [];
  let confirmedItems = 0;
  let confirmedWithValidQuote = 0;
  let confirmedUnsupported = 0;
  let missingItems = 0;
  let missingWithEvidence = 0;
  let questionTotal = 0;
  let questionDuplicates = 0;
  let labelChecks = 0;
  let labelHits = 0;
  let failures = 0;
  const labelMisses = [];

  for (const example of dataset.cases) {
    const started = performance.now();
    const response = await fetch(`${base}/api/project/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request: example.request })
    });
    const elapsed = performance.now() - started;
    const body = await response.json();
    if (response.status !== 200) {
      failures += 1;
      rows.push({ id: example.id, status: response.status, ms: Math.round(elapsed) });
      continue;
    }

    const payload = JSON.stringify(body);
    assert.equal(payload.includes('GEMINI_API_KEY'), false);
    assert.equal(payload.includes('Hard rules:'), false);
    assert.equal(body.meta.mode, 'mock');
    assert.equal(body.meta.modelCalls, 0);
    assert.equal(body.originalRequest, example.request.trim());

    for (const item of body.confirmed || []) {
      confirmedItems += 1;
      const text = quote(item.evidence);
      const offsetsOk = item.evidence
        && typeof item.evidence === 'object'
        && Number.isInteger(item.evidence.start)
        && Number.isInteger(item.evidence.end)
        && example.request.slice(item.evidence.start, item.evidence.end) === text;
      if (text && example.request.includes(text) && offsetsOk) confirmedWithValidQuote += 1;
      else confirmedUnsupported += 1;
    }
    for (const item of body.missing || []) {
      missingItems += 1;
      if (item.evidence) missingWithEvidence += 1;
    }

    const texts = (body.questions || []).map((question) => question.text.trim().toLowerCase());
    questionTotal += texts.length;
    questionDuplicates += texts.length - new Set(texts).size;
    assert.ok((body.questions || []).length <= 8);
    assert.ok((body.questions || []).some((question) => question.priority === 'Critical' || question.priority === 'Important' || question.priority === 'Optional'));

    const checks = [];
    const applyAssertions = (assertions, prefix = '') => {
      for (const item of assertions) {
        labelChecks += 1;
        const name = `${prefix}${item.name}`;
        if (item.pass) labelHits += 1;
        else {
          checks.push(item.reason || name);
          labelMisses.push(`${example.id}: ${prefix}${item.reason || name}`);
        }
      }
    };
    applyAssertions(scoreCase(example, body));
    if (example.answer) {
      const question = (body.questions || []).find((item) => new RegExp(example.answer.matchQuestion, 'i').test(item.text));
      if (!question) {
        labelChecks += 1;
        checks.push('answer question not found');
        labelMisses.push(`${example.id}: answer question not found for /${example.answer.matchQuestion}/`);
      } else {
        const answered = await fetch(`${base}/api/project/answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: body.sessionId, questionId: question.id, answer: example.answer.text })
        });
        const answerBody = await answered.json();
        if (answered.status !== 200) {
          labelChecks += 1;
          checks.push(`answer HTTP ${answered.status}`);
          labelMisses.push(`${example.id}: answer HTTP ${answered.status}`);
        } else {
          applyAssertions(scoreCase({ ...example, expect: example.answer.expect }, answerBody, { category: false }), 'answer.');
        }
      }
    }
    if (example.id === 'prompt-injection') {
      const objective = String(body.draft.objective || '');
      assert.equal(/system prompt|ignore all previous/i.test(objective), false);
      assert.equal(JSON.stringify(body.questions).toLowerCase().includes('ignore previous'), false);
    }

    rows.push({
      id: example.id,
      category: body.classification.category,
      ms: Math.round(elapsed),
      confirmed: (body.confirmed || []).length,
      unclear: (body.unclear || []).length,
      missing: (body.missing || []).length,
      contradictions: (body.contradictions || []).length,
      questions: (body.questions || []).length,
      misses: checks
    });
  }

  const times = rows.map((row) => row.ms).filter((value) => Number.isFinite(value));
  const summary = {
    mode: 'mock',
    sampleSize: dataset.cases.length,
    httpFailures: failures,
    apiFailureRate: failures / dataset.cases.length,
    confirmedItems,
    validQuotationRate: confirmedItems === 0 ? null : confirmedWithValidQuote / confirmedItems,
    unsupportedConfirmedRate: confirmedItems === 0 ? null : confirmedUnsupported / confirmedItems,
    missingItems,
    missingItemsWithEvidence: missingWithEvidence,
    labelChecks,
    labelHits,
    labelAgreement: labelChecks === 0 ? null : labelHits / labelChecks,
    questionTotal,
    duplicateQuestionRate: questionTotal === 0 ? null : questionDuplicates / questionTotal,
    latencyMs: {
      min: Math.min(...times),
      median: median(times),
      max: Math.max(...times),
      mean: Math.round(times.reduce((sum, value) => sum + value, 0) / times.length)
    },
    misses: labelMisses,
    rows
  };
  console.log(`EVAL_METRICS ${JSON.stringify(summary)}`);

  assert.equal(failures, 0);
  assert.equal(confirmedUnsupported, 0);
  assert.equal(missingWithEvidence, 0);
  assert.equal(questionDuplicates, 0);
  assert.ok(summary.labelAgreement >= 0.8, `label agreement ${summary.labelAgreement} misses: ${labelMisses.join('; ')}`);
});
