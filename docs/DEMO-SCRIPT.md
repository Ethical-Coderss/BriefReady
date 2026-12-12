# BriefReady — judge demonstration script

## Setup and claims

Use the local app in `MOCK_MODE=true` with no Gemini key configured. Follow the local install and start steps in `README.md`. Before presenting, confirm the visible processing-source indicator identifies deterministic/mock mode and the server reports `mode: "mock"` at `/health`. Do not describe mock output as live AI output.

The UI's Phase 6A styling has not yet been captured in a trusted browser. Screenshots in `docs/screenshots/` are from earlier phases. Keep the app open for the live demonstration instead of presenting those old images as the current design.

## 1. Problem and workflow

**Say:** “Client requests often omit decisions or contain conflicts. BriefReady keeps what the client said separate from what still needs a decision.”

Paste:

```text
Build a modern website quickly.
```

Choose **Generate brief**. Show the original request alongside the current brief and its five live review counts. Explain that the counts are derived from this review.

## 2. Evidence validation

Show the confirmed website requirement and select its evidence. Confirm that the exact word `website` is highlighted in the request. Show `modern` and `quickly` as unclear wording with quotations, then show a missing decision without a source quotation.

**Say:** “A confirmed fact needs text support. Missing information does not get a fabricated quote.”

The deterministic evaluation has evidence assertions for this behavior. It is a test of authored rules, not an independent semantic-quality score.

## 3. Contradiction detection

Choose **New review** and approve replacement if prompted. Paste:

```text
The application must work entirely offline, but every action requires a live internet connection.
```

Generate the review. Show the two quoted statements, the unresolved contradiction and its question. Show that the brief does not present the conflicting constraint as settled.

**Say:** “The app records both sides and asks which behavior the client intends; it does not silently pick one.”

## 4. Priority-based clarification

Start another review and paste:

```text
Build a website for a tutoring studio with an enquiry page and class schedule. We have not set a budget or deadline. We want a modern look with warm colours.
```

Generate and inspect the visible question labels and order. Point out Critical budget/timeline decisions ahead of Important design clarification, then Optional questions if present. If the actual result differs, show the actual priority labels and do not claim the expected order for that run; the question ordering regression tests cover the ranking rule.

## 5. Editing, answer refresh and checklist

On a generated review, edit an overview or budget field and note its “Your edit” provenance. If an applicable question is available, save a client answer that changes one field. Show the merge result and verify the unrelated manual edit remains. If a merge banner appears, demonstrate **Keep my edits** or **Use the latest review** only when the incoming value is appropriate.

In the deliverables checklist, edit a row and mark scope reviewed. Explain that this mark means reviewed; it does not mean the client confirmed the item or that work is complete.

## 6. Copy and recovery

Use **Copy brief** and, if the demo machine permits, paste into a scratch field to inspect the exact copied text. The latest trusted-browser clipboard read-back was not completed, so distinguish a successful click/toast from verified OS clipboard contents.

If showing Reset or New review protections, demonstrate the confirmation and cancel once before proceeding. Session-expiry recovery can be explained from the test: the request remains visible and can be analysed again. Do not claim a new live-browser recovery run.

## 7. Architecture and evaluation

Briefly show the actual architecture in `docs/ARCHITECTURE.md`: React/Vite client, same-origin Node/Express API, in-memory single-process sessions, deterministic mock mode, and optional server-side Gemini calls in live mode.

Report exactly: 55 automated tests passed; 32 mock evaluation cases produced 157/157 authored deterministic assertion hits. The last ten live Gemini attempts failed before model output with HTTP 502 after DNS/network resolution failures. The latest npm audit request also failed before advisory data arrived. These are blockers to live-quality and dependency-audit claims, not successful quality scores.

## Backup

If Gemini is unavailable, stay in mock mode and repeat the evidence and contradiction requests above. The interface must continue to identify mock processing. Do not switch to public live processing without a quota owner and a network-enabled verification run.

## Close

State the limitations: no public deployment URL, in-memory sessions, no authentication, live model quality currently unmeasured, dependency advisory status unknown, and trusted current-browser/accessibility verification pending. The full evidence map is [ROUND-2-SUBMISSION.md](ROUND-2-SUBMISSION.md).
