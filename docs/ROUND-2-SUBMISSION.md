# Round 2 — The Build: evidence map

Updated: 12 December 2026. This document maps the current repository to the stated judging criteria. It does not predict or assign a score.

## 1. End-to-end workflow — 30 marks

**Implemented.** A user enters one client request, generates a review and brief, inspects confirmed/unclear/missing findings and evidence, reviews contradictions and ranked questions, edits the brief and checklist, optionally saves client answers, and copies the current output. The request and editable brief are presented in the same workspace. Existing merge behavior preserves unrelated manual edits and dismissed rows when an answer refreshes the review.

**Evidence:** `client/src/App.tsx`, `client/src/workspace.tsx`, `client/src/editor.tsx`, `client/src/project.tsx`, `server/services/reviewOrchestrator.ts`, `server/services/briefDocument.ts`; regression cases in `tests/editor-reliability.test.mjs`, `tests/editing.test.mjs`, and `tests/review.test.mjs`. Historical workflow images are in `docs/screenshots/`; they predate the Phase 6A redesign. No fresh screenshot of the latest UI could be captured because the available browser timed out connecting to the local app.

**Verification:** `npm test` — 55 passed, 0 failed, including server TypeScript compilation, Vite production build, editing/session/error tests, and the 32-case deterministic evaluation.

**Limits:** Trusted browser completion of the full current UI, actual clipboard read-back, and requested viewport captures remain pending. Browser results from older phases are historical, not Phase 6A verification.

## 2. Technical depth and reliability — 25 marks

**Implemented.** Express/TypeScript API validation, bounded in-memory sessions, per-session write ordering, request and generation rate limits, server-only Gemini credentials, schema validation, exact evidence checks, contradiction handling, bounded retries for transient errors, generic client errors, and deterministic mock processing. Model and mock sources are surfaced separately.

**Evidence:** `server/`, `client/src/api.ts`, `tests/`, `docs/API.md`, `docs/SECURITY-REVIEW.md`, `docs/ARCHITECTURE.md`, and `docs/QA-REPORT.md`.

**Verification:** 55/55 automated tests and production build passed. Mock evaluation: 32 cases, 157/157 authored deterministic assertions. These assertions test authored rules and do not establish independent semantic accuracy. Live Gemini recheck: 10/10 HTTP 502 before model output because DNS resolution failed in the execution environment. `npm audit --json` could not resolve the npm registry; current advisory status is unknown. Details are in the QA report.

**Limits:** Process-local sessions require a single instance and disappear on restart. There is no authentication or shared session store. Public live use risks quota exhaustion. No public deployment has been created or verified.

## 3. Progress against proposal — 20 marks

**Implemented in this repository:** a React/Vite client and Node/Express/TypeScript backend, unified review workflow, editable brief, and mock/live Gemini modes. The proposal's stack is not the deployed stack. The actual stack is listed in `README.md` and compared in `docs/ARCHITECTURE.md`.

**Evidence:** `package.json`, `client/`, `server/`, `README.md`, `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION-AUDIT.md`.

**Verification:** production build and all 55 automated tests pass.

**Limits:** No public URL or hosting account has been verified. Team-provided original proposal, hosting ownership, budget, quota owner, and public-access decision are not in this checkout. No claim is made about proposal milestones that are not represented by repository evidence.

## 4. Three promised improvements — 15 marks

### Evidence validation

Confirmed and unclear findings retain source quotations; evidence is checked against request/answer text. Missing items have no quotation. Relevant code: `server/services/evidence.ts`, `server/services/requirementExtractor.ts`, `client/src/workspace.tsx`. Tests: `tests/improvements.test.mjs`, `tests/phase2-gaps.test.mjs`, mock evaluation. Live accuracy remains unmeasured in the failed network run.

### Contradiction detection

Known conflicting budget, deadline, and offline/online pairs can remain unresolved with both quotations and a related question. Relevant code: `server/services/contradictionDetector.ts`, `server/services/reviewOrchestrator.ts`, `client/src/workspace.tsx`. Tests: `tests/improvements.test.mjs`, `tests/qa-functional.test.mjs`, `tests/phase2-gaps.test.mjs`.

### Priority-based clarification

Questions are ordered Critical, Important, then Optional, deduplicated, and capped. Relevant code: `server/services/questionGenerator.ts`, `client/src/workspace.tsx`. Tests: `tests/improvements.test.mjs`, `tests/phase2-gaps.test.mjs`. Current text-level relevance has known pattern-based limits documented in `docs/THREE-IMPROVEMENTS.md`.

**Demonstration evidence:** [DEMO-SCRIPT.md](DEMO-SCRIPT.md) contains reproducible mock-mode inputs and observable checks. Historical screenshots are not labeled as captures of the new design.

## 5. Usability — 10 marks

**Implemented.** Warm editorial dashboard, responsive single-column rules for narrow layouts, labelled controls, textual status indicators, visible focus styles, live status/error regions, editable text fields, provenance labels, and a clarification queue. Existing browser-era screenshots and observations are linked from `docs/UX-REVIEW.md` and `docs/EDITOR-RELIABILITY.md` with their phase provenance.

**Evidence:** `client/src/styles/tokens.css`, `client/src/styles/workspace.css`, `client/src/App.tsx`, `client/src/workspace.tsx`, `docs/DESIGN-IMPLEMENTATION.md`, `docs/UX-REVIEW.md`.

**Verification:** CSS/type/build and the automated suite passed. No Phase 6A after screenshot, responsive overflow measurement, axe scan, trusted keyboard-only walkthrough, screen-reader session, or participant usability study was completed. No WCAG conformance claim is made.

## Release and submission status

- **Safe demonstration mode:** deterministic mock mode, with the UI showing the actual processing source.
- **Live mode:** do not present as verified; the most recent ten requests failed before model output because of DNS/network access.
- **Dependency audit:** latest result unavailable; `npm audit --json` failed before advisories were returned.
- **Deployment:** none. No public URL or deployment timestamp exists.
- **Contribution records:** `docs/CONTRIBUTIONS.md` preserves blank confirmation rows. The six-member/four-role discrepancy cannot be resolved without the original proposal and team confirmation.
- **Disclosures:** see `docs/DISCLOSURES.md` for AI assistance, external service, dependencies, and data-flow notes.
