# Editor reliability

## Phase 6 verification status (12 December 2026)

The five editor regression cases continue to pass within the 55-test suite, including manual edit preservation, merge conflict state, checklist provenance, and exports built from current edits. This pass could not reach the local browser, so accept/keep conflict-banner actions and real clipboard read-back remain pending trusted UI verification. Historical scenario results are not promoted as new Phase 6 browser results. The exact manual steps are in [RELEASE-READINESS.md](RELEASE-READINESS.md).

Phase 5, 12 December 2026. Starting commit `9c6d2ec36cc1b927c848fe5a10e39ff52037d781` (`feat: keep the request and evidence beside the editable brief`). That commit is already on `origin/main`. The Phase 5 prompt also asked for a local checkpoint with the subject `feat: improve workspace usability, evidence highlighting and editor presentation`. That commit was not created: the Phase 4 tree was already committed and pushed under the subject above, and an empty or amended commit would rewrite published history.

The editor is still plain text fields. No rich-text library was added. Sessions stay in memory. Evidence rules were not loosened.

## State

The review lives in React state inside `ProjectProvider` (`client/src/project.tsx`). Nothing about the request or the brief is written to `localStorage` or to disk.

| Concern | Where it lives |
| --- | --- |
| Original request for the current review | `lockedRequest`. The textarea shows it and is read-only until New review. |
| Draft request before generation | `request`. |
| Original generated brief and later server copies | The last review or answer payload, held only long enough to merge. It is not a second editable document on screen. |
| Current brief | `document`, a `BriefDocument` from `server/services/briefDocument.ts`. |
| Manual edits | Each field has `text`, `edited`, `provenance`, `baselineText`, and `baselineProvenance`. A change that differs from the baseline sets `provenance` to `user` and `edited` to true. Typing the baseline back restores the baseline provenance. |
| User-added list rows | Ids such as `user-features-1`, `baselineProvenance: 'user'`. |
| Client answers | `answers` by question id. The in-progress box is `drafts`. |
| Deliverable review | `checklist[].reviewed`. This is separate from `confirmation`. |
| Client confirmation | `checklist[].confirmation` is `confirmed` only when the row came from client evidence and the user has not rewritten it. |
| Unresolved text | The words `To be confirmed`, provenance `unresolved`. |
| Removed rows | `document.dismissedBriefKeys` and `document.dismissedChecklistIds`. |
| Conflicts | `conflicts`: the manual text and the latest review text, shown in the brief. |
| Session | `sessionId` in memory, plus the server `Map`. `epoch` ignores a response that belongs to an older generation. |

A new source review is created only by Generate brief, Retry, or an explicit New review followed by Generate. Saving an answer calls the existing session and merges.

## Merge

`saveAnswer` calls `absorb(result, 'merge')`. Generate and Retry use `replace`, which drops the previous brief.

For each scalar except the title:

- An untouched field takes the incoming text and keeps its current id.
- An edited field whose text differs is kept, and a conflict is recorded.
- The title is never replaced from the server. A typed title stays a user label.

For lists, rows match on `sourceKey`:

- User-added rows stay.
- An edited row that the new review no longer has is kept and listed as a conflict.
- An untouched row that disappeared is dropped.
- A removed row’s dismissal key (`section:key:…` or `section:text:…`) is skipped if a later review offers that same row again.
- A new source key that was not dismissed is added.

The checklist matches on id. `reviewed` is kept. A user-added row stays, with an empty `evidenceQuote` and `needs-confirmation`. A dismissed checklist id is not added back. A checked row is not treated as client-approved.

Conflicts render in `#merge-note`, not in a modal. Each row has “Use the latest review”. The banner also has “Keep my edits” and “Use all latest text”. Keeping a field leaves its provenance as `user`. Accepting one field copies that field from the latest review and leaves the other edits alone.

## Provenance

| Source | Label | When |
| --- | --- | --- |
| Original request | Client request | The quotation was in the request. |
| Explicit clarification | Client answer | A saved answer supplied the value. |
| User edit | Your edit | The user changed the field, including a typed title or a typed budget. |
| Model suggestion | Suggestion, or Generated summary on the overview | Suggestions are listed separately and are not client decisions. |
| Unresolved | To be confirmed | No accepted source. |

A manual budget stays `Your edit` until the user chooses “Use the latest review”. A checked deliverable stays “Scope reviewed” and, unless the client evidence confirmed it, “Not confirmed by the client”. The export says a check is a scope review, not completion and not client confirmation.

