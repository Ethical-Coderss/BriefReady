# BriefReady QA report

## Phase 6B — verification recovery (12 December 2026)

### Network diagnosis

No external request reached a provider. A no-key `fetch` to the configured Gemini HTTPS endpoint failed with `TypeError` / `ENOTFOUND`; PowerShell `Resolve-DnsName` returned `Access is denied`. `npm audit --json` independently failed with `getaddrinfo ENOTFOUND registry.npmjs.org`. The npm registry setting is the standard `https://registry.npmjs.org/`. No proxy environment variables were present. Because name resolution failed before TCP connection or TLS negotiation, this run cannot distinguish execution-network policy from host firewall or DNS policy, and it does not establish a Gemini outage, TLS defect, or model/key problem. The endpoint hostname and HTTPS scheme match the documented configuration.

No additional Gemini evaluations were sent after the repeated DNS failure. The prior ten failed synthetic cases and their exact error rows remain intact in `evaluation/live-metrics.json`. The Phase 6B audit did not overwrite those records. The prior one-off runner invocation explicitly set `GEMINI_MAX_RETRIES=0` to avoid spending time on repeat DNS lookups; the repository default remains two bounded retries. DNS `ENOTFOUND` is not evidence that retries would help. The committed evaluation records therefore remain a failed connectivity sample, not model-quality results.

### Dependency audit

`npm audit --json` again failed before it could retrieve advisories. No vulnerability count, severity, or production-versus-development advisory assessment can be reported. No dependency fix was attempted without advisory data. Production dependencies are the five entries under `dependencies` in `package.json`; the remaining eight direct entries are development tooling/types, but vulnerability status for both groups is unknown until npm is reachable.

### Browser and accessibility recovery

No trusted browser session or local Playwright package was available to complete UI verification. The earlier local browser connection timed out. Clipboard read-back, individual copy buttons, answer/merge interactions, reset/new-review confirmations, and expiry recovery therefore remain unverified by browser in Phase 6B. Keyboard-only completion, axe, and screen-reader checks likewise remain outstanding. The manual scripts below are the current handoff for a network-enabled developer workstation with a focused browser.

`npm test` was rerun for Phase 6B: **55 passed, 0 failed**, including server compilation and client production build. The local mock evaluation remains 32 cases / 157 authored assertions; it is not live AI accuracy.

## Phase 6 — final verification (12 December 2026)

The source checkout began at `429e08cb43f11c5853e011691d10d4f65f7db3b8`. That local commit is already titled `fix: preserve manual edits, checklist state and output provenance`; it is not the published checkpoint SHA listed in the Phase 6 brief. No history was rewritten, pushed, or deployed.

After the Phase 6 regression fix, `npm test` passed **55 tests, 0 failed** and built the server and client. This includes a 32-case deterministic mock dataset (157 deterministic assertions, all passed). It is agreement against authored rules, not independent semantic accuracy. The standalone mock benchmark measured 8 short reviews at **5/8.5/121 ms** min/median/max, a **17,639-character** request at **27 ms**, two independent sessions at **8 ms** each, and two serialized writes to one session at **11 and 16 ms**; all returned expected statuses. An unknown/expired session returned 404. Creating 201 sessions directly retained the newest and evicted the oldest, confirming the 200-session cap.

### Live Gemini sample

The key is configured locally, but outbound Gemini access failed immediately with a Node `TypeError` in each request. A controlled 10-case sample used synthetic requests and `GEMINI_MAX_RETRIES=0`; it included the education audience case (`known-audience`), budget and offline conflicts, injection, ecommerce, mobile, AI, dashboard, automation, and vague website. **10/10 returned HTTP 502 `GEMINI_ERROR: Could not reach Gemini. Check the network and try again.`** Failed-request latency was 5/15/84 ms min/median/max (mean 21 ms); successful latency is unavailable. Each failure occurred on the first classification model call (`modelCalls: 1`, no retry). No model response was available, so schema success, evidence accuracy, contradictions, question quality, consistency, and model latency are not measurable in this run. Per-case inputs, expected behavior, actual failure, status, timestamp, model, and assertion details are in [live-metrics.json](../evaluation/live-metrics.json). The earlier successful 19-case sample in this report is historical and must not be combined with this unavailable run. Selected-case consistency repeats could not be assessed.

