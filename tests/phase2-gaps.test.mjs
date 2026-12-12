import test from 'node:test';
import assert from 'node:assert/strict';

process.env.MOCK_MODE = 'true';
delete process.env.GEMINI_API_KEY;

const { classifyProject } = await import('../dist/services/projectClassifier.js');
const { extractRequirements } = await import('../dist/services/requirementExtractor.js');
const { detectContradictions } = await import('../dist/services/contradictionDetector.js');
const { assembleDraft } = await import('../dist/services/reviewOrchestrator.js');
const { generateQuestions } = await import('../dist/services/questionGenerator.js');
const { createApp } = await import('../dist/server.js');

function quote(evidence) {
  if (!evidence) return '';
  return typeof evidence === 'string' ? evidence : evidence.quotation ?? '';
}

async function review(request) {
  const classification = await classifyProject(request);
  const extraction = await extractRequirements(request, classification);
  return { classification, extraction, pack: assembleDraft(request, classification, extraction) };
}

test('a budget range and an explicit revision are single decisions', async () => {
  const range = 'Build a website. Budget is between ₹20,000 and ₹30,000.';
  const ranged = await review(range);
  assert.equal(ranged.extraction.budget.status, 'confirmed');
  assert.match(ranged.extraction.budget.value, /20,000/);
  assert.match(ranged.extraction.budget.value, /30,000/);
  assert.equal(ranged.pack.contradictions.some((item) => item.category === 'Budget'), false);
  assert.equal(range.slice(ranged.extraction.budget.evidence.start, ranged.extraction.budget.evidence.end), quote(ranged.extraction.budget.evidence));

  const revised = 'Build a website. We initially planned ₹20,000, but our revised budget is ₹30,000.';
  const revision = await review(revised);
  assert.equal(revision.extraction.budget.status, 'confirmed');
  assert.match(revision.extraction.budget.value, /30,000/);
  assert.doesNotMatch(revision.extraction.budget.value, /20,000/);
  assert.equal(revision.pack.contradictions.some((item) => item.category === 'Budget'), false);

  const choice = 'Build a website. The budget is ₹20,000 or ₹30,000.';
  const alternative = await review(choice);
  assert.notEqual(alternative.extraction.budget.status, 'confirmed');
  assert.equal(alternative.pack.contradictions.some((item) => item.category === 'Budget' && item.certainty === 'definite'), false);
});

test('two launch dates conflict, and separate milestones do not', async () => {
  const dates = 'Build a website. The website must launch on 20 December. The final website must launch on 30 December.';
  const conflicting = await review(dates);
  const deadline = conflicting.pack.contradictions.find((item) => item.category === 'Deadline' && item.certainty === 'definite');
  assert.ok(deadline);
  assert.match(deadline.firstQuotation, /20 December/);
  assert.match(deadline.secondQuotation, /30 December/);
  assert.notEqual(conflicting.extraction.timeline.status, 'confirmed');
  assert.equal(conflicting.pack.draft.timeline, 'To be confirmed');

  const milestones = 'Build a website. The beta must launch on 20 December. The final website must launch on 30 December.';
  const staged = await review(milestones);
  assert.equal(staged.pack.contradictions.some((item) => item.category === 'Deadline' && item.certainty === 'definite'), false);
  assert.notEqual(staged.extraction.timeline.status, 'confirmed');
});

test('offline browsing that syncs later is compatible', async () => {
  const request = 'Build a mobile app. Users should be able to browse offline and sync when internet access returns.';
  const result = await review(request);
  assert.equal(result.pack.contradictions.some((item) => item.category === 'Constraints'), false);
});

test('a defined vague word is not an ambiguity, and an undefined one is quoted', async () => {
  const defined = 'Build a modern website, by which we mean a dark theme and large type.';
  const explained = await review(defined);
  assert.equal(explained.pack.ambiguities.some((item) => item.quotation === 'modern'), false);

  const vague = 'Build a modern website quickly.';
  const open = await review(vague);
  const design = open.pack.ambiguities.find((item) => item.quotation === 'modern');
  const timing = open.pack.ambiguities.find((item) => item.quotation === 'quickly');
  assert.ok(design);
  assert.equal(design.category, 'design_expectations');
  assert.match(design.question, /looks/i);
  assert.equal(design.evidence.quotation, 'modern');
  assert.equal(vague.slice(design.evidence.start, design.evidence.end), 'modern');
  assert.ok(timing);
  assert.equal(timing.category, 'timeline');
  assert.equal(open.extraction.features.find((item) => item.key === 'feature_page_count').status, 'missing');
  assert.equal(open.extraction.features.find((item) => item.key === 'feature_page_count').evidence, null);
});

test('a tentative answer leaves the contradiction open', async () => {
  const request = 'We need the application to work entirely offline, but every action must require a live internet connection.';
  const open = detectContradictions(request);
  const conflict = open.find((item) => item.certainty === 'definite');
  assert.ok(conflict);
  const tentative = detectContradictions(request, [{
    questionId: 'q-offline',
    question: conflict.question,
    answer: 'I am not sure yet about this.'
  }]);
  assert.equal(tentative.find((item) => item.id === conflict.id).resolution, 'unresolved');
  const extraction = await extractRequirements(request, await classifyProject(request), [{
    questionId: 'q-offline',
    question: conflict.question,
    answer: 'I am not sure yet about this.'
  }]);
  assert.equal(extraction.contradictions.find((item) => item.id === conflict.id).resolution, 'unresolved');
  assert.notEqual(extraction.constraints.status, 'confirmed');
});

test('questions stay in priority order and skip a decision that was already answered', async () => {
  const request = 'Build a small website for a clinic.';
  const classification = await classifyProject(request);
  const extraction = await extractRequirements(request, classification);
  const first = await generateQuestions({
    request,
    classification,
    requirements: extraction,
    answers: [],
    askedIds: []
  });
  const rank = { Critical: 0, Important: 1, Optional: 2 };
  const ranks = first.map((item) => rank[item.priority]);
  assert.deepEqual(ranks, [...ranks].sort((left, right) => left - right));
  assert.ok(first.length >= 1 && first.length <= 8);
  assert.equal(first.every((item) => item.answered === false), true);
  const texts = new Set(first.map((item) => item.text));
  assert.equal(texts.size, first.length);

  const answered = first[0];
  const second = await generateQuestions({
    request,
    classification,
    requirements: extraction,
    answers: [{ questionId: answered.id, question: answered.text, answer: 'The first version is for clinic patients.' }],
    askedIds: [answered.id],
    askedTexts: [answered.text]
  });
  assert.equal(second.some((item) => item.text === answered.text), false);
});

test('the review response exposes ambiguities and priority-ordered questions', async (t) => {
  const app = createApp();
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(`${base}/api/project/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ request: 'Build a modern website quickly.' })
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  const modern = body.ambiguities.find((item) => item.quotation === 'modern');
  assert.equal(modern.category, 'design_expectations');
  assert.ok(modern.question);
  assert.equal(body.originalRequest.slice(modern.evidence.start, modern.evidence.end), 'modern');
  const rank = { Critical: 0, Important: 1, Optional: 2 };
  const ranks = body.questions.map((item) => rank[item.priority]);
  assert.deepEqual(ranks, [...ranks].sort((left, right) => left - right));
  assert.equal(body.questions[0].answered, false);
});
