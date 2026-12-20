# Interview Guide: HireHub (Portfolio Project 4)

> The code shows **what** exists. This guide records **why**, what was left out, and the trade-offs, so every decision can be explained in an interview.
> Written **alongside** the code, phase by phase.

**Progress:** Phase 0 (planning) ✅ · Phases 1–8 ✅ · Deployed ✅ (2026-12-19): https://hirehub-jcva.onrender.com (Render, Singapore + MongoDB Atlas M0, Mumbai; email via Brevo). Live checks, browser review and Lighthouse done.

---

## 1. Overview
**What it does:** a job portal with two sides. Recruiters use a server-rendered portal to post, edit and close jobs, see who applied (ranked by skill match), change application status and download résumés. Applicants (or any client: a mobile app, Postman, the Project 5 React app) use a JSON REST API to register, search jobs, apply with a PDF résumé and track their applications. Status changes trigger emails.

**Who it's for:** recruiters and job seekers; for hiring managers, evidence of backend and database skill (two auth models, schema design, uploads, email, logging, API docs, tests).

**Main user flows:**
- *Recruiter:* register (or log in) → dashboard (open jobs, application counts, latest applications) → post a job (title, description, location, type, required skills, salary range) → open a job to see applicants ranked by skill match → shortlist / reject / hire (the applicant is emailed) → download a résumé → close the job when it's filled.
- *Applicant (API):* `POST /api/auth/register` (gets a JWT) → `GET /api/jobs?search=&location=&skills=&type=&page=&limit=` → `GET /api/jobs/:id` → save interesting jobs → `GET /api/jobs/recommended` (top matches for their skills) → apply with a PDF résumé → `GET /api/applications/me` to follow the status.

---

## 2. Architecture
**One Express app, two architectures** (planned):

```
Browser (recruiter) ──cookies──▶  /            MVC: routes/web → controllers/web → models → EJS views
API client (applicant) ─Bearer─▶  /api         REST: routes/api → controllers/api → models → JSON
                                  /api-docs    Swagger UI (OpenAPI spec)
Shared: models (Mongoose) · services (email, files, events) · middleware (auth, validation, errors, logging) · lib (pure logic)
```

**Why both:** a recruiter dashboard is internal, form-heavy and used from a browser, so server-rendered pages with a session cookie are simple and need no client framework. Applicants may use any client (web, mobile), so a stateless JSON API with JWT is the right contract.

**Folder structure:**
```
src/
  app.js            builds the Express app (no listen, so tests can start it on port 0)
  server.js         connects MongoDB first, then listens; graceful SIGTERM shutdown
  config/           build-config.js (pure env validation), index.js (dotenv + fail fast),
                    logger.js (Winston), database.js (Mongoose connection with timeouts)
  errors/           AppError and its subclasses (400, 401, 403, 404, 409, 413, 429, 503)
  middleware/       request logger, security headers, not-found, central error handler, …
  models/           Mongoose schemas (shared by both sides)
  controllers/web   portal controllers (render EJS)     controllers/api  API controllers (JSON)
  routes/web        portal routes                       routes/api       API routes
  services/         email, GridFS files, events, Socket.io
  lib/              pure logic with no Express/Mongoose (ranking, workflow, pagination, heap…)
  views/            EJS: layouts/, partials/, pages/, errors/
  docs/             hand-written OpenAPI spec
public/             CSS, client JS, images (Bootstrap is served from node_modules)
tests/unit          pure-logic tests (no database; run on Render's build)
tests/integration   real HTTP against app.listen(0) and the local hirehub-test database
```

**Request pipeline (order matters):** security headers → request logger (request id) → static files (before sessions, so CSS needs no session lookup) → body parsers with 100 kB limits → `/healthz` → `/api` routes → portal routes → 404 → error handler.

---

## 3. Database design
```
Recruiter 1 ──< Job 1 ──< Application >── 1 Applicant
                 ^                              │
                 └──────── savedJobs[] ─────────┘   (many-to-many: saved jobs)
Application.resume.fileId ──▶ GridFS bucket "resumes" (resumes.files + resumes.chunks)
Session (recruiter logins, TTL index)
```

