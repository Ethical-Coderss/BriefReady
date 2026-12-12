import test from 'node:test';
import assert from 'node:assert/strict';

process.env.MOCK_MODE = 'true';
delete process.env.GEMINI_API_KEY;

const {
  TO_BE_CONFIRMED,
  acceptConflicts,
  addChecklistItem,
  checklistFromInput,
  copyBrief,
  copyChecklist,
  copyQuestionList,
  dismissChecklist,
  documentFromReview,
  editScalar,
  mergeChecklist,
  mergeDocument,
  removeChecklistItem,
  removeListItem
} = await import('../dist/services/briefDocument.js');
const { ageSession, SESSION_TTL_MS } = await import('../dist/utils/sessionStore.js');

function draft(overrides = {}) {
  return {
    overview: 'Project type: Website. Objective: Website is required',
    objective: 'Website is required',
    confirmedScope: [TO_BE_CONFIRMED],
    confirmedFeatures: [TO_BE_CONFIRMED],
    deliverables: [TO_BE_CONFIRMED],
    constraints: TO_BE_CONFIRMED,
    responsibilities: [TO_BE_CONFIRMED],
    timeline: TO_BE_CONFIRMED,
    budget: TO_BE_CONFIRMED,
    acceptanceCriteria: [TO_BE_CONFIRMED],
    ...overrides
  };
}

test('a removed row stays removed, and a new confirmed row can still arrive', () => {
  const incoming = documentFromReview({
    draft: draft({ confirmedFeatures: ['Contact form'] }),
    facts: [{ key: 'feature_contact', value: 'Contact form', status: 'confirmed', sourceType: 'answer' }]
  });
  const first = mergeDocument(documentFromReview({ draft: draft() }), incoming).document;
  const contact = first.features.find((item) => item.text === 'Contact form');
  assert.ok(contact);
  const removed = removeListItem(first, 'features', contact.id);
  const again = mergeDocument(removed, incoming);
  assert.equal(again.document.features.some((item) => item.text === 'Contact form'), false);

  const later = documentFromReview({
    draft: draft({ confirmedFeatures: ['Contact form', 'Gallery'] }),
    facts: [
      { key: 'feature_contact', value: 'Contact form', status: 'confirmed', sourceType: 'answer' },
      { key: 'feature_gallery', value: 'Gallery', status: 'confirmed', sourceType: 'answer' }
    ]
  });
  const withNew = mergeDocument(removed, later);
  assert.equal(withNew.document.features.some((item) => item.text === 'Contact form'), false);
  assert.ok(withNew.document.features.some((item) => item.text === 'Gallery' && item.provenance === 'client-answer'));
});

test('a manual budget stays a user edit until the user accepts the client amount', () => {
  const current = editScalar(documentFromReview({ draft: draft() }), 'budget', '₹20,000');
  const incoming = documentFromReview({
    draft: draft({ budget: '₹30,000', overview: 'Project type: Website. Budget: ₹30,000' }),
    facts: [{ key: 'budget', value: '₹30,000', status: 'confirmed', sourceType: 'answer', quotation: '₹30,000' }]
  });
  const overview = editScalar(current, 'overview', 'Keep this overview.\nSecond line.');
  const merged = mergeDocument(overview, incoming);
  assert.equal(merged.document.budget.text, '₹20,000');
  assert.equal(merged.document.budget.provenance, 'user');
  assert.equal(merged.document.overview.text, 'Keep this overview.\nSecond line.');
  assert.equal(merged.document.overview.provenance, 'user');
  assert.ok(merged.conflicts.some((conflict) => conflict.section === 'budget' && conflict.incoming === '₹30,000'));

  const budgetConflict = merged.conflicts.find((conflict) => conflict.section === 'budget');
  const accepted = acceptConflicts(merged.document, incoming, [], [], merged.conflicts, [budgetConflict.id]);
  assert.equal(accepted.document.budget.text, '₹30,000');
  assert.equal(accepted.document.budget.provenance, 'client-answer');
  assert.equal(accepted.document.overview.text, 'Keep this overview.\nSecond line.');
  assert.equal(accepted.document.overview.provenance, 'user');
});

test('checklist review marks and user deliverables survive, and removed rows do not return', () => {
  const original = checklistFromInput([
    { id: 'check-source', description: 'Source code', state: 'confirmed', quotation: 'source code', sourceType: 'request' },
    { id: 'check-pages', description: 'Page list', state: 'needs-confirmation' }
  ]);
  const reviewed = original.map((item) => item.id === 'check-source' ? { ...item, reviewed: true } : item);
  const added = addChecklistItem(reviewed, 'Brand guidelines ₹');
  assert.equal(added.at(-1).evidenceQuote, '');
  assert.equal(added.at(-1).confirmation, 'needs-confirmation');
  assert.equal(added.at(-1).provenance, 'user');

  const withoutPages = removeChecklistItem(added, 'check-pages');
  const doc = dismissChecklist(documentFromReview({ draft: draft() }), 'check-pages');
  const refreshed = mergeChecklist(withoutPages, original, doc.dismissedChecklistIds);
  assert.equal(refreshed.items.some((item) => item.id === 'check-pages'), false);
  const kept = refreshed.items.find((item) => item.id === 'check-source');
  const custom = refreshed.items.find((item) => item.userAdded);
  assert.equal(kept.reviewed, true);
  assert.equal(kept.confirmation, 'confirmed');
  assert.equal(kept.provenance, 'client-request');
  assert.equal(custom.description, 'Brand guidelines ₹');
  assert.equal(custom.evidenceQuote, '');

  const copied = copyChecklist(refreshed.items);
  assert.match(copied, /\[x\] Source code — confirmed by the client — scope reviewed \(Client request\)/);
  assert.match(copied, /Brand guidelines ₹ — needs confirmation — not reviewed \(Your edit\)/);
  assert.doesNotMatch(copied, /Page list/);
});

test('copied brief and questions use the current edit, not a client confirmation', () => {
  const titled = editScalar(documentFromReview({ draft: draft() }), 'title', 'Northwind site');
  const edited = editScalar(titled, 'overview', 'First line\nSecond line ₹20,000');
  const copied = copyBrief(edited);
  assert.match(copied, /^# Northwind site \(Your edit\)/);
  assert.match(copied, /First line\nSecond line ₹20,000 \(Your edit\)/);
  assert.match(copied, /To be confirmed/);
  assert.doesNotMatch(copied, /Northwind site \(Client/);

  const questions = copyQuestionList([
    { text: 'Already answered', priority: 'Critical', answered: true },
    { text: 'When is it due?', priority: 'Important' },
    { text: 'What is the budget?', priority: 'Critical' },
    { text: 'Any extras?', priority: 'Optional' }
  ]);
  assert.equal(questions, [
    '1. [Critical] What is the budget?',
    '2. [Important] When is it due?',
    '3. [Optional] Any extras?'
  ].join('\n'));
});

test('an expired session rejects the answer and leaves the stored request to be read again', async (t) => {
  const { createApp } = await import('../dist/server.js');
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
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : {} };
  };
  const request = 'Build a modern website quickly.';
  const reviewed = await post('/api/project/review', { request });
  assert.equal(reviewed.status, 200);
  ageSession(reviewed.body.sessionId, SESSION_TTL_MS + 1000);
  const failed = await post('/api/project/answer', {
    sessionId: reviewed.body.sessionId,
    questionId: reviewed.body.questions[0].id,
    answer: 'The budget is ₹30,000.'
  });
  assert.notEqual(failed.status, 200);
  assert.match(failed.body.error.message, /expired|analyse the project again/i);
});
