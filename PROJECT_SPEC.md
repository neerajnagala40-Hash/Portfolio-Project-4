# HireHub: Job Portal (MVC + REST API) — Agreed Specification

Part A is the owner's original brief, word for word. Part B lists every change and detail agreed in planning (2026-12-19). **Where A and B differ, B wins.** The owner answered all planning questions on 2026-12-19 (Part B §3).

---

## Part A: Original brief (owner)

**Complexity:** ★★★★☆ Hard (two architectures in one backend, auth, uploads, email, docs, tests)
**Goal:** Prove backend and database skill — the main thing a frontend developer's resume usually lacks.
**Estimated time:** 3–4 weeks
**Resume:** ✅ Yes

### Tech stack (course only)
- Node.js, npm, nodemon, ES modules
- Express, EJS, express-ejs-layouts, body-parser, Bootstrap (recruiter views)
- MongoDB + Mongoose (schemas, validation, relationships, middleware), MongoDB Atlas
- Auth: express-session + cookie-parser (recruiters, server-rendered), jsonwebtoken + bcrypt (applicants, API)
- express-validator, Multer (résumé PDF uploads), Nodemailer (emails), Winston (logging)
- Swagger (swagger-ui-express), cors, dotenv
- Testing: node:test + node:assert, Postman collection
- Git + GitHub, Render

**Not used (and why):** no React frontend here (the applicant side is a documented REST API — focus is backend; Project 5 joins them); no SQL (MongoDB fits flexible job/application documents); no Redis (not needed at this scale; would add for caching job search later).

### Two sides, two architectures
| Side | Users | Architecture | Auth |
|---|---|---|---|
| Recruiter portal | Recruiters | **MVC** with EJS views | Sessions + cookies |
| Applicant API | Applicants / any client | **REST API** returning JSON | JWT |

Why both: shows when server-rendered MVC suits an internal dashboard and when a stateless REST API suits clients like mobile apps.

### Data models (Mongoose)
- **Recruiter** — name, email, hashed password, company
- **Applicant** — name, email, hashed password, skills[], résumé path
- **Job** — title, description, location, salary range, skills[], type, status, recruiter (ref), createdAt
- **Application** — job (ref), applicant (ref), résumé path, status (applied / shortlisted / rejected / hired), timestamps
- Indexes: Job text index on title/description; compound index Application(job, applicant) unique — no double-applying

### Features
**Recruiter (MVC):** register/login, dashboard, create/edit/close jobs, view applicants per job, update application status (triggers email), download résumés
**Applicant (REST):**
- `POST /api/auth/register`, `POST /api/auth/login` → JWT
- `GET /api/jobs?search=&location=&skills=&page=&limit=` (search, filter, pagination)
- `GET /api/jobs/:id`
- `POST /api/jobs/:id/apply` (Multer PDF upload, validation, confirmation email)
- `GET /api/applications/me`
- `PATCH /api/applicants/me` (profile, skills)

### Cross-cutting
- express-validator on every input; central error-handling middleware with a custom `AppError` class
- Winston request + error logging to files
- Rate-limit-style protection on login attempts implemented with simple middleware
- Swagger docs at `/api-docs`
- `.env` for secrets; never commit them

### DSA used
- **Ranking applicants by skill match:** hashing (Set of required skills) for O(1) lookups, then sort by match score
- **Pagination** with skip/limit, explaining its complexity trade-off

### Testing
- node:test for auth, jobs and applications (happy path + negative tests, AAA pattern)
- Postman collection exported to the repo

### Build phases
1. Express setup, folder structure (models / controllers / routes / views / middleware), DB connection
2. Recruiter MVC: auth with sessions, job CRUD with EJS
3. Applicant REST API: JWT auth, job search + pagination
4. Applications: Multer uploads, status workflow, Nodemailer
5. Validation, error middleware, Winston, Swagger
6. Tests, deploy to Render with Atlas, README, Interview Guide

### Done when
- Both sides work end-to-end on the live URL
- Swagger documents every API route; tests pass
- README and INTERVIEW_GUIDE.md complete

---

## Part B: Agreed changes and details (planning, 2026-12-19)

### 1. Course check (done in planning)
Every tool in the brief appears in `../Coding Ninjas - What I Learned.pdf` (sections 3–6). Nothing in the brief is outside the course. Tools the brief might tempt us to add but which are **not** in the course, and what replaces them:

| Not in course | Replaced by (course tool) |
|---|---|
| connect-mongo (session store) | A small custom session store class over Mongoose (express-session supports custom stores) |
| helmet (security headers) | Own header middleware (same approach as Project 3's `security-headers.js`) |
| csurf (deprecated anyway) | Own CSRF token middleware (token in the session + hidden form field) |
| express-rate-limit | Own login limiter middleware (the brief already asks for this) |
| swagger-jsdoc | Hand-written OpenAPI object served by swagger-ui-express; a test checks every API route is documented |
| supertest, Jest, mongodb-memory-server | `node:test` + Node's built-in `fetch` against `app.listen(0)` and a local test database |
| Cloudinary / S3 (file hosting) | MongoDB GridFS (MongoDB Node driver), see B-Q1 |
| Bootstrap CDN | Bootstrap npm package served by `express.static` (keeps the CSP to `'self'`) |

### 2. Decisions delegated to Claude ("same procedure as Projects 1–3")
| # | Decision | Why |
|---|---|---|
| B1 | **ES modules** (`"type": "module"`), Node 22+ (`engines`), nodemon for `npm run dev` | Brief; matches Project 3 |
| B2 | **Function declarations everywhere**: route handlers, middleware, controllers, Mongoose hooks/methods, callbacks (`router.get('/', function listJobs(req, res) {…})`). Class methods are fine | Owner's rule from Projects 1–3. Mongoose hooks need `function` anyway (`this`) |
| B3 | **Folder structure:** `src/config`, `src/models`, `src/controllers/{web,api}`, `src/routes/{web,api}`, `src/views`, `src/middleware`, `src/services` (email, files, events), `src/lib` (pure logic), `src/docs` (OpenAPI); `tests/{unit,integration}` | MVC and REST side by side, sharing models and services |
| B4 | **Databases:** local MongoDB (already installed via Homebrew) for development (`hirehub-dev`) and tests (`hirehub-test`); **MongoDB Atlas** only for production | The owner isn't needed until deploy; tests never touch production |
| B5 | **Tests:** pure logic (`src/lib`: skill ranking, status workflow, pagination maths, query building, validation helpers, rate limiter) → unit tests. HTTP flows (auth, jobs, applications, both sides) → integration tests with `app.listen(0)` + `fetch` against `hirehub-test`, emptied in `beforeEach`. AAA pattern, suites, hooks, async and negative tests. Render's build runs `npm run test:unit` (no database there); the full `npm test` runs locally and before every push | Course test tools only; a real database catches real Mongoose behaviour (indexes, casting, duplicates) |
| B6 | **Sessions:** express-session + cookie-parser with a custom Mongo session store; cookie `httpOnly`, `sameSite: 'lax'`, `secure` in production, `trust proxy` on Render; session id regenerated at login | The default MemoryStore leaks memory and loses logins on every restart (and Render restarts often) |
| B7 | **CSRF protection** on every recruiter form (synchronizer token). The API uses `Authorization: Bearer` (no cookies), so it needs none | Cookie-based logins are open to cross-site form posts; JWT in a header isn't |
| B8 | **JWT:** HS256, secret from env, 1-day expiry, payload `{ sub, role }`; no refresh tokens (documented limitation) | Simple and stateless; refresh/rotation explained in the guide |
| B9 | **Login protection:** own middleware, failures counted per IP + email in a `Map` (5 failures / 15 min, then 429 with `Retry-After`), on both logins; bcrypt cost 12; same "invalid email or password" message for unknown email and wrong password | Brief asks for it; in-memory works for one instance (Redis at scale, documented) |
| B10 | **Validation in two layers:** express-validator on every input (`matchedData` so only whitelisted fields reach the database: no mass assignment), Mongoose schema validation underneath | The brief's "every input"; the second layer protects against code paths that skip the first |
| B11 | **Injection safety:** query values forced to strings (no `{ $gt: … }` objects), user text escaped before use in a RegExp, body size limits | NoSQL injection and ReDoS are the classic Mongo/Express holes |
| B12 | **Errors:** `AppError(status, code, message, details)`; one error middleware: JSON `{ error: { code, message, details } }` for `/api`, an error page for the portal; Mongoose `ValidationError` → 400, `CastError` → 404, duplicate key 11000 → 409; unknown errors → 500 without stack traces in production | Brief; consistent responses for API clients |
| B13 | **Logging:** Winston to the console (Render keeps it) and to `logs/` files (locally; Render's disk is temporary, documented); request-logging middleware with a request id; passwords, tokens and cookies never logged | Brief; files alone would be lost on Render |
| B14 | **Job search:** `$text` index on title + description (sorted by relevance), location as an escaped case-insensitive match, skills as `$all` on normalised lower-case skills, `type` filter, only `open` jobs; `page` ≥ 1, `limit` 1–50 (default 10); response `{ data, page, limit, total, totalPages }` | Brief; caps stop one request asking for everything |
| B15 | **Application status workflow** as a pure state machine (`applied → shortlisted → hired`, `applied/shortlisted → rejected`; `hired` and `rejected` are final), tested; each change emails the applicant | Stops impossible changes (hired → applied) |
| B16 | **Skill-match ranking:** required skills in a `Set`, score = matched / required, sorted by score then earliest application, O(n·s + n log n) | Brief's DSA |
| B17 | **Swagger:** hand-written OpenAPI 3 object at `/api-docs` (and `/api-docs.json`), with the JWT "Authorize" button; a test lists the Express API routes and fails if any is missing from the spec | "Swagger documents every API route" becomes something a test proves |
| B18 | **Postman:** collection (v2.1) in `docs/postman/`, with a `baseUrl` variable and a login request that stores the token for the other requests | Brief |
| B19 | **Security headers** by own middleware: CSP (`'self'` only; Swagger UI and Bootstrap are served locally), `nosniff`, `frame-ancestors 'none'`, referrer policy; `cors` only on `/api`, origins from env | Carried over from Projects 2–3 |
| B20 | **Bootstrap** from the npm package via `express.static`, with a small custom stylesheet for brand colours; contrast checked in Bootstrap's light theme | No CDN, strict CSP |
| B21 | **Demo data:** `npm run seed` creates a demo recruiter, a demo applicant and sample jobs and applications; the demo logins go in the README so reviewers can try both sides | A recruiter (the reader) can test it in 30 seconds |
| B22 | **Deploy:** Render **Web Service** (`render.yaml`, build `npm ci && npm run test:unit`, start `node src/server.js`, health check `/healthz`), secrets as `sync: false` env vars; Atlas network access 0.0.0.0/0 because Render's free plan has no fixed IPs (documented) | Brief; first project with a running server rather than static files |
| B23 | **Repo:** `Portfolio-Project-4`, public; branches `main` and `v1-live` | Same as Projects 1–3 |
| B24 | **Applicant side UI:** none (brief); Swagger UI's "Try it out" is how reviewers use the API in a browser, plus the Postman collection | Brief: backend focus (Project 5, TaskSync, turned out to be a separate app, not a HireHub front end) |

### 3. Owner decisions (answered 2026-12-19, all accepted)
| # | Question | Decision |
|---|---|---|
| B-Q1 | **Where résumé PDFs are stored.** Render's free disk is wiped on every deploy/restart, so files saved to disk (the brief's "résumé path") would disappear | ✅ **GridFS in MongoDB** (owner: "the best suit for this project… store inside MongoDB, because that's what I learned in the course; a better fit for my portfolio"). MongoDB Node driver's `GridFSBucket`, course tool: Multer keeps the upload in memory (PDF only, ≤ 2 MB, magic-bytes check), then it is streamed into Atlas; the Application stores the file id instead of a path. Alternatives: disk (lost on Render), Render paid disk, Cloudinary/S3 (outside the course) |
| B-Q2 | **Sending email live.** Since Sept 2025 Render's free web services block SMTP ports 25, 465 and 587, so Nodemailer + Gmail won't work there | ✅ **Owner's rule: "whatever is free and works well."** Plan: Nodemailer over SMTP port 2525 with a free provider such as Brevo (owner creates a free account at deploy time; port to be verified in Phase 5). Development uses Ethereal (fake inbox, preview links in the log). Emails are sent after the response and failures are logged, never shown to the user. If port 2525 turns out to be blocked or unreliable on Render, switch to another **free** option that really delivers (e.g. the same provider's HTTPS API via Node's `fetch`, port 443) and record why; never a paid plan. Alternatives rejected: Ethereal only (no real delivery), a paid Render plan |
| B-Q3 | **Reverse course check:** course skills that fit a backend but aren't in the brief | ✅ Add all 8 (owner: "whatever we learned in the course should be applied to the project") |

**B-Q3 list (accepted additions, course tools only, no new packages except `socket.io` which is a course tool):**
1. **Socket.io:** a recruiter's dashboard shows "New application for …" live, without a refresh.
2. **Node `events` (EventEmitter):** `application.created` / `application.statusChanged` events; email and Socket.io listen to them, so controllers don't know about either.
3. **MongoDB Node driver:** `GridFSBucket` for résumés (goes with B-Q1).
4. **Many-to-many relationship:** applicants can save jobs (`savedJobs: [ref Job]`), `POST/DELETE /api/jobs/:id/save`, `GET /api/applicants/me/saved-jobs`.
5. **Heap / priority queue:** `GET /api/jobs/recommended` ranks open jobs by match with the applicant's skills, keeping the top k in a min-heap: O(n log k) instead of sorting everything.
6. **express-basic-auth:** a small `/ops` page for the owner (uptime, database state, recent errors from the Winston log), credentials from env.
7. **readline (core module):** `npm run seed` asks "This will wipe hirehub-dev. Continue? (y/N)" and refuses to run against production.
8. **Environments + debugging:** one config module for development / test / production (validated at start-up, fails fast on missing secrets); `npm run debug` (`node --inspect`) documented in the guide.

### 4. Phases (the brief's 6, with models, docs, quality and deploy separated, as in Projects 2–3)
| Phase | Content |
|---|---|
| 0 | Planning: course check, differences, decisions, CLAUDE / PROJECT_SPEC / PROGRESS / INTERVIEW_GUIDE / README skeleton |
| 1 | Express + ESM + nodemon setup, git, folder structure, config module (dev/test/prod), local MongoDB connection, Winston, `AppError` + error middleware, security headers, `/healthz`, `node:test` set up (unit + integration helpers) |
| 2 | Mongoose models (Recruiter, Applicant, Job, Application, session store), validation, bcrypt pre-save hook, indexes, relationships; seed script (readline); tests |
| 3 | Recruiter MVC: register/login/logout with sessions, CSRF, login limiter, dashboard, job create/edit/close with EJS + Bootstrap + express-validator; integration tests |
| 4 | Applicant REST API: JWT register/login, job search + filters + pagination, job detail, profile `PATCH`, saved jobs, recommended jobs (heap); integration tests |
| 5 | Applications: Multer PDF upload → GridFS, apply (unique index), my applications, recruiter's applicants per job ranked by skill match, status workflow, résumé download, EventEmitter → Nodemailer + Socket.io; tests |
| 6 | API docs and ops: Swagger at `/api-docs` (test-checked), Postman collection, `/ops` with basic auth, logging review, CORS |
| 7 | Quality pass: full test suite, failure paths (DB down, bad files, expired tokens), recruiter pages at 360/768/1024/1440, keyboard, contrast, Lighthouse, `TESTING.md` |
| 8 | README (recruiters), `render.yaml`, guide finished, fresh-clone rehearsal → **owner review** → push → Atlas + Render (+ email provider) → `v1-live` |

### 5. How Project 4 differs from Projects 1–3
- **First real backend.** Projects 1–3 ran entirely in the browser (P3's "backend" was Firestore, a service). HireHub is a Node server that we write, run and deploy.
- **Server-rendered pages + a JSON API** in one app (MVC and REST), instead of static pages (P1), a vanilla SPA (P2) or a React SPA (P3).
- **Own database design:** Mongoose schemas, validation, relationships and indexes, instead of Firestore documents.
- **Real accounts and passwords:** bcrypt hashing and two kinds of auth (sessions for recruiters, JWT for applicants), instead of P3's invisible anonymous auth.
- **Real secrets:** the database URI, JWT and session secrets and SMTP password must never leak (P3's Firebase config was public by design).
- **New concerns:** file uploads, email, logging, rate limiting, CSRF, NoSQL injection, API documentation, Postman.
- **Tests need a database,** and they test HTTP requests end to end, not only pure functions.
- **Hosting:** a Render **Web Service** (a running process that sleeps when idle and wakes in ~1 minute) instead of a static site; plus MongoDB Atlas.
- **Less front end:** no React; a handful of Bootstrap pages, still checked for accessibility.

### 6. Owner intervention points
1. **Planning:** ✅ B-Q1 to B-Q3 answered (2026-12-19).
2. **After Phase 8:** review and test (`TESTING.md`), then the OK to create and push the repo.
3. **Deploy:** create a free MongoDB Atlas cluster, a free email (SMTP) account if B-Q2 is accepted, and log in to Render (Blueprint) to paste the secrets. Claude gives step-by-step instructions for each.