Copy text uses the same labels. `To be confirmed` is not given a fake confirmation label. A user title is exported as `Northwind site (Your edit)`, not as a client requirement.

## Clipboard

`writeToClipboard` tries `navigator.clipboard.writeText`, then `document.execCommand('copy')`. Success toasts `Copied {label}`. Failure toasts `Clipboard blocked. Select the text and copy it manually.` Toasts sit in a polite live region for 3 seconds.

Copied brief, section, checklist, and question text is built from the current document and the current open questions, not from the first generated response.

`copyQuestionList` drops `answered: true` and orders Critical, then Important, then Optional.

### What was read from the copy call

On 12 December 2026, in the embedded browser at `http://127.0.0.1:3014` with `MOCK_MODE=true`, `navigator.clipboard.writeText` was wrapped so each call recorded its string. A click on Copy brief, Copy checklist, and Copy all questions recorded these payloads:

- The brief began `# Northwind site (Your edit)`. The overview was two lines ending in `₹20,000 (Your edit)`. Budget was `₹20,000 (Your edit)`. Timeline was `6 weeks (Client answer)`. Constraints, an emptied scope list, responsibilities, and acceptance criteria were `To be confirmed`. Deliverables were `- Printed posters (Your edit)`. Suggestions were under “These are not client decisions.” The removed scope sentence was absent.
- The checklist was `- [x] Named handover outputs — needs confirmation — scope reviewed (To be confirmed)` and `- [ ] Custom style guide — needs confirmation — not reviewed (Your edit)`.
- Open questions were numbered Critical first, then Important. The budget and timeline questions that had been answered were not in that list.

`navigator.clipboard.readText` threw `NotAllowedError` (`Document is not focused`). A click that did not count as a user gesture also failed the write, and the page showed `Clipboard blocked. Select the text and copy it manually.` So the strings above are the text the buttons handed to the clipboard API. This browser did not allow a read-back of the operating-system clipboard.

Individual question Copy and the per-section Copy buttons use the same `copyText` helper. Their accessible names now include the question or the section. Those specific buttons were not each clicked in the browser after the wrapper was installed. The complete brief, the checklist, and the open-question list were.

## Keyboard

Controls in the primary workflow are native buttons, links, inputs, textareas, checkboxes, and `summary` elements. Tab order after a vague review, read from the enabled controls in DOM order on 12 December 2026:

1. Settings, Reset.
2. Client project request (read-only once a review exists), Vague request, Detailed request, Contradiction, New review. Generate brief is disabled and is skipped.
3. Finding-count links, then each findings disclosure and its finding buttons.
4. Ambiguous-wording phrase buttons.
5. Copy all questions, then each question’s Copy, answer box, and Save answer.
6. Follow-up questions.
7. Copy brief and the brief fields (title, overview, objective, scope, features, deliverables, budget, timeline, constraints, responsibilities, acceptance criteria), each with copy, edit, remove, and add.
8. Add to features for each suggestion.
9. Copy checklist, the scope-reviewed checkbox, the deliverable text, Remove, and Add deliverable.

Enter and Space activate native buttons. Enter in a textarea inserts a line. The brief form cancels submit, so Enter in a single-line field does not wipe the page. Reset opens a dialog and asks for the word `reset`. New review and Retry open a dialog when the screen has edits. Escape closes the native dialog. Settings is a modal dialog.

There is no `tabIndex` greater than 0. The only negative indexes are the request highlight, the conflict banner, the brief heading, and the finding summary, which are programmatic focus targets.

After a successful Generate, focus moves to `#finding-summary`. Choosing a finding moves focus to `#evidence-read`, which states why the phrase is highlighted, instead of moving focus back into the request box. The request selection is still set when the quotation is in the request. After a saved answer, if focus has fallen to the body because the question row unmounted, focus moves to `#merge-note` when there is a conflict and otherwise to `#brief-heading`. Those targets use their own `:focus` rule, with a different offset from `:focus-visible`, so the production CSS does not fold them into the `:focus-visible` rule. A script focus does not match `:focus-visible`. Other controls use the existing `:focus-visible` outline.

Copy, Remove, Save answer, Add item, and Add to features now include the section, the row, or the question in the accessible name. Phrase buttons are named “Show this phrase in the request: …”.

### What was not a trusted keyboard pass

The embedded browser delivered `Tab` and letter keys with `isTrusted: false`. Those events reached the page and did not move focus or insert text. The desktop keyboard was not used, because the foreground window was another application. This pass did not use a screen reader and did not run axe. No axe dependency was added.

