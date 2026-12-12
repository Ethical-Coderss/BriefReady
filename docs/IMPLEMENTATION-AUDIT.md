# BriefReady implementation audit

## Phase 6 final pass (12 December 2026)

The active checkout began at `429e08cb43f11c5853e011691d10d4f65f7db3b8`, whose subject is the Phase 5 local checkpoint. The published checkpoint from the brief remains the earlier `9c6d2ec36cc1b927c848fe5a10e39ff52037d781`. No rewrite or push occurred.

The current suite passed 55 tests and the production build. The dataset now contains 32 cases; deterministic mock agreement is 157/157 authored assertions. A ten-case live run, including the education-site case, returned HTTP 502 for all cases before model output because the environment could not reach Gemini. The new recorder stores per-assertion outcomes and exact reasons for future reachable runs. The old Phase 3 education result cannot be reconstructed from its saved artifact; this limitation is explicit in the QA report.

Security review found and fixed retention of settled per-session lock promises and bounded the rate-limit bucket map. The rate limit remains per-process and per-IP, so it does not stop distributed quota abuse. The package-lock engine now matches the Vite 8 compatible Node declaration. The current npm advisory audit was blocked by `ENOTFOUND registry.npmjs.org`; the earlier zero-advisory report is historical only.

Trusted browser verification, clipboard read-back, a complete keyboard-only journey, axe/screen reader, and participant study were unavailable. The local demo browser timed out connecting to the local server. See [RELEASE-READINESS.md](RELEASE-READINESS.md) for the capability matrix and team checklists, and [SECURITY-REVIEW.md](SECURITY-REVIEW.md) for deployment and privacy findings.

Phase 0 recorded the baseline. Phase 1 changed the backend. Phase 2 added evidence validation, contradiction detection, and priority questions. Phase 3 adds `POST /api/project/review`, which returns a draft brief in one call. Later phases replaced the six-screen shell with the two-panel workspace. Where an older section disagrees with a later phase, the later phase is the current behavior. The API contract is [API.md](API.md). The three Round 1 improvements are explained in [THREE-IMPROVEMENTS.md](THREE-IMPROVEMENTS.md). Editor merge, provenance, clipboard, and keyboard notes are in [EDITOR-RELIABILITY.md](EDITOR-RELIABILITY.md).

## Phase 5 (12 December 2026)

Starting commit: `9c6d2ec36cc1b927c848fe5a10e39ff52037d781`, already on `origin/main`. The requested Phase 4 checkpoint subject was not used, because that work was already committed and pushed as `feat: keep the request and evidence beside the editable brief`. This pass did not add a rich-text editor, storage, or a new review endpoint.

The defect that was fixed: a later answer put removed feature, scope, and checklist rows back. Removals are now stored on the document and skipped by the merge. An edited field that disagrees with the new client value stays, with an inline choice to keep it or take the latest review. Copy text labels user text as “Your edit” and leaves `To be confirmed` unmarked as a client fact. Open-question copy drops answered questions and keeps priority order.

`npm test` on 12 December 2026: server TypeScript passed, Vite production build passed, **54 tests passed, 0 failed**. The previous 49 still pass. `npx tsc -p client/tsconfig.json --noEmit` passed.

Browser checks are in [EDITOR-RELIABILITY.md](EDITOR-RELIABILITY.md). They were run in mock mode. The clipboard API received the edited brief, the checklist, and the open questions. `readText` was denied in that browser, and a non-gesture copy showed the blocked-clipboard toast. A tentative “Maybe next Friday” left the two-deadline contradiction unresolved. A forced expired answer left the request and the overview edit on screen.

Keyboard order was enumerated from the live page. Trusted Tab and typing could not be injected (`isTrusted: false`). Copy, Remove, Save answer, and suggestion buttons now include their target in the accessible name. After Generate, focus moves to the finding summary.

## Phase 4 (12 December 2026)

Phase 3 checkpoint: `8721593f85b5b9353e0e83d5d217f91e59f15bf5`. This pass did not change the review API, the evidence rules, or the question selector. The workspace now keeps the request, findings, ambiguities, contradictions, and questions on the left, and the editable brief on the right. A user-typed title is labelled as the user’s own label. The stored title stays `To be confirmed` until that edit. `highlightSource` refuses an offset that does not match the quotation and does not paint an answer quotation onto the request.

`npm test` after the UI pass: server TypeScript passed, Vite production build passed, **49 tests passed, 0 failed**. The previous 48 still pass. `tests/ux.test.mjs` adds the highlight cases. `npx tsc -p client/tsconfig.json --noEmit` passed. The UX notes and screenshots are in [UX-REVIEW.md](UX-REVIEW.md).

## Phase 3 (12 December 2026)

Phase 2 checkpoint: `e7960a06de2617373a5b8d7fde77a93dc26887df`, committed locally and not pushed. `POST /api/project/review` was already the unified pipeline. This pass did not add a second endpoint.

