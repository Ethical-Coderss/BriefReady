# BriefReady API contract

## Phase 6 security and runtime notes

The current request and response contract is unchanged. JSON bodies are limited to 256 KB; request text is capped at 20,000 characters and answer text at 5,000. Session ids are unpredictable UUIDs, but they are not authentication: possession of an id grants access to that in-memory session. Sessions expire after two hours and the store evicts beyond 200. Unknown/expired sessions return 404. Writes for one session are serialized; settled queue entries are now cleaned up.

The default `/api/project` cap is 60 requests per minute per process/address. Review and analyse have an additional default cap of 12 requests/minute. Behind a proxy, set `TRUST_PROXY=1` only when that proxy overwrites forwarded address headers. These limits are process-local and not a defense against distributed abuse. See [SECURITY-REVIEW.md](SECURITY-REVIEW.md).

Base URL in local development: `http://localhost:3000`.

The browser calls these routes on the same origin. The Gemini key is never part of a request or a response.

Every project route accepts a JSON object and returns JSON. `Content-Type` is `application/json`. Bodies larger than 256 KB are rejected. A body that is not a JSON object — an array, a string, a number, or `null` — is a validation error.

## Success envelope

Project responses include `meta`:

| Field | Values | Meaning |
|---|---|---|
| `meta.mode` | `mock` or `live` | Whether this process is calling Gemini |
| `meta.source` | `deterministic`, `model`, or `library-fallback` | Where this payload came from |
| `meta.notice` | string, only on fallback | The live model output could not be used, so the knowledge library was used instead |

`GET /health` returns `{ "status": "ok", "mode": "mock" \| "live", "model": string \| null }`. `model` is `null` in mock mode.

Mock mode is deterministic and does not call the network. Live mode calls `gemini-3.5-flash-lite` unless `GEMINI_MODEL` is set. Question, follow-up, and brief generation fall back to the knowledge library and say so in `meta`. Classification and requirement extraction do not fall back; a bad model response is an error.

## Sessions

Sessions live in the memory of this Node process. They expire after 2 hours without a successful read or write, and the store keeps at most 200. Restarting the process drops them.

Writes for one session id run one at a time. Each saved session has a revision. A write that still holds an older revision is rejected with `409` instead of replacing newer answers or requirements. One question id has one current answer. Saving again replaces that answer.

`POST /api/project/reset` deletes the session. It is safe to call twice.

An unknown or expired session used by analyse or review (when a `sessionId` is sent), questions, answer, follow-up, or brief returns `404` with a message that the project needs to be analysed again.

## Endpoints

### `POST /api/project/analyse`

Body:

| Field | Rule |
|---|---|
| `request` | String, trimmed, 10–20,000 characters |
| `sessionId` | Optional. Re-analyses that session and clears its questions, answers, and brief |

Response: `sessionId`, `classification`, `requirements`, `meta`.

### `POST /api/project/review`

This is the primary path. One request returns a draft brief. The caller does not answer questions first. Analyse, questions, answer, follow-up, and brief stay available.

Body: the same `request` and optional `sessionId` as analyse. A bad body is `400`. An unknown `sessionId` is `404`. Classification or extraction failures are the Gemini status (`429` for quota, `502` for timeout or invalid model output). Those responses are `{ error: { code, message } }` and do not include a draft.

Response fields:

| Field | Meaning |
|---|---|
| `sessionId` | Stored session. The returned questions are already saved, so answer and follow-up work on this id |
| `originalRequest` | The trimmed request |
| `classification` | Same shape as analyse |
| `confirmed`, `unclear`, `missing` | Findings split by status. A definite unresolved contradiction is not left in `confirmed` |
| `requirements` | The same extraction object analyse returns, so the analysis screen can reuse it |
| `evidence` | `{ findingId, label, status, evidence }` for confirmed and unclear findings that have a validated quotation |
| `ambiguities` | Unclear findings whose quotation is a vague phrase. Each item is `{ id, label, category, quotation, reason, question, evidence }`. `category` is the requirement key. `question` is the suggested clarification. `evidence` is the same `{ sourceType, quotation, sourceId, start, end }` object used on findings |
| `contradictions` | The contradiction records from extraction |
| `draft` | The brief below |
| `checklist` | Deliverables checklist |
| `questions` | At most 8 questions about unresolved decisions. The list is not padded. It can be empty |
| `suggestions` | Library gaps, each prefixed `AI suggestion —`. They are not part of `draft.confirmedScope` or `draft.confirmedFeatures` |
| `meta` | Mode, source, optional notice, `modelCalls`, `steps`, and `parallel` |

