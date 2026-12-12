import test from 'node:test';
import assert from 'node:assert/strict';

process.env.MOCK_MODE = 'true';
delete process.env.GEMINI_API_KEY;

const { classifyProject } = await import('../dist/services/projectClassifier.js');
const { extractRequirements } = await import('../dist/services/requirementExtractor.js');
const { generateQuestions } = await import('../dist/services/questionGenerator.js');
const { generateBrief } = await import('../dist/services/briefGenerator.js');
const { createSession } = await import('../dist/utils/sessionStore.js');
const { detectContradictions } = await import('../dist/services/contradictionDetector.js');

function quote(evidence) {
  if (!evidence) return '';
  return typeof evidence === 'string' ? evidence : evidence.quotation ?? '';
}

test('vague wording stays quoted and unconfirmed, and missing items have no quotation', async () => {
  const request = 'Build a modern website quickly.';
  const classification = await classifyProject(request);
  const extraction = await extractRequirements(request, classification);

  assert.equal(extraction.objective.status, 'confirmed');
  assert.match(extraction.objective.value, /website is required/i);
  assert.equal(quote(extraction.objective.evidence), 'website');
  assert.equal(extraction.objective.evidence.sourceType, 'request');
  assert.equal(request.slice(extraction.objective.evidence.start, extraction.objective.evidence.end), 'website');

  assert.equal(extraction.designExpectations.status, 'unclear');
  assert.equal(quote(extraction.designExpectations.evidence), 'modern');
  assert.equal(request.slice(extraction.designExpectations.evidence.start, extraction.designExpectations.evidence.end), 'modern');

  assert.equal(extraction.timeline.status, 'unclear');
  assert.equal(quote(extraction.timeline.evidence), 'quickly');
  assert.notEqual(extraction.timeline.status, 'confirmed');

  const pages = extraction.features.find((item) => item.key === 'feature_page_count');
  assert.equal(pages.status, 'missing');
  assert.equal(pages.evidence, null);

  const responsibility = extraction.features.find((item) => item.key === 'responsibility_content');
  assert.equal(responsibility.status, 'missing');
  assert.equal(responsibility.evidence, null);
});

test('negation does not confirm a declined feature', async () => {
  const request = 'Build a booking website for local clinics. We do not need online payments.';
  const extraction = await extractRequirements(request, await classifyProject(request));
  assert.ok(extraction.features.every((item) => item.status !== 'confirmed' || !/payment/i.test(item.label)));
  const declined = extraction.features.find((item) => item.key.startsWith('excluded_'));
  assert.ok(declined);
  assert.match(quote(declined.evidence), /payments/i);
  assert.equal(request.slice(declined.evidence.start, declined.evidence.end), quote(declined.evidence));
});

test('definite conflicts are quoted and compatible requirements are not flagged', async () => {
  const conflict = 'We need the application to work entirely offline, but every action must require a live internet connection.';
  const contradictions = detectContradictions(conflict);
  const offline = contradictions.find((item) => item.category === 'Constraints' && item.certainty === 'definite');
  assert.ok(offline);
  assert.equal(offline.resolution, 'unresolved');
  assert.match(offline.firstQuotation, /offline/i);
  assert.match(offline.secondQuotation, /internet|online/i);
  assert.match(offline.question, /which behaviour/i);
  assert.equal(conflict.slice(
    conflict.toLowerCase().indexOf(offline.firstQuotation.toLowerCase()),
    conflict.toLowerCase().indexOf(offline.firstQuotation.toLowerCase()) + offline.firstQuotation.length
  ).toLowerCase(), offline.firstQuotation.toLowerCase());

  const extraction = await extractRequirements(conflict, await classifyProject(conflict));
  assert.notEqual(extraction.constraints.status, 'confirmed');
  const session = createSession(conflict, await classifyProject(conflict), extraction);
  const brief = await generateBrief(session);
  assert.ok(brief.contradictions.some((item) => /offline/i.test(item) && /internet|online/i.test(item)));
  assert.ok(!brief.confirmedRequirements.some((item) => /settled|entirely offline/i.test(item) && /confirmed decision/i.test(item)));
  assert.ok(!brief.confirmedRequirements.some((item) => item.startsWith('Constraints:') && /entirely offline/i.test(item)));

  const dates = 'Build a website. Launch in 2 weeks. We also need to launch in 6 months.';
  const dateConflicts = detectContradictions(dates);
  assert.equal(dateConflicts.filter((item) => item.category === 'Deadline' && item.certainty === 'definite').length, 1);

  const compatible = 'Build a mobile-friendly website that also works on desktop computers. The budget is $8000 and we will launch in 8 weeks. Customers can browse the catalogue and save items.';
  const safe = detectContradictions(compatible);
  assert.equal(safe.filter((item) => item.certainty === 'definite').length, 0);
  assert.ok(!safe.some((item) => /mobile/i.test(item.description) && /desktop/i.test(item.description)));
});

test('questions come from open findings, stay prioritised, and are not repeated', async () => {
  const request = 'Build a modern website quickly. We need it to work entirely offline, but every action must require a live internet connection.';
  const classification = await classifyProject(request);
  const requirements = await extractRequirements(request, classification);
  const questions = await generateQuestions({
    request,
    classification,
    requirements,
    answers: [],
    askedIds: [],
    limit: 12
  });
  assert.ok(questions.length <= 8);
  assert.ok(questions.some((item) => item.priority === 'Critical'));
  assert.ok(questions.every((item) => item.relatedId));
  const rank = { Critical: 0, Important: 1, Optional: 2 };
  for (let index = 1; index < questions.length; index += 1) {
    assert.ok(rank[questions[index - 1].priority] <= rank[questions[index].priority]);
  }
  assert.equal(questions[0].priority, 'Critical');
  assert.ok(questions.some((item) => item.relatedId.startsWith('conflict-')));
  assert.equal(new Set(questions.map((item) => item.text)).size, questions.length);

  const again = await generateQuestions({
    request,
    classification,
    requirements,
    answers: [],
    askedIds: questions.map((item) => item.id),
    askedTexts: questions.map((item) => item.text),
    limit: 8
  });
  assert.ok(again.every((item) => !questions.some((first) => first.id === item.id || first.text === item.text)));

  const answered = await generateQuestions({
    request,
    classification,
    requirements,
    answers: [{ questionId: 'q-budget', question: 'What budget range should the first version stay within?', answer: '$4000' }],
    askedIds: [],
    limit: 8
  });
  assert.ok(!answered.some((item) => item.text === 'What budget range should the first version stay within?'));
});