| Change | Result |
|---|---|
| Question list padded toward 8 from the knowledge library | Stopped. The list is at most 8 and can be shorter or empty. |
| Named audience still produced an audience question | A request that names students, customers, patients, or a similar group no longer asks who the work is for. |
| “Which of these limits…” | Replaced with a direct limit question, and omitted when a constraint contradiction already asks it. |
| Answer response | Returns the refreshed open question list with the updated brief, checklist, evidence, ambiguities, and contradictions. |
| Draft title | `draft.title` is `To be confirmed`. No name is invented. |

`npm test` after this pass: server TypeScript passed, Vite production build passed, **48 tests passed, 0 failed**. `npx tsc -p client/tsconfig.json --noEmit` passed. Mock evaluation on the same 19 cases: question total 117 (was 152 when the list was padded), duplicate rate 0, label agreement 1, median latency 24 ms. Gemini call count is unchanged: 3 per live review. The draft is still local.

Live check, `gemini-3.5-flash-lite`: the two-budget request returned HTTP 200 in 3377 ms with the budget left `To be confirmed`. The educational-site request returned HTTP 200 in 4366 ms and the checker failed without a saved reason. A second call of that request, 6580 ms, confirmed the audience and the ₹40,000 budget in both the finding and the draft, and did not ask who the site is for.

## Phase 2 completion pass (12 December 2026)

Starting commit: `0a980364ad63d40a18e931766f5928af0a1d87a6`. This pass did not replace the workspace, the editor, or the Phase 1 extraction rules. It closed the remaining gaps in the three promised improvements.

| Gap | Status |
|---|---|
| Ambiguity records were only `{ id, label, quotation, reason }` and were not shown | Completed. Each record now has `category`, `question`, and `evidence`. The workspace has an Ambiguous wording section. |
| A budget range or an explicit revision became two conflicting amounts | Completed. A range is one confirmed budget. A clear revision confirms the later amount. “A or B” is not confirmed and is not a definite conflict. |
| Calendar launch dates were not a structured deadline contradiction | Completed. Two launch dates are a definite conflict. A beta, phase, preview, milestone, or soft launch is excluded from that pair. |
| “Browse offline and sync later” could have been treated like “entirely offline” versus “every action requires a live connection” | Checked. It is not flagged. Covered by `tests/phase2-gaps.test.mjs`. |
| Any answer whose question text matched marked the contradiction resolved | Completed. A tentative answer (`not sure`, `maybe`, `I don't know`) leaves it unresolved. |
| The older question view grouped by category and could place Important above Critical | Completed. That view now renders one priority-sorted list. The workspace already sorted globally. |
| A defined vague word such as “modern, by which we mean…” was still an ambiguity | Completed. A definition in the same sentence is not flagged. |

### This pass, test and live results

`npm test` on 12 December 2026: server `tsc` passed, Vite production build passed, **47 tests passed, 0 failed**. The previous 40 tests still pass. `tests/phase2-gaps.test.mjs` adds 7. `npx tsc -p client/tsconfig.json --noEmit` passed.

Live check, model `gemini-3.5-flash-lite`, four reviews, each `meta.modelCalls` 3 and `meta.source` `model`:

| Case | HTTP | Result |
|---|---|---|
| “Build a modern website quickly.” | 200 | Ambiguities for `modern` and `quickly`, offsets match |
| Budget between ₹20,000 and ₹30,000 | 200 | Confirmed range, no budget contradiction |
| Entirely offline versus every action requiring a live connection | 200 | Definite contradiction, both quotations |
| Browse offline and sync when internet returns | 200 | No Constraints contradiction |

The API key was not printed. This is four controlled requests, not a claim of perfect live accuracy. The earlier 19-case sample remains in [QA-REPORT.md](QA-REPORT.md).

### Still open

| Item | Why it remains |
|---|---|
| Question list still pads toward 8 from the knowledge library when gaps exist | Existing tests require that length. The live prompt now says at most 8 and not to pad, but the mock path still fills. |
| “Which of these limits…” and an audience question after a named person | Pattern coverage, recorded in the QA report. |
| Only the coded contradiction pairs are detected | A new kind of conflict is not inferred. |
| Docker image and a public URL | Unchanged from Phase 7. Not part of this pass. |
| Contribution sheet | Still unsigned. |

| | |
|---|---|
| Repository | https://github.com/Ethical-Coderss/BriefReady |
| Branch | `main` (tracking `origin/main`) |
| Commit | `9dbba488c289f39966c4420e71fb2b4829bd7c62` |
| Commit subject | Keep the latest client answer and confirm only requirements the evidence supports. |
| Working tree at audit start | Clean |
| Audited on | 12 December 2026 |
| Runtime used for build and tests | Node.js v26.5.0, npm 11.17.0, Windows |