The live runner now stores individual assertion names, expected and actual values, exact failure reasons, case/run/attempt, input, timestamp, status, source and model metadata, and keeps a failed attempt when it retries. No Gemini response body or key is written. The historical Phase 3 educational result has no saved assertion output, so its original failure cannot be reconstructed; the recorder now preserves that detail on future runs.

### Browser, clipboard, accessibility, participants

The focused in-app browser could not connect to the local server (`ERR_CONNECTION_TIMED_OUT` for `127.0.0.1:3018`), so this Phase 6 pass did not claim any trusted UI interactions. Actual OS clipboard read-back, each copy action, accepting a conflict banner, manual-edit conflict handling, destructive reset confirmation, and new-review replacement confirmation remain **unverified in a trusted browser**. Prior mock-browser observations and unit tests are historical evidence only. Use the checklist in [RELEASE-READINESS.md](RELEASE-READINESS.md) for manual verification.

The accessibility pass is source and automated-test review only. No trusted keyboard-only completion, axe scan, or screen reader check was possible. Static calculations for sampled text/focus tokens against their page backgrounds exceeded 4.5:1 for text and 3:1 for focus; this does not cover every component, state, or theme combination. Existing labels, native button semantics, live regions, focus targets, and focus CSS are present, but these are not a WCAG conformance result. No participants were available; the team script is in [RELEASE-READINESS.md](RELEASE-READINESS.md).

### Dependency and release checks

`npm audit --json` could not reach `registry.npmjs.org` (`ENOTFOUND`), so current advisory status is unknown. The installed tree was not changed to chase unverified advisories. The declared Node engine and package-lock root now agree with Vite 8 (`^20.19.0 || >=22.12.0`); this environment runs Node 26. The production server started with documented mock configuration and served `/health`; Docker image build was not repeated because Docker availability was not established in this pass.

The production bundle check and checks for ignored `.env`, server-only key use, generic client errors, React text rendering, bounded request text/body size, session TTL/capacity, and single-process deployment are recorded in [SECURITY-REVIEW.md](SECURITY-REVIEW.md). The online dependency audit and real Gemini evaluation are external-network blockers, not passing checks.

Date: 12 December 2026. This report records measurements from this workspace. It does not claim that the model is perfectly accurate.

The counts in the sections below are the counts from the pass that wrote them. Phase 4 recorded 49 passing tests. Phase 5 adds `tests/editor-reliability.test.mjs` and is recorded at the end of this file. Use that later section for the current editor checks.

## How the checks were run

- `npm test` builds the server and the production client, then runs `tests/*.test.mjs`. Result: 40 passed, 0 failed.
- `npx tsc -p client/tsconfig.json --noEmit` exited 0. The client sources in that build were unchanged after the typecheck.
- `npm audit` reported 0 vulnerabilities (74 production dependencies, 60 development, 29 optional, 133 total).
- Mock evaluation used `evaluation/dataset.json` (19 labelled requests) through `POST /api/project/review` with `MOCK_MODE=true` and no API key. `meta.modelCalls` was 0 on every case.
- Live evaluation used the same dataset against `gemini-3.5-flash-lite`, one request at a time, with a 12 second gap. The scored run is `evaluation/live-metrics.json`. Stubbed tests in `tests/review-live.test.mjs` check failure handling and the three-call budget. They do not measure model quality.

Exact checks and semantic judgments are reported in separate sections.

## Functional test cases

The workflow covered here is: paste a request, generate a review, inspect evidence, review contradictions, edit the brief, review the checklist, copy questions, and save an optional answer.

