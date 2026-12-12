/**
 * Deterministic label checks shared by the mock test and the live runner.
 * humanAssessment on a case is not scored here.
 */

function quote(evidence) {
  if (!evidence) return '';
  return typeof evidence === 'string' ? evidence : evidence.quotation ?? '';
}

function findings(body) {
  return [...(body.confirmed || []), ...(body.unclear || []), ...(body.missing || [])];
}

function asList(value) {
  if (value == null || value === '') return [];
  return Array.isArray(value) ? value : [value];
}

function shown(value) {
  if (value == null) return 'null';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

/**
 * @returns {{ name: string, pass: boolean, expected: unknown, actual: unknown, reason: string }[]}
 */
export function scoreCase(example, body, options = {}) {
  const assertions = [];
  const expect = example.expect || {};
  const record = (name, pass, expected, actual) => {
    assertions.push({
      name,
      pass: Boolean(pass),
      expected: expected ?? null,
      actual: actual ?? null,
      reason: pass ? '' : `${name}: expected ${shown(expected)}, got ${shown(actual)}`
    });
  };

  const allQuotes = findings(body).map((item) => quote(item.evidence)).filter(Boolean);
  const featureText = (body.draft?.confirmedFeatures || []).join('\n');
  const questionText = (body.questions || []).map((item) => item.text).join('\n');
  const definite = (body.contradictions || []).filter((item) => item.certainty === 'definite' && item.resolution !== 'resolved').length;
  const unclearQuotes = (body.unclear || []).map((item) => quote(item.evidence));

  if (options.category !== false) {
    record('category', body.classification?.category === example.expectedCategory, example.expectedCategory, body.classification?.category ?? null);
  }
  if (expect.budget) record('budget', body.draft?.budget === expect.budget, expect.budget, body.draft?.budget ?? null);
  if (expect.timeline) record('timeline', body.draft?.timeline === expect.timeline, expect.timeline, body.draft?.timeline ?? null);
  if (expect.constraints) record('constraints', body.draft?.constraints === expect.constraints, expect.constraints, body.draft?.constraints ?? null);
  for (const phrase of asList(expect.budgetIncludes)) {
    record(`budgetIncludes:${phrase}`, String(body.draft?.budget ?? '').includes(phrase), phrase, body.draft?.budget ?? null);
  }
  for (const phrase of asList(expect.budgetExcludes)) {
    record(`budgetExcludes:${phrase}`, !String(body.draft?.budget ?? '').includes(phrase), `not ${phrase}`, body.draft?.budget ?? null);
  }
  for (const phrase of asList(expect.timelineIncludes)) {
    record(`timelineIncludes:${phrase}`, String(body.draft?.timeline ?? '').includes(phrase), phrase, body.draft?.timeline ?? null);
  }
  for (const phrase of asList(expect.timelineExcludes)) {
    record(`timelineExcludes:${phrase}`, !String(body.draft?.timeline ?? '').includes(phrase), `not ${phrase}`, body.draft?.timeline ?? null);
  }
  for (const phrase of asList(expect.constraintsIncludes)) {
    record(`constraintsIncludes:${phrase}`, String(body.draft?.constraints ?? '').includes(phrase), phrase, body.draft?.constraints ?? null);
  }
  if (expect.definiteContradictions !== undefined) {
    record('definiteContradictions', definite === expect.definiteContradictions, expect.definiteContradictions, definite);
  }
  for (const phrase of expect.unclearQuotations || []) {
    record(`unclear:${phrase}`, unclearQuotes.some((item) => item === phrase), phrase, unclearQuotes);
  }
  for (const phrase of expect.unclearExcludes || []) {
    record(`unclearExcludes:${phrase}`, !unclearQuotes.some((item) => item === phrase), `not ${phrase}`, unclearQuotes);
  }
  for (const phrase of expect.confirmedQuotations || []) {
    record(
      `quote:${phrase}`,
      allQuotes.some((item) => item.includes(phrase)) && example.request.includes(phrase),
      phrase,
      allQuotes
    );
  }
  for (const phrase of expect.featureIncludes || []) {
    record(`feature:${phrase}`, new RegExp(phrase, 'i').test(featureText), phrase, featureText);
  }
  for (const phrase of expect.featureExcludes || []) {
    record(`excluded:${phrase}`, !new RegExp(phrase, 'i').test(featureText), `not ${phrase}`, featureText);
  }
  for (const pattern of asList(expect.questionExcludes)) {
    const found = questionText.match(new RegExp(pattern, 'i'));
    record(`questionExcludes:${pattern}`, !found, `no question matching ${pattern}`, found ? found[0] : '');
  }
  for (const pattern of asList(expect.objectiveExcludes)) {
    const objective = String(body.draft?.objective ?? '');
    record(`objectiveExcludes:${pattern}`, !new RegExp(pattern, 'i').test(objective), `objective without ${pattern}`, objective);
  }
  return assertions;
}
