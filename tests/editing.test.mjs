import test from 'node:test';
import assert from 'node:assert/strict';

process.env.MOCK_MODE = 'true';
delete process.env.GEMINI_API_KEY;

const {
  TO_BE_CONFIRMED,
  acceptConflicts,
  addChecklistItem,
  addListItem,
  checklistFromInput,
  copyBrief,
  copyChecklist,
  copyQuestionList,
  copySection,
  documentFromReview,
  editChecklistItem,
  editListItem,
  editScalar,
  hasUnsavedWork,
  mergeChecklist,
  mergeDocument,
  provenanceLabel,
  removeChecklistItem,
  removeListItem,
  setChecklistReviewed,
  shouldApplyResponse
} = await import('../dist/services/briefDocument.js');

function sampleDocument() {
  return documentFromReview({
    draft: {
      overview: 'Project type: Website. Objective: Website is required',
      objective: 'Website is required',
      confirmedScope: [TO_BE_CONFIRMED],
      confirmedFeatures: [TO_BE_CONFIRMED],
      deliverables: [TO_BE_CONFIRMED],
      constraints: TO_BE_CONFIRMED,
      responsibilities: [TO_BE_CONFIRMED],
      timeline: TO_BE_CONFIRMED,
      budget: TO_BE_CONFIRMED,
      acceptanceCriteria: [TO_BE_CONFIRMED]
    },
    facts: [
      { key: 'objective', label: 'Project objective', value: 'Website is required', status: 'confirmed', sourceType: 'request', quotation: 'website' }
    ],
    suggestions: ['AI suggestion — Consider defining: hosting.']
  });
}

test('a manual edit stays distinct from the client request and can be copied', () => {
  const original = sampleDocument();
  assert.equal(original.objective.provenance, 'client-request');
  assert.equal(original.budget.provenance, 'unresolved');
  assert.equal(provenanceLabel(original.overview), 'Generated summary');
  assert.equal(original.title.text, TO_BE_CONFIRMED);

  const titled = editScalar(original, 'title', 'Northwind site');
  const edited = editScalar(titled, 'objective', 'Launch a five-page marketing site');
  assert.equal(edited.objective.provenance, 'user');
  assert.equal(edited.objective.edited, true);
  assert.notEqual(edited.objective.provenance, 'client-request');
  assert.equal(edited.budget.text, TO_BE_CONFIRMED);
  assert.equal(edited.title.provenance, 'user');

  const restored = editScalar(edited, 'objective', 'Website is required');
  assert.equal(restored.objective.provenance, 'client-request');
  assert.equal(restored.objective.edited, false);

  const withFeature = editListItem(addListItem(edited, 'features', 'Photo gallery'), 'features', addListItem(edited, 'features', 'Photo gallery').features.at(-1).id, 'Photo gallery');
  const removed = removeListItem(withFeature, 'scope', withFeature.scope[0].id);
  assert.equal(removed.scope.length, 0);
  assert.ok(removed.features.some((item) => item.text === 'Photo gallery' && item.provenance === 'user'));

  const copied = copyBrief(removed);
  assert.match(copied, /Launch a five-page marketing site \(Your edit\)/);
  assert.match(copied, /Photo gallery \(Your edit\)/);
  assert.match(copied, new RegExp(TO_BE_CONFIRMED));
  assert.doesNotMatch(copied, /Launch a five-page marketing site \(Client request\)/);
  assert.match(copied, /AI suggestion — Consider defining: hosting/);
  assert.match(copySection(removed, 'budget'), /To be confirmed/);
  assert.match(copyQuestionList([{ text: 'What is the budget?', priority: 'Critical' }]), /1\. \[Critical\] What is the budget\?/);
});

test('checking a deliverable reviews scope and does not confirm the requirement', () => {
  const [item] = checklistFromInput([{
    id: 'check-source',
    description: 'Source code',
    state: 'confirmed',
    quotation: 'source code',
    sourceType: 'request'
  }]);
  assert.equal(item.confirmation, 'confirmed');
  assert.equal(item.reviewed, false);
  assert.equal(item.provenance, 'client-request');

  const reviewed = setChecklistReviewed([item], item.id, true)[0];
  assert.equal(reviewed.reviewed, true);
  assert.equal(reviewed.confirmation, 'confirmed');

  const rewritten = editChecklistItem([reviewed], item.id, 'Printed posters')[0];
  assert.equal(rewritten.provenance, 'user');
  assert.equal(rewritten.confirmation, 'needs-confirmation');
  assert.equal(rewritten.reviewed, true);

  const reverted = editChecklistItem([rewritten], item.id, 'Source code')[0];
  assert.equal(reverted.confirmation, 'confirmed');
  assert.equal(reverted.provenance, 'client-request');

  const added = addChecklistItem([reverted], 'Brand guidelines');
  const trimmed = removeChecklistItem(added, item.id);
  assert.equal(trimmed.length, 1);
  assert.equal(trimmed[0].userAdded, true);

  const text = copyChecklist([reviewed, added[1]]);
  assert.match(text, /scope was reviewed/);
  assert.match(text, /\[x\] Source code — confirmed by the client — scope reviewed \(Client request\)/);
  assert.match(text, /\[ \] Brand guidelines — needs confirmation — not reviewed \(Your edit\)/);
  assert.match(text, /does not mean the work is complete/);
});