`draft` fields are `title`, `overview`, `objective`, `confirmedScope`, `confirmedFeatures`, `deliverables`, `constraints`, `responsibilities`, `timeline`, `budget`, and `acceptanceCriteria`. `title` is `To be confirmed`. The app does not invent a project name. An unresolved field is the string `To be confirmed`, or an array containing only that string. Acceptance criteria are copied only from sentences that state when the work is complete. Otherwise the field is `To be confirmed`. The brief is built from the validated findings. Suggestions stay in `suggestions` and are not copied into confirmed features.

Each checklist item is `{ id, description, evidence, state }`. `state` is `confirmed` or `needs-confirmation`. A confirmed item has a validated quotation. A deliverable the client named only vaguely, or did not name, is `needs-confirmation`.

Processing, measured from the code path:

| Mode | Model calls | Order |
|---|---|---|
| Mock | `meta.modelCalls` is 0. No Gemini HTTP call | Classify, then extract, then questions and the draft together |
| Live success | 3: classify, extract, questions | The draft is built locally from the validated extraction and runs beside the question call. There is no fourth call for the brief |
| Live question fallback | The question call did not produce usable JSON, and `meta.source` is `library-fallback` with `meta.notice` | The draft is still returned because it does not depend on that call |
| Live classify or extract failure | The request fails | No draft is returned |

`meta.steps` names `classify`, `extract`, `questions`, and `draft`. The draft step is always `deterministic`. `meta.parallel` is `["questions", "draft"]`.

`POST /api/project/brief` still regenerates the longer brief. Its response also includes `draft` and `checklist` rebuilt from the latest stored analysis, without another classification.

`classification` has `category`, `confidence` (0–1), `rationale`, `signals`, and `knowledgeId`. Category is one of `website`, `ecommerce`, `mobile-app`, `ai-ml`, `dashboard`, `portfolio`, `business-software`, `landing-page`, `food-delivery`, `education-management`, `custom`.

### `POST /api/project/questions`

Body: `sessionId`, optional integer `limit` from 1 to 30. Generation still returns at most 8 questions, and fewer when fewer decisions are open.

Response: `sessionId`, `questions`, `meta`.

Each question has `id`, `category`, `text`, `priority` (`Critical`, `Important`, or `Optional`), `reason`, `relatedId`, and `answered`. `answered` is `false` on a newly generated question. The array is ordered Critical, then Important, then Optional. Ids are stable for the same category and text. The workspace and the older question view both render that same order.

The generator asks only about open findings and unresolved contradictions. It does not fill the list from the knowledge-library question bank. A named audience such as “engineering students” suppresses “Who is this for?”. A missing constraint is asked as “What limit must the first version follow?”. An unclear constraint quotes the client’s words. A question is omitted when the request or a current answer already settles it.

### `POST /api/project/answer`

Body: `sessionId`, `questionId` (1–200 characters), `answer` (trimmed, 1–5,000 characters).

The question must already have been asked in the session.

Response:

| Field | Meaning |
|---|---|
| `answer` | `{ questionId, question, answer }` after the replacement |
| `replaced` | `false` the first time this question is answered, `true` after that |
| `removedQuestionIds` | Unanswered follow-ups dropped because a previous answer changed |
| `requirements` | Requirements extracted again from the request and the latest answers |
| `answeredQuestionIds` | One id per stored answer |
| `questions` | The open question list after the answer. A tentative answer does not remove its contradiction question. A question whose finding is now confirmed is left out |

A second save of the same text still replaces in place. It does not create a second row.

### `POST /api/project/follow-up`

Body: `sessionId`. `questionId` and `answer` are optional and must be sent together. When they are sent, the answer is recorded first.

Response: `sessionId`, `questions` (at most four new follow-ups), `requirements`, `meta`.

Follow-ups and the brief both read the latest answer for each question.

### `POST /api/project/brief`

Body: `sessionId`.

Response: `sessionId`, `brief`, `meta`.

`brief` fields:

| Field | Contents |
|---|---|
| `overview` | Short factual summary |
| `confirmedRequirements` | Facts that passed evidence checks, each with an evidence quote when one exists |
| `unclearRequirements` | Tentative, incomplete, or conflicting items. Evidence is kept when the client actually used those words |
| `missingRequirements` | Topics the client did not address |
| `deliverables` | Named outputs, or a line that deliverables are not confirmed |
| `acceptanceCriteria` | Prefixed `Proposed — not yet agreed:` |
| `remainingQuestions` | Asked-but-unanswered questions, then other relevant library questions |
| `risks` | Prefixed `Possible risk —` |
| `suggestions` | Prefixed `Consider defining:` or `AI suggestion —` |
| `conflicts` | Budget or timeline disagreements. Empty when there is no disagreement |
| `vagueWording` | Hedged sentences from the request or from answers |

