# BriefReady

Turn one pasted client request into an editable brief that quotes what the client actually said.

BriefReady is a hackathon demo for freelancers and small teams who receive a paragraph instead of a specification. It classifies the request, keeps confirmed facts tied to a verbatim quotation, leaves gaps as “To be confirmed”, flags contradictions, and asks a short prioritised question list. A person can edit the brief before copying it.

This build is a single Node process. It is ready for a supervised demo. It is not a production service: sessions are in memory, there is no account system, and a public live Gemini key can still be exhausted. See [Known limitations](#known-limitations).

## Problem

Client requests arrive as a message. Pages, budget, timeline, and responsibilities are often missing, vague, or in conflict. If a team treats the model’s guesses as agreed scope, the quote and the build drift.

BriefReady keeps three statuses visible:

| Status | Meaning |
| --- | --- |
| Confirmed | The words appear in the request or in the current answer, and the quotation checks out |
| Unclear | The client said something, and it does not settle the decision |
| Missing | The decision was not stated. There is no quotation |

## Who it is for

- A freelancer turning a client message into a brief before estimating
- A small studio that needs the gaps and conflicts written down
- A hackathon judge running the demo without creating an API key

It does not replace a contract review, and it does not sign the client up for an account.

## Screenshots

The images below were captured during earlier workspace phases on the local mock server. They are not screenshots of the latest Phase 6A warm editorial redesign. The current redesign is documented in [docs/DESIGN-IMPLEMENTATION.md](docs/DESIGN-IMPLEMENTATION.md); trusted browser access was unavailable for fresh captures and viewport checks.

![Empty workspace: request on the left, brief placeholder on the right](docs/screenshots/phase4-after-start.png)

![Vague request generated into an editable brief. “modern” and “quickly” stay unconfirmed](docs/screenshots/phase4-after-vague.png)

![Offline versus live-internet contradiction, with both quotations and a critical question](docs/screenshots/phase4-after-contradiction.png)

![Phone width: the request stacks above the findings. Measured scroll width matched 390px](docs/screenshots/phase4-after-mobile.png)

The implementation and verification limitations are recorded in [docs/UX-REVIEW.md](docs/UX-REVIEW.md).

## Core workflow

1. Paste the client message in the left pane (or choose a sample request: **E-commerce**, **Food delivery**, **School system**, **AI chatbot**, **Portfolio**, or **Analytics**), and optionally record internal notes in **Private scratchpad** (never sent to the AI or client).
2. Click **Analyse project** to classify the request, extract confirmed/unclear/missing requirements with evidence quotes, and generate prioritised discovery questions.
3. Inspect **Understanding** to review classification confidence, objective, and requirement statuses, or copy individual items and status groups.
4. Open **Questions** to search/filter questions and save client answers to the active session, then use **Follow-ups** to generate targeted follow-up questions.
5. Open **Client Message** to customise the greeting/closing or edit the client-facing message directly before copying (use **Reset to generated** to revert manual edits).
6. Open **Final Brief** and click **Generate final brief** to compile the overview, confirmed/unclear/missing requirements, deliverables, and risks, then edit or copy the brief.

**Reset** asks you to type `reset`, then deletes the server session and clears the workspace.

## Technology stack

| Layer | What this repository uses |
| --- | --- |
| UI | Editorial dual-pane workbench (HTML, Tailwind CSS, JavaScript), bundled with Vite 8 |
| Server | Node.js, Express 4, TypeScript 5 |
| Validation | Zod 4 for HTTP bodies and model JSON |
| Model | Google Gemini Generative Language API, default `gemini-3.5-flash-lite`, only when live mode is on |
| Demo path | Deterministic mock engine in-process. No API key and no Gemini call |
| Sessions | In-memory map in that one Node process |
| Tests | `node:test` |

The original proposal described Next.js, FastAPI, Pydantic, and Vercel. Those are not what this repository runs. The comparison is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Architecture

```mermaid
flowchart LR
  Browser["Dual-pane workbench"] --> Express["Express on one process"]
  Express --> Static["Vite build in dist/public"]
  Express --> Session["In-memory session"]
  Express --> Mock["Mock extractor"]
  Express --> Gemini["Gemini, live mode only"]
  Mock --> Draft["Local draft and checklist"]
  Gemini --> Draft
```

The browser calls same-origin `/api` and `/health`. The Gemini key stays in the server environment. Details, including why a serverless host was not used, are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Install

Node.js 20.19 or newer, or Node.js 22.12 or newer. Vite 8 does not run on Node.js 18. This workspace was tested on Node.js 26.

```bash
git clone https://github.com/Ethical-Coderss/BriefReady.git
cd BriefReady
npm install
```

```powershell
Copy-Item .env.example .env
npm start
```

`npm start` compiles the server, builds the client into `dist/public`, and listens on `http://localhost:3000`. The sample `.env` sets `MOCK_MODE=true` and an empty key, so the site runs without a Gemini key.

| Command | What it does |
| --- | --- |
| `npm start` | Production build, then the server |
| `npm run build` | Compile only |
| `npm run start:dist` | Run an existing `dist/server.js` |
| `npm run dev` | Vite on port 5173. Proxies `/api` and `/health` to port 3000, so the API must already be running |
| `npm test` | Build, then the automated tests |

`GET /health` returns `{ "status": "ok", "mode": "mock" or "live", "model": ... }`. `model` is `null` in mock mode.

## Environment

Copy `.env.example`. `.env` is gitignored.

| Variable | Default | Meaning |
| --- | --- | --- |
| `GEMINI_API_KEY` | empty | Server-side Google AI Studio key. Never sent to the browser |
| `MOCK_MODE` | `true` | `true` uses the local engine. `false` calls Gemini and requires a key |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Live model name |
| `GEMINI_API_BASE_URL` | Google’s Generative Language `v1beta` URL | Live API base |
| `PORT` | `3000` | Listen port. The process binds `0.0.0.0` |
| `GEMINI_TIMEOUT_MS` | `30000` | Per-call timeout |
| `GEMINI_MAX_RETRIES` | `2` | Retries for network failures, HTTP 408, HTTP 5xx, empty, truncated, or invalid JSON. HTTP 429 is not retried |
| `GENERATION_RATE_LIMIT` | `12` | Extra per-minute cap on `POST /review` and `POST /analyse` |
| `TRUST_PROXY` | unset | Set to `1` only behind a host that overwrites `X-Forwarded-For` |

Invalid `MOCK_MODE`, port, timeout, retries, model name, or base URL stops startup. `MOCK_MODE=false` without a key also stops startup.

### Mock mode

No outbound Gemini call. Classification uses keyword libraries. Extraction, contradictions, questions, and the draft use local rules. The same request produces the same draft. Use this for the demo and for tests.

### Live mode

Set `GEMINI_API_KEY` and `MOCK_MODE=false`, then restart. One review uses three model calls: classify, extract, then questions. The draft is built locally from the validated extraction and does not add a fourth call. A failed classify or extract returns an error and no draft. A failed question call still returns the draft and sets `meta.source` to `library-fallback`.

Live quality measured on 12 December 2026 is in [docs/QA-REPORT.md](docs/QA-REPORT.md). It is one sample, not a guarantee.

## API

The field contract is [docs/API.md](docs/API.md).

| Method and path | Role |
| --- | --- |
| `GET /health` | Status, mode, model |
| `POST /api/project/review` | Primary path. One request returns the draft, checklist, evidence, contradictions, and up to 8 questions |
| `POST /api/project/analyse` | Classify and extract only |
| `POST /api/project/questions` | Questions for an existing session |
| `POST /api/project/answer` | Save one answer, re-extract, return the updated review |
| `POST /api/project/follow-up` | Further questions from the latest answer |
| `POST /api/project/brief` | Draft and checklist for the current session |
| `POST /api/project/reset` | Delete the session |

`POST /api/project` routes are limited to 60 requests a minute per address. Review and analyse are also limited to 12 a minute (`GENERATION_RATE_LIMIT`). The address is the socket address unless `TRUST_PROXY=1`.

## Testing

```bash
npm test
```

On 12 December 2026 that command passed 55 tests and 0 failed, including the production build. The same checks are summarised in [docs/QA-REPORT.md](docs/QA-REPORT.md). Tests cover the mock engine, evidence, contradictions, editing, evaluation labels, rate limits, and Gemini failures with `fetch` stubbed. The stubbed live tests do not measure model quality. The current live Gemini recheck was blocked by outbound network failures; see the QA report for the prior historical sample and the new failed cases.

The labelled requests are in `evaluation/dataset.json`.

## Deployment

Use one long-running Node process. Do not put this app on serverless instances: a session stored in memory on one instance is invisible to the next instance.

The public demo should keep `MOCK_MODE=true`. Judges then need no API key, and the site does not spend a Gemini quota. Live mode is the same server with the key set in the host’s environment, not in the frontend.

A Render blueprint is in `render.yaml`. The container is `Dockerfile`. Both pin the service to one instance and mock mode. HTTPS is the host’s TLS termination. This process speaks HTTP.

Step-by-step checks, and what is still not on a public URL, are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## The three improvements

Evidence validation, contradiction detection, and priority-based clarification are documented with examples and test references in [docs/THREE-IMPROVEMENTS.md](docs/THREE-IMPROVEMENTS.md).

The Round 2 judging-criteria evidence map is in [docs/ROUND-2-SUBMISSION.md](docs/ROUND-2-SUBMISSION.md). The reproducible mock-mode judge walkthrough is in [docs/DEMO-SCRIPT.md](docs/DEMO-SCRIPT.md); the shorter product walkthrough remains in [docs/DEMO.md](docs/DEMO.md).

## Responsible AI and privacy

- A confirmed line needs a quotation that matches the request or the current answer. Missing lines have no quotation.
- Suggestions are prefixed `AI suggestion —` and stay out of confirmed features until a person adds one.
- Unresolved fields stay `To be confirmed`. An unresolved definite contradiction is not treated as a settled decision.
- The model can still misread a request. Live evaluation found misses. Review the brief before sending it to a client.
- Live mode sends the request, and later the questions and answers, to Google Gemini. Mock mode does not.
- The app does not write the project to disk. Memory lasts until reset, the two-hour session TTL, eviction past 200 sessions, or a process restart.
- The key is server-side. Errors shown to the client are generic. Review and analyse are rate limited.
- The workspace uses semantic headings, labels, focus styles, and status text as well as colour. The 390px no-overflow measurement belongs to an earlier UI version; Phase 6A responsive browser verification is pending, as documented in [docs/DESIGN-IMPLEMENTATION.md](docs/DESIGN-IMPLEMENTATION.md).

More detail is in [docs/DISCLOSURES.md](docs/DISCLOSURES.md) and [docs/QA-REPORT.md](docs/QA-REPORT.md).

## Known limitations

- Sessions exist only in this process. A restart clears them. More than one instance will split them.
- Anyone who has a session id can read that session. There is no login.
- The rate limit is per address on one process. Many addresses can still spend a live Gemini quota. Lower `GENERATION_RATE_LIMIT` before a public live deploy.
- Mock extraction follows fixed patterns. It misses conflicts outside those patterns, and it does not understand Hindi beyond English fragments in the same message.
- Live Gemini is not perfectly accurate. See the QA report.
- There is no persistent database, PDF export, or account recovery.
- No outside usability participants were recruited.

## Roadmap

Not built:

- A shared session store and a single-instance lock, or an explicit decision to stay on one machine
- Authentication if the API is exposed beyond a demo
- Stronger per-address limits for a public live key
- Export of the edited brief
- Broader contradiction patterns and languages
- A participant usability study

## Team contributions

The confirmation sheet is [docs/CONTRIBUTIONS.md](docs/CONTRIBUTIONS.md). Rows stay blank until that person confirms them. Git history is not a substitute for that sheet.

## Submission disclosures

External APIs, libraries, and AI assistance are listed in [docs/DISCLOSURES.md](docs/DISCLOSURES.md).

## Demonstration

The judge script, including a second request with an explicit contradiction, is [docs/DEMO.md](docs/DEMO.md).

## License

This repository has no `LICENSE` file. All rights reserved until the team adds one.
