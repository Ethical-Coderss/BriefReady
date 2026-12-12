# Review pipeline

One pasted request produces one review. The caller does not answer questions first. `POST /api/project/review` is the only review endpoint. `reviewProject` in `server/services/reviewOrchestrator.ts` is the only orchestrator.

## Contract

The response is validated with `reviewResponseSchema` before it is sent.

| Field | Source |
|---|---|
| `sessionId` | In-memory session created for this request |
| `originalRequest` | The trimmed request. Later edits in the browser do not rewrite it |
| `classification` | `classifyProject` |
| `requirements` | `extractRequirements`, then evidence checks |
| `confirmed`, `unclear`, `missing` | The same requirements, split by status. An unresolved definite contradiction is not left in `confirmed` |
| `evidence` | Validated quotations for confirmed and unclear findings |
| `ambiguities` | Unclear findings whose quotation is a vague phrase |
| `contradictions` | `detectContradictions`, including resolution |
| `draft` | `assembleDraft`. Unresolved fields are `To be confirmed`. `title` is always `To be confirmed` |
| `checklist` | Deliverables from the validated deliverable finding. `state` is the client’s confirmation status (`confirmed` or `needs-confirmation`). The workspace keeps a separate “scope reviewed” mark |
| `questions` | Open findings and unresolved contradictions, at most 8, not padded |
| `suggestions` | Library gaps, prefixed `AI suggestion —`. They are not confirmed features |
| `meta` | `mode`, `source`, `modelCalls`, `steps`, `parallel` |

`POST /api/project/answer` re-runs extraction and `assembleDraft`, then returns that pack plus the refreshed `questions` array.

## Data flow

1. Classify the request.
2. Extract requirements. Mock mode is deterministic. Live mode asks Gemini, then the same evidence, negation, budget, and timeline checks run on the result.
3. In parallel: generate questions, and build the draft locally from the validated requirements.
4. Validate the whole response.
5. Store the session.

The draft, checklist, and questions all read the extraction object. They do not each call the model.

## Brief and checklist

`assembleDraft` copies a field into the brief only when that finding is `confirmed` and is not part of an unresolved definite contradiction. Otherwise the field is `To be confirmed`. Confirmed features come from `feature_*` findings. Responsibilities come from `responsibility_*` findings. Acceptance criteria are sentences that say when the work is complete. Suggestions stay in their own list.

A confirmed deliverable becomes a checklist row with its quotation and `state: "confirmed"`. An unclear or missing deliverable becomes one `needs-confirmation` row. A declined feature is not a confirmed checklist row.

## Questions

Candidates are unresolved contradictions and findings that are not confirmed. The list is sorted Critical, Important, Optional, then cut at 8. Duplicate ids, near-duplicate text, and a second question for the same requirement are dropped.

A question is skipped when:

- The finding is already confirmed.
- The request or a current answer matches a known-fact rule. A named audience (`students`, `customers`, `patients`, and the same kind of group) suppresses “Who is this for?”.
- The same question was already answered and its finding is now confirmed.
- An unresolved contradiction already asks the constraint decision.

A missing constraint is asked as “What limit must the first version follow?”. An unclear constraint quotes the client’s words. The knowledge-library question bank is not used to fill empty slots. Follow-ups still use category rules that match an earlier answer, then one question tied to that answer. They do not dump the library.

A tentative answer (`not sure`, `maybe`, `I don't know`) does not resolve a contradiction and does not remove that contradiction’s question.

## Session updates

Writes for one session id hold its lock and revision. A stale revision returns `409`. Saving an answer replaces the previous answer for that question id. Extraction runs again from the original request plus the current answers, so an older answer is not evidence. Expired sessions return `404` with the message that the project needs to be analysed again.

## Errors

A failed classify or extract returns the Gemini error and no draft. Malformed model JSON is not turned into a successful brief. A failed question call still returns the draft built from the validated extraction and sets `meta.source` to `library-fallback`. The original request stays in the browser if the call fails.

The client ignores a response whose session id or review epoch no longer matches the latest click.

## Gemini sequence

Live mode makes three calls: classify, extract, then questions. The draft does not add a fourth call. Mock mode makes zero. The model is `gemini-3.5-flash-lite`. Retries stay bounded and do not retry HTTP 429.

This phase did not change that sequence. There was no measured reason to merge the calls: the draft is already local, and evidence checks run after extraction.

## Measurements (12 December 2026)

Mock suite: `npm test`, 48 passed, 0 failed. Server and client TypeScript checks passed. Production Vite build passed.

Mock evaluation, 19 cases: question total 117 after padding was removed (152 before), duplicate rate 0, valid quotation rate 1, label agreement 1, median latency 24 ms. `meta.modelCalls` is 0.

The previous live sample of 19 requests, recorded before this pass, is in [QA-REPORT.md](QA-REPORT.md).

A two-request live check on 12 December 2026 used `gemini-3.5-flash-lite` and three model calls each:

| Case | HTTP | Time | Result |
|---|---|---|---|
| Two budgets, $5000 and $9000 | 200 | 3377 ms | Unresolved budget contradiction, draft budget `To be confirmed`, 8 questions |
| Educational site for engineering students | 200 | 4366 ms | Checker returned false. The saved log did not record which field failed. A second call of the same request, 6580 ms, confirmed the audience, confirmed the budget as ₹40,000 in both the finding and the draft, left the title `To be confirmed`, asked no audience question, and returned 8 questions |

Eight questions on a detailed request means eight findings were still open. The list was not filled from the library. The call count did not change.

## Limitations

- Only coded contradiction pairs are detected.
- “Already provided” is a set of patterns. A named audience is suppressed. A finer distinction the request never makes can still be missing.
- The cap of 8 can hide a later open finding until an earlier question is settled.
- The project title is not inferred.
- Sessions are in memory.
