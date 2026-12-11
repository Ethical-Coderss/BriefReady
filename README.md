<div align="center">

# BriefReady

**Turn vague client requests into structured, evidence-backed project requirements.**

*Ask better questions. Ship accurate briefs.*

[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![Zod](https://img.shields.io/badge/Zod-4.x-3E67AF)](https://zod.dev/)
[![Gemini](https://img.shields.io/badge/Gemini-2.5%20Flash-4285F4?logo=google&logoColor=white)](https://ai.google.dev/)
[![Mock mode](https://img.shields.io/badge/Mock%20mode-built%20in-7C3AED)](#modes-and-configuration)

</div>

---

BriefReady is an AI requirement-discovery engine that behaves like a careful business analyst. Instead of filling gaps with guesses, it classifies the project, extracts what the client actually said, asks prioritised questions, follows up on the answers, and produces a brief that separates **confirmed facts** from **AI suggestions**.

It works with a real Gemini key or, out of the box, in a deterministic mock mode that needs no API key and makes no network calls. A ready-to-use dashboard is served by the same Express app at `http://localhost:3000` — no separate frontend build.

| | |
|---|---|
| **Input** | A vague client message (10–20,000 characters) |
| **Output** | A structured brief with facts, open questions, risks and labelled recommendations |
| **Interfaces** | Web dashboard + five JSON REST endpoints |
| **Modes** | Mock (zero setup) / Live (Gemini 2.5 Flash) |
| **Setup** | `npm install && npm start` |

## Contents

- [The problem](#the-problem)
- [Key features](#key-features)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Project structure](#project-structure)
- [Quick start](#quick-start)
- [Using the dashboard](#using-the-dashboard)
- [API reference](#api-reference)
- [Modes and configuration](#modes-and-configuration)
- [Testing](#testing)
- [Privacy and limitations](#privacy-and-limitations)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

## The problem

Client requests rarely arrive as complete specifications. They arrive as a paragraph that hides decisions, omits constraints and mixes wishes with requirements. When teams turn that paragraph straight into a quote or a build plan, they guess — and the guesses become "agreed scope".

BriefReady makes the gaps visible before work begins:

| Problem | BriefReady's answer |
|---|---|
| A one-line request gives no reliable scope | Classifies the project into one of 11 domains and extracts requirements with evidence |
| Assumptions silently become facts | A fact is `confirmed` only if it can be quoted from the request or an explicit answer; otherwise it is `unclear` or `missing` |
| Discovery knowledge lives in one person's head | Domain libraries hold typical features, question sets, follow-up rules, common gaps and dependencies |
| AI suggestions get mistaken for client decisions | Brief sections are separate by design; recommendations are prefixed `Proposed —`, `Possible risk —` or `Consider defining:` |
| Setting up an LLM slows evaluation | Deterministic mock mode runs the entire flow locally with no key and no network |
| Copying from a tool leaks internals | Client-facing copy includes only greeting, headings, numbered questions and closing |

## Key features

| Feature | What it does |
|---|---|
| Evidence-first extraction | Confirmed requirements must carry verbatim evidence from the request or an explicit answer; unverifiable claims are downgraded to `unclear` |
| 11 domain knowledge libraries | Website, e-commerce, mobile app, AI/ML, dashboard, portfolio, business software, landing page, food delivery, education management and custom projects |
| Prioritised questions | Questions are grouped by category and ordered Critical → Important → Optional, with a one-line reason for each |
| Adaptive follow-ups | Earlier answers trigger the next logical question; answered questions are never repeated |
| Two-layer final brief | Deterministic client facts plus clearly labelled AI analysis (acceptance criteria, risks, suggestions) |
| Strict validation | Every AI response is parsed and validated with Zod; failures fall back to knowledge-based answers |
| Deterministic mock mode | Keyword scoring + fixed rules produce reproducible results for development and demos |
| Zero-build dashboard | Plain HTML/CSS/JS served by Express, with inline answers, search, states and a private drafting area |
| Clipboard toolkit | Copy individual items, sections or full messages; client-facing output hides IDs, priorities, scores and internal notes |
| Clear error mapping | `400` validation, `404` unknown session, `429` quota, `502` upstream failure, `500` unexpected error |

## How it works

The engine walks a single session through six steps. Re-answering a question re-extracts requirements, so new facts immediately flow into later stages.

```mermaid
flowchart TD
    R[Client request] --> A[1. Analyse: classify + extract]
    A --> S[(Session)]
    S --> Q[2. Prioritised questions]
    Q --> AN[3. Client answers]
    AN --> F[4. Adaptive follow-ups]
    F --> B[5. Final brief]
    AN -. re-extract with answers .-> A
    A --> V[Zod validation on every AI response]
    Q --> V
    F --> V
    B --> V
```

1. **Analyse** — the request is classified, keyword hints are scored against the knowledge library, and requirements are extracted with a status and evidence quote.
2. **Questions** — category-specific questions are generated, deduplicated by stable ID, prioritised and stored on the session.
3. **Answer** — each answer is saved and the requirements are re-extracted; explicit answers become confirmed facts with the answer itself as evidence.
4. **Follow-up** — rules (mock) or the model (live) turn concrete answers into deeper questions, skipping anything already asked.
5. **Brief** — facts come only from stored requirements; the model may add clearly labelled analysis, never new "client facts".

No LLM is trained here. Specialisation comes from system instructions, the project knowledge library, structured JSON output and schema validation.

## Architecture

- **Browser** — the dashboard calls same-origin relative URLs (`/api/project/...`). It never receives the Gemini key and never sends personal notes.
- **Express server** — JSON body parsing, five REST routes, static dashboard, centralised error handling.
- **Service layer** — classifier, extractor, question generator, follow-up generator and brief generator. Each has a deterministic mock path and a live Gemini path with a knowledge-based fallback.
- **AI client** — Gemini REST client with JSON mode, timeout, retries on transient failures, quota detection and code-fence stripping.
- **State** — an in-memory session store keyed by UUID (2-hour inactivity TTL, 200-session cap).
- **Validation** — Zod schemas for projects, questions and briefs, shared by routes and services.

The Gemini key is read from `.env` by the Node process only and sent as an `x-goog-api-key` header. It is never placed in frontend code, API responses or logs.

## Technology stack

| Layer | Technology | Role |
|---|---|---|
| Runtime | Node.js 18+ (tested on 22) | HTTP server and in-memory session store |
| Language | TypeScript 5 (strict) | Compiled to CommonJS in `dist/` |
| Web framework | Express 4 | REST API, static files, error middleware |
| Validation | Zod 4 | Request bodies and every AI response |
| AI provider | Gemini 2.5 Flash via REST | JSON-mode generation, no SDK dependency |
| Frontend | HTML, CSS, vanilla JS | Single-page dashboard, no build step |
| Configuration | dotenv | Environment-driven setup |
| Tests | `node:test` | Six smoke tests in mock mode |

## Project structure

```text
briefready/
├── README.md
├── package.json
├── tsconfig.json
├── .env.example
├── .gitignore
├── public/                      Static dashboard (no build step)
│   ├── index.html
│   ├── styles.css
│   ├── app.js                   API calls, rendering, workflow
│   └── ui.js                    Copy / clear / confirm utilities
├── src/
│   ├── server.ts                Express app and startup
│   ├── config/env.ts            Environment loading and validation
│   ├── ai/gemini.ts             Gemini REST client (JSON mode, retries, quota errors)
│   ├── prompts/systemPrompt.ts  Analyst rules and per-task output shapes
│   ├── knowledge/*.json         11 domain libraries (questions, follow-ups, gaps, dependencies)
│   ├── knowledge/index.ts       Knowledge lookup and keyword scoring
│   ├── services/                Classifier, extractor, questions, follow-ups, brief
│   ├── schemas/                 Zod schemas: project, question, brief
│   ├── routes/project.routes.ts Five POST endpoints
│   └── utils/                   Errors, question IDs, in-memory sessions
├── scripts/copy-knowledge.mjs   Copies JSON knowledge and public/ into dist/
└── tests/
    ├── sample-projects.json     7 example projects
    └── smoke.test.mjs           Mock-mode unit and endpoint tests
```

## Quick start

Requires Node.js 18 or newer.

```bash
git clone https://github.com/Ethical-Coderss/BriefReady.git
cd BriefReady
npm install
cp .env.example .env
npm start
```

`npm start` compiles TypeScript, copies static assets into `dist/`, and serves the app at **http://localhost:3000**. The default `.env` has an empty key and `MOCK_MODE=true`, so it works immediately without a Gemini key.

To use live AI instead:

1. Create a free-tier key at [Google AI Studio](https://aistudio.google.com/app/apikey).
2. Set `GEMINI_API_KEY=your_key_here` and `MOCK_MODE=false` in `.env`.
3. Restart the server.

The default model is `gemini-2.5-flash` (free tier). Override `GEMINI_MODEL` only with another free-tier Flash model. No paid API is used.

Other commands:

| Command | Purpose |
|---|---|
| `npm start` | Build, then start the server |
| `npm run start:dist` | Start the already-built `dist/server.js` |
| `npm run build` | Compile TypeScript and copy assets |
| `npm test` | Build and run the smoke tests |

`GET /health` returns `{ "status": "ok", "mode": "mock" | "live", "model": ... }`.

## Using the dashboard

Open `http://localhost:3000` and work through the six numbered cards:

1. **Input** — paste the client's request, or load one of the seven sample projects, then choose **Analyse project**.
2. **Analysis** — review the detected category, confidence, objective and evidence-backed requirement cards.
3. **Workspace** — a private drafting area for notes, greeting and closing. Personal notes stay in the browser and are never sent to any API.
4. **Discovery** — answer questions inline; each answer is saved through `POST /answer` and updates the analysis.
5. **Adaptive** — choose **Generate follow-ups** to get deeper questions based on those answers.
6. **Deliverable** — choose **Generate final brief** for the structured brief.

Copy controls are available for individual items, whole sections and full messages. Client-facing output contains only the greeting, headings, numbered questions and closing — never priorities, reasons, confidence, IDs or AI notes. Clearing a field offers **Undo**; **Reset project** asks you to type `reset` before clearing the screen.

No screenshot assets are bundled in this repository; run the dashboard locally to see the interface.

## API reference

All endpoints accept and return JSON. Set a base URL first:

```bash
BASE=http://localhost:3000
```

| Endpoint | Purpose | Body |
|---|---|---|
| `POST /api/project/analyse` | Classify and extract requirements | `request` (required), `sessionId` (optional, re-analyses) |
| `POST /api/project/questions` | Get prioritised questions | `sessionId`, `limit` (1–30, optional) |
| `POST /api/project/answer` | Record an answer and re-extract | `sessionId`, `questionId`, `answer` |
| `POST /api/project/follow-up` | Generate adaptive follow-ups | `sessionId`, optionally `questionId` + `answer` together |
| `POST /api/project/brief` | Generate the final brief | `sessionId` |

Example — analyse a request:

```bash
curl -s "$BASE/api/project/analyse" \
  -H 'Content-Type: application/json' \
  -d '{
    "request": "Build an ecommerce website for a small fashion brand with a product catalogue, cart, online payments and user accounts. Budget $8000, launch in 8 weeks."
  }'
```

The response contains `sessionId`, `classification` and `requirements`. Pipe through `jq` to inspect a part, for example `... | jq '.classification'`.

Error responses have the shape `{ "error": { "code": "...", "message": "..." } }`:

| Status | Code | Meaning |
|---|---|---|
| `400` | `VALIDATION_ERROR` | Invalid body, or an answer to a question not asked in this session |
| `404` | `NOT_FOUND` | Unknown or expired session |
| `429` | `QUOTA_EXCEEDED` | Gemini free-tier quota or rate limit reached |
| `502` | `GEMINI_ERROR` | Gemini request failure or malformed model output |
| `500` | `INTERNAL_ERROR` | Unexpected server error |

## Modes and configuration

Copy `.env.example` to `.env` and adjust as needed. `.env` is git-ignored.

| Variable | Default | Meaning |
|---|---|---|
| `GEMINI_API_KEY` | empty | Google AI Studio key. Empty → mock mode when `MOCK_MODE` is unset |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Free-tier Flash model used in live mode |
| `GEMINI_API_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta` | Generative Language API base URL |
| `MOCK_MODE` | `true` in `.env.example` | `true` = deterministic local engine; `false` = call Gemini (requires a key) |
| `PORT` | `3000` | Server port (integer 1–65535) |
| `GEMINI_TIMEOUT_MS` | `30000` | Per-request timeout |
| `GEMINI_MAX_RETRIES` | `2` | Retries for transient 5xx / invalid JSON responses |

With an explicit `MOCK_MODE=false` and no key, startup fails rather than silently mocking.

| | Mock mode | Live mode |
|---|---|---|
| API key | Not needed | Required |
| Network calls | None | Gemini REST API |
| Classification | Keyword scoring | Model with keyword hints |
| Questions / follow-ups | Knowledge libraries and fixed rules | Model output with knowledge-based fallback |
| Determinism | Yes | No |

## Testing

```bash
npm test
```

This builds the project and runs six `node:test` smoke tests in mock mode, covering:

- classification of all seven sample projects;
- verbatim evidence on every confirmed requirement;
- question priority, uniqueness and relevance;
- follow-ups that adapt to answers without repeating questions;
- brief structure and fact/suggestion separation;
- all five endpoints plus `/health`, static assets, and `400` / `404` error cases.

## Privacy and limitations

**Privacy**

- The Gemini key lives only in the server's `.env`; it is never in frontend code, responses or logs.
- Personal notes and the client-facing composer are local to the browser and are never sent to an API.
- Client-facing clipboard output deliberately excludes internal scores, IDs, priorities and notes.

**Limitations**

- **In-memory sessions** are lost on server restart, expire after 2 hours of inactivity, are capped at 200, and work only in a single Node process. Use a shared store before scaling horizontally.
- **Mock mode is heuristic** — it matches keywords and fixed rules. It is for development, demos and tests, not production analysis.
- **Free-tier limits apply** — Google caps requests per minute and day. Limits surface as `429`; there is no paid fallback.
- **AI output is validated, not guaranteed correct** — Zod reduces malformed responses but a live model can still be wrong. Review every brief before sending it to a client.
- **No authentication or rate limiting** — add both before exposing this API publicly.

## Roadmap

Ideas for future work, not implemented today:

- Persistent sessions (Redis/Postgres) with authentication and rate limiting.
- PDF/DOCX export of the final brief.
- Streaming generation and a confidence indicator for individual requirements.
- Multi-language question libraries.
- CI workflow for build/tests plus status badges.
- Screenshot and short demo assets for the dashboard.

## Contributing

Contributions are welcome. Fork the repository, create a focused branch, run `npm test`, and open a pull request describing the change. Please preserve the evidence rules — confirmed facts must remain traceable to the request or an explicit answer — and never commit `.env` files, keys or generated `dist/` output.

## License

No license file is included in this repository. Until one is added, all rights are reserved; contact the maintainers for reuse permissions.
