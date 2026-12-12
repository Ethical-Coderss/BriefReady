import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Force deterministic mock mode even if a real key exists in the environment.
process.env.MOCK_MODE = 'true';
delete process.env.GEMINI_API_KEY;

const samples = JSON.parse(readFileSync(new URL('./sample-projects.json', import.meta.url), 'utf8'));
const { classifyProject } = await import('../dist/services/projectClassifier.js');
const { extractRequirements, allRequirements } = await import('../dist/services/requirementExtractor.js');
const { generateQuestions } = await import('../dist/services/questionGenerator.js');
const { generateFollowUps } = await import('../dist/services/followUpGenerator.js');
const { generateBrief } = await import('../dist/services/briefGenerator.js');
const { createSession, saveSession } = await import('../dist/utils/sessionStore.js');
const { makeQuestionId } = await import('../dist/utils/questionIds.js');
const { createApp } = await import('../dist/server.js');
const { DEFAULT_GEMINI_MODEL } = await import('../dist/config/env.js');
const { requirementExtractionSchema } = await import('../dist/schemas/project.schema.js');
const { buildGenerationConfig, candidateText, isGemini3OrLater } = await import('../dist/ai/gemini.js');
const { isClientLanguage } = await import('../dist/utils/clientLanguage.js');

const byId = Object.fromEntries(samples.map((sample) => [sample.id, sample]));

function quote(evidence) {
  if (!evidence) return '';
  return typeof evidence === 'string' ? evidence : evidence.quotation ?? '';
}

test('mock classification covers all seven sample projects', async () => {
  for (const sample of samples) {
    const result = await classifyProject(sample.request);
    assert.equal(result.category, sample.expectedCategory, `${sample.name} was misclassified`);
    assert.ok(result.confidence > 0 && result.confidence <= 1);
  }
});

test('every confirmed requirement has verbatim evidence', async () => {
  for (const sample of samples) {
    const classification = await classifyProject(sample.request);
    const extraction = await extractRequirements(sample.request, classification);
    for (const requirement of allRequirements(extraction)) {
      if (requirement.status === 'confirmed') {
        const quotation = quote(requirement.evidence);
        assert.ok(quotation, `${sample.id}: ${requirement.key} lacks evidence`);
        assert.equal(requirement.evidence.sourceType, 'request');
        assert.equal(sample.request.slice(requirement.evidence.start, requirement.evidence.end), quotation);
        assert.ok(
          sample.request.includes(quotation),
          `${sample.id}: evidence for ${requirement.key} is not verbatim`
        );
      }
    }
  }
});

test('questions are prioritised, unique and relevant to the project', async () => {
  const sample = byId.ecommerce;
  const classification = await classifyProject(sample.request);
  const requirements = await extractRequirements(sample.request, classification);
  const questions = await generateQuestions({
    request: sample.request,
    classification,
    requirements,
    answers: [],
    askedIds: [],
    limit: 8
  });
  assert.ok(questions.length > 0);
  assert.ok(questions.length <= 8);
  assert.equal(new Set(questions.map((q) => q.id)).size, questions.length);
  assert.ok(questions.every((q) => ['Critical', 'Important', 'Optional'].includes(q.priority)));
  assert.ok(questions.every((q) => q.reason.length > 0));
  assert.ok(questions.some((q) => /ship|product|content|deliver/i.test(`${q.category} ${q.text}`)));
  assert.ok(!questions.some((q) => /which payment methods/i.test(q.text)));

  const second = await generateQuestions({
    request: sample.request,
    classification,
    requirements,
    answers: [],
    askedIds: questions.map((q) => q.id),
    limit: 8
  });
  assert.ok(second.every((q) => !questions.some((first) => first.id === q.id)));
});

test('follow-ups adapt to an earlier answer and do not repeat it', async () => {
  const sample = byId.ecommerce;
  const classification = await classifyProject(sample.request);
  const requirements = await extractRequirements(sample.request, classification);
  const session = createSession(sample.request, classification, requirements);
  const questionText = 'Do you need authentication, or should checkout allow guest orders?';
  const questionId = makeQuestionId('Customer accounts', questionText);
  session.askedQuestions.push({
    id: questionId,
    category: 'Customer accounts',
    text: questionText,
    priority: 'Critical',
    reason: 'test'
  });
  session.answers.push({ questionId, question: questionText, answer: 'Yes, we need authentication.' });
  saveSession(session);

  const followUps = await generateFollowUps(session);
  assert.ok(followUps.some((q) => /log in through Google, email or phone/i.test(q.text)));
  assert.ok(followUps.every((q) => q.id !== questionId));
  assert.ok(followUps.every((q) => q.reason.length > 0));

  // Once the client names the providers, move on to roles instead of re-asking.
  const providerQuestion = followUps.find((q) => /log in through Google, email or phone/i.test(q.text));
  session.askedQuestions.push(providerQuestion);
  session.answers.push({
    questionId: providerQuestion.id,
    question: providerQuestion.text,
    answer: 'Google and email.'
  });
  saveSession(session);
  const next = await generateFollowUps(session);
  assert.ok(!next.some((q) => q.id === providerQuestion.id));
  assert.ok(next.some((q) => /different roles for administrators and customers/i.test(q.text)));
});