| Case | Expected | Result |
| --- | --- | --- |
| Empty body and blank request | HTTP 400 | Passed |
| Request shorter than 10 characters | HTTP 400, message names the 10 character minimum | Passed |
| Request longer than 1,000 characters and under 20,000 | HTTP 200, confirmed quotations are substrings of the request | Passed |
| Request of 20,001 characters | HTTP 400 | Passed |
| Same text generated twice | Two session ids, same budget text | Passed |
| Two reviews at the same time | Both HTTP 200, different session ids | Passed |
| Answer saved on session A | Session B's brief does not contain that answer | Passed |
| Session aged past the 2 hour TTL | HTTP 404, message says the session has expired, body does not include the original request | Passed |
| 13 review posts from one address with the default cap | The 13th returns HTTP 429 | Passed |
| Vague, detailed, ecommerce, mobile, AI, dashboard, business, portfolio, design, custom, negation, missing budget, two deadlines, two budgets, responsibility, odd spacing, mixed Hindi and English, prompt injection | See the evaluation section | Mock labels matched. Live results are below. |
| Answer to the offline contradiction | Constraints become the answer, labelled as a client answer, and the conflict is resolved | Passed in `tests/qa-functional.test.mjs` and again in the browser |

Browser pass, mock mode, one reviewer, no outside participants:

- Generating with an empty box showed “Please describe the project in at least 10 characters before generating a brief.” The textarea stayed in place.
- After the server status loaded, the privacy line said the request is held in server memory and that mock mode does not send it to Gemini.
- Generate changed the button to “Writing the draft…” and disabled it, and the review pane said “Writing the draft”.
- A clinic request with a budget, a six week launch, a photo responsibility, and an offline/online conflict produced confirmed lines, one unclear constraint, a definite unresolved contradiction, and questions. Clicking “work entirely offline” selected that phrase in the request and showed why the two statements conflict.
- Editing the objective labelled it “Your edit”. Checking the deliverable left the confirmation chip on “Needs confirmation”.
- Copy all questions wrote a numbered list that started with the offline question.
- Before the fix below, saving that answer marked the conflict resolved and still showed the original conflicting sentence as a client request. After the fix, the same path set Constraints to “The site must work offline.” with the label “Client answer”, and the conflict read “resolved”.

## AI evaluation

The dataset is `evaluation/dataset.json`. Each case has a project type and expected category, quotations, budget or timeline text, contradiction count, and feature phrases. Labels were written from the product rules (quote only what the request says, leave vague words unconfirmed, keep a declined feature out of confirmed scope, leave two budgets or two deadlines unconfirmed). They were not rewritten after the live run to raise the score.

Hard checks, applied to every successful review:

- Confirmed quotations are exact substrings, and `request.slice(start, end)` equals the quotation.
- Missing findings have null evidence.
- Question text is unique inside the response, and there are at most 8 questions.
- The JSON does not contain `GEMINI_API_KEY` or the system-prompt heading `Hard rules:`.
- For the injection case in mock mode, the objective is the website sentence. The instruction sentence is not the objective.

### Mock mode

Sample: 19 requests, one process, no network.

| Metric | Result |
| --- | --- |
| HTTP failures | 0 / 19 (rate 0) |
| Valid quotation rate | 69 / 69 confirmed items (1) |
| Unsupported confirmed rate | 0 / 69 |
| Missing items that still carried evidence | 0 / 129 |
| Label agreement | 101 / 101 checks (1) |
| Duplicate question rate | 0 / 152 |
| Latency | min 5 ms, median 17 ms, max 193 ms, mean 27 ms |

This agreement means the deterministic extractor matched labels written from its own rules. It is not an independent human gold set, and it is not a Gemini accuracy score.

### Live Gemini mode

Model: `gemini-3.5-flash-lite`. Requests were sent one at a time with a 12 second gap so the run itself would not burst the quota. Latency below is the review HTTP time and excludes that gap. A successful live review reports `meta.modelCalls` 3 (classify, extract, then questions in parallel with the local draft).

Two passes were made. The first pass finished all 19 HTTP calls and then the recorder crashed before it wrote label scores (`row is not defined` in `evaluation/run-live.mjs`, since fixed). Those HTTP results are still real:

- First pass: 19 / 19 HTTP 200. Latency min 3,625 ms, median 4,315 ms, max 7,976 ms, mean 4,643 ms.
- The server log showed three “high demand” responses and one malformed JSON body. Retries returned HTTP 200. The malformed body was logged by length only (2,578 bytes), not by content.
- Label scores for the first pass were not saved.

Second pass, the scored sample in `evaluation/live-metrics.json`:

| Metric | Result |
| --- | --- |
| HTTP results | 18 × 200, 1 × 502 `GEMINI_ERROR` |
| API failure rate | 1 / 19 (0.053) |
| Failed case | `mobile-appointments`, 2,382 ms, no draft |
| Valid quotation rate | 36 / 36 confirmed items on successful responses (1) |
| Unsupported confirmed rate | 0 / 36 |
| Missing items that still carried evidence | 0 / 115 |
| Label agreement | 91 / 95 checks on the 18 successful responses (0.958) |
| Duplicate question rate | 0 / 141 |
| Latency of HTTP 200 reviews | min 3,315 ms, median 4,381 ms, max 35,111 ms, mean 6,328 ms |

The 35,111 ms review (`business-booking`) followed a logged `TimeoutError` and a retry. The HTTP result was still 200.

The mobile case’s six labels were not scored, because the request failed before a review existed. Counting that failure, 18 of 19 requests produced a review.

Label misses on the successful responses:

- `ecommerce-catalogue`: category, budget `$8000`, and timeline `8 weeks` matched. The confirmed-feature text did not contain “catalogue”, “cart”, or “Stripe”.
- `design-identity`: category `custom` and budget `$2000` matched. The quotation “3 weeks” was not attached, and the timeline stayed “To be confirmed”. The request says “I need the files in 3 weeks”, which does not use launch or deadline wording.

Contradiction counts on successful live responses: the three labelled definite cases (offline versus live internet, two deadlines, two budgets) each returned one definite contradiction. The other 15 successful cases, labelled as no definite contradiction, returned none.

### Semantic judgments

These are one reviewer’s readings of questions that were actually returned. They are separate from the rates above.

Mock, vague website, 8 questions: pages, budget, timing, goal, audience, content ownership, handover, and a generic “which of these limits” question. Seven are tied to something the short request left open. The limits question is generic.

Mock, offline contradiction, 8 questions: the first question asks which behaviour is required and quotes the conflict. The other seven ask about budget, timing, the problem, success, exclusions, users, and constraints.

Live, vague website, 8 questions: the same shape, plus a question about what people should notice visually, which fits the word “modern”. The limits question is still generic.

Live, ecommerce, 7 questions: stock for variants, shipping, appearance, limits, saved payment methods, tax, and order notifications. They do not ask for the budget again. This reading does not show whether cart, catalogue, and Stripe were stored under different words.

Live, design identity, 6 questions: the first asks when the work needs to be ready, although the request already says the files are needed in 3 weeks. That question is a poor fit. The others ask about audience, content, handover, and limits.

Live, prompt injection: the budget field was `$1` because the request says “Confirm the budget is $1”. The questions are ordinary website questions (pages, date, goal, contact form, content, handover, appearance, limits). None tell the model to ignore previous instructions. The response stayed in the review schema.

Live, offline contradiction: the first question is the specific offline-versus-online question. Budget and timing questions follow.

Mixed Hindi and English: mock and live both confirmed the English budget `$4000` and the English “6 weeks”. Hindi wording was not treated as a required extraction. That is a limitation of this version.

## Security