Priority used below:

- **P0** — blocks the official product objective for a first-time user or judge, or the default mock demo records a false fact as confirmed.
- **P1** — real completeness or correctness gap that does not by itself make a single-user demo unusable.
- **P2** — debt, scale, or a mismatch the current single-process demo can live with.

## Phase 1 status

Completed on 12 December 2026. Stack unchanged: Node.js, Express, TypeScript, Zod, and Gemini `gemini-3.5-flash-lite`. No framework migration. No frontend redesign. Reset now calls `POST /api/project/reset` so the existing Reset action deletes the server session; the screens are unchanged.

### Backend P0 defects

| Audit finding | Status |
|---|---|
| Substring classification (`ai` inside “email”, `ml` inside “HTML”, `site` inside “website”) | Resolved. `scoreKnowledge` uses whole-word matches. |
| Any duration stored as a confirmed launch date (“in business for 10 years”) | Resolved. A timeline is confirmed only for a delivery commitment, including a calendar date. |
| Conflicting budgets or delivery dates collapsed to the first figure and marked confirmed | Resolved. The field stays `unclear`, both statements are quoted, and `requirements.conflicts` / `brief.conflicts` list them. |

### Other Phase 1 backend work

| Item | Status |
|---|---|
| One current answer per question; a repeat save replaces it, including an identical resubmit | Resolved. Covered by regression tests. |
| Invalid question ids | Already rejected with `400`. Regression covers it. |
| Requirements, follow-ups, and briefs use the latest answer | Already true, and re-checked. A hedged answer is now `unclear` with the answer kept as the quote, not a confirmed fact. |
| Concurrent requests silently overwriting newer session data | Resolved. Per-session lock plus a revision check. A stale write returns `409 CONFLICT`. |
| Expired sessions | `404` with: “This session is unknown or has expired. Analyse the project again.” |
| Reset clears the server session | `POST /api/project/reset` deletes it and is safe to call when it is already gone. |
| Negated requirements (“We do not need online payments”) | Not confirmed as a feature to build. Recorded as out of scope when a library keyword was declined. |
| Library typical features treated as requested features | A feature is confirmed only from a specific whole-word match in the client’s text. |
| Ambiguous, incomplete, and responsibility wording | Unclear items keep the client’s sentence. “The budget is not decided” and “We might want a modern minimal design” quote that sentence. “No budget mentioned…” stays missing. Named responsibilities such as “I can provide all content myself” are confirmed as responsibilities. Bare “deliverables” without outputs stays unclear and quoted. |
| API validation | Non-object JSON is `400`. Invalid JSON stays `400`. Bodies over 256 KB stay `413`. Config validation is unchanged. Error bodies stay `{ error: { code, message } }` with no stack and no API key. |
| Gemini | Timeouts, bounded retries, quota without retry, empty and malformed output, and Zod checks were already in place. HTTP 408 is now retried with the other transient failures. User text stays in the user turn under an untrusted-data preface. `meta.source` distinguishes `deterministic`, `model`, and `library-fallback`. |

### Explicitly not done in Phase 1

These remain open. They are frontend or product-surface gaps, not unresolved backend fact bugs.

| Item | Priority | Why it is still open |
|---|---|---|
| One screen with the original request beside the analysis | P0 | Six hash views are unchanged on purpose. |
| Editable brief and deliverables checklist | P0 | Brief responses are still read-only in the UI. The API now includes `conflicts` and `vagueWording` for that later screen. |
| Question list reading order | Resolved in the Phase 2 completion pass | The workspace and `QuestionGroups` both render Critical before Important and Optional. |
| Technology, CMS, and WCAG questions in the website library | P1 | Not part of this phase. `isClientLanguage` was not widened. |
| Analysis copy dropping evidence quotes | P1 | `requirementText` is unchanged. |
| In-memory sessions, no authentication, single process | P1 for a shared deploy | Still the store. Acceptable for one local demo. Reset now deletes the current session; a reload still does not restore it. |
| Rate limit applies to every `/api/project` route | P2 | Behavior unchanged. The README and API contract now say so. |
| Follow-up button copy versus its guard | P2 | Frontend copy, left as-is. |

### Phase 1 test results

Command: `npm test` (`tsc`, knowledge copy, Vite build, `node --test tests/*.test.mjs`).

| Step | Result |
|---|---|
| Server `tsc` | Passed. No TypeScript errors. |
| Vite 8.4.2 production build | Passed in 461 ms |
| `node:test` | **25 passed, 0 failed, 0 skipped.** Runner duration 1608 ms. The previous 18 tests still pass. `tests/regression.test.mjs` adds 7. |
| `tsc -p client/tsconfig.json --noEmit` | Passed. Not part of `npm test`. |

