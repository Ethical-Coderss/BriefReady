# Three improvements

These are the three Round 1 capabilities: evidence validation, contradiction detection, and priority-based clarification. They run in mock mode and again on the way out of a live Gemini extraction. The workspace shows quotations, contradictions, and the question list on the same page as the editable brief.

The test counts below are from the suite and the QA sample already recorded. They are not a claim that every future request will be classified perfectly.

## 1. Evidence validation

### Problem

A model, or a keyword matcher, can attach a plausible detail that the client never said. If that detail is stored as a confirmed requirement, the brief overstates the agreement.

### Implementation

Every confirmed or unclear finding carries an evidence object: `sourceType` (`request` or `answer`), `quotation`, `sourceId`, and `start` / `end`. `locateQuotation` in `server/services/evidence.ts` requires `source.slice(start, end)` to equal the quotation. A quote that is not in the request or the current answer is rejected. A missing finding is stored with `evidence: null`.

`server/services/requirementExtractor.ts` also refuses to confirm a vague word such as “modern” or “quickly”, refuses a negated feature, and refuses a confirmed value that adds details the quotation does not contain. Sentences that tell the model to ignore previous instructions or reveal the system prompt are not used as the project objective.

The workspace highlights a quotation in the original request only when the offsets match, or when an exact `indexOf` of that quotation succeeds. Answer-sourced quotations are not painted onto the request.

### Source

- `server/services/evidence.ts`
- `server/services/requirementExtractor.ts`
- `server/schemas/project.schema.ts`
- `client/src/workspace.tsx` (highlight)

### Demonstration

Request: `Build a modern website quickly.`

| Finding | Status | Quotation |
| --- | --- | --- |
| Website is required | Confirmed | `website` |
| Design expectations | Unclear | `modern` |
| Timeline | Unclear | `quickly` |
| Budget, pages, and other gaps | Missing | none |

Screenshot: `docs/screenshots/briefready-vague.png`.

### Test evidence

- `tests/improvements.test.mjs` and `tests/improvements-live.test.mjs`: vague words stay unconfirmed, a fabricated quotation is removed, and a quote from a replaced answer is dropped. The live file stubs `fetch`. It does not call Gemini.
- `tests/evaluation.test.mjs`, mock dataset, 12 December 2026: 69 confirmed items, valid quotation rate 1, unsupported confirmed rate 0, 129 missing items and none of them had evidence.
- Live Gemini sample in [QA-REPORT.md](QA-REPORT.md): on the 18 successful responses, 36 confirmed items had valid quotations and the unsupported confirmed rate was 0. That check is the API after the server’s evidence gate, not a raw dump of the model.

### Limitations

- The first exact match wins when the same words appear twice.
- Meaning is checked with field rules, not with another model call.
- A sentence the client actually typed, including “the budget is $1” inside an instruction, can still be quoted. Quoting it is the evidence rule. It is not a leaked system prompt.

## 2. Contradiction detection

### Problem

A request can demand two things that cannot both be true. Picking one silently hides the conflict. Leaving both in the brief as confirmed facts pretends the client decided.

### Implementation

`detectContradictions` in `server/services/contradictionDetector.ts` returns a record with two verbatim quotations, a certainty (`definite` or `potential`), an explanation, a suggested question, and a resolution. It does not choose a winner.

Definite pairs coded today: entirely offline against mandatory live connectivity, two budget figures, two delivery dates, iOS-only against Android-only, both sides assigned to write all the content, payments both declined and required, and “existing brand only” against “invent a new brand”. “Quickly” beside a long date is `potential`. Compatible statements, such as mobile and desktop together, are not flagged.

An unresolved definite conflict is kept out of the settled brief. The conflicting field stays “To be confirmed”. Resolution flips when the client answers that conflict’s question. For the offline question, the answer is then stored as the constraints line with `sourceType: "answer"`.

### Source

- `server/services/contradictionDetector.ts`
- `server/services/requirementExtractor.ts` (`slotFor`, constraint guard)
- `server/services/reviewOrchestrator.ts` (`blocked`)
- `client/src/workspace.tsx` (contradiction section)

### Demonstration

Request: `We need the application to work entirely offline, but every action must require a live internet connection.`

The review quotes both phrases, marks a definite unresolved Constraints conflict, and asks which behaviour is required. Constraints stay “To be confirmed” until that question is answered.

Screenshot: `docs/screenshots/briefready-contradiction.png`.

### Test evidence

- `tests/improvements.test.mjs`: the offline pair is definite, both quotes are present, and a compatible mobile-and-desktop request is not flagged.
- `tests/qa-functional.test.mjs`: answering “The site must work offline.” sets `draft.constraints` to that sentence, `resolution` to `resolved`, and the evidence source to `answer`.
- Mock evaluation: the offline, two-deadline, and two-budget cases each returned one definite contradiction, and the cases labelled with none returned none.
- Live sample: those same three definite cases were detected on the successful responses, and the other 15 successful cases labelled as no definite conflict returned none. One of the 19 live requests failed before scoring (`mobile-appointments`, HTTP 502).

### Limitations

- Only the pairs named above are detected. A new kind of conflict is not inferred.
- “Quickly” next to a long date is a tension, not proof.
- Answering a different question does not resolve the conflict. The question text has to match.

## 3. Priority-based clarification

### Problem

A long questionnaire hides the decision that blocks an estimate. Asking again for a fact the client already stated wastes the conversation. Asking the client to choose a framework pushes a technical decision onto them.

### Implementation

`server/services/questionGenerator.ts` builds candidates from unresolved contradictions, unclear findings, and missing decisions, then fills remaining room from the knowledge library. `selectQuestions` drops duplicates, drops questions already asked, and skips a question when `alreadyProvided` in `server/utils/coverage.ts` sees that fact in the request. The review path asks for at most 8.

| Priority | Use |
| --- | --- |
| Critical | Blocks a reliable plan |
| Important | Changes what the client will get |
| Optional | Useful, and not required for a first plan |

The list is ordered Critical, then Important, then Optional. Each question has a reason and a `relatedId`. Wording stays in everyday language. Follow-ups prefer an unresolved contradiction before library follow-ups.

### Source

- `server/services/questionGenerator.ts`
- `server/services/followUpGenerator.ts`
- `server/utils/coverage.ts`
- `client/src/workspace.tsx` (question list, copy, optional answer)

### Demonstration

On `Build a modern website quickly.` the first questions ask for pages, budget, and a real date. They do not ask the client to pick a stack. The offline example puts the behaviour question first, marked Critical, because the contradiction blocks the constraint.

### Test evidence

- `tests/improvements.test.mjs`: priority order, no repeated question text, and an already-answered question is not asked again.
- Mock evaluation: 152 questions, duplicate rate 0.
- Live sample: 141 questions on the successful responses, duplicate rate 0.
- One reviewer’s reading of the actual question texts is in the QA report, separate from the duplicate rate. A generic “which of these limits” question still appears, and an audience question can appear after a person has already been named.

### Limitations

- The cap of 8 drops later library questions until the first set is answered or removed.
- “Already provided” is a set of patterns, not a full reading. A named audience does not always suppress the audience question.
- Relevance in the QA report is one reviewer’s reading of the returned questions, not a scored panel.