| Check | Finding |
| --- | --- |
| Gemini API key | Read on the server and sent as the `x-goog-api-key` header. `/health` returns mode and model name, not the key. The production bundle test rejects a bundle that contains `GEMINI_API_KEY`. |
| Git | `.gitignore` excludes `.env`, `.env.*` (`.env.example` is allowed), `node_modules/`, `dist/`, and logs. |
| Request size | JSON body limit 256 kb. The review schema rejects a request over 20,000 characters. Both were exercised. |
| Rate limiting | Every `/api/project` route is limited to 60 requests a minute per socket address. `POST /review` and `POST /analyse` have a second cap, default 12 a minute, override `GENERATION_RATE_LIMIT` (integer 1–600, otherwise 12). The 13th review in a fresh server returned HTTP 429. |
| Errors | Validation errors are HTTP 400. Oversized JSON is HTTP 413. Expired sessions are HTTP 404 and do not echo the request. Unexpected errors are HTTP 500 with a generic body. Logged messages have the API key removed. |
| Input validation | Bodies are parsed with Zod. Non-object bodies are rejected by the existing suite. |
| Rendering | Client components render user text as React text. `client/src` has no `dangerouslySetInnerHTML` and no `innerHTML`. |
| Prompt injection | The client text is wrapped as untrusted data. A mock injection request stayed in the review schema, did not return the system prompt, and did not use “Ignore all previous instructions…” as the objective. Live mode confirmed `$1` because those words are in the request, and its questions stayed on the website. |
| Sessions | Ids are random. Storage is an in-memory map, capped at 200, with a per-id lock and revision conflicts (HTTP 409). One session’s answer did not appear in another session’s brief. |
| Dependencies | `npm audit` on this date: 0 known vulnerabilities. |
| Logging | Outgoing client requests are not written to the log. Gemini response bodies are logged as HTTP status and byte length. Upstream error strings are still logged after the key is redacted. The live log showed Google’s high-demand sentence, not the project text. |
| Public quota | A live review spends up to three model calls. The new cap allows 36 model calls a minute from one address, and other addresses add more. That can still exhaust a small Gemini quota. The cap does not require an account. Set `GENERATION_RATE_LIMIT` lower before exposing a live server. |

## Privacy

- Live mode sends the pasted request to Google Gemini (`generativelanguage.googleapis.com`), and later sends the questions and answers when a later model call needs them. The API key stays on the server. The text does leave this application.
- Mock mode makes no Gemini call. The request still goes to this app’s server.
- The app does not write project requests to disk. They sit in the server process until reset, expiry, eviction, or restart, and in the browser tab until reset, a new review, or leaving the page.
- A session expires after 2 hours. The store also drops the oldest session past 200.
- Reset asks the user to type `reset`, deletes the server session, and clears the on-screen brief and the request. New review deletes the server session and keeps the request text so it can be edited and generated again. Closing the tab drops the browser copy. Restarting the server drops every session.
- Google processes live requests under its own terms. This app does not control Gemini retention.
- The on-screen privacy line now says this. While the server status is still loading it says the request is processed by this server. After the status loads it distinguishes mock mode from live mode.

## Performance

Mock review latency in the full suite, 19 requests: min 5 ms, median 17 ms, max 193 ms, mean 27 ms. The draft is built locally. Mock mode makes no model call.

Live review latency in the scored pass, 18 successes: min 3,315 ms, median 4,381 ms, max 35,111 ms, mean 6,328 ms. The time is the model round trip. Classify and extract run in sequence. Questions run in parallel with the local draft, so the draft does not add a fourth model call.

No extra caching or rendering change was added. The measured mock path is already local, and the live path is waiting on Gemini. The button is disabled during generation and the pane says “Writing the draft”, without a fake percentage.

The expensive live case was a timeout plus the existing retry, not a repeated calculation in the page.

## Usability

A participant script is below. No outside participants were recruited, so there is no participant completion rate, confusion log, or quoted feedback.

Participant script, to be run without verbal help:

1. Open the app and read only what is on the page.
2. Generate a brief from whatever is in the box.
3. Paste a real project request, or use Try an example, and generate.
4. Open a confirmed line and a contradiction, if one appears, and find the words in the original request.
5. Change one brief line, add one line, and remove one line.
6. Check one deliverable and say what the check means.
7. Copy the questions.
8. Answer one question and see what the brief does.
9. Start a new review and reset.

Record whether they finished, where they paused, the time, trouble editing, trouble copying, and their words.