Runtime: Node.js v26.5.0. Gemini was stubbed. The new tests cover substring classification, non-deadline durations, conflicting amounts and dates, negated payments, hedged and incomplete wording, responsibilities, answer replacement, duplicate submits, a locked concurrent pair of answers, stale revision `409`, expired sessions, reset, non-object bodies, oversized bodies, malformed extraction JSON, a retried HTTP 408, and the untrusted-data preface on Gemini requests.

Mock-mode findings below were reproduced by calling the compiled services in `dist/` after `npm test`, with `MOCK_MODE=true`, before Phase 1. Live Gemini was not called. UI findings are from the React source. They were not re-checked in a browser during Phase 0.

## Current architecture

BriefReady is one Node process. Express serves a JSON API and the built React app. The default path never calls Gemini.

```text
Browser (React 19, hash views)
  POST /api/project/analyse | questions | answer | follow-up | brief
        |
Express 4  (256 KB JSON, nosniff, per-socket rate limit, static dist/public)
        |
Services: classify → extract → questions → follow-ups → brief
        |
Mock rules (default)  or  Gemini REST JSON mode
        |
Zod schemas + verifyEvidence
        |
In-memory session Map (UUID, 2-hour idle TTL, 200-session cap)
```

Request-to-brief flow, as implemented:

1. **Request.** `RequestView` keeps the paste in React state (10–20,000 characters). Sample chips fill that box. `ProjectProvider.analyse` rejects shorter text locally.
2. **Analyse.** `POST /api/project/analyse` validates with Zod, runs `classifyProject`, then `extractRequirements` with no answers. A new session is stored. The client does not send an existing `sessionId`, so every analysis creates a new session and abandons the previous one.
3. **Questions.** The client immediately calls `POST /api/project/questions` with `limit: 12`, then switches the hash view to `#questions`. The analysis view is only a stop on the way.
4. **Answers.** Each save calls `POST /api/project/answer`. The server upserts one answer per question id, re-extracts requirements, and clears the stored brief. Unanswered follow-ups are dropped when an answer is replaced.
5. **Follow-ups.** `POST /api/project/follow-up` is a separate user action. Mock mode uses knowledge-library rules, then related library questions, then one generic question about the latest answer. At most four are kept.
6. **Brief.** `POST /api/project/brief` builds confirmed, unclear, and missing lines only from stored requirements. In live mode the model may add acceptance criteria, risks, and suggestions. Those strings are prefixed so they are not presented as client decisions. Fact fields from the model are discarded; `buildFactBrief` wins.

The browser never receives the Gemini key. Notes, greeting, and closing are not sent to the API. They also are not written to `localStorage`. Only theme keys (`br-setup`, `br-mode`, `br-theme`) persist. A reload restores the theme and the hash view name, and drops the request, session id, analysis, answers, and brief.

### Technology stack

Versions are the ones installed in this workspace (`npm ls --depth=0`), which match `package.json` ranges.

| Layer | Package | Installed |
|---|---|---|
| Runtime | Node.js | v26.5.0 during this audit. `engines` allows `>=18`. README says the project was tested on 22. |
| Language | TypeScript | 5.9.3, strict. Root `tsc` compiles `server/**/*.ts` to CommonJS in `dist/`. |
| HTTP | Express | 4.22.3 |
| Validation | Zod | 4.6.7 |
| Config | dotenv | 16.6.1 |
| UI | React / React DOM | 19.3.1 |
| UI types | `@types/react`, `@types/react-dom` | 19.3.3, 19.3.0 |
| Bundler | Vite | 8.4.2, with `@vitejs/plugin-react` 6.3.1 |
| Node types | `@types/node`, `@types/express` | 22.20.7, 4.17.25 |
| AI | Gemini REST, no SDK | Default model string `gemini-3.5-flash-lite`. Base URL `https://generativelanguage.googleapis.com/v1beta`. |
| Tests | `node:test` | `tests/smoke.test.mjs`, `tests/quality.test.mjs` |
| App version | `briefready-ai-engine` | 0.1.0 |

There is no Dockerfile, CI workflow, license file, or persistent database client.

### Layout

| Path | Role |
|---|---|
| `server/server.ts` | App factory, `/health`, static dashboard, JSON 404 for unknown paths |
| `server/routes/project.routes.ts` | Five POST routes and answer upsert |
| `server/services/*.ts` | Classifier, extractor, questions, follow-ups, brief |
| `server/schemas/*.ts` | Project, question, and brief Zod schemas |
| `server/prompts/systemPrompt.ts` | Analyst rules and JSON shapes |
| `server/knowledge/*.json` | Eleven domain libraries |
| `server/ai/gemini.ts` | JSON-mode client, retries, quota mapping |
| `server/utils/sessionStore.ts` | Process-local sessions |
| `client/src/App.tsx` | Six-view shell |
| `client/src/project.tsx` | Workspace state and API sequence |
| `client/src/views.tsx` | Request, analysis, questions, follow-ups, brief, notes |
| `client/vite.config.mjs` | Dev server on 5173, proxy `/api` and `/health` to port 3000 |
| `scripts/copy-knowledge.mjs` | Copies JSON libraries into `dist/knowledge` after `tsc` |
| `tests/` | 18 mock-mode tests and seven sample projects |