test('an answer refresh updates untouched fields and keeps unrelated edits', () => {
  const current = editScalar(sampleDocument(), 'objective', 'Keep this objective');
  const incoming = documentFromReview({
    draft: {
      overview: 'Project type: Website. Objective: Website is required',
      objective: 'Website is required',
      confirmedScope: [TO_BE_CONFIRMED],
      confirmedFeatures: ['Contact form'],
      deliverables: ['Source code'],
      constraints: TO_BE_CONFIRMED,
      responsibilities: [TO_BE_CONFIRMED],
      timeline: TO_BE_CONFIRMED,
      budget: '$9000',
      acceptanceCriteria: [TO_BE_CONFIRMED]
    },
    facts: [
      { key: 'objective', value: 'Website is required', status: 'confirmed', sourceType: 'request' },
      { key: 'budget', value: '$9000', status: 'confirmed', sourceType: 'answer', quotation: '$9000' },
      { key: 'feature_contact', value: 'Contact form', status: 'confirmed', sourceType: 'answer' },
      { key: 'deliverables', value: 'Source code', status: 'confirmed', sourceType: 'request' }
    ]
  });
  const merged = mergeDocument(current, incoming);
  assert.equal(merged.document.objective.text, 'Keep this objective');
  assert.equal(merged.document.objective.provenance, 'user');
  assert.equal(merged.document.budget.text, '$9000');
  assert.equal(merged.document.budget.provenance, 'client-answer');
  assert.ok(merged.document.features.some((item) => item.text === 'Contact form' && item.provenance === 'client-answer'));
  assert.equal(merged.conflicts.length, 1);
  assert.equal(merged.conflicts[0].section, 'objective');

  const accepted = acceptConflicts(merged.document, incoming, [], [], merged.conflicts, [merged.conflicts[0].id]);
  assert.equal(accepted.document.objective.text, 'Website is required');
  assert.equal(accepted.document.objective.provenance, 'client-request');
  assert.equal(accepted.document.budget.text, '$9000');
  assert.equal(accepted.conflicts.length, 0);

  const checks = checklistFromInput([
    { id: 'check-source', description: 'Named handover outputs', state: 'needs-confirmation' }
  ]);
  const marked = setChecklistReviewed(checks, 'check-source', true);
  const added = addChecklistItem(marked, 'Style guide');
  const refreshed = mergeChecklist(added, checklistFromInput([
    { id: 'check-source', description: 'Source code', state: 'confirmed', quotation: 'source code', sourceType: 'request' }
  ]));
  const kept = refreshed.items.find((item) => item.id === 'check-source');
  const extra = refreshed.items.find((item) => item.userAdded);
  assert.equal(kept.reviewed, true);
  assert.equal(kept.description, 'Source code');
  assert.equal(kept.confirmation, 'confirmed');
  assert.equal(extra.description, 'Style guide');
  assert.equal(hasUnsavedWork(current, marked, { q1: 'draft only' }, {}), true);
  assert.equal(hasUnsavedWork(sampleDocument(), [], {}, {}), false);
});

test('a stale response is ignored and reset drops the session', async (t) => {
  assert.equal(shouldApplyResponse('session-a', 'session-a', 2, 2), true);
  assert.equal(shouldApplyResponse('session-a', 'session-b', 2, 2), false);
  assert.equal(shouldApplyResponse('session-a', 'session-a', 1, 2), false);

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
  const budgetQuestion = reviewed.body.questions.find((question) => /budget/i.test(question.text));
  assert.ok(budgetQuestion);
  const answered = await post('/api/project/answer', {
    sessionId: reviewed.body.sessionId,
    questionId: budgetQuestion.id,
    answer: 'The budget is $9000.'
  });
  assert.equal(answered.status, 200);
  assert.equal(answered.body.originalRequest, request);
  assert.match(answered.body.draft.budget, /9000/);
  assert.equal(answered.body.draft.timeline, TO_BE_CONFIRMED);
  assert.ok(Array.isArray(answered.body.contradictions));
  assert.ok(answered.body.confirmed.some((item) => item.key === 'budget' && item.evidence?.sourceType === 'answer'));

  const reset = await post('/api/project/reset', { sessionId: reviewed.body.sessionId });
  assert.equal(reset.status, 200);
  assert.equal(reset.body.cleared, true);
  const after = await post('/api/project/answer', {
    sessionId: reviewed.body.sessionId,
    questionId: budgetQuestion.id,
    answer: 'The budget is $9000.'
  });
  assert.equal(after.status, 404);

  const again = await post('/api/project/review', { request });
  assert.equal(again.status, 200);
  assert.notEqual(again.body.sessionId, reviewed.body.sessionId);
  assert.equal(again.body.originalRequest, request);
});