The 12-step workflow was checked as control presence, names, and order, plus mouse activation of the same buttons in scenarios A–F. It was not completed with trusted keypresses only.

On the rebuilt page, after Generate, `document.activeElement` was `#finding-summary`. Activating the confirmed objective finding moved focus to `#evidence-read` and showed that the client wrote “website”. Activating the missing audience finding moved focus to the note that nothing is highlighted. The outline was not measured as visible: the embedded document was not the focused window, so `:focus` did not match for computed style.

## Browser scenarios

Mock mode, `http://127.0.0.1:3014`, 12 December 2026.

| Scenario | Result |
| --- | --- |
| A. Vague request, overview set to `MANUAL OVERVIEW KEEP ME`, budget answer `The budget is $9000.` | Budget field became `$9000`. The overview stayed `MANUAL OVERVIEW KEEP ME`. A banner offered the regenerated overview and did not replace it. |
| B. Same kind of request, budget typed as `₹20,000`, answer `The budget is ₹30,000.` | The field stayed `₹20,000` with “Your edit”. The banner showed that text against `₹30,000`. The findings list still showed the client answer as evidence. Accept was not clicked in the browser. `tests/editor-reliability.test.mjs` accepts that conflict and leaves the unrelated overview. |
| C. Custom deliverable `Custom style guide`, first checklist row checked, then the timeline question answered `Launch in 6 weeks.` | The checked row stayed checked and “Not confirmed by the client”. The custom row stayed, unchecked, “Your edit”, with no client confirmation. Budget stayed `₹20,000` / “Your edit”. Timeline became `6 weeks`. |
| D. Title, multiline overview with `₹20,000`, deliverable `Printed posters`, one scope row removed, then Copy brief | The recorded clipboard payload included the edits and the currency, excluded the removed scope sentence, and labelled user text as “Your edit”. See Clipboard above for the read-back limit. |
| E. “Build a website for the clinic. Launch in 6 weeks. The deadline is 4 months.” Answer on “Which delivery date is the real target, and is it fixed?” set to `Maybe next Friday`. | The contradiction stayed “Definite conflict”, high severity, unresolved, with both quotations. Timeline stayed `To be confirmed`. The question stayed “Not answered yet” and still showed `Maybe next Friday`. |
| F. Overview set to `KEEP AFTER FAILURE`, then the next answer request forced to HTTP 404 with the expired-session message | The alert was “This session expired. Your request is still here. Generate the brief again.” with Retry. The overview stayed `KEEP AFTER FAILURE`. The request textarea still held the clinic text. |
| G. Keyboard-only | Tab order and names were enumerated. Trusted Tab and typing could not be injected. See Keyboard. |

New review, while edits existed, opened “Start a new review?” and left the brief in place until confirmed. That dialog was used before scenario E.

## Tests

On 12 December 2026, `npm test` ran server `tsc`, the Vite production build, and the test files. Result: **54 passed, 0 failed**. The previous 49 still pass. The five new tests are in `tests/editor-reliability.test.mjs`. `npx tsc -p client/tsconfig.json --noEmit` exited 0. The same commands were run again after the focus-target change and passed with the same count.

The new file covers:

- A removed feature stays removed, and a different new feature still arrives.
- A manual `₹20,000` budget stays `user` when the answer says `₹30,000`, the overview edit stays, and accepting the budget conflict does not take the overview.
- A reviewed row stays reviewed, a user-added deliverable has no evidence quote, a dismissed checklist id does not return, and the checklist export matches those states.
- Brief export includes the user title, a multiline currency edit, and `To be confirmed`, and does not label the title as a client fact. Open questions drop an answered Critical question and keep Critical, Important, Optional order.
- An aged session’s answer route is not HTTP 200, and the error message says to analyse the project again. The test does not print the API key.

## Known limitations

- The operating-system clipboard could not be read back in this browser.
- Trusted keyboard activation and a screen reader were not run. Automated axe was not added.
- Accepting the `₹30,000` conflict was checked in the unit test, not by clicking the banner in the browser.
- Per-section Copy and a single question’s Copy were not separately clicked after the clipboard wrapper was installed. They share the helper used by the three copies that were recorded.
- Refreshing or closing the tab drops the in-memory brief. `beforeunload` asks the browser to warn when there are edits, drafts, checklist marks, or user-added rows. That prompt is the browser’s, and this pass did not dismiss a real browser leave dialog.
- A failed answer does not roll the server session forward. The on-screen request and edits remain. Retry still asks before replacing a brief that has edits.
- There is no local draft database. A reload loses the brief on purpose.