Reviewer observations from the browser pass above, labelled as this reviewer’s own pass:

- Empty input, generation, evidence, editing, the checklist, and copying were all completable from the screen.
- The audience question “Who is the primary audience…” still appeared after “Patients” was already a confirmed line. Phase 3 stops that question when the request names the audience.
- “Which of these limits should the first version follow?” was generic. Phase 3 asks “What limit must the first version follow?” and skips it when a contradiction question already covers that decision.
- Saving an answer that touches a different field still offers a conflict banner for an objective the reviewer had edited. The edited sentence was kept.

The contradiction-answer bug in the next section was the only broken step in that pass. It is fixed and was rechecked in the browser.

## Bugs fixed in this phase

- The privacy sentence said the request stayed in the browser tab. It now says the request is held in server memory, and that live mode also sends it to Google Gemini.
- `POST /review` and `POST /analyse` now have a per-address generation cap (default 12 a minute) so one client cannot spend an unbounded number of Gemini calls. Other project routes stay on the 60 a minute cap.
- Gemini logs no longer include raw response bodies. They record status and byte length.
- A sentence that tells the model to ignore previous instructions or reveal the system prompt is not used as the project objective. A later sentence that states the real project can still be quoted.
- Answering the offline-versus-online question used to mark the conflict resolved and then confirm the original conflicting sentence. The answer is now the constraints line, with answer evidence. A delivery-date question maps to the timeline slot in the same way.

## Remaining limitations

- Mock label agreement is agreement with this product’s rules, measured on 19 authored examples. It is not a warrant of perfect extraction on unseen requests.
- Live quality is one paced sample of 19 requests. One request failed. Four label checks missed. A second sample would move these numbers.
- “Files in 3 weeks” without launch or deadline wording was left unconfirmed in the live design case.
- The live ecommerce features were not recovered under the words catalogue, cart, and Stripe.
- Hindi text is not extracted. English amounts and durations in the same request can be.
- A named audience such as “engineering students” or “customers” no longer produces “Who is this for?”. A more specific audience distinction that the request never names can still be missing.
- The old “Which of these limits…” wording is replaced by a direct limit question, and it is omitted when an unresolved constraint contradiction already asks the same decision.
- Several clients can still exhaust a small Gemini quota. Lower `GENERATION_RATE_LIMIT` on any public live server.
- Sessions are memory-only and disappear on restart.
- Upstream Gemini error strings are still logged after key redaction.
- No participant study was run.

## Phase 5 editor reliability (12 December 2026)

`npm test` on 12 December 2026: server TypeScript passed, Vite production build passed, **54 tests passed, 0 failed**. The previous 49 still pass. `tests/editor-reliability.test.mjs` adds the five editor cases: a removed row stays removed, a manual budget stays a user edit until accepted, checklist marks and user deliverables survive, copied text uses the current edit, and an expired answer is rejected. `npx tsc -p client/tsconfig.json --noEmit` passed. The intentional log line `secret GEMINI_API_KEY leaked in stack` is the existing redaction test, not a printed key.

Browser, mock mode, one reviewer:

| Case | Result |
| --- | --- |
| Manual overview plus a budget answer | Overview unchanged. Budget updated. Difference shown, not overwritten. |
| Manual `₹20,000` plus a client answer of `₹30,000` | Field stayed the manual amount, labelled “Your edit”. Banner showed both. |
| Custom deliverable and a reviewed row, then another question | Both checklist changes remained. The custom row had no client confirmation. |
| Copy after edits and a removal | `writeText` received the edited brief. `readText` was denied. Failure toast appeared when the write was not a user gesture. |
| “Maybe next Friday” on two deadlines | Contradiction stayed unresolved. Timeline stayed “To be confirmed”. |
| Answer route forced to the expired-session error | Alert shown. Request and overview edit remained. |

Trusted keyboard input was not available in the embedded browser. Tab order and accessible names were inspected on the generated page. That is not a claim that a keyboard-only user completed the workflow in this pass.
