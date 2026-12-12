# Deployment

BriefReady needs one Node process that keeps serving. In-memory sessions do not survive a move to another instance, and they do not survive a restart.

## Host choice

| Option | Fit |
| --- | --- |
| Vercel serverless | Poor. Each invocation can be a new instance, so the session from Generate brief is gone when the judge saves an answer |
| One container or web service | Matches the code. `Dockerfile` and `render.yaml` describe that service |
| Several instances behind a load balancer | Poor, unless sessions move to a shared store. That store is not built |

The judge-facing configuration is mock mode. `MOCK_MODE=true` needs no API key in the browser and no key on the server. Live Gemini stays an operator setting: put `GEMINI_API_KEY` in the host environment and set `MOCK_MODE=false`. Do not bake the key into the image. `.dockerignore` excludes `.env`.

HTTPS is the platform certificate in front of this HTTP server. Nothing in the app terminates TLS.

## Render blueprint

`render.yaml` defines one Docker web service named `briefready`, health check `GET /health`, `MOCK_MODE=true`, `TRUST_PROXY=1`, and `numInstances: 1`.

Connecting the GitHub repository to Render, and making the repository public, was not done in this phase. There is no public site URL to open.

## Run the same container locally

Docker is required.

```bash
docker build -t briefready .
docker run --rm -p 3000:3000 -e MOCK_MODE=true -e PORT=3000 briefready
```

Then open `http://localhost:3000`. `GET /health` should return `"mode": "mock"`.

The result of the container build in this phase is at the bottom of this file.

## What was checked

| Check | Result on 12 December 2026 |
| --- | --- |
| Production build (`npm test`, which runs `tsc` and `vite build`) | Recorded after the command at the end of this file |
| Environment sample | `.env.example` lists the variables. Empty key and `MOCK_MODE=true` start the app |
| HTTPS | Not verified. No public host was deployed. Local and container traffic is HTTP |
| Frontend to backend | Same origin. The built page calls `/api` and `/health` on the Express server. Vite’s dev proxy is only for `npm run dev` |
| Health | `GET http://127.0.0.1:3000/health` on the local mock server returned `{"status":"ok","mode":"mock","model":null}` |
| Live Gemini | Measured locally in [QA-REPORT.md](QA-REPORT.md). The public configuration does not call Gemini |
| Rate limiting | The functional test sends 13 reviews to one server and expects the 13th to be HTTP 429. Default cap is 12 a minute for review and analyse |
| Error handling | Automated tests cover validation, expired sessions, generic 500s, and stubbed Gemini failures |
| Sessions | In-memory, 2 hour TTL, 200 cap, per-id lock. A restart drops them. Two concurrent reviews receive different ids |
| Mobile | At a 390px viewport the columns stack. `documentElement.scrollWidth` was 390, so the page did not overflow sideways. Screenshot: `docs/screenshots/briefready-mobile.png` |
| Secrets in the client bundle | `tests/smoke.test.mjs` fails the build if the script contains `GEMINI_API_KEY` |
| Judge setup | Mock mode needs no key. A judge does not configure Gemini to use the demo |

## Links that are not live

| Link | Status |
| --- | --- |
| `https://github.com/Ethical-Coderss/BriefReady` | `git remote` points here. An unauthenticated fetch on 12 December 2026 returned HTTP 404, so the repository is not publicly readable |
| Public deployed website | Not created. No Render, Railway, or Fly account was available in this environment |

## What this phase actually ran

`npm test` on 12 December 2026: production `tsc`, Vite build, then 40 tests passed and 0 failed. The built client bundle has no `GEMINI_API_KEY` string.

The built server was started with `MOCK_MODE=true` on port 3010:

- `GET /health` returned HTTP 200 and `{"status":"ok","mode":"mock","model":null}`
- `GET /` returned HTTP 200 and the BriefReady page
- `POST /api/project/review` for “Build a modern website quickly.” returned HTTP 200, `meta.mode` `mock`, `meta.modelCalls` 0
- `POST /api/project/review` with `{}` returned HTTP 400
- The process log said it was listening on `0.0.0.0:3010`

`docker info` failed because the Docker daemon was not running (`dockerDesktopLinuxEngine` pipe missing). The image in `Dockerfile` was not built in this phase. The same `npm run build` output is what that image would run.
