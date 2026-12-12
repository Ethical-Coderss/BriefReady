# BriefReady UX review

## Phase 6A design implementation (12 December 2026)

The warm editorial dashboard is implemented in the existing React workspace. The visual direction follows the supplied `DESIGN (2).md`; the original Renewright image and exported Stitch screens were not available in the repository. The active request, finding, ambiguity, contradiction, clarification, editor, merge, checklist, clipboard, reset and recovery components remain the live UI.

The dashboard now uses a linen canvas, paper panels, espresso sidebar and clarification queue, burnt orange mark, Outfit headings and Geist-first body font stack. Five review counts are derived from the current review: confirmed, unclear, missing, unresolved contradictions and unanswered questions. Navigation anchors point at current sections. At 1024px and below the source and brief stack; narrow layouts move the navigation above the workspace.

This change could not be inspected in a trusted browser: the local Vite server started, but the available embedded browser timed out connecting to `http://localhost:5173/`. No Phase 6A after screenshot, viewport overflow measurement, clipboard read-back, keyboard-only walkthrough, axe scan, or screen-reader check was obtained. Screenshots in `docs/screenshots/` document earlier phases and are not represented as screenshots of this implementation. See [DESIGN-IMPLEMENTATION.md](DESIGN-IMPLEMENTATION.md) for exact verification limits and the manual recovery checklist.

## Phase 6 verification status (12 December 2026)

The current focused browser could not connect to the local mock server (`ERR_CONNECTION_TIMED_OUT`), so this pass made no new claims about trusted browser behavior. Earlier screenshots and mock-browser scenarios remain historical observations. The capability matrix now marks actual copy/read-back and interactive evidence highlighting as partial pending a trusted browser pass.

Automated source review found native buttons, labelled inputs, status/live regions, programmatic focus targets, and `:focus-visible` styles. It did not establish that every control is named correctly in a screen reader, that focus is visibly distinguishable in the foreground, or that keyboard users can finish the workflow. No axe scan, screen reader pass, contrast measurement, or trusted keyboard-only journey ran. Use the steps in [RELEASE-READINESS.md](RELEASE-READINESS.md) before claiming accessibility verification.

Phase 4, 12 December 2026. The starting commit is `8721593f85b5b9353e0e83d5d217f91e59f15bf5`. These notes describe the local mock UI. No outside participants were recruited, so there is no participant feedback to report.

## Original problems

The empty screen was a large textarea and one example. Generate sat under that box, and the right pane only said the brief would appear later.

After a review, the original request stayed in the tall left box, while the brief, findings, contradictions, and questions were stacked in the right pane. Status chips were forced to the body text colour, so confirmed, unclear, and missing looked the same. The title field showed `To be confirmed` as if that were the project name. A missing finding could be selected without a clear statement that nothing in the request should be highlighted.

## Design decisions

The path stays paste, generate, review, edit, copy. There is no login and no tour.

The left column is the source: the request, three samples, the highlight, findings, ambiguous wording, contradictions, and optional questions. The right column is the brief, including the checklist and copy actions. On a viewport of 1024px or narrower the columns stack, source first.

Status colour is paired with a word: confirmed (green), unclear (amber), missing (grey), contradiction (red). Contradictions stay expanded. Questions stay in Critical, Important, Optional order and do not block the brief.

The heading is “Project brief”. Until someone types a title, the screen says “Working title: Untitled project” and the field still contains `To be confirmed`. After a typed title, the screen says that label is the user’s, not a name the client confirmed. The checklist checkbox is “Scope reviewed” or “Not reviewed yet”, next to “Client confirmed” or “Not confirmed by the client”, and “Work not marked complete”.

## Revised workflow

1. Paste a request, or choose Vague request, Detailed request, or Contradiction.
2. Choose Generate brief. The button disables while the draft is writing.
3. Read the request beside the brief. Select a finding to highlight a verified phrase.
4. Edit fields in place. Copy the brief, a field, the checklist, or the questions.
5. Answer a question only if you want the review updated.

## Browser checks

Mock server, 12 December 2026. Each case was generated in the page.