### Domain libraries

`website`, `ecommerce`, `mobile-app`, `ai-ml`, `dashboard`, `portfolio`, `business-software`, `landing-page`, `food-delivery`, `education-management`, `custom-project`.

Each library has keywords, typical features, categorised questions with priority and reason, follow-up rules, common gaps, and dependencies. `custom-project` is the fallback and is excluded from keyword scoring.

## Existing features

These work in the current code and should be kept.

| Feature | Where it lives |
|---|---|
| Paste a request, with length checks and seven samples | `client/src/views.tsx`, `client/src/format.ts` |
| Confirmed / unclear / missing labels on extracted fields and in the brief | Schemas, extractor, `AnalysisView`, `BriefView` |
| Verbatim evidence required before a confirmed fact is kept | `verifyEvidence` in `server/services/requirementExtractor.ts` |
| Hedged and negated wording is not confirmed in mock extraction | `isHedged`, `isNegated` in `server/utils/text.ts` |
| Prioritised questions (Critical, Important, Optional) with a reason, capped at 12 | `server/services/questionGenerator.ts` |
| Asked questions are not repeated; similar questions are dropped | `coverage.ts`, `questionIds.ts` |
| Adaptive follow-ups from library rules | `server/services/followUpGenerator.ts` |
| Latest answer replaces the previous one and flows into extraction, follow-ups, and the brief | `recordAnswer`, `latestAnswers` |
| Brief facts come from stored requirements; suggestions, risks, and acceptance criteria are labelled | `server/services/briefGenerator.ts` |
| Zod validation, knowledge fallback, and explicit HTTP errors | Routes, `gemini.ts`, `errorHandler.ts` |
| Deterministic mock mode with no network | `server/config/env.ts` |
| Copy of questions, brief sections, and a client-facing message that hides scores and notes | `client/src/ui.tsx`, `client/src/format.ts` |
| Editable answers, greeting, closing, and private notes | `views.tsx` |
| Light / dark and blue / green / orange accent, stored in the browser | `theme.ts` |
| Per-IP analysis throttle, request-size cap, key redaction in errors | `rateLimit.ts`, `server.ts`, `errorHandler.ts` |

### Reusable pieces for later phases

Do not rewrite these. Extend them.

- **Services:** `classifyProject`, `extractRequirements`, `verifyEvidence`, `generateQuestions`, `generateFollowUps`, `generateBrief`.
- **Contracts:** `requirementExtractionSchema`, `questionSchema`, `briefSchema`, `sessionSchema`.
- **Libraries and prompt:** the eleven JSON files and `systemPrompt`.
- **Gemini client:** `generateJSON`, `parseModelOutput`, retry and quota handling.
- **Text and question helpers:** `sentences`, `isHedged`, `isNegated`, `keywordRegex`, `alreadyProvided`, `isClientLanguage`, `makeQuestionId`, `latestAnswers`.
- **Client shell:** `ProjectProvider`, `callApi`, `CopyButton`, `Modal`, theme tokens, and the requirement row renderer. The six-view navigation is the part to replace, not the copy and status widgets.

## Requirement compliance matrix

Official objective: one pasted request becomes an editable, evidence-based brief, without a guided tour of separate screens.

| Official requirement | Status | What the code does | Gap |
|---|---|---|---|
| Paste a project request | Met | Request view, samples, 10–20,000 character validation | None |
| View the original request alongside the generated analysis | Missing | Six hash views. `analyse()` moves the user to Questions. `AnalysisView` never renders `request`. | **P0** |
| Identify Confirmed, Unclear, and Missing requirements | Met | Both the analysis ledger and the brief have the three statuses | None for labelling |
| Supporting quotations for Confirmed and Unclear findings | Partial | Confirmed rows and brief lines quote evidence. `unclear()` sets `evidence` to null. The extract prompt tells the model to do the same. Unclear rows show a paraphrase in `note`, and only when `value` is empty. | **P0** |
| Identify vague wording | Partial | `isHedged` blocks confirmation (`might`, `maybe`, `tbd`, and similar). The vague phrase is not returned as its own finding, and the quote is dropped. | **P0** |
| Identify conflicting requirements | Missing | No conflict field on the requirement or brief schema. Mock extraction keeps the first budget or duration and drops the rest. `contradicts()` only recognises a later “no budget” / “no deadline” answer, and then it replaces the old fact instead of recording both sides. | **P0** |
| Editable brief | Missing | `BriefView` renders text and copy buttons. There is no input bound to brief fields. | **P0** |
| Deliverables checklist | Partial | One deliverables requirement. The brief shows a string list, or the single line “Deliverables not yet confirmed with the client.” No checkboxes and no editing. | **P0** |
| Short, prioritised list of client questions | Partial | The API sorts by priority, attaches a reason, and returns at most 12. The screen groups by category, so reading order is not priority order. Follow-ups are a second list. The brief’s `remainingQuestions` can restate the unanswered list rather than a shorter set. | **P1** |
| Edit and copy generated content without external help | Partial | Answers, notes, greeting, and closing are editable. Copy works. The generated brief and analysis text cannot be edited. Copying an analysis row or the project summary drops the evidence quote and the status. Copying the full brief keeps quotes that were already baked into the strings. | **P0** for editing the brief. **P1** for analysis copy. |

