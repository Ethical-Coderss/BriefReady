import test from 'node:test';
import assert from 'node:assert/strict';

const { highlightSource } = await import('../dist/services/evidence.js');

const request = 'Build a modern website quickly. Build a modern website quickly.';

test('evidence highlighting uses exact offsets and refuses a bad offset', () => {
  const modern = highlightSource(request, { sourceType: 'request', quotation: 'modern', start: 8, end: 14 });
  assert.equal(modern.kind, 'request');
  assert.equal(request.slice(modern.start, modern.end), 'modern');
  assert.equal(modern.match, 'modern');

  const repeated = highlightSource(request, { sourceType: 'request', quotation: 'modern', start: request.lastIndexOf('modern'), end: request.lastIndexOf('modern') + 'modern'.length });
  assert.equal(repeated.start, request.lastIndexOf('modern'));

  const bad = highlightSource(request, { sourceType: 'request', quotation: 'modern', start: 0, end: 6 });
  assert.equal(bad, null);

  const missing = highlightSource(request, null);
  assert.equal(missing, null);

  const answer = highlightSource(request, { sourceType: 'answer', quotation: 'Four pages', start: 0, end: 4 });
  assert.equal(answer.kind, 'answer');
  assert.equal(answer.match, 'Four pages');
  assert.equal('start' in answer, false);
});