| Request | What the page showed |
| --- | --- |
| “Build a modern website quickly.” | Brief on the right. “modern” and “quickly” stayed unclear. Selecting “modern” highlighted that word and left the rest of the sentence intact. Selecting the missing audience finding said nothing was highlighted. |
| Fashion ecommerce sample with catalogue, cart, Stripe, accounts, $8000, and 8 weeks | Budget field `around $8000`. Stripe appeared as a feature. No “Who is this for?” question. Audience was recorded as Customers. |
| Entirely offline versus every action requiring a live connection | Expanded contradiction: both quotations, “Definite conflict”, “high severity”, “unresolved”, the explanation, and the clarification question. Constraints in the brief stayed “To be confirmed”. |
| “We do not need online payments.” | The feature line was “Out of scope: do not need online payments”, not a confirmed payments feature. |
| Educational site for engineering students, budget ₹40,000 | Scope included “Target audience: students”. Budget field was `₹40,000`. No “Who is this for?” question. |

A typed title, “Clinic site draft”, changed the working-title line to say it is the user’s label. Checking the handover row changed “Not reviewed yet” to “Scope reviewed” and left “Not confirmed by the client”. Copy brief was clicked; the existing copy path ran and no error banner appeared. The clipboard contents were not read back.

## Responsive results

`documentElement.scrollWidth` was not greater than `clientWidth` at these widths:

| Width | scrollWidth | clientWidth | Layout |
| --- | --- | --- | --- |
| 1440 | 1425 | 1425 | Two columns |
| 1024 | 1009 | 1009 | One column |
| 768 | 768 | 768 | One column |
| 390 | 390 | 390 | One column, body font 16px |

The 390px screenshot is a wide capture frame. The page content occupies the left 390px of that frame. The measurement above is the overflow check.

## Accessibility

The request field has a label. Findings are buttons with `aria-pressed`. Status text is present as well as colour. Progress uses a polite live region, and errors use `role="alert"` with Retry. `:focus-visible` draws a 2px outline. Textareas also draw that outline on focus.

This was not a full keyboard-only pass of every control, and it was not an automated contrast audit. Sampled chip colours: light confirmed text `oklch(0.42 0.09 155)` on a light green chip; dark confirmed text `oklch(0.78 0.11 155)` on a dark chip; missing text uses the muted token on the paper-3 chip in both modes. Body text is `oklch(0.24 0.03 160)` on `oklch(0.964 0.014 98)` in light mode and `oklch(0.95 0.012 110)` on `oklch(0.16 0.018 160)` in dark mode.

## Screenshots

Before:

![Before: empty workspace](screenshots/phase4-before-start.png)

![Before: vague review stacked on the right](screenshots/phase4-before-review.png)

After:

![After: empty workspace](screenshots/phase4-after-start.png)

![After: vague review, request beside the brief](screenshots/phase4-after-vague.png)

![After: “modern” highlighted in the source](screenshots/phase4-after-highlight.png)

![After: contradiction left open](screenshots/phase4-after-contradiction.png)

![After: 390px capture](screenshots/phase4-after-mobile.png)

## Editor limitations

Edits are plain textareas. There is no rich text. The title field keeps the unresolved words until the user replaces them. A later answer refresh still uses the existing merge, which keeps unrelated user edits; that merge was not re-tested in the browser in this pass. The automated editing tests still cover it. Deeper editor state changes were left for a later phase.

## Usability feedback

None. No participants were asked to use the page.

## Phase 5 editor checks (12 December 2026)

The layout from Phase 4 was kept. Details and the scenario table are in [EDITOR-RELIABILITY.md](EDITOR-RELIABILITY.md).

What was exercised in the mock page:

- An edited overview survived a budget answer. A typed `₹20,000` stayed on screen when the client answer said `₹30,000`, with both values shown.
- A custom deliverable and a checked row survived an unrelated timeline answer. The check stayed “Scope reviewed” and “Not confirmed by the client”.
- Copy brief, Copy checklist, and Copy all questions handed the current edited text to `clipboard.writeText`, including `₹` and a line break, and labelled user text as “Your edit”. The browser refused `readText`, and a copy without a user gesture showed “Clipboard blocked. Select the text and copy it manually.”
- “Maybe next Friday” did not close a two-deadline contradiction.
- A failed answer showed the expired-session alert and left the request and the overview edit in place.
- New review asked before clearing an edited brief.

Keyboard: the control order was read from the page after a vague review. Trusted keys did not move focus in the embedded browser, so this was not a hands-on keyboard-only completion. Repeated “Copy”, “Remove”, and “Save answer” names were given the section or question in the accessible name. Focus after Generate is moved to the finding summary, which has a visible outline. No screen reader and no axe scan were run. No participants were asked.
