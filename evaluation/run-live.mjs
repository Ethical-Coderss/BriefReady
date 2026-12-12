/**
 * One-off live Gemini evaluation. Not part of npm test.
 * Prints aggregate metrics only. Does not print the API key or the raw requests.
 *
 * Usage: node evaluation/run-live.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';

process.env.MOCK_MODE = 'false';
process.env.GENERATION_RATE_LIMIT = '100';

const dataset = JSON.parse(readFileSync(new URL('./dataset.json', import.meta.url), 'utf8'));
const { scoreCase } = await import('./scoreLabels.mjs');
const { createApp } = await import('../dist/server.js');
const { env } = await import('../dist/config/env.js');

const selectedIds = (process.env.LIVE_IDS || '').split(',').map((item) => item.trim()).filter(Boolean);
const cases = selectedIds.length > 0
  ? dataset.cases.filter((item) => selectedIds.includes(item.id))
  : dataset.cases;
const pacingMs = Number(process.env.LIVE_PACING_MS ?? 8_000);
const retryDelayMs = Number(process.env.LIVE_RETRY_DELAY_MS ?? 8_000);
const maxAttempts = Number(process.env.LIVE_MAX_ATTEMPTS ?? 2);

if (!env.apiKey) {
  console.log('EVAL_LIVE skipped: no GEMINI_API_KEY');
  process.exit(0);
}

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

const server = createApp().listen(0);
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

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
const rows = [];
const statuses = {};

try {
  const queue = cases.flatMap((example) => {
    const repeats = (process.env.LIVE_REPEAT || '').split(',').map((item) => item.trim()).filter(Boolean);
    return repeats.includes(example.id) ? [example, example] : [example];
  });
  for (const [index, example] of queue.entries()) {
    if (index > 0 && pacingMs > 0) await new Promise((resolve) => setTimeout(resolve, pacingMs));
    const attempts = [];
    let retry = false;
    do {
      const startedAt = new Date().toISOString();
      const started = performance.now();
      let status = 0;
      let body = {};
      try {
        const response = await fetch(`${base}/api/project/review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ request: example.request })
        });
        status = response.status;
        body = await response.json();
      } catch (error) {
        status = 0;
        body = { error: { code: 'NETWORK', message: error instanceof Error ? error.name : 'Error' } };
      }
      const elapsed = Math.round(performance.now() - started);
      statuses[status] = (statuses[status] || 0) + 1;
      const assertions = status === 200
        ? scoreCase(example, body)
        : [{
          name: 'http_status',
          pass: false,
          expected: 200,
          actual: status,
          reason: `HTTP ${status} ${body.error?.code || ''} ${body.error?.message || ''}`.trim()
        }];
      const misses = assertions.filter((item) => !item.pass);
      if (status === 200) {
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
        labelChecks += assertions.length;
        labelHits += assertions.filter((item) => item.pass).length;
        for (const miss of misses) labelMisses.push(`${example.id}: ${miss.reason}`);
      } else {
        failures += 1;
        labelMisses.push(`${example.id}: HTTP ${status} ${body.error?.code || ''} ${body.error?.message || ''}`.trim());
      }
      const row = {
        id: example.id,
        run: index + 1,
        attempt: attempts.length + 1,
        timestamp: startedAt,
        input: example.request,
        expected: example.expect,
        humanAssessment: example.humanAssessment || null,
        status,
        ms: elapsed,
        model: env.model,
        modelCalls: body.meta?.modelCalls ?? (status === 502 && body.error?.code === 'GEMINI_ERROR' ? 1 : null),
        source: body.meta?.source ?? (status === 502 && body.error?.code === 'GEMINI_ERROR' ? 'model' : null),
        error: status === 200 ? null : { code: body.error?.code || null, message: body.error?.message || null },
        category: body.classification?.category ?? null,
        budget: body.draft?.budget ?? null,
        timeline: body.draft?.timeline ?? null,
        constraints: body.draft?.constraints ?? null,
        objective: body.draft?.objective ?? null,
        definite: (body.contradictions || []).filter((item) => item.certainty === 'definite' && item.resolution !== 'resolved').length,
        questions: (body.questions || []).map((question) => ({ priority: question.priority, text: question.text })),
        assertions,
        misses: misses.map((item) => item.reason)
      };
      attempts.push(row);
      rows.push(row);
      if (status === 200 && example.answer && body.sessionId) {
        const question = (body.questions || []).find((item) => new RegExp(example.answer.matchQuestion, 'i').test(item.text));
        const answerStartedAt = new Date().toISOString();
        const answerStarted = performance.now();
        let answerStatus = 0;
        let answerBody = {};
        if (!question) {
          answerStatus = 0;
          answerBody = { error: { code: 'NO_QUESTION', message: `No question matched /${example.answer.matchQuestion}/` } };
        } else {
          try {
            const answerResponse = await fetch(`${base}/api/project/answer`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ sessionId: body.sessionId, questionId: question.id, answer: example.answer.text })
            });
            answerStatus = answerResponse.status;
            answerBody = await answerResponse.json();
          } catch (error) {
            answerStatus = 0;
            answerBody = { error: { code: 'NETWORK', message: error instanceof Error ? error.name : 'Error' } };
          }
        }
        const answerAssertions = answerStatus === 200
          ? scoreCase({ ...example, expect: example.answer.expect }, answerBody, { category: false })
          : [];
        const answerMisses = answerAssertions.filter((item) => !item.pass);
        if (answerStatus !== 200) {
          failures += 1;
          labelMisses.push(`${example.id}:answer HTTP ${answerStatus} ${answerBody.error?.message || ''}`.trim());
        } else {
          labelChecks += answerAssertions.length;
          labelHits += answerAssertions.filter((item) => item.pass).length;
          for (const miss of answerMisses) labelMisses.push(`${example.id}:answer ${miss.reason}`);
        }
        const answerRow = {
          id: `${example.id}:answer`,
          attempt: row.attempt,
          timestamp: answerStartedAt,
          input: example.answer.text,
          expected: example.answer.expect,
          humanAssessment: example.humanAssessment || null,
          status: answerStatus,
          ms: Math.round(performance.now() - answerStarted),
          model: env.model,
          modelCalls: answerBody.meta?.modelCalls ?? null,
          source: answerBody.meta?.source ?? null,
          error: answerStatus === 200 ? null : { code: answerBody.error?.code || null, message: answerBody.error?.message || null },
          category: null,
          budget: answerBody.draft?.budget ?? null,
          timeline: answerBody.draft?.timeline ?? null,
          constraints: answerBody.draft?.constraints ?? null,
          objective: answerBody.draft?.objective ?? null,
          definite: (answerBody.contradictions || []).filter((item) => item.certainty === 'definite' && item.resolution !== 'resolved').length,
          questions: (answerBody.questions || []).map((item) => ({ priority: item.priority, text: item.text })),
          assertions: answerAssertions,
          misses: answerMisses.map((item) => item.reason)
        };
        rows.push(answerRow);
        console.log(`LIVE_CASE ${answerRow.id} attempt=${answerRow.attempt} ${answerStatus} ${answerRow.ms}ms misses=${answerMisses.length}`);
      }
      console.log(`LIVE_CASE ${example.id} attempt=${row.attempt} ${status} ${elapsed}ms misses=${misses.length}`);
      const failed = status !== 200 || misses.length > 0;
      retry = failed && row.attempt < maxAttempts && status !== 401 && status !== 403;
      if (retry && retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    } while (retry);
    if (attempts.some((row) => row.status === 401 || row.status === 403)) break;
  }
} finally {
  await new Promise((resolve) => server.close(resolve));
}

const allTimes = rows.map((row) => row.ms);
const successTimes = rows.filter((row) => row.status === 200).map((row) => row.ms);
function latencyStats(values) {
  if (values.length === 0) return null;
  return {
    min: Math.min(...values),
    median: median(values),
    max: Math.max(...values),
    mean: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
  };
}
const attempted = rows.length;
const summary = {
  mode: 'live',
  model: env.model,
  pacingMs,
  maxAttempts,
  sampleSize: cases.length,
  attempted,
  httpFailures: failures,
  apiFailureRate: attempted === 0 ? null : failures / attempted,
  statuses,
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
  latencyMs: latencyStats(allTimes),
  successfulLatencyMs: latencyStats(successTimes),
  misses: labelMisses,
  rows
};

writeFileSync(new URL('./live-metrics.json', import.meta.url), `${JSON.stringify(summary, null, 2)}\n`);
console.log(`EVAL_LIVE_SUMMARY ${JSON.stringify({
  attempted,
  httpFailures: failures,
  apiFailureRate: summary.apiFailureRate,
  validQuotationRate: summary.validQuotationRate,
  unsupportedConfirmedRate: summary.unsupportedConfirmedRate,
  labelAgreement: summary.labelAgreement,
  labelHits,
  labelChecks,
  duplicateQuestionRate: summary.duplicateQuestionRate,
  latencyMs: summary.latencyMs,
  misses: labelMisses,
  statuses
})}`);