In live mode the model may add acceptance criteria, risks, and suggestions. Confirmed, unclear, missing, deliverable, conflict, and vague-wording lines still come from the stored requirements, not from unchecked model facts.

### `POST /api/project/reset`

Body: `sessionId`.

Response: `{ "cleared": true, "existed": true \| false, "meta": { ... } }`.

`existed` is `false` when the session was already missing or expired. The route still returns 200 so a reset can finish.

## Requirements

Each requirement is:

| Field | Meaning |
|---|---|
| `key` | Stable slot name, or `feature_…`, `excluded_…`, `responsibility_…`, `from_answer_…` |
| `label` | Short label. An exclusion uses `Out of scope`. A responsibility uses `Client responsibility` |
| `status` | `confirmed`, `unclear`, or `missing` |
| `value` | The fact, or `null` when it is not firm |
| `evidence` | `null`, or `{ sourceType, quotation, sourceId, start, end }`. `sourceType` is `request` or `answer`. `quotation` is verbatim. `sourceId` is the question id for an answer, otherwise `null`. `start` and `end` are character offsets in that source. Missing requirements use `null`. A quote that is not in the current source is removed |
| `note` | Why the status is what it is |

`requirements.conflicts` is an array of `{ field, label, statements }` for budget and timeline disagreements. `requirements.contradictions` is the fuller list. Each item has `id`, `category`, `certainty` (`definite` or `potential`), `severity` (`high`, `medium`, or `low`), `description`, `firstQuotation`, `secondQuotation`, `explanation`, `question`, and `resolution` (`unresolved` or `resolved`). A definite unresolved contradiction is not also stored as a settled confirmed decision.

A budget range (`between ₹20,000 and ₹30,000`) and a clear revision (`initially … but our revised budget is …`) are one budget statement, not two conflicting figures. An “or” between two amounts is not a definite contradiction and is not confirmed. Two different calendar launch dates are a definite deadline conflict unless one sentence is a separate milestone (`beta`, `phase`, `soft launch`, `preview`, `milestone`). Browsing offline and syncing later is not an offline-versus-online contradiction. `resolution` becomes `resolved` only when the saved answer matches that contradiction’s question and is not tentative (`maybe`, `not sure`, `I don't know`, and similar wording). The original quotations stay on the record. `POST /api/project/answer` returns `ambiguities` with the rest of the review pack.

Questions include `relatedId`, the requirement key or contradiction id they address. The list has no minimum and never more than 8. It is not padded with generic library questions.

Extraction rules that the API enforces in mock mode, and again as a check on model output:

- A confirmed fact must quote the request or the specific answer it comes from.
- “We do not need online payments” does not become a confirmed request to build payments.
- A library’s typical features are not treated as requested features unless the client’s words support them.
- “In business for 10 years” is not a delivery date. A timeline is confirmed only for a launch, deadline, or other delivery commitment, including a calendar date such as “15 March 2026”.
- Two different budgets, or two different delivery dates, stay `unclear` and are listed in `conflicts`. A direct answer to the budget or timeline question replaces the earlier figure.
- Hedged answers (“maybe”, “not sure”) stay `unclear` and keep the answer as the quote.
- “No budget mentioned” does not become an unclear budget. “The budget is not decided” does, and the sentence is the quote.

## Errors

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Request body must be a JSON object." } }
```

| HTTP | `error.code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Schema failure, invalid JSON, non-object body, or an unknown question id |
| 404 | `NOT_FOUND` | Unknown route, or unknown or expired session |
| 409 | `CONFLICT` | The session changed before this write was saved |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 256 KB |
| 429 | `RATE_LIMITED` | More than 60 `/api/project` requests a minute from one address, or more than 12 `POST /review` and `POST /analyse` calls a minute (`GENERATION_RATE_LIMIT`). `Retry-After` is set. The address is the socket address unless `TRUST_PROXY` is enabled |
| 429 | `QUOTA_EXCEEDED` | Gemini quota or upstream rate limit. This is not retried |
| 502 | `GEMINI_ERROR` | Gemini network failure, timeout, empty output, truncated output, or JSON that does not match the schema, after the bounded retries |
| 500 | `INTERNAL_ERROR` | Unexpected failure. The message is `Unexpected server error.` Stack traces and the API key are not returned |

Gemini retries at most `GEMINI_MAX_RETRIES` times (default 2, maximum 5) for network failures, HTTP 408, HTTP 5xx, empty output, truncated output, and malformed JSON. Each attempt uses `GEMINI_TIMEOUT_MS` (default 30000). Client text is sent as untrusted user content and cannot replace the system instruction.
