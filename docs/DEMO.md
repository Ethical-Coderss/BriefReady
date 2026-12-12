# Demonstration

For a complete judge-facing script with three reproducible scenarios, live/mock claims, editing, clipboard, and limitations, use [DEMO-SCRIPT.md](DEMO-SCRIPT.md). The scenarios below are the shorter walkthrough.

Two pastes. Stay in mock mode so the demo does not depend on a Gemini key. Say that mock mode is deterministic and that a live model can disagree. The measured live sample is in [QA-REPORT.md](QA-REPORT.md).

## 1. Vague request

Paste:

```text
Build a modern website quickly.
```

Choose **Generate brief**.

Show:

- The original sentence stays on the left and is read-only for this review.
- The brief appears without answering a question first.
- “Website” can be confirmed. “modern” and “quickly” stay unclear. Budget, timeline, and other gaps stay “To be confirmed”, and missing rows have no quotation.
- The question list is ordered, with Critical questions before Important ones, and it stops at 8.
- Edit the objective. The label changes to “Your edit”.
- Copy the brief. The copy includes the edit and still says “To be confirmed” for unresolved lines.

## 2. Explicit contradiction

Choose **New review**. Paste:

```text
We need the application to work entirely offline, but every action must require a live internet connection.
```

Generate again.

Show:

- A definite, unresolved Constraints conflict.
- Both quotations: “work entirely offline” and “every action must require a live internet connection”.
- Constraints in the brief stay “To be confirmed” while the conflict is unresolved.
- The first question asks which behaviour is required.
- Optional: answer “The site must work offline.” Constraints become that sentence and the label is “Client answer”. The conflict is marked resolved. The other quotation is not promoted to a confirmed constraint.

## What not to claim on stage

- Do not say the model is always right. The live sample had misses and one HTTP 502.
- Do not say data never leaves the machine if the server is in live mode. Live mode sends the text to Google.
- Do not say the site is production-ready. Sessions are memory-only and there is no authentication.
