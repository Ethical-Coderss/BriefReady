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
const { createApp } = await import('../dist/server.js');
const { env } = await import('../dist/config/env.js');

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
  for (const [index, example] of dataset.cases.entries()) {
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, 12_000));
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
    if (status !== 200) {
      failures += 1;
      rows.push({ id: example.id, status, code: body.error?.code || null, ms: elapsed });
      if (status === 401 || status === 403) break;
      continue;
    }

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

    const allQuotes = findings(body).map((item) => quote(item.evidence)).filter(Boolean);
    const featureText = (body.draft.confirmedFeatures || []).join('\n');
    const expect = example.expect;
    const misses = [];
    const record = (name, ok) => {
      labelChecks += 1;
      if (ok) labelHits += 1;
      else {
        misses.push(name);
        labelMisses.push(`${example.id}: ${name}`);
      }
    };
    record('category', body.classification.category === example.expectedCategory);
    if (expect.budget) record('budget', body.draft.budget === expect.budget);
    if (expect.timeline) record('timeline', body.draft.timeline === expect.timeline);
    if (expect.constraints) record('constraints', body.draft.constraints === expect.constraints);
    if (expect.budgetIncludes) record('budgetIncludes', String(body.draft.budget).includes(expect.budgetIncludes));
    if (expect.timelineIncludes) record('timelineIncludes', String(body.draft.timeline).includes(expect.timelineIncludes));
    if (expect.definiteContradictions !== undefined) {
      const definite = (body.contradictions || []).filter((item) => item.certainty === 'definite' && item.resolution !== 'resolved').length;
      record('definiteContradictions', definite === expect.definiteContradictions);
    }
    for (const phrase of expect.unclearQuotations || []) {
      record(`unclear:${phrase}`, (body.unclear || []).some((item) => quote(item.evidence) === phrase));
    }
    for (const phrase of expect.confirmedQuotations || []) {
      record(`quote:${phrase}`, allQuotes.some((item) => item.includes(phrase)) && example.request.includes(phrase));
    }
    for (const phrase of expect.featureIncludes || []) {
      record(`feature:${phrase}`, new RegExp(phrase, 'i').test(featureText));
    }
    for (const phrase of expect.featureExcludes || []) {
      record(`excluded:${phrase}`, !new RegExp(phrase, 'i').test(featureText));
    }

    rows.push({
      id: example.id,
      status,
      ms: elapsed,
      modelCalls: body.meta?.modelCalls ?? null,
      source: body.meta?.source ?? null,
      category: body.classification?.category ?? null,
      budget: body.draft?.budget ?? null,
      timeline: body.draft?.timeline ?? null,
      constraints: body.draft?.constraints ?? null,
      definite: (body.contradictions || []).filter((item) => item.certainty === 'definite').length,
      questions: (body.questions || []).map((question) => ({ priority: question.priority, text: question.text })),
      misses
    });
    console.log(`LIVE_CASE ${example.id} ${status} ${elapsed}ms`);
  }
} finally {
  await new Promise((resolve) => server.close(resolve));
}

const successTimes = rows.filter((row) => row.status === 200).map((row) => row.ms);
const attempted = rows.length;
const summary = {
  mode: 'live',
  model: env.model,
  pacingMs: 12000,
  sampleSize: dataset.cases.length,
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
  latencyMs: successTimes.length === 0 ? null : {
    min: Math.min(...successTimes),
    median: median(successTimes),
    max: Math.max(...successTimes),
    mean: Math.round(successTimes.reduce((sum, value) => sum + value, 0) / successTimes.length)
  },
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
