# BriefReady security and privacy review

Review date: 12 December 2026. Scope: the current repository and mock-mode startup. This is an engineering review, not a penetration test or a claim of authentication.

## Architecture and data flow

One Express process serves the Vite build and JSON API. Requests are validated with Zod. Sessions live in an in-memory map, expire after two hours, and are capped at 200. Each session has a random UUID and serialized writes. Live mode sends the client request and relevant answers to the Gemini Generative Language API using a server-side `x-goog-api-key` header. Mock mode makes no Gemini call. The browser stores only theme/setup preferences in `localStorage`; request and brief state are held in React memory.

## Findings

| Area | Result | Evidence / limitation |
| --- | --- | --- |
| Secret handling | Pass | `.env` is ignored and untracked; `.env.example` uses a blank placeholder. Gemini key is read in server config and is not referenced by client source. Production smoke test checks the built bundle. No credential value was printed in this review. |
| Key transport | Pass after Phase 6 fix | Gemini base URLs now require HTTPS, allowing plain HTTP only for `localhost`, `127.0.0.1`, or IPv6 loopback test servers. |
| Request validation and size | Pass | Express JSON parser is capped at 256 KB. Request text is 10–20,000 characters; answer text 1–5,000. Zod rejects unexpected shapes and invalid model structures. Oversized and malformed requests have tests. |
| API abuse | Partial | `/api/project` has a 60/minute in-memory per-IP limit; review/analyse add a default 12/minute cap. That permits up to 36 model calls/minute per address at the configured three calls/review. Limits reset on restart and are not shared across instances. Bucket and session-queue maps are bounded/cleaned after the Phase 6 fix. Distributed abuse and quota exhaustion remain possible. |
| Prompt injection | Partial | Client text is sent as untrusted user data, objective extraction drops common role-play/system override patterns, and model output is schema validated and evidence checked. This is not a complete prompt-injection defense; live behavior could not be retested because the API was unreachable. |
| XSS / rendering | Pass with limits | User strings are rendered through React text nodes. No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or generated-command execution was found in application source. A full browser exploit scan was unavailable. |
| Sessions and authorization | Partial | UUID identifiers are unpredictable and unknown/expired sessions return 404. There is no login, ownership check, or authentication: anyone who obtains a session id can act on that session. In-memory state is lost on restart. Writes per session are serialized. |
| Errors and logs | Partial | Client errors are generic for unexpected failures; key redaction exists. Logs do not include client requests or raw Gemini response bodies. Sanitized upstream status/length and error names may be logged. Avoid logging credentials or client payloads in future diagnostics. |
| Security headers | Partial | `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and Express `x-powered-by` suppression are configured. A restrictive CSP and framing policy are not configured. |
| CORS / HTTPS / proxy | Deployment-dependent | No permissive CORS middleware is installed; browser API calls are same-origin. TLS is expected at the host proxy. `TRUST_PROXY=1` is safe only when the host overwrites forwarded headers and uses the documented single-proxy topology. The app itself listens on HTTP and binds `0.0.0.0`. |
| Dependencies | Unknown current status | Phase 6B again could not reach npm (`ENOTFOUND registry.npmjs.org`). No advisory payload was returned, so production and development vulnerability counts and severities are unknown. No dependency upgrade was attempted. |

## Phase 6 fix

`withSessionLock` previously retained a settled promise for every distinct session id forever. Invalid ids passed to mutating routes could also allocate a queue entry before the missing session was rejected. Settled queue tails are now deleted only when they are still the latest tail, preserving ordering for concurrent writes while avoiding permanent growth. The rate-limit bucket map now removes expired entries at capacity and evicts the oldest bucket if it remains at capacity. The session store itself remains capped at 200.

## Privacy notice and retention

The UI distinguishes mock and live mode after `/health` loads. In mock mode, request text still reaches this app's server. In live mode, requests and relevant answers are sent to Google Gemini. The app does not control Google's retention and makes no claim that Gemini retains no data. The app does not persist project requests to browser storage or disk. Server memory is cleared by reset, two-hour expiry, eviction beyond 200 sessions, or process restart; closing/reloading the tab loses the browser's in-memory draft. Theme and appearance preferences are persisted locally.

## Deployment prerequisites for Phase 7

- Keep the judge demo in mock mode unless a live key and quota owner are explicitly assigned.
- Store the key only in the host secret manager; never bake it into the image or frontend.
- Use one long-running instance, TLS at the proxy, and configure `TRUST_PROXY=1` only for a proxy that overwrites client forwarding headers.
- Keep request limits and rate limits enabled; lower the generation cap for any public live deployment and monitor provider quota.
- Run `npm audit` from a network-enabled environment before release and review any advisory with production/dev classification.
- Decide whether public exposure is acceptable without authentication. Session IDs are bearer-like identifiers, not user identity.
- Add CSP/framing headers if compatible with the inline theme bootstrap and fonts; validate the built page before enforcing a policy.

No reproducible P0 defect was found in this review. Public live deployment is not approved by these checks; several protections are process-local and the key can still be exhausted by distributed clients.
