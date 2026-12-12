# Architecture

This document describes the code in this repository. It also records where that code differs from the original proposal. The proposal’s Next.js, FastAPI, Pydantic, and Vercel stack was not implemented here.

## What runs

```mermaid
flowchart TD
  subgraph browser [Browser]
    UI["React workspace"]
  end
  subgraph process [One Node process]
    Express["Express"]
    Static["dist/public from Vite"]
    Routes["/api/project and /health"]
    Memory["In-memory sessions, 2 hour TTL, 200 cap"]
    Mock["Mock classifier, extractor, questions, contradictions"]
    Draft["assembleDraft, local only"]
  end
  Gemini["Google Gemini REST, live mode only"]

  UI --> Express
  Express --> Static
  Express --> Routes
  Routes --> Memory
  Routes --> Mock
  Routes --> Gemini
  Mock --> Draft
  Gemini --> Draft
```

The React app is not a separate deployed frontend. Vite writes it into `dist/public`, and Express serves those files on the same origin as the API. In development, Vite on port 5173 proxies `/api` and `/health` to port 3000.

`POST /api/project/review` is the primary path. It classifies, extracts, then builds questions and the draft together. The draft does not call the model. Mock mode reports `meta.modelCalls` 0. Live success reports 3.

## Why not serverless

Sessions are a `Map` inside the process (`server/utils/sessionStore.ts`). A review creates a session id. A later answer must hit the process that still holds that id.

Serverless platforms, including a typical Vercel function, can run each request on a different instance. The second request would not see the first session. Vercel was named in the original proposal. It is the wrong host for this session design, so the app was not adapted to pretend that memory is shared.

The chosen shape is one long-running Node process:

- `Dockerfile` builds the client and server, then runs `node dist/server.js`
- `render.yaml` asks Render for one Docker web service, `MOCK_MODE=true`, and `TRUST_PROXY=1`
- The process listens on `0.0.0.0` and `PORT`

A public URL on that host was not created in this phase. See [DEPLOYMENT.md](DEPLOYMENT.md).

## Proposal compared with this repository

| Proposal | This repository |
| --- | --- |
| Next.js | React 19 and Vite 8. Express serves the built files |
| FastAPI | Express 4 and TypeScript, compiled to CommonJS in `dist/` |
| Pydantic | Zod 4, used for HTTP bodies and for model JSON |
| Vercel | Not used. One Node process, with a Render/Docker configuration checked in and not yet deployed to a public URL |
| Live model as the only path | Mock mode is the default and the judge path. Live Gemini is optional and server-side |

No file in this repository implements Next.js, FastAPI, or Pydantic. Do not describe the proposal stack as the stack that was built.

## Request path

1. The browser posts the pasted text to `/api/project/review`.
2. Zod rejects an empty, short, or over-length request.
3. Mock mode scores the knowledge libraries and extracts with local rules. Live mode calls Gemini, then `server/services/evidence.ts` checks quotations.
4. `server/services/contradictionDetector.ts` looks for known conflicting pairs.
5. Questions are capped at 8 and ordered Critical, Important, Optional.
6. `server/services/reviewOrchestrator.ts` builds the draft locally. Unresolved fields are the string `To be confirmed`.
7. The session stores the request, requirements, and questions. The browser keeps the editable copy.

An answer calls `/api/project/answer`, which re-extracts with that answer and returns a fresh review pack. The client merges it and keeps manual edits that differ.

## Security boundaries that match this design

- The Gemini key is read from the environment and sent as `x-goog-api-key`. The built client is tested so the bundle does not contain `GEMINI_API_KEY`.
- Rate limits live in this process. Behind one reverse proxy, set `TRUST_PROXY=1` so the limit uses the client address Express derives from `X-Forwarded-For`. Leave it unset on a machine that is reached directly, or a client can spoof the header.
- HTTPS is terminated by the host. This process does not serve TLS itself.
