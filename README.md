<div align="center">

# BriefReady

**Turn vague client requests into structured, evidence-backed project requirements.**

*Ask better questions. Ship accurate briefs.*

[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![Zod](https://img.shields.io/badge/Zod-4.x-3E67AF)](https://zod.dev/)
[![Gemini](https://img.shields.io/badge/Gemini-3.5%20Flash--Lite-4285F4?logo=google&logoColor=white)](https://ai.google.dev/)
[![Mock mode](https://img.shields.io/badge/Mock%20mode-built%20in-7C3AED)](#modes-and-configuration)

</div>

---

BriefReady is an AI requirement-discovery engine that behaves like a careful business analyst. Instead of filling gaps with guesses, it classifies the project, extracts what the client actually said, asks prioritised questions, follows up on the answers, and produces a brief that separates **confirmed facts** from **AI suggestions**.

It works with a real Gemini key or, out of the box, in a deterministic mock mode that needs no API key and makes no network calls. The React dashboard is built into the same Express app and served at `http://localhost:3000`.

| | |
|---|---|
| **Input** | A vague client message (10–20,000 characters) |
| **Output** | A structured brief with facts, open questions, risks and labelled recommendations |
| **Interfaces** | Web dashboard + five JSON REST endpoints |
| **Modes** | Mock (zero setup) / Live (Gemini 3.5 Flash-Lite) |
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
| Strict validation | Every AI response is parsed and validated with Zod. Question, follow-up and brief failures fall back to the knowledge library and say so. Classification and extraction failures are returned as errors |
| Deterministic mock mode | Keyword scoring + fixed rules produce reproducible results for development and demos |
| React workspace | Sidebar with Request, Analysis, Questions, Follow-ups, Brief and Notes. Vite builds it into `dist/public` and Express serves it with the API. |
| Client-language questions | Questions ask what people should be able to do. They do not ask the client to pick a technology, stack or architecture. |
| Appearance | Light or dark, with blue, green or orange accents. The choice is stored in the browser. |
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
3. **Answer** — each question keeps one current answer. Saving again replaces that answer, re-extracts requirements from the latest text, and clears a stale brief. Explicit answers become confirmed facts only when the answer itself is the evidence.
4. **Follow-up** — rules (mock) or the model (live) turn concrete answers into deeper questions, skipping anything already asked.
5. **Brief** — facts come only from stored requirements; the model may add clearly labelled analysis, never new "client facts".

No LLM is trained here. Specialisation comes from system instructions, the project knowledge library, structured JSON output and schema validation.

## Architecture

- **Browser** — the dashboard calls same-origin relative URLs (`/api/project/...`). It never receives the Gemini key and never sends personal notes.
- **Express server** — JSON body parsing (256 KB), five REST routes, a per-IP request limit, static dashboard and centralised error handling. Invalid JSON is a `400`. Unexpected errors return a generic message; details stay in the server log.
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
| AI provider | Gemini 3.5 Flash-Lite via REST | JSON-mode generation, no SDK dependency |
| Frontend | React 19, Vite 8 | Workspace in `client/`, compiled into `dist/public` and served by Express |
| Configuration | dotenv | Environment-driven setup |
| Tests | `node:test` | 18 tests in mock mode, with Gemini stubbed |

## Project structure

```text
briefready/
├── README.md
├── package.json
├── tsconfig.json
├── .env.example
├── .gitignore
├── client/                      React workspace (Vite)
│   ├── index.html
│   ├── vite.config.mjs          Dev server on 5173; proxies /api and /health to port 3000
│   └── src/                     Sidebar shell, views, theme, API client
├── server/                      Node.js API (Express)
│   ├── server.ts                Express app and startup
│   ├── config/env.ts            Environment loading and validation
│   ├── ai/gemini.ts             Gemini REST client (JSON mode, retries, quota errors)
│   ├── prompts/systemPrompt.ts  Analyst rules and per-task output shapes
│   ├── knowledge/*.json         11 domain libraries (questions, follow-ups, gaps, dependencies)
│   ├── knowledge/index.ts       Knowledge lookup and keyword scoring
│   ├── services/                Classifier, extractor, questions, follow-ups, brief
│   ├── schemas/                 Zod schemas: project, question, brief
│   ├── routes/project.routes.ts Five POST endpoints
│   └── utils/                   Errors, question IDs, client-language filter, in-memory sessions
├── scripts/copy-knowledge.mjs   Copies JSON knowledge into dist/
└── tests/
    ├── sample-projects.json     7 example projects
    ├── smoke.test.mjs           Original mock-mode workflow tests
    └── quality.test.mjs         Answers, evidence, API errors and stubbed Gemini
```

## Quick start

Requires Node.js 18 or newer.

```bash
git clone https://github.com/Ethical-Coderss/BriefReady.git
cd BriefReady
npm install
```

```bash
# macOS / Linux
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

```bash
npm start
```

`npm start` compiles the server, builds the React dashboard into `dist/public`, and serves the app at **http://localhost:3000**. The default `.env` has an empty key and `MOCK_MODE=true`, so it works immediately without a Gemini key.

To use live AI instead:

1. Create a free-tier key at [Google AI Studio](https://aistudio.google.com/app/apikey).
2. Set `GEMINI_API_KEY=your_key_here` and `MOCK_MODE=false` in `.env`.
3. Restart the server.

The default model is `gemini-3.5-flash-lite`. `gemini-2.5-flash` was deprecated on 1 December 2026 and is routed to this model. Override `GEMINI_MODEL` only when you intend to use a different model.

Other commands:

| Command | Purpose |
|---|---|
| `npm start` | Build, then start the server |
| `npm run start:dist` | Start the already-built `dist/server.js` |
| `npm run build` | Compile the server and the React dashboard |
| `npm run dev` | Vite on port 5173 with hot reload. Proxies `/api` and `/health` to port 3000, so the API must already be running |
| `npm test` | Build and run the automated tests |

For UI work, run the API and Vite in two terminals:

```bash
# terminal 1 — build and serve the API
npm start

# terminal 2 — hot reload for the workspace
npm run dev
```

Use **http://localhost:5173** while Vite is running. `npm start` on its own serves the built app at **http://localhost:3000**.

`GET /health` returns `{ "status": "ok", "mode": "mock" | "live", "model": ... }`.

## Using the dashboard

Open **http://localhost:3000**, or **http://localhost:5173** when Vite is running. The workspace is a sidebar.

| View | What you do |
|---|---|
| **Request** | Paste the client's message, or load one of the seven sample projects, then choose **Analyse project**. |
| **Analysis** | Review the detected category, confidence, objective and evidence-backed requirements. |
| **Questions** | Filter the list, read why each question matters, and save the client's answer. Each save calls `POST /api/project/answer` and refreshes the requirements. |
| **Follow-ups** | Choose **Generate follow-ups** after a few answers. Earlier questions are not asked again. |
| **Brief** | Choose **Generate final brief** for confirmed facts, open questions, risks and labelled suggestions. |
| **Notes** | Draft a greeting, a closing and private notes. Notes stay in this browser and are never sent to an API. |

**Analyse project** classifies the request, loads up to 12 questions, and opens **Questions**. Settings, in the sidebar, switch light or dark and the accent (blue, green or orange). The first visit asks which theme to use; the choice is kept in `localStorage`.

Copy controls cover individual items, whole sections and the full client message. That message contains only the greeting, headings, numbered questions and closing — never priorities, reasons, confidence, IDs or notes. Clearing personal notes asks for confirmation and then offers **Undo**. **Reset project** asks you to type `reset` before clearing the screen. The reset clears this browser only; the server session remains until it expires.

No screenshot assets are bundled in this repository; run the app locally to see the interface.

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
| `400` | `VALIDATION_ERROR` | Invalid body, invalid JSON, or an answer to a question not asked in this session |
| `404` | `NOT_FOUND` | Unknown or expired session |
| `413` | `PAYLOAD_TOO_LARGE` | Request body is larger than 256 KB |
| `429` | `RATE_LIMITED` | More than 60 analysis requests per minute from one address |
| `429` | `QUOTA_EXCEEDED` | Gemini free-tier quota or rate limit reached |
| `502` | `GEMINI_ERROR` | Gemini request failure, timeout, empty output or malformed model output |
| `500` | `INTERNAL_ERROR` | Unexpected server error. The message is generic and does not include a stack trace |

`POST /api/project/answer` upserts by `questionId`. A repeat save returns `replaced: true`, one entry in `answeredQuestionIds`, and `removedQuestionIds` for unanswered follow-ups that were dropped so they can be generated again from the new answer. Live fallbacks add `meta.notice` when the knowledge library was used instead of the model.

## Modes and configuration

Copy `.env.example` to `.env` and adjust as needed. `.env` is git-ignored.

| Variable | Default | Meaning |
|---|---|---|
| `GEMINI_API_KEY` | empty | Google AI Studio key. Empty → mock mode when `MOCK_MODE` is unset |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Flash-Lite model used in live mode |
| `GEMINI_API_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta` | Generative Language API base URL |
| `MOCK_MODE` | `true` in `.env.example` | `true` = deterministic local engine; `false` = call Gemini (requires a key) |
| `PORT` | `3000` | Server port (integer 1–65535) |
| `GEMINI_TIMEOUT_MS` | `30000` | Per-request timeout, integer from 1000 to 120000 |
| `GEMINI_MAX_RETRIES` | `2` | Retries for transient network, 5xx, empty, truncated or invalid JSON responses. Integer from 0 to 5 |

`MOCK_MODE` must be `true` or `false` (`1`/`0` and `yes`/`no` are accepted). `PORT`, `GEMINI_TIMEOUT_MS`, `GEMINI_MAX_RETRIES`, `GEMINI_MODEL` and `GEMINI_API_BASE_URL` are checked at startup. An invalid value, or `MOCK_MODE=false` with no key, stops the process with a clear error instead of guessing.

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

This builds the project and runs 18 `node:test` tests in mock mode. Gemini is stubbed with `fetch`; no paid API call is required. Coverage includes:

- classification of all seven sample projects;
- verbatim evidence on every confirmed requirement, plus rejection of negated, hedged and keyword-only guesses;
- evidence that belongs to a different fact, or to an unrelated answer, is downgraded to `unclear`;
- question priority, uniqueness, project relevance, technical-language filtering, and skipping facts already in the request;
- follow-ups that adapt to the latest answer and do not repeat earlier questions;
- a brief that keeps asked-but-unanswered questions and labels suggestions, risks and acceptance criteria as proposals;
- answer upsert: saving answer B replaces answer A in requirements, follow-ups and the brief;
- all five endpoints plus `/health`, the built workspace, invalid JSON, unknown question IDs, and expired sessions;
- startup failure for invalid `PORT`, timeout, retries, model name and live mode without a key;
- Gemini quota, timeout, empty, truncated and malformed responses;
- extraction that accepts null notes and a features object from the model;
- mobile-app questions that stay in client language and reject build-choice wording;
- live Gemini requests that target Flash-Lite and drop thought parts.

## Privacy and limitations

**Privacy**

- The Gemini key lives only in the server's `.env`; it is never in frontend code, responses or logs.
- Personal notes and the client-facing composer are local to the browser and are never sent to an API.
- Client-facing clipboard output deliberately excludes internal scores, IDs, priorities and notes.

**Limitations**

- **In-memory sessions** are lost on server restart, expire after 2 hours of inactivity (a successful read or write refreshes the clock), are capped at 200, and work only in a single Node process. Anyone who has a session ID can read and update that session. Use a shared store and authentication before scaling or exposing the API.
- **Mock mode is heuristic** — it uses sentences, amounts, durations and domain keywords. A weak or negated mention stays `unclear` or `missing`. It is for development, demos and tests, not production analysis.
- **Free-tier limits apply** — Google caps requests per minute and day. Quota surfaces as `429` with code `QUOTA_EXCEEDED`. There is no paid fallback.
- **AI output is validated, not guaranteed correct** — Zod and the evidence check reduce malformed or unsupported claims. A live model can still be wrong. Review every brief before sending it to a client.
- **The request limit is not authentication.** Each address can send 60 analysis requests per minute, counted in memory from the socket address. That slows casual abuse on one process. It does not identify users, survive multiple servers, or stop someone who can rotate addresses.

**Security, by when it matters**

| When | What is still required |
|---|---|
| Now, in this build | API key stays on the server. Request size is capped. Invalid JSON and bad configuration fail clearly. Unexpected errors do not return stack traces. Confirmed facts need a traceable quote. |
| Before a public deployment | Authentication or an equivalent access control, a shared rate limit, persistent sessions, HTTPS, and a review of logging. Do not put this API on the open internet as it is. |
| Can wait | PDF export, streaming, multi-language libraries, and horizontal scaling. |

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