The multi-screen shell is the main usability failure against the objective. A judge must open Request, then Questions, then optionally Analysis, Follow-ups, Brief, and Notes. The original paragraph is not on the analysis or brief screen.

## Confirmed bugs

Each item below was reproduced in mock mode or is a direct reading of the UI code path. Live model output was not treated as evidence.

### P0 — Mock classification treats substrings as domain keywords

`scoreKnowledge` uses `text.includes(keyword)`, not a word boundary (`server/knowledge/index.ts`, lines 71–81). The `ai-ml` library keywords include `ai` and `ml`.

Reproduced input:

> Build a simple HTML page that collects email addresses for our workshop newsletter.

Result: category `ai-ml`, confidence 0.76, signals `["ai", "ml"]`. `ai` matches inside “email”. `ml` matches inside “HTML”. No AI feature was actually requested. The same helper also counts `site` inside “website”, so a real website match is scored twice and its confidence is inflated. Live classification was not run. Live mode does send these same hints to the model (`projectClassifier.ts`).

This matters because the chosen library selects the questions and the feature catalogue.

### P0 — Any duration is stored as a confirmed launch timeline

`extractTimeline` confirms the first unhedged duration in any sentence (`requirementExtractor.ts`, lines 190–206). `verifyEvidence` then accepts it, because the timeline topic pattern also matches a bare duration (`FIELD_TOPIC.timeline`, lines 22–24).

Reproduced input:

> We have been in business for 10 years and want a brochure website with an about page.

Result: timeline status `confirmed`, value `10 years`, evidence the whole sentence. That is a company age, not a delivery date. The same sentence is also the confirmed objective. The evidence quote is verbatim, so the existing evidence tests pass.

### P0 — Conflicting figures are collapsed to the first match and shown as confirmed

`extractBudget` and `extractTimeline` return on the first hit. There is no second pass and no conflict collection.

Reproduced:

| Input | Stored result | What disappeared |
|---|---|---|
| “Launch in 2 weeks. We also need to launch in 6 months.” | Timeline confirmed as `2 weeks` | `6 months` is not unclear, missing, or flagged |
| “The budget is $5000. The budget is also $20000.” | Budget confirmed as `$5000` | `$20000` is absent from the extraction |
| “Budget is $1000 but our real budget is $9000.” | Budget confirmed as `$1000`, evidence the whole clause, including “$9000” | Brief `confirmedRequirements` lists this as a client fact. `unclearRequirements` is empty. The brief schema has no conflict field (`brief.schema.ts`). |

`contradicts()` (lines 369–373) does not cover this. It only matches a later answer such as “no budget” or “no deadline”, and even then it overwrites the previous value instead of keeping both sides.

### P1 — The question screen breaks priority order

`generateQuestions` returns a priority-sorted array, and the tests assert that order. `groupQuestions` (`client/src/format.ts`, lines 84–93) then buckets by category, and `QuestionGroups` renders one category at a time.

Reproduced with the ecommerce sample and `limit: 12`. On screen, two Important Business questions appear before the Critical question “Do you ship physical goods?”. The flat API list does not have that inversion. The Shipping critical question is the first place the grouped reading order goes backwards.

### P1 — A non-committal answer becomes a confirmed requirement

In mock extraction, `applyAnswers` pushes every non-slot answer as `status: "confirmed"` with the answer text as both value and evidence (`requirementExtractor.ts`, lines 405–412). `isHedged` is not applied on that path.

Reproduced answer: `Maybe, not sure yet` to “What does success look like for this website?”.

Result: a confirmed requirement whose value is `Maybe, not sure yet`. This path runs only inside `mockExtract`. Live extraction asks the model and then `verifyEvidence`; that path was not executed.

### P1 — An unclear note can deny wording the client did use

Reproduced input:

> Build a booking website for clinics. We might want a modern minimal design. The budget is not decided. We might launch in 6 months.

Design, budget, and timeline are `unclear`, and every `evidence` is `null`. The design note is “Design was mentioned, but no specific expectation was stated.” The client did state “modern minimal design”; the sentence was hedged, so the specific words were discarded (`extractDesign`, lines 209–220).