test('final brief separates confirmed facts from AI suggestions', async () => {
  const sample = byId['food-delivery'];
  const classification = await classifyProject(sample.request);
  const requirements = await extractRequirements(sample.request, classification);
  const session = createSession(sample.request, classification, requirements);
  const brief = await generateBrief(session);
  for (const key of [
    'overview', 'confirmedRequirements', 'unclearRequirements', 'missingRequirements',
    'deliverables', 'acceptanceCriteria', 'remainingQuestions', 'risks', 'suggestions'
  ]) {
    assert.ok(key in brief, `brief is missing ${key}`);
  }
  assert.ok(brief.confirmedRequirements.some((item) => item.includes('evidence:')));
  assert.ok(brief.suggestions.every((item) => item.startsWith('Consider defining:')));
});

test('all backend endpoints work in mock mode', async (t) => {
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const post = async (path, body) => {
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
  };

  const health = await fetch(`${base}/health`).then((r) => r.json());
  assert.equal(health.status, 'ok');
  assert.equal(health.mode, 'mock');

  const html = await fetch(`${base}/`).then((r) => r.text());
  assert.match(html, /id="root"/);
  const scriptSrc = html.match(/src="(\/assets\/[^"]+\.js)"/);
  assert.ok(scriptSrc, 'dashboard script is missing');
  const script = await fetch(`${base}${scriptSrc[1]}`).then((r) => r.text());
  assert.match(script, /Generate brief/);
  assert.match(script, /\/api\/project\//);
  assert.ok(!script.includes('GEMINI_API_KEY'), 'frontend must not contain the API key');

  const analysed = await post('/api/project/analyse', { request: samples[0].request });
  assert.equal(analysed.status, 200);
  assert.equal(analysed.body.classification.category, 'ecommerce');
  const sessionId = analysed.body.sessionId;
  assert.ok(sessionId);

  const questions = await post('/api/project/questions', { sessionId, limit: 5 });
  assert.equal(questions.status, 200);
  assert.ok(questions.body.questions.length > 0);
  assert.ok(questions.body.questions.length <= 5);
  const target = questions.body.questions.find((q) => /authentication|accounts/i.test(q.text)) ?? questions.body.questions[0];

  const answered = await post('/api/project/answer', { sessionId, questionId: target.id, answer: 'Yes, please.' });
  assert.equal(answered.status, 200);
  assert.equal(answered.body.answer.answer, 'Yes, please.');
  assert.deepEqual(answered.body.answeredQuestionIds, [target.id]);

  const followedUp = await post('/api/project/follow-up', { sessionId });
  assert.equal(followedUp.status, 200);
  assert.ok(followedUp.body.questions.length > 0);

  const brief = await post('/api/project/brief', { sessionId });
  assert.equal(brief.status, 200);
  assert.ok(brief.body.brief.overview.length > 0);

  const invalid = await post('/api/project/analyse', { request: 'too short' });
  assert.equal(invalid.status, 400);
  const missing = await post('/api/project/brief', { sessionId: 'does-not-exist' });
  assert.equal(missing.status, 404);
});

test('extraction accepts null notes and a features object from the model', () => {
  const field = (key, status, value) => ({
    key,
    label: key,
    status,
    value,
    evidence: status === 'confirmed' ? value : null,
    note: null
  });
  const parsed = requirementExtractionSchema.parse({
    objective: field('objective', 'confirmed', 'Sell clothes online'),
    targetAudience: field('target_audience', 'missing', null),
    features: {
      cart: field('cart', 'confirmed', 'cart')
    },
    deliverables: field('deliverables', 'unclear', null),
    designExpectations: field('design', 'unclear', null),
    technicalPreferences: field('tech', 'unclear', null),
    budget: field('budget', 'confirmed', '$8000'),
    timeline: field('timeline', 'confirmed', '8 weeks'),
    constraints: field('constraints', 'missing', null)
  });
  assert.equal(parsed.objective.note, '');
  assert.equal(parsed.features.length, 1);
  assert.equal(parsed.features[0].key, 'cart');
  assert.equal(parsed.features[0].note, '');
});

test('mobile questions talk to the client and skip build choices', () => {
  const mobile = JSON.parse(readFileSync(new URL('../server/knowledge/mobile-app.json', import.meta.url), 'utf8'));
  const texts = [
    ...mobile.questionCategories.flatMap((group) => group.questions.map((question) => question.text)),
    ...mobile.followUpRules.map((rule) => rule.question)
  ];
  for (const text of texts) {
    assert.equal(isClientLanguage(text), true, text);
  }
  assert.equal(
    isClientLanguage('Native, cross-platform, or is there an existing codebase we must extend?'),
    false
  );
  assert.equal(isClientLanguage('What backend or APIs will the app talk to?'), false);
});

test('live Gemini requests target Flash-Lite and ignore thought parts', () => {
  assert.equal(DEFAULT_GEMINI_MODEL, 'gemini-3.5-flash-lite');
  assert.equal(isGemini3OrLater('gemini-3.5-flash-lite'), true);
  assert.equal(isGemini3OrLater('gemini-2.5-flash-lite'), false);

  const modern = buildGenerationConfig('gemini-3.5-flash-lite');
  assert.equal(modern.responseMimeType, 'application/json');
  assert.equal(modern.thinkingConfig.thinkingLevel, 'MINIMAL');
  assert.equal(modern.thinkingConfig.includeThoughts, false);
  assert.equal(modern.temperature, undefined);

  const legacy = buildGenerationConfig('gemini-2.5-flash-lite');
  assert.equal(legacy.temperature, 0.2);
  assert.equal(legacy.thinkingConfig, undefined);

  const text = candidateText({
    candidates: [{
      content: {
        parts: [
          { text: 'internal reasoning', thought: true },
          { text: '{"ok":true}' }
        ]
      }
    }]
  });
  assert.equal(text, '{"ok":true}');
});
