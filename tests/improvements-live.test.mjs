import test from 'node:test';
import assert from 'node:assert/strict';

process.env.MOCK_MODE = 'false';
process.env.GEMINI_API_KEY = 'test-key';

const { extractRequirements } = await import('../dist/services/requirementExtractor.js');
const { generateQuestions } = await import('../dist/services/questionGenerator.js');

const classification = {
  category: 'website',
  confidence: 0.8,
  rationale: 'The request asks for a website.',
  signals: ['website'],
  knowledgeId: 'website'
};

function field(key, label, status, value, evidence) {
  return { key, label, status, value, evidence, note: '' };
}

function quote(evidence) {
  if (!evidence) return '';
  return typeof evidence === 'string' ? evidence : evidence.quotation ?? '';
}

test('mocked Gemini output is checked against the request and the current answer', async (t) => {
  const request = 'Build a modern website quickly.';
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });

  let extracts = 0;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    const user = body.contents[0].parts[0].text;
    assert.match(user, /untrusted client data/i);
    assert.doesNotMatch(body.systemInstruction.parts[0].text, /SECRET_PHRASE/);
    let payload;
    if (user.includes('Already answered')) {
      payload = {
        questions: [
          { category: 'Budget', text: 'What budget range should the first version stay within?', priority: 'Critical', reason: 'Cost blocks the estimate.', relatedId: 'budget' },
          { category: 'Budget', text: 'What budget range should the first version stay within?', priority: 'Optional', reason: 'Duplicate.', relatedId: 'budget' },
          { category: 'Technical requirements', text: 'Which framework and backend should we use?', priority: 'Important', reason: 'Stack.', relatedId: 'technical_preferences' }
        ]
      };
    } else if (extracts === 0) {
      extracts += 1;
      payload = {
        objective: field('objective', 'Project objective', 'confirmed', 'A luxury website with 12 pages', 'website'),
        targetAudience: field('target_audience', 'Target audience', 'missing', null, null),
        features: [],
        deliverables: field('deliverables', 'Deliverables', 'missing', null, 'invented handover'),
        designExpectations: field('design_expectations', 'Design expectations', 'confirmed', 'glassmorphism', 'modern'),
        technicalPreferences: field('technical_preferences', 'Technical preferences', 'missing', null, null),
        budget: field('budget', 'Budget', 'missing', null, null),
        timeline: field('timeline', 'Timeline', 'confirmed', '2 weeks', 'quickly'),
        constraints: field('constraints', 'Constraints', 'missing', null, null)
      };
    } else {
      payload = {
        objective: field('objective', 'Project objective', 'confirmed', 'Website is required', 'website'),
        targetAudience: field('target_audience', 'Target audience', 'missing', null, null),
        features: [],
        deliverables: field('deliverables', 'Deliverables', 'missing', null, null),
        designExpectations: field('design_expectations', 'Design expectations', 'confirmed', 'bright red', 'bright red'),
        technicalPreferences: field('technical_preferences', 'Technical preferences', 'missing', null, null),
        budget: field('budget', 'Budget', 'missing', null, null),
        timeline: field('timeline', 'Timeline', 'unclear', null, 'quickly'),
        constraints: field('constraints', 'Constraints', 'missing', null, null)
      };
    }
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] }, finishReason: 'STOP' }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const extraction = await extractRequirements(request, classification, [{
    questionId: 'q-old',
    question: 'What colour do you want?',
    answer: 'Navy blue'
  }]);

  assert.notEqual(extraction.objective.status, 'confirmed');
  assert.equal(quote(extraction.objective.evidence), 'website');
  assert.doesNotMatch(extraction.objective.value ?? '', /luxury|12 pages/i);

  assert.equal(extraction.designExpectations.status, 'unclear');
  assert.equal(quote(extraction.designExpectations.evidence), 'modern');
  assert.notEqual(extraction.designExpectations.value, 'glassmorphism');

  assert.notEqual(extraction.timeline.status, 'confirmed');
  assert.equal(quote(extraction.timeline.evidence), 'quickly');

  assert.equal(extraction.deliverables.evidence, null);
  const pages = extraction.features.find((item) => item.key === 'feature_page_count');
  assert.equal(pages.status, 'missing');
  assert.equal(pages.evidence, null);

  const stale = await extractRequirements(request, classification, [{
    questionId: 'q-colour',
    question: 'What colour do you want?',
    answer: 'Navy blue'
  }]);
  assert.ok(!JSON.stringify(stale).includes('bright red'));

  const questions = await generateQuestions({
    request,
    classification,
    requirements: extraction,
    answers: [{ questionId: 'q-budget', question: 'What budget range should the first version stay within?', answer: '$4000' }],
    askedIds: [],
    limit: 8
  });
  assert.ok(questions.length >= 5);
  assert.ok(questions.length <= 8);
  assert.equal(new Set(questions.map((item) => item.text)).size, questions.length);
  assert.ok(questions.every((item) => item.relatedId));
  assert.ok(!questions.some((item) => /framework|backend/i.test(item.text)));
  assert.ok(!questions.some((item) => item.text === 'What budget range should the first version stay within?'));
  const rank = { Critical: 0, Important: 1, Optional: 2 };
  for (let index = 1; index < questions.length; index += 1) {
    assert.ok(rank[questions[index - 1].priority] <= rank[questions[index].priority]);
  }
});