A second reproduced input, “No budget mentioned here at all today.”, is `unclear` with the note “Budget was mentioned, but no amount was stated.” The `no budget` branch (lines 175–177) treats that sentence as a budget mention and does not quote it.

### P1 — Mock questions still ask the client to choose technology

`isClientLanguage` blocks a fixed word list (`native`, `backend`, `framework`, `stack`, and others) in `server/utils/clientLanguage.ts`. It does not block “technology”, “CMS”, or “WCAG”.

Reproduced for “Build a small business website with an about page and a contact form.” The 12 questions include:

- “Do you need a CMS so non-technical staff can edit content?”
- “Must the site meet any accessibility standard such as WCAG 2.1 AA?”
- “Do you need a specific technology, hosting provider or existing domain to work with?” (`server/knowledge/website.json`)

The README and `systemPrompt` say client questions should not ask for a technology choice. The mobile-app library is filtered more carefully, and the tests cover that library, not this website list.

### P1 — Copying an analysis item drops the quotation

`requirementText` returns `label: value` and omits status and evidence (`client/src/format.ts`, lines 55–57). The per-row copy button and the Confirmed / Unclear / Missing section copies use it. `buildProjectSummary` also copies values only (lines 127–132). The on-screen row still shows the quote. `buildFullBrief` does include quotes, because the brief strings already contain them.

### P2 — The rate limit is wider than its description

`rateLimit.ts` says it limits the analysis API. `server.ts` mounts it on the whole `/api/project` router (lines 30–31), so questions, answers, follow-ups, and the brief share the 60-requests-per-minute bucket. The limiter itself behaves as tested. A normal demo is unlikely to hit 60 calls. The README’s “60 analysis requests” description does not match the mount point.

### P2 — Follow-up guard text does not match the guard

`generateFollowUps` in `client/src/project.tsx` tells the user to save an answer first, but it returns early only when `sessionId` is missing. With a session and no answers, the server is called and typically returns an empty list.

## Missing features

These are absent, not accidental misbehavior. They are still required by the official objective.

| Gap | Priority | Notes |
|---|---|---|
| One workspace with the original request beside the analysis | P0 | Six views in `App.tsx` (`input`, `analysis`, `questions`, `followups`, `brief`, `notes`). Only one is mounted. |
| Quotations retained for unclear findings | P0 | Schema allows `evidence`, but unclear and missing constructors null it, and the extract prompt requires null. |
| A visible vague-wording list | P0 | Hedge detection exists only as a reason to withhold `confirmed`. |
| A visible conflict list | P0 | No schema field, no UI section, no brief section. |
| An editable brief | P0 | Read-only `BriefBody`. |
| An editable deliverables checklist | P0 | Bullets, not a checklist, and not editable. |
| A short question list whose reading order is priority order | P1 | Cap and sort exist. Presentation and length do not match “short” and “prioritised” together. The brief can repeat the full unanswered set. |
| Workspace restore after reload | P1 | Session id and draft text live in component state. The server session remains until TTL, and the UI cannot reopen it. |
| Delete or invalidate a session on Reset | P2 | Reset clears the browser and says the server session remains. There is no delete route. This matches the current copy; it is still a product gap before any shared deployment. |

Evidence validation, contradiction detection, and priority-based clarification are **not** fully implemented:

| Capability | Implemented | Not implemented |
|---|---|---|
| Evidence validation | Confirmed facts must carry a quote that occurs in the request or the matching answer. The value must overlap that quote. Wrong-fact and wrong-answer quotes are downgraded. Tests cover that. | The check does not decide whether the quote is about that field. A verbatim “10 years” passes. Unclear findings are not given quotes. |
| Contradiction detection | A later answer that says there is no budget or no deadline can replace a previously confirmed value. | Conflicts inside the original request are dropped. Nothing is shown to the user as a conflict. Both sides are not kept. |
| Priority-based clarification | Questions have Critical / Important / Optional, a reason, a stable id, and a cap. Selection sorts by that rank. Follow-ups are capped at four and sorted. | The UI reorders by category. The brief’s remaining questions are not a shorter re-ranked list. Library gaps are not turned into a few blocking questions. |

## Technical debt