| Collection | Key fields | Indexes | Notes |
|---|---|---|---|
| `recruiters` | name, email, password (bcrypt, `select: false`), company | `email` unique | Password plugin shared with applicants |
| `applicants` | name, email, password, headline, location, skills[], savedJobs[ref Job] | `email` unique | Skills stored lower-case and unique (a setter), max 30; savedJobs max 200 |
| `jobs` | title, description, location, salary {min, max, currency}, skills[], type, status, recruiter (ref), closedAt, timestamps | text (title ×5, description ×1); `{status, createdAt}`; `{status, skills}`; `recruiter` | `pre('validate')` checks min ≤ max; at least one skill |
| `applications` | job (ref), applicant (ref), resume {fileId, filename, size}, coverLetter, status, history[{status, at}], timestamps | `{job, applicant}` **unique**; `{applicant, createdAt}` | No double-applying is a database guarantee |
| `sessions` | _id (session id), data (JSON string), expires | TTL on `expires` | MongoDB deletes expired sessions itself |
| `resumes.files` / `resumes.chunks` | GridFS metadata and 255 kB chunks | (GridFS's own) | Survive Render restarts |

**Reference vs embed.** Jobs reference their recruiter and applications reference both job and applicant: those things change independently (a company renames itself) and are queried on their own. An application's status history is *embedded*: it belongs to one application, is always read with it and stays small.

**Why `savedJobs` lives on the applicant.** It's always read from the applicant's side ("my saved jobs"), is bounded (200) and needs no data of its own. If we needed "how many people saved this job" at scale, a separate `saves` collection with an index on `job` would be better.

**Two validation layers.** express-validator checks requests (Phases 3–5); the schemas check again (required, lengths, enums, email format, salary range), so a code path that skips the first layer (the seed script, a future admin tool) still can't save bad data.

---

## 4. API reference
The full, interactive reference is Swagger UI at `/api-docs` (spec at `/api-docs.json`). Errors always look like `{ "error": { "code", "message", "details?" } }`.

| Method | Path | Auth | Success | Notes |
|---|---|---|---|---|
| POST | `/api/auth/register` | – | 201 `{ token, tokenType, expiresIn, applicant }` | 400 invalid fields, 409 email taken |
| POST | `/api/auth/login` | – | 200 same shape | 401 one message for every failure, 429 + `Retry-After` |
| GET | `/api/jobs` | – | 200 `{ data, page, limit, total, totalPages, hasNextPage, hasPrevPage }` | `search` (text, by relevance), `location` (contains), `skills` (comma list, all required), `type`, `page` ≥ 1, `limit` 1–50; open jobs only |
| GET | `/api/jobs/:id` | – | 200 `{ data }` | Closed jobs shown with `status: "closed"`; 400 bad id, 404 |
| GET | `/api/jobs/recommended` | Bearer | 200 `{ data: [job + match{score, matched, missing}] }` | `limit` 1–20 (default 10); skips jobs already applied to |
| POST | `/api/jobs/:id/save` | Bearer | 201 saved / 200 already saved | 404 no job, 409 over 200 saved |
| DELETE | `/api/jobs/:id/save` | Bearer | 204 | Idempotent |
| GET | `/api/applicants/me` | Bearer | 200 `{ data }` | |
| PATCH | `/api/applicants/me` | Bearer | 200 `{ data }` | name, headline, location, skills only |
| GET | `/api/applicants/me/saved-jobs` | Bearer | 200 `{ data, total }` | Newest saved first |

| POST | `/api/jobs/:id/apply` | Bearer | 201 `{ data: application }` | multipart: `resume` (PDF ≤ 2 MB, checked by its bytes), `coverLetter` ≤ 3,000; 400 not a PDF / missing, 404, 409 closed or already applied, 413 too big |
| GET | `/api/applications/me` | Bearer | 200 `{ data, …page meta }` | `status`, `page`, `limit`; newest first |
| GET | `/api/applications/:id` | Bearer | 200 `{ data }` | Own applications only (404 otherwise) |

**Other routes:** `GET /api` (index), `GET /api-docs` (Swagger UI), `GET /api-docs.json` (OpenAPI 3.0.3), `GET /healthz` (Render health check: 200, or 503 when the database is down), `GET /ops` (basic auth, owner only).

**Postman:** `docs/postman/HireHub.postman_collection.json` (v2.1, generated by `npm run postman`): every API route, a test script on every request, `baseUrl` / `token` / `jobId` / `applicationId` variables; "Log in (demo applicant)" stores the token. A unit test checks the collection calls only real routes and covers all of them.

**Portal routes (HTML, session + CSRF):** `GET/POST /register`, `GET/POST /login`, `POST /logout`, `GET /dashboard`, `GET /jobs/new`, `POST /jobs`, `GET /jobs/:id` (applicants ranked), `GET/POST /jobs/:id/edit`, `POST /jobs/:id/close`, `POST /jobs/:id/reopen`, `POST /applications/:id/status`, `GET /applications/:id/resume`.

**Events (Node EventEmitter):** `application.created` → confirmation email + Socket.io `application:new` to room `recruiter:<id>`; `application.statusChanged` → status email.

---

## 5. Technical decisions
Planning decisions (details in PROJECT_SPEC Part B):

| Decision | Alternatives | Why |
|---|---|---|
| Sessions for recruiters, JWT for applicants | One auth model for both | The brief's point: a browser portal suits a server-side session (easy logout, no token handling in pages); API clients suit a stateless token in a header |
| Custom Mongo session store | Default MemoryStore; connect-mongo | MemoryStore leaks and loses every login on restart (Render restarts often); connect-mongo isn't a course tool, and a store is a small class |
| Own CSRF middleware for portal forms | None; csurf | Cookie logins are open to cross-site form posts; csurf is deprecated and not in the course |
| Local MongoDB for dev/tests, Atlas for production | Atlas everywhere; in-memory Mongo for tests | No account needed until deploy; tests run against real Mongo behaviour; production data is never touched by tests |
| Integration tests with `app.listen(0)` + `fetch` | supertest | Course tools only; `fetch` is built into Node |
| Hand-written OpenAPI object + a test that every route is documented | swagger-jsdoc comments | Not in the course; the test turns "documented" into a fact |
| Security headers by own middleware | helmet | Not in the course; the same approach as Project 3 |

---

## 6. What we didn't use and why
| Not used | Why |
|---|---|
| React front end | The focus here is the backend; any client (Swagger UI, Postman, a future app) can use the REST API. (Project 5, TaskSync, is a separate React app with its own API, not a HireHub front end) |
| SQL (MySQL/PostgreSQL) | Jobs and applications are flexible documents; MongoDB is the course database |
| Redis | Not needed at this scale; would cache job search and hold the login limiter's counters across instances |
| TypeScript | Not practised in the course |
| GraphQL | REST is what the course covers, and the brief asks for it |
| Docker, microservices | One small service; Render builds from the repo |
| Nginx, PM2, EC2 | Course topics for self-hosting; Render runs and restarts the process itself |

---

## 7. DSA in the project
| Where | Structure / algorithm | Complexity | Why this and not the obvious alternative |
|---|---|---|---|
| `src/lib/ranking.js` `matchSkills` | Hash set of the skills to look in | O(s) for s required skills (each `Set.has` is O(1)) | `array.includes` inside a loop is O(s × t) |
| `rankApplications` | Score every application, then sort by score, then earliest application | O(n·s + n log n) | The recruiter sees every applicant, so a full sort is needed anyway |
| `topMatchingJobs` | **Min-heap of size k** (`src/lib/min-heap.js`) over a database cursor | O(n log k) time, O(k) memory | Sorting all n candidates costs O(n log n) time and O(n) memory, though only k are shown. The heap's root is the weakest of the current best k, so each new job is one comparison with the root and, if better, one `replaceTop` (O(log k)) |
| `src/lib/pagination.js` | skip/limit | O(skip + limit) per page: MongoDB walks past skipped documents | Page numbers are what users want and lists are short; a cursor ("after id X") is O(limit) and is the fix for deep pages |
| `src/lib/attempt-limiter.js` | `Map` with insertion order | O(1) per check; pruning evicts oldest first | A Map keeps insertion order, so "oldest first" needs no extra structure |
| `src/lib/status-workflow.js` | State machine as a `Map` of allowed transitions | O(1) | Encodes the rules as data; a plain object would accept `__proto__` (challenge #5) |

A unit test checks the heap against brute force ("score all, sort, take k") on 300 random jobs, so the faster version is proven to give the same answer.

---

## 8. Security, testing and deployment
**Configuration and secrets (Phase 1).** `src/config/build-config.js` is a pure function from environment variables to a frozen config object. Development and tests get working defaults so a fresh clone runs with no `.env`; production gets none, and a missing or short (< 32 chars) secret stops start-up with a list of every problem. Tests read only `TEST_MONGODB_URI`, which must be local and end in `-test`, so a test run can never empty the developer's or production's database.

**Security headers (Phase 1).** Own middleware instead of helmet: CSP `'self'` only (Bootstrap and the Socket.io client are served from this origin), `frame-ancestors 'none'`, `nosniff`, referrer policy, permissions policy, HSTS only over HTTPS. `x-powered-by` is off.

**Errors (Phase 1).** Controllers throw `AppError` subclasses; one error middleware translates library errors (Mongoose validation → 400, bad ObjectId → 404, duplicate key → 409, Multer size → 413, malformed JSON → 400, oversize body → 413, JWT errors → 401) and answers JSON for `/api`, an error page for the portal. Unknown errors log the stack and return only "Something went wrong" plus a request id in production.

**Logging (Phase 1).** Winston: coloured console locally, JSON on the console in production (Render keeps it), rotating files in `logs/` locally. A redaction format replaces passwords, tokens, cookies and CSRF tokens anywhere in a log entry. Every request gets an id (`X-Request-Id`) and one log line with method, path (not the query string), status and time. The last 50 warnings/errors are kept in memory for the `/ops` page.

**Recruiter sessions (Phase 3).** express-session with the custom Mongo store; cookie `hirehub.sid` is `httpOnly`, `SameSite=Lax`, `Secure` in production, 8 hours rolling. `saveUninitialized: false`, so anonymous visitors create no session documents. `req.session.regenerate()` at login (no session fixation); `destroy()` and clearing the cookie at logout. Portal pages send `Cache-Control: no-store`.

**CSRF (Phase 3).** Own middleware, "signed double submit": a random 32-byte token in a signed, `httpOnly` cookie (cookie-parser) and in a hidden `_csrf` field of every form; unsafe requests must send both, compared with `crypto.timingSafeEqual`. Rotated at login and logout. Why a cookie rather than the session (a change to plan B7): anonymous forms (login, register) are protected without creating a session per visitor. The API needs no CSRF token: it reads `Authorization: Bearer`, which a browser never adds by itself.

**Login protection (Phase 3).** `src/lib/attempt-limiter.js` (pure, injectable clock) counts failures in a 15-minute window: 5 per IP + email, 30 per IP. Blocked logins get 429 with `Retry-After`. Same "Invalid email or password" message, and the same bcrypt work (a dummy hash) for unknown emails, so neither the text nor the response time reveals which emails exist. Memory is capped at 10,000 keys.

**Authorisation (Phase 3).** Every job query includes `recruiter: req.recruiter._id`; another recruiter's job answers 404 (not 403), so ids reveal nothing. Forms are copied field by field from `matchedData()`, so posting `status=closed` or `recruiter=…` changes nothing. The post-login redirect (`next`) only accepts a local path (`/x`, never `//evil.example`).

**Injection (Phase 3).** Every input rule starts with `isString()`, so repeated form fields (arrays) and JSON objects such as `{ "$gt": "" }` are refused before they reach a query; urlencoded forms are parsed with `extended: false` (no nested objects). Output is escaped by EJS (`<%= %>`), never on input.

**Uploads (Phase 5).** Multer with memory storage (nothing on disk), limits: 1 file, 2 MB, 5 fields, 10 kB per field. Three checks: the client's MIME type and `.pdf` name (cheap, fakeable), then the first bytes must be `%PDF-` (an `.exe` renamed to `.pdf` fails). Authentication runs **before** Multer, so anonymous requests can't make the server buffer 2 MB. Files go to GridFS; download names are sanitised (no quotes, slashes or accents) and sent as `attachment` with `nosniff`, so a hostile PDF never renders inside the portal's origin.

**Email (Phase 5).** Nodemailer with 10/10/20-second connection/greeting/socket timeouts. Production: SMTP on port 2525 (Render's free plan blocks 25/465/587), login verified at start-up and logged. Development: an Ethereal inbox with preview links; offline, emails are logged instead. Tests: a JSON transport that keeps messages in memory. Emails are sent by event listeners after the response; failures are logged and never break the request. User values are HTML-escaped in templates; logs record only subject and message id.

**Live updates (Phase 5).** Socket.io on the same HTTP server and port. The handshake runs the portal's own session middleware (`io.engine.use`), so only logged-in recruiters connect, each into a private room; anonymous sockets are disconnected. The client script uses `textContent` only, so names can't inject HTML; the payload has no email addresses.

**API docs (Phase 6).** A hand-written OpenAPI 3.0.3 object (`src/docs/openapi.js`) served by swagger-ui-express with the JWT "Authorize" button. A test lists Express's real API routes from the router stack and requires the spec to document exactly those (no missing, no extra), checks every `$ref` resolves, every path parameter is declared and protected routes declare `bearerAuth`. Only `/api-docs` allows inline styles (Swagger UI's page needs them); scripts stay `'self'`.

**Ops page (Phase 6).** `/ops` (express-basic-auth, constant-time compare, both checks always run) shows environment, database state, uptime, memory, email transport, document counts and the last 50 warnings/errors kept in memory by a Winston stream transport. Off (404) unless `OPS_USER`/`OPS_PASSWORD` are set; 10 failed attempts lock it for 15 minutes; `no-store`. Basic auth sends the password on every request, so it's acceptable only over HTTPS and for one admin.

**Logging review (Phase 6).** Every log call was checked: logs carry ids, statuses, paths and email subjects, never passwords, tokens, email addresses, cookies or file contents; the MongoDB URI is logged with credentials masked. A unit test checks the redaction format on nested objects and arrays.

**Failure paths (Phase 7).** MongoDB connection errors (`MongoNotConnectedError`, server-selection and network errors) become **503** "temporarily unavailable" instead of a vague 500; `/healthz` answers 503 `degraded`; pages that need no data (login) still render; queries fail within the 5-second server-selection timeout rather than hanging. Tested by disconnecting the database under a running app.

**Deployment (Phase 8).** A Render Blueprint (`render.yaml`): one free Web Service, build `npm ci && npm run test:unit` (a gate that needs no database), start `node src/server.js`, health check `/healthz`, Node 24. `SESSION_SECRET` and `JWT_SECRET` are generated by Render (`generateValue`); the Atlas URI, SMTP login and ops credentials are typed into the dashboard (`sync: false`), never committed. `APP_URL` falls back to Render's own `RENDER_EXTERNAL_URL`. In production: `trust proxy` (3 hops on Render, measured) so `req.secure` and `req.ip` are right behind Render's proxy, `Secure` cookies, HSTS, JSON logs on the console. Atlas network access is 0.0.0.0/0 because Render's free plan has no fixed outbound IPs; the database user's strong password is the protection. Rehearsed from a fresh clone (only committed files): install, all tests, and a production-mode start.

**Testing (Phase 1, 7).** 149 tests (55 unit, 94 integration), listed by area in `TESTING.md`. `node:test` + `node:assert/strict`. Integration tests start the real app on a random port and use Node's `fetch` through a small client with a cookie jar (`tests/helpers`). Test files run one at a time (`--test-concurrency=1`) because they share one database.

---

## 9. Known limitations and scaling
| Limitation | Why it's acceptable now | What I'd do at scale |
|---|---|---|
| Login limiter counters live in one process's memory | One Render instance; resets on restart | Redis (shared, with TTL keys), plus per-account lockout or CAPTCHA |
| Socket.io rooms are per process | One instance | Socket.io Redis adapter, sticky sessions |
| JWTs can't be revoked before expiry (1 day) | Short-ish life, account deletion checked per request | Short access tokens + server-side refresh tokens, or a `tokenVersion` claim |
| Events are in-process: an email is lost if the process dies right after the response | Emails are notifications, the data is saved | A durable queue (MongoDB-backed job collection or a broker) with retries |
| Log files are lost on Render's temporary disk | Console logs are kept by Render; `/ops` shows recent problems | Ship logs to a log service |
| skip/limit pagination walks skipped documents | Short lists, page numbers wanted | Cursor pagination (`createdAt`, `_id` after X) |
| `$text` search: whole words and stems, no typos or partial words | Good enough for titles and descriptions | Atlas Search (fuzzy, autocomplete) |
| Ranking is a simple share of required skills | Explainable to recruiters | Weights (must-have vs nice-to-have), synonyms ("js" = "javascript") |
| Résumés in GridFS inside Atlas's 512 MB free tier (~250 at 2 MB) | Demo scale | Object storage with signed URLs; virus scanning |
| Multer keeps uploads in memory (2 MB × concurrent uploads) | Auth runs first; low traffic | Stream straight into GridFS |
| Free Render service sleeps when idle (first request ~1 minute) | Portfolio project | Paid instance |
| Applicants have no web UI | The brief: backend focus; applicants use the documented REST API (Swagger UI, Postman) | A React applicant app could be added later on the same API |

---

## 10. Challenges and fixes
| # | Challenge | Cause | Fix |
|---|---|---|---|
| 1 | Planning: the brief stores résumés as a "path" and sends email with Nodemailer, but Render's free plan wipes the disk on restart and blocks SMTP ports 25/465/587 (since Sept 2025) | Hosting constraints, not code | Decided with the owner: GridFS for files (inside MongoDB, survives restarts) and free SMTP on port 2525, with a free fallback (PROJECT_SPEC B-Q1, B-Q2). Lesson: check the host's limits before designing file and email features |
| 2 | Phase 1: npm installed Mongoose 9, Express 5, EJS 7 and dotenv 18, newer than most tutorials | Major versions changed APIs: Mongoose 9 `pre('save')` hooks no longer receive `next`; Express 5's `req.query` is a getter re-parsed on each read, so validators can't write sanitised values back into it; dotenv 17+ prints a banner on every load | Read the installed packages' type definitions before writing code; hooks are `async function`s that return or throw; controllers read input only through express-validator's `matchedData()`; `dotenv.config({ quiet: true })`. Lesson: check the installed major version, not the tutorial's |
| 3 | Phase 1: a missing database could hang start-up | Mongoose waits 30 s by default to find a server, with no message | `serverSelectionTimeoutMS: 5000`, connect before `listen`, and a clear "Is it running, and is MONGODB_URI right?" error with exit code 1 (checked by starting with a wrong port) |
| 4 | Phase 2: `npm run seed` printed nothing and did nothing | The "am I run as a script?" check compared `import.meta.url` (spaces encoded as `%20`) with `process.argv[1]` (real spaces); the project folder's name has spaces | Compare `fileURLToPath(import.meta.url)` with `path.resolve(process.argv[1])`. Lesson: never build or compare file URLs by string concatenation |
| 5 | Phase 2: the status-workflow test "refuses unknown statuses" crashed with `TRANSITIONS[current] is not iterable` | The transitions were a plain object; `TRANSITIONS['__proto__']` returns `Object.prototype`, which is truthy, so a crafted status got past the "known status?" check | A `Map` (only its own keys exist). Lesson: never index a plain object with user input; a negative test with `__proto__` found it before any route used it |
| 6 | Phase 3: the job description kept its line breaks with an inline `style="white-space: pre-line"`, which the CSP (`style-src 'self'`) would block in the browser | Inline style attributes count as inline styles under CSP | A `.text-pre-line` class in `site.css`, and a check that no view contains `style="`. Lesson: a strict CSP shapes how views are written, not only which scripts load |
| 7 | Phase 4: saving a job twice answered 201 both times instead of 201 then 200 | `timestamps: true` makes Mongoose add `$set: { updatedAt }` to every `updateOne`, so `modifiedCount` was always 1 even when `$addToSet` added nothing | Pass `{ timestamps: false }` for the bookmark updates. Lesson: framework defaults can change the meaning of a database result; check what was actually sent |
| 8 | Phase 4: unknown `/api/...` routes answered "Page not found" instead of the API message | Inside a router, `req.path` is relative to the mount point (`/nothing`, not `/api/nothing`) | Use `req.originalUrl`, and give the API router its own 404 so unknown API paths never pass through the portal's session middleware |
| 9 | Phase 5: `safeFilename('Résumé.pdf')` gave `Re-sume-.pdf` | `normalize('NFKD')` splits "é" into "e" + a combining accent, and the accent was then replaced by "-" | Strip combining marks (`\u0300–\u036f`) after normalising. Lesson: Unicode normalisation is two steps, decompose then drop the marks |
| 10 | Phase 5: Mongoose 9 warned that `findOneAndUpdate(..., { new: true })` is deprecated | Mongoose 9 aligns with the driver's `returnDocument` option | `{ returnDocument: 'after' }`; the test run is now free of warnings |
| 11 | Phase 6: `/ops` answered 500 for every request | express-basic-auth calls the authorizer with `(user, password)` only (a third argument is a callback in async mode), so `request.ip` crashed | Count failures in its `unauthorizedResponse(req)` hook (only when credentials were sent) and reset in a middleware after it. Lesson: read a library's callback signature instead of assuming the request is passed |
| 12 | Phase 7: with the database down, every request answered 500 "Something went wrong" | Connection errors from the driver weren't recognised, so the error handler treated them as bugs | Map them to 503 with a clear message (the real error is still logged) and test it with the database disconnected under a running app. Lesson: "the service is down" and "the code is wrong" need different status codes, so clients and health checks can react |
| 13 | Phase 7: the browser checks (responsive layout, keyboard, console, live toast, Lighthouse) couldn't run: the Chrome extension wasn't connected | Tooling, not code | Ran a scripted HTML audit of every page instead (CSP-blocked markup, labels, ids, headings) and measured every colour pair; the visual checks were listed as open in `TESTING.md`. Done after deployment once the extension connected (see 22) |
| 14 | Deploy: the live demo would email the seeded applicants (`…@hirehub.demo`) whenever a visitor shortlisted one | That domain can't receive mail, so every demo click would bounce at Brevo, and repeated bounces get free sending accounts suspended | `sendEmail` skips addresses on the demo domain and logs "Email skipped: demo address"; a unit test covers it. Lesson: think about what *visitors* will do to a public demo, not only real users |
| 15 | Deploy: on the live site the login limiter never blocked anyone: 7 wrong passwords in a row all got 401 instead of 429 | `trust proxy` was 1, but on Render a request passes Cloudflare → Render's load balancer → a local proxy. With 1 hop, `req.ip` was a Render-internal address that changed between requests, so failures were counted under different keys. Tests passed because they have no proxies | Measured the real chain with a short-lived diagnostic (only echoing the caller's own headers, then removed), set `trust proxy` to exactly 3 (configurable as `TRUST_PROXY_HOPS`), and added tests: 3 hops finds the client, 1 hop reproduces the bug, a faked address in front is ignored. Lesson: test the deployed configuration, not only the local one (the same lesson as Project 3, challenges 7–8) |
| 16 | Browser check: a new application updated the toast, the list and the job's row live, but the summary cards (Applications, New) kept the old numbers until a refresh | The live script only knew about the table and the list; the cards had no hook | Gave the two cards `data-stat` attributes and bumped them in `live-notifications.js`; re-checked in the browser (12 → 13, 9 → 10). Found only by watching the page, not by any automated test, which is why the manual checklist exists |
| 17 | Browser check: after shortlisting a demo applicant the message said "They have been emailed", but demo addresses are deliberately never emailed (challenge 14), and real emails go out in the background, after the redirect | The message was written before the demo-domain rule existed and assumed sending was instant | The message now says what really happens: "They will be emailed", or "This is a demo account, so no email is sent". Lesson: a new rule in one place can make text elsewhere untrue; user-facing messages are part of the behaviour |
| 18 | Deploy (Atlas): the quick-setup wizard created a database user with the **Atlas Admin** role, and its password showed in a screenshot shared during setup; later the replacement user's password showed in a terminal screenshot too | Atlas generates an all-powerful first user for convenience; screenshots of setup screens and terminals carry whatever is on them | Deleted the admin user and created `hirehub-app` with only read/write on data, and reset its password after the second leak. From then on the password was typed with `read -s` (hidden, not in shell history) and joined into the URI inside the command, so it never appeared on screen or in chat. Lesson: least privilege for the app's database user, and treat any secret that's been displayed as leaked |
| 19 | Deploy (Atlas): testing the connection string gave `SyntaxError: Missing semicolon` | The string was pasted inside the `mongosh` shell (the `test>` prompt), which expects JavaScript; also, Atlas's string had no database name, so data would have gone into the default `test` database | Run `mongosh '<uri>' --eval 'db.runCommand({ ping: 1 })'` from the normal shell prompt, with the URI in quotes (zsh treats `?` and `&` specially), and add `/hirehub` before the query string. Seeding then used the same URI for one command only (`MONGODB_URI=… npm run seed -- --remote`), so local development stayed on the local database |
| 20 | Deploy (Atlas): the wizard allowed only my home IP, but Render's free plan has no fixed outgoing IPs | IP allow-listing needs a known address | Allowed `0.0.0.0/0`, with permanent (not 6-hour temporary) status. The protection is then the 32-character random password, a least-privilege user and TLS (built into `mongodb+srv`). A paid plan would use Render's static IPs or private networking instead |
| 21 | Deploy (email): Brevo warned that a Gmail sender address would likely land in spam | Without my own domain there are no SPF/DKIM records proving that Brevo may send as that address | Accepted it (a domain costs money, and the brief says free only) and checked a real email: it arrived in the inbox. Brevo SMTP on port 2525, which Render's free plan doesn't block. Noted that the free SMTP key expires after 1 year or 90 days without use, with the steps to replace it |
| 22 | Browser checks: Chrome wouldn't make the window narrower than 1280 px, so phone and tablet layouts couldn't be checked by resizing | A browser/OS limit on the automated window | Loaded each page's HTML into an `<iframe srcdoc>` of exactly 360, 768 and 1024 px inside the same page. Media queries react to the frame's width, and because `srcdoc` is same-origin, our `frame-ancestors 'none'` / `X-Frame-Options: DENY` (which block framing by other sites) didn't get in the way. Then measured sideways overflow and small tap targets with a script, and looked at the phone views by eye |
| 23 | Browser checks: after a failed form submit, keyboard focus stayed at the top of the page | The error summary had `tabindex="-1"` and `role="alert"` but nothing ever focused it, and the CSP blocks inline scripts | Added `public/js/form-errors.js`, a 3-line external script that focuses `#error-summary` when present. Checked with the keyboard: focus lands on the summary, then Tab + Enter jumps to the field |
| 24 | Lighthouse: the portal pages scored 100 in all four categories, but `/api-docs` scored 77–96 | Everything lost was in Swagger UI's own page: no viewport tag or meta description in its template, its heading order, an unlabelled server dropdown, and about 1 MB of JavaScript | Left as is and documented in `TESTING.md`: it's a developer tool page, and fixing it would mean replacing the library's HTML. Lesson: read *why* a score is low before chasing it |

---

## 11. Likely interview questions
Complexity: 1 recall · 2 explain a choice · 3 how it works + trade-off · 4 deeper mechanics / debugging story · 5 design under constraints / scaling.

**Q1. Why does one app use both MVC and a REST API?** · *Complexity: 2/5*
They suit different clients. The recruiter portal is used in a browser and is mostly forms and tables, so the server renders the HTML and keeps the login in a session: no client-side framework, easy logout. Applicants may use a web app, a mobile app or Postman, so they get a stateless JSON API with a token in the header. Both share the same models and services, so the business rules live in one place.

**Q2. Why sessions on one side and JWT on the other?** · *Complexity: 3/5*
A session stores the login on the server and gives the browser only an id in an `httpOnly` cookie, so logout and revocation are instant, but it needs a store and CSRF protection. A JWT is signed and self-contained, so any server can check it without a lookup, which suits API clients; the trade-off is that it can't easily be revoked before it expires, so it's kept short-lived.

**Q3. Why does the app connect to MongoDB before it starts listening?** · *Complexity: 2/5*
So it never accepts requests it can't serve. If the database is missing, the process exits within 5 seconds with a clear message, and Render shows the deploy as failed instead of a live site that errors on every page.

**Q4. How does the app stop tests from wiping a real database?** · *Complexity: 3/5*
In test mode the config ignores `MONGODB_URI` completely and reads only `TEST_MONGODB_URI`, which must be on localhost and end in `-test`; anything else is refused at start-up. The trade-off is that tests need a local MongoDB, but they exercise real indexes and casting instead of a fake.

**Q5. Why is `app.js` separate from `server.js`?** · *Complexity: 2/5*
`app.js` only builds the Express app; `server.js` connects the database, listens and handles shutdown. Tests import `createApp()` and listen on port 0 (a random free port), so they can run without clashing with a dev server and without the production start-up steps.

**Q6. What does your error middleware do, and why one place?** · *Complexity: 3/5*
Controllers throw typed errors (`NotFoundError`, `ConflictError`…). One four-argument middleware turns them, and library errors such as a Mongoose `ValidationError`, a bad ObjectId or a duplicate key (11000), into one JSON shape `{ error: { code, message, details } }` for the API or an error page for the portal. Clients handle one format, and unknown errors never leak stack traces in production.

**Q7. How do you keep secrets out of logs?** · *Complexity: 3/5*
A Winston format walks every log entry's metadata and replaces keys such as `password`, `token`, `authorization`, `cookie` and `_csrf` with `[redacted]`. The request logger logs the path, not the query string. Redaction by key name is a safety net; the first rule is simply not to pass secrets to the logger.

**Q8. Why write security headers yourself instead of using helmet?** · *Complexity: 2/5*
Helmet isn't a course tool and the headers are a few lines. Serving Bootstrap and the Socket.io client from our own origin lets the CSP be `'self'` only, which blocks injected scripts. The cost is maintaining the list; a test checks the important headers on every response.

**Q9. How do you handle Render's SIGTERM?** · *Complexity: 3/5*
`server.close()` stops new connections and lets open requests finish, then the database connection is closed and the process exits 0. A 10-second timer (`unref`'d so it doesn't keep the process alive) forces exit if keep-alive connections never close.

**Q10. Why `node --test` and `fetch` instead of Jest and supertest?** · *Complexity: 2/5*
They're built into Node 22+, so there's nothing to install, and the course teaches them. The integration tests start the real app on a random port and send real HTTP requests, so cookies, headers and status codes are tested exactly as a client sees them.

**Q11. Why store skills in lower case with a Mongoose setter?** · *Complexity: 2/5*
Search, ranking and recommendations all compare skills. A setter runs on every write path (API, portal, seed), so "Node.js", " node.js " and "NODE.JS" become one value and comparisons are a plain equality or a Set lookup.

**Q12. How is double-applying prevented?** · *Complexity: 3/5*
A unique compound index on `{ job, applicant }`. Checking "has this person applied?" in code first isn't enough: two requests at the same moment can both pass the check. The index makes the second insert fail with error 11000, which the error middleware turns into a 409.

**Q13. Why is the password field `select: false`?** · *Complexity: 2/5*
So normal queries never load the hash, and it can't leak through a forgotten `toJSON` or a log line. Login asks for it explicitly with `.select('+password')`. The JSON transform also deletes it, as a second guard.

**Q14. Why bcrypt, and what is the cost factor?** · *Complexity: 3/5*
bcrypt is slow on purpose and salts every hash, so equal passwords get different hashes and a leaked database is expensive to crack. Cost 12 means 2¹² rounds (about 0.2 s per hash). Tests use cost 4 with the same code path, so hundreds of test logins stay fast. bcrypt only reads the first 72 bytes, so the validator caps passwords at 72.

**Q15. Why a hand-written session store instead of connect-mongo or MemoryStore?** · *Complexity: 3/5*
MemoryStore loses every login on restart and grows forever. express-session accepts any object with `get`, `set`, `destroy` and `touch`, so a small class over a Mongoose model is enough. A TTL index deletes expired sessions; `get` also checks `expires`, because the TTL monitor runs only about once a minute.

**Q16. What is GridFS and why use it for résumés?** · *Complexity: 3/5*
GridFS stores a file as metadata in `resumes.files` and 255 kB pieces in `resumes.chunks`, so files can exceed MongoDB's 16 MB document limit and are streamed in and out. Here it's used because Render's free disk is wiped on every restart; files in Atlas survive. The trade-off is database storage (Atlas free tier: 512 MB) and no CDN, fine for 2 MB résumés.

**Q17. When do you embed and when do you reference in MongoDB?** · *Complexity: 3/5*
Embed what belongs to one parent, is read with it and stays bounded (an application's status history). Reference what has its own life or is shared (the recruiter behind many jobs, the applicant behind many applications). Embedding saves a lookup; referencing avoids copies that go out of date.

**Q18. How does the seed script avoid wiping the wrong database?** · *Complexity: 2/5*
It refuses `NODE_ENV=production`, asks "Continue? (y/N)" with `readline`, and refuses any non-local database unless `--remote` is passed and the database name is typed back exactly.

**Q19. How does your CSRF protection work, and why does only the portal need it?** · *Complexity: 4/5*
The browser adds cookies to any request to our site, even one started by another site's form, so a cookie login alone can be abused. Each form carries a random token that also sits in a signed, httpOnly cookie; the server accepts a POST only if both match. Another site can make the browser send the cookie but can't read it, so it can't fill in the field. The API uses a Bearer token that a browser never attaches by itself, so cross-site requests arrive unauthenticated.

**Q20. Why regenerate the session at login?** · *Complexity: 3/5*
Session fixation: if an attacker can plant a session id in a victim's browser before login and the id stays the same afterwards, the attacker's copy becomes logged in. `regenerate()` issues a new id, so a planted one is worthless. A test plants an id and checks it changes.

**Q21. How does the login limiter work, and what are its limits?** · *Complexity: 4/5*
A class keeps a `Map` from key to `{ failures, windowStart }`. Five failures for one IP + email within 15 minutes block that pair; 30 failures from one IP block the IP; the response is 429 with `Retry-After`. A success clears the pair. The clock is injected, so tests move time instead of waiting. Limits: memory only (reset on restart, not shared between instances: Redis at scale), and an attacker with many IPs gets 5 tries per IP per account, which a per-account lock or CAPTCHA would address.

**Q22. How do you stop login responses from revealing which emails have accounts?** · *Complexity: 3/5*
One message for both cases, and for an unknown email the code still runs a bcrypt comparison against a dummy hash, so the response takes the same time. (Registration must say "already exists", which a limiter would also cover.)

**Q23. Why 404 and not 403 for another recruiter's job?** · *Complexity: 2/5*
403 confirms that the id exists. Every query is scoped to the logged-in recruiter (`{ _id, recruiter }`), so someone else's job simply isn't found.

**Q24. What is mass assignment and how is it prevented?** · *Complexity: 3/5*
Passing `req.body` straight to `Model.create()` lets a client set any field, for example `status: 'hired'` or someone else's `recruiter` id. Controllers only use `matchedData()`, the fields a validation rule declared, and copy them one by one; the recruiter id comes from the session. A test posts extra fields and checks they're ignored.

**Q25. How do you prevent an open redirect after login?** · *Complexity: 2/5*
The `next` value must match a local path (`/` followed by anything but another `/` or `\`); otherwise the user goes to `/dashboard`. `//evil.example` is a protocol-relative URL to another site, so it's refused.

**Q26. Express 5: why are there no try/catch blocks in async controllers?** · *Complexity: 3/5*
Express 5 catches a rejected promise from a handler and passes the error to `next()`, so a thrown `NotFoundError` reaches the error middleware by itself. In Express 4 an async error was an unhandled rejection unless wrapped. Controllers only catch errors they handle specially (duplicate email → re-render the form).

**Q27. What's in your JWT, and how is it checked?** · *Complexity: 3/5*
`{ sub: applicantId, role: 'applicant', iss, aud, iat, exp }`, signed with HS256 and a 32+ character secret. Verification pins `algorithms: ['HS256']` (refusing `none` and algorithm swaps), checks issuer, audience and expiry, then loads the applicant, so a deleted account's token stops working at once. There's no personal data in the token: it is only base64, readable by anyone who has it.

**Q28. JWTs can't be revoked: how would you handle logout or a stolen token?** · *Complexity: 4/5*
Today a token lives 1 day and logout means the client forgets it. To revoke: short access tokens (15 min) plus a refresh token stored server-side that can be deleted; or a `tokenVersion` on the applicant, put in the token and bumped on password change or "log out everywhere". Both add a lookup, which this API already does per request.

**Q29. How does job search work, and what does the text index give you?** · *Complexity: 3/5*
`buildJobSearch` (pure) makes the filter: `status: 'open'`, `$text` for `search` (sorted by `textScore`, title weighted 5×), an escaped case-insensitive regex for `location`, `$all` on normalised `skills`, an exact `type`. The text index handles stemming and stop words; the alternative, a regex on title and description, can't use an index and doesn't rank by relevance.

**Q30. How do you protect MongoDB queries from injection?** · *Complexity: 4/5*
Three layers: every input rule starts with `isString()`, so JSON objects like `{ "$gt": "" }` and repeated query keys (arrays) get a 400; Express 5's simple query parser never builds objects from `?a[$ne]=x` (it's a literal key, a test checks it's ignored); and controllers only use `matchedData()`. User text in a regex is escaped, against both wildcard abuse and ReDoS.

**Q31. Why is `/api/jobs/recommended` registered before `/api/jobs/:id`?** · *Complexity: 1/5*
Express tries routes in order; otherwise "recommended" would match `:id` and fail as an invalid id.

**Q32. Explain the top-k recommendation algorithm.** · *Complexity: 4/5*
Open jobs that share at least one skill with the applicant stream from a cursor. Each gets a score (matched ÷ required, via a Set). A min-heap holds the best k so far, weakest on top; a new job replaces the top only if it beats it. O(n log k) time, O(k) memory. Brute force (score, sort, slice) gives the same result, which a randomised unit test checks.

**Q33. Why can saving a job be called twice safely, and how is the 200 limit enforced?** · *Complexity: 4/5*
`$addToSet` never adds a duplicate, so the operation is idempotent (201 first time, 200 after). The limit is part of the same atomic update: the filter `savedJobs.199: { $exists: false }` only matches while there's room, so two simultaneous requests can't push the list past 200 (a read-then-write check could).

**Q34. Why does the list endpoint return a summary but the detail endpoint the full description?** · *Complexity: 2/5*
Lists are read often and only need a preview; sending 5,000-character descriptions for 50 jobs wastes bandwidth. Presenters (`presenters.js`) define each public shape, so a new model field can't leak into responses by accident (recruiter emails never appear).

**Q35. Where is CORS applied, and why no credentials?** · *Complexity: 3/5*
Only on `/api`, allowing origins from `CORS_ORIGINS`. Requests without an `Origin` header (Postman, curl) are allowed, because CORS is a browser protection, not authentication. The API takes a Bearer token, not cookies, so `credentials: true` isn't needed, which also means a malicious page can't ride on a logged-in browser.

**Q36. Walk through what happens when an applicant applies.** · *Complexity: 4/5*
JWT check → job id validated → Multer reads the multipart body into memory (≤ 2 MB, PDF type) → cover letter validated → controller: job exists and is open (404/409), file starts with `%PDF-`, quick "already applied?" check (409) → file streamed into GridFS → `Application.create` → if the unique index fires (a simultaneous duplicate), the file is deleted and 409 returned → `application.created` event → 201. Listeners then send the confirmation email and the Socket.io notice.

**Q37. Why check a PDF's bytes when Multer already checks the MIME type?** · *Complexity: 3/5*
The MIME type and file name come from the client and can be anything. Every PDF begins with `%PDF-`; checking it rejects a renamed executable. (A full parser would also reject a broken PDF; the download is served as an attachment, which limits the harm.)

**Q38. Why memory storage in Multer, and isn't that risky?** · *Complexity: 3/5*
Disk storage would write to Render's temporary disk only to copy the file into GridFS. Memory is safe because of the limits: one file, 2 MB, and authentication before the upload is read. Under heavy parallel uploads memory could grow (2 MB × concurrent requests); streaming straight into GridFS would be the next step.

**Q39. How do you avoid orphaned files when an application fails?** · *Complexity: 4/5*
The duplicate check happens before the file is stored, so the common case stores nothing. In the race (two identical requests at once) both pass the check, both store a file, the unique index rejects the second insert, and the catch block deletes that file. A test fires three applications in parallel and checks there is one application and one file.

**Q40. Why use an EventEmitter between controllers and email / Socket.io?** · *Complexity: 3/5*
The controller only says what happened; it doesn't know how anyone is told. Adding a reaction is a new listener, and controllers can be tested without email or sockets. The catch: an async listener's rejection would be unhandled, so `onAsync` wraps listeners and logs failures. In-process events are lost if the process dies right after the response; a durable queue would fix that at scale.

**Q41. Why are emails sent after the response, and what if SMTP is down?** · *Complexity: 3/5*
An applicant shouldn't wait for, or fail because of, a mail server. The application is saved and answered; the listener tries to send and logs a failure. Timeouts stop a hung SMTP server holding connections open. A retry queue would be the next step.

**Q42. How does Socket.io know which recruiter a connection belongs to?** · *Complexity: 4/5*
The browser's handshake sends the same `hirehub.sid` cookie as the page. `io.engine.use(sessionMiddleware)` runs express-session on the handshake, so `socket.request.session.recruiterId` is set; without it the socket is disconnected. Each socket joins `recruiter:<id>`, and events go only to the room of the job's recruiter. With several instances, Socket.io would need an adapter (e.g. Redis) to reach sockets on other instances.

**Q43. How do you stop two recruiters overwriting each other's status change?** · *Complexity: 4/5*
The update is conditional: `findOneAndUpdate({ _id, status: from }, { $set: { status: to }, $push: { history } })`. If someone changed it a moment earlier, the filter matches nothing and the second recruiter is told to check again: optimistic concurrency in one atomic operation, no locks.

**Q44. How is the status workflow enforced?** · *Complexity: 2/5*
`canTransition(from, to)` from a pure state machine: applied → shortlisted / rejected, shortlisted → hired / rejected, hired and rejected final. The page only offers allowed buttons, and the server checks again, because a form can be edited.

**Q45. How does the résumé download work, and why "attachment"?** · *Complexity: 3/5*
Ownership is checked through the application's job, then the GridFS stream is piped into the response with `Content-Type: application/pdf`, `Content-Length` and `Content-Disposition: attachment` with a sanitised name. Streaming keeps memory flat; "attachment" means the browser saves the file instead of rendering it inside our site.

**Q46. How do you prove Swagger documents every route?** · *Complexity: 4/5*
A test reads the Express router's stack (each layer with a `route` has a path and methods), converts `:id` to `{id}`, and compares that list with the spec's paths and methods. Adding a route without documenting it, or documenting one that doesn't exist, fails `npm test`. The same idea checks the Postman collection.

**Q47. Why a hand-written OpenAPI object instead of comments (swagger-jsdoc)?** · *Complexity: 2/5*
swagger-jsdoc isn't a course tool, and a JS object can reuse constants (job types, statuses) from the models, so enums can't drift. Comment-based docs drift silently; this one is checked by a test.

**Q48. How did Swagger UI fit your CSP?** · *Complexity: 3/5*
Its scripts are separate files served from our origin, so `script-src 'self'` works. Its HTML has inline `<style>` blocks, so `/api-docs` alone gets `style-src 'self' 'unsafe-inline'` via a small `cspFor()` helper; every other page keeps the strict policy. A test checks both. Inline styles are far less dangerous than inline scripts.

**Q49. Why basic auth for /ops, and what are its weaknesses?** · *Complexity: 3/5*
One owner, one page, no sign-up flow: basic auth is the simplest course tool for it. Weaknesses: the password travels on every request (base64, not encrypted, so HTTPS is required), there's no logout and no lockout by default, so I added the failure limiter and a constant-time comparison. With several admins I'd use the portal's session login with an admin role.

**Q50. What does the Postman collection add if you have Swagger?** · *Complexity: 2/5*
Swagger shows and tries each call; Postman chains them (log in → store the token → list jobs → store a job id → apply → check) and asserts results with test scripts, so a reviewer can run the whole flow against local or live with one variable change.

**Q51. What happens when MongoDB goes down while the app runs?** · *Complexity: 4/5*
The driver keeps trying to reconnect. Queries fail within the 5-second server-selection timeout; the error handler recognises connection errors and answers 503 with a "try again" message, while the log keeps the real error. `/healthz` returns 503, so Render sees the service as unhealthy. When MongoDB returns, Mongoose reconnects and requests succeed again, with no restart needed.

**Q52. Why 503 rather than 500 for a database outage?** · *Complexity: 2/5*
500 says "the server has a bug"; 503 says "temporarily unavailable, retry later". Clients, load balancers and health checks treat them differently: a 503 can be retried, and alerts can tell outages from bugs.

**Q53. How did you check accessibility without a browser?** · *Complexity: 3/5*
A script logs in and fetches every portal page, then checks the HTML: every field has a `<label for>`, one `h1` and no skipped heading levels, unique ids, `lang`, and no inline scripts, styles or event handlers (which the CSP would block). Colour pairs were measured with the WCAG formula. Layout, focus and screen-reader behaviour still need a real browser; those are listed in TESTING.md.

**Q54. How is the test suite organised, and why does Render only run unit tests?** · *Complexity: 3/5*
`tests/unit` covers pure logic in `src/lib` plus config, templates and the Postman file, with no database, so it runs anywhere in about a second. `tests/integration` needs a MongoDB and covers HTTP flows end to end. Render's build has no database, so it runs the unit tests as a gate; the full suite runs locally before every push.

**Q55. Why does Render's build run only unit tests?** · *Complexity: 2/5*
There's no database in the build environment, and the build must not connect to production. Unit tests cover the pure logic and stop a broken commit from deploying; the full 149-test suite runs locally before every push.

**Q56. What does `trust proxy` do, and what went wrong with it on Render?** · *Complexity: 5/5*
Proxies terminate HTTPS and append the address they received from to `X-Forwarded-For`. `trust proxy = n` tells Express to believe the last n hops, so `req.ip` is the entry just before them and `req.secure` follows `X-Forwarded-Proto`. Without it, `Secure` session cookies are never set and every user shares one limiter key. I first set 1 hop; on the live site the limiter never blocked, because Render has three hops (Cloudflare, load balancer, local proxy) and `req.ip` was a Render-internal address that changed per request. I measured the chain, set exactly 3 and added tests. Too few hops breaks the limiter; too many lets a client fake its IP by sending its own header (the faked entry would be trusted).

**Q57. How are secrets handled from laptop to production?** · *Complexity: 3/5*
Locally `.env` (ignored by git; `.env.example` documents every variable). On Render the session and JWT secrets are generated by Render and the rest are typed into the dashboard. The config module refuses to start production without them or with short ones. Nothing secret is logged; the Atlas URI is logged with credentials masked.

**Q58. Why rehearse the deploy from a fresh clone?** · *Complexity: 2/5*
Render only sees committed files. A fresh clone catches a file that works locally because it's untracked or ignored (a lesson from Project 3), a missing dependency, or a script that depends on my machine.

**Q59. If you had to scale HireHub to 100× the traffic, what would change first?** · *Complexity: 5/5*
Several instances behind the load balancer, which forces the in-memory parts out: login limiter and Socket.io adapter to Redis, events to a durable queue (emails with retries). Résumés to object storage. Search to Atlas Search with cursor pagination. Then indexes reviewed with `explain()` against real queries, caching for the public job list, and monitoring with alerts on 5xx rates and latency.

**Q60. What would you do differently if you started again?** · *Complexity: 3/5*
Decide the API's JSON shapes (presenters) on day one rather than adding them in Phase 4; write the route-vs-docs test before the first route; and check installed major versions (Mongoose 9, Express 5) before writing any code, since three challenges came from API changes.

**Q61. Atlas created an admin database user for you. Why didn't you keep it?** · *Complexity: 3/5*
The app only needs to read and write its own data. An Atlas Admin user can also drop databases and manage users, so if the app were compromised (or the URI leaked) the damage would be much bigger. I replaced it with `hirehub-app` limited to read/write, and reset the password whenever it had been displayed anywhere: once a secret has been shown, I treat it as leaked.

**Q62. Your Atlas cluster accepts connections from any IP. Isn't that insecure?** · *Complexity: 4/5*
It's a trade-off forced by Render's free plan, which has no fixed outgoing IPs. What protects the data is a long random password, a least-privilege user and TLS (the `mongodb+srv` scheme uses it by default). Allow-listing is a second layer I'd add with a paid plan: Render's static outbound IPs, or private networking/peering so the database isn't reachable from the internet at all.

**Q63. How did you put the Atlas password into a command without exposing it?** · *Complexity: 3/5*
`read -s PW` reads it without echoing it to the screen or saving it to shell history; then the command uses `"mongodb+srv://hirehub-app:$PW@…/hirehub"`, so the shell substitutes it. `MONGODB_URI=… npm run seed` sets the variable for that one command only, so the local `.env` and development database are untouched. Closing the terminal clears it.

**Q64. Why does the live demo send emails through Brevo on port 2525, and why might they land in spam?** · *Complexity: 3/5*
Render's free plan doesn't block 2525 (unlike some standard SMTP ports on free hosts), and Brevo's free plan is 300 emails a day. Receiving servers check that the sender's domain authorises the sending service (SPF/DKIM). A Gmail address can't authorise Brevo, so spam filters are more suspicious. Owning a domain and adding Brevo's DNS records would fix it. In practice the test email reached the inbox.

**Q65. How did you test responsive layouts when the browser window couldn't be resized?** · *Complexity: 4/5*
I fetched each page's HTML and loaded it into an `<iframe srcdoc>` of exactly 360, 768 or 1024 px. CSS media queries respond to the frame's width, so Bootstrap's breakpoints behave as on a real device. A script then measured `scrollWidth` against the width (sideways overflow) and listed tap targets under 24 px. Normal framing is blocked by our own `frame-ancestors 'none'`, but a `srcdoc` frame is same-origin content created by the page itself, so it's allowed. I still looked at the phone views by eye, because a script can't judge whether a layout looks right.

**Q66. What did manual browser testing find that 149 automated tests didn't?** · *Complexity: 3/5*
Three things: the dashboard's summary cards didn't update live (the tests checked that the event is sent, not what the page does with it), focus wasn't moved to the error summary, and a success message claimed demo accounts were emailed when they never are. All three were about what a person sees, which is why the project keeps a manual checklist beside the automated suite.

**Q67. Your Lighthouse scores are 100 except on `/api-docs`. Why not fix that page too?** · *Complexity: 2/5*
The lost points all come from Swagger UI's own template and bundle (no viewport tag, heading order, about 1 MB of JavaScript), not from HireHub's code. It's a developer tool, not a page applicants or recruiters use. Fixing it would mean replacing the library's HTML; I documented the reasons instead. Reading why a score is low matters more than the number.