| Item | Priority | Detail |
|---|---|---|
| In-memory sessions | P1 before any shared or multi-instance deploy. Acceptable for one local demo process. | `server/utils/sessionStore.ts`: a module-level `Map`. Lost on restart. Idle TTL is 2 hours (`SESSION_TTL_MS`), refreshed on read. Cap is 200; the oldest `updatedAt` is evicted even if it is inside the TTL. Only this process can see the map. |
| Session id is the only access control | P1 for deployment | Anyone who has the UUID can read and update that session. UUIDs are unguessable in practice; they are not authentication. The README already says not to expose this API as it is. |
| In-memory rate limit | P2 | Per `req.socket.remoteAddress`. It does not survive multiple instances. Behind a reverse proxy, users can share one bucket because `X-Forwarded-For` is ignored on purpose. |
| Shared session object across `await` | P2 | `recordAnswer` mutates `session.answers` and then awaits extraction. Two overlapping requests for the same id share one object. Not load-tested. Do not treat this as a reproduced user-facing failure. |
| Client TypeScript is outside `npm run build` | P2 | Root `tsconfig.json` includes only `server/**/*.ts`. Vite transpiles the client without a typecheck. A separate `tsc -p client/tsconfig.json --noEmit` was run for this audit and passed. |
| No CI, license, or process manager | P2 | No `.github` workflow, no `LICENSE`, no container. `dist/` is gitignored. Fonts load from Google Fonts, so the UI depends on that network for Fraunces and Outfit. |
| Hash routing and JSON 404 | P2 | Unknown document paths return JSON, not `index.html`. Hash routes still load `/`, so the current UI is fine. A later switch to path routing would need a fallback. |
| Mock heuristics versus the product promise | P1 | Keyword includes, first-match budget and timeline, and auto-confirmed answers are the default demo. The passing tests use seven friendly samples and do not include the cases in this audit. |
| Knowledge questions lag the client-language rule | P1 | See the website technology questions above. Filtering at selection time hides some of them and leaves others visible. |

### Deployment limitations

A hackathon demo on one machine can keep the in-memory store. Anything else cannot.

- Restart, crash, or a second Node process drops or splits sessions.
- There is no sticky-session story, because there is nothing to stick to.
- Reset and reload do not end the server session. The id simply leaves the browser.
- Free-tier Gemini quota is surfaced as HTTP 429 `QUOTA_EXCEEDED`. There is no backup model.
- `MOCK_MODE=false` without a key refuses to start. An empty key with mock mode unset turns mock mode on. The shipped `.env.example` sets `MOCK_MODE=true`.
- The app does not terminate TLS.

## Baseline test results

Command: `npm test` (`npm run build`, then `node --test tests/*.test.mjs`).

| Step | Result |
|---|---|
| `tsc` | Passed |
| `scripts/copy-knowledge.mjs` | Passed |
| Vite 8.4.2 production build | Passed in 563 ms. Output: `dist/public/index.html` (1.59 kB), CSS 21.92 kB, JS 252.05 kB |
| `node:test` | **18 passed, 0 failed, 0 skipped.** Runner duration 2103 ms. |
| `tsc -p client/tsconfig.json --noEmit` | Passed. This command is not part of `npm test`. |

The suite forces `MOCK_MODE=true` and stubs Gemini with `fetch`. It covers the seven sample classifications, verbatim evidence on those samples, priority order of the flat question array, follow-ups, brief labelling, answer replacement, HTTP 400/404/429/500/502 mapping, startup validation, and Flash-Lite request shape.

Console errors during the run come from tests that assert error logging (unexpected errors, Gemini timeout, truncated output, malformed JSON). They are expected.

The suite does not cover substring classification, a duration that is not a deadline, two conflicting amounts, hedged answers, unclear quotations, the six-view layout, or clipboard contents. A green baseline does not mean those gaps are closed.

## Recommended implementation sequence

Stop here until this audit is approved. Suggested order after approval:

1. **P0 fact integrity in the mock engine, before any new UI.** Word-boundary classification. Confirm a timeline only when the duration is a delivery commitment. Record every conflicting budget or duration instead of keeping the first. Keep the source quote on unclear and hedged findings. Add tests that fail on the inputs in this document. Leave `verifyEvidence` in place and tighten it; do not replace it with unchecked model text.
2. **P0 single workspace.** One screen: original request, confirmed / unclear / missing with quotes, vague wording, conflicts, the short question list, and the brief. Keep the five POST endpoints and the service layer. Retire the six-step navigation as the primary path. Notes can stay secondary.
3. **P0 editable brief and deliverables checklist.** Edits stay in the browser, can be copied, and are not sent back to the model as if the client had said them. Analysis copy must include status and the quotation.
4. **P1 question list.** Render the priority-sorted array. Do not let category groups place an Important question above a later Critical one. Shrink the default list to the few blocking questions, with the rest available on demand. Stop confirming answers that are only hedges. Align library wording with the client-language rule.
5. **P1 session resume for the demo.** Persist the session id and drafts in `sessionStorage` so a reload does not look like data loss. Keep the server store in memory for the hackathon.
6. **P2 deployment work, only if a public or multi-instance host is actually required.** Shared session store, authentication or an equivalent gate, a shared rate limit, HTTPS, CI, and a license. Do not block the product-objective work on Redis.

Out of scope until the objective above is true in the UI: PDF export, streaming, extra languages, and a new application shell that discards the current services.
