# HireHub: Progress

**Current status:** Phases 1–8 built and committed locally ✅ (2026-12-19). **Next: owner review** (TESTING.md §2, plus the open browser checks in TESTING.md §1), then deploy (steps below). **Pushed to GitHub** (owner's OK, 2026-12-19): https://github.com/neerajnagala40-Hash/Portfolio-Project-4 (public, `main`). Claude is building Phases 1–8 without stopping.

---

## Phase checklist

| Phase | What | Status | Date |
|---|---|---|---|
| 0 | Planning: course check, differences, decisions, docs | ✅ Done | 2026-12-19 |
| 1 | Express + ESM setup, git, folders, config (dev/test/prod), local MongoDB, Winston, AppError + error middleware, security headers, `/healthz`, test setup | ✅ Done | 2026-12-19 |
| 2 | Mongoose models, validation, bcrypt hook, indexes, relationships, session store, seed script | ✅ Done | 2026-12-19 |
| 3 | Recruiter MVC: sessions, CSRF, login limiter, dashboard, job CRUD with EJS + Bootstrap | ✅ Done | 2026-12-19 |
| 4 | Applicant REST API: JWT auth, job search + pagination, job detail, profile, saved jobs, recommendations | ✅ Done | 2026-12-19 |
| 5 | Applications: Multer → GridFS, apply, my applications, ranking, status workflow, résumé download, email + Socket.io | ✅ Done | 2026-12-19 |
| 6 | Swagger (test-checked), Postman collection, `/ops`, CORS, logging review | ✅ Done | 2026-12-19 |
| 7 | Quality pass + `TESTING.md` | ✅ Done (browser checks open, see below) | 2026-12-19 |
| 8 | README, `render.yaml`, guide finished, fresh clone → owner review → push → Atlas + Render → `v1-live` | 🟡 Local part done (README, render.yaml, guide, fresh-clone + production rehearsal); waiting for owner review → push → deploy | 2026-12-19 |

---

## Owner's answers to the planning questions (2026-12-19), stick to them
1. **Résumé storage:** ✅ inside MongoDB with GridFS, as recommended. Owner: it's the best fit for the project, MongoDB is what the course taught, and it suits the portfolio.
2. **Email when live:** ✅ "whatever is free and works well." Plan: Nodemailer + a free SMTP provider on port 2525 (e.g. Brevo), verified in Phase 5; if it doesn't work on Render, another free option that really delivers. No paid plans.
3. **8 course skills not in the brief:** ✅ add all of them. Owner: "whatever we learned in the course should be applied to the project."

## Decisions made (and who decided)

| Topic | Decision | Who / when |
|---|---|---|
| Procedure | Same as Projects 1–3: planning docs first, Phases 1–8 built autonomously, owner reviews before anything is pushed | Owner, 2026-12-19 |
| Folder | `Portfolio Project 4` (created by the owner) | Owner, 2026-12-19 |
| Push policy | Build and commit locally; owner reviews and tests; then create the public repo, push, deploy, `v1-live` | Owner, 2026-12-19 |
| Autonomy | Claude completes all phases; the owner is needed only for decisions outside the spec, accounts and the push | Owner, 2026-12-19 |
| Résumé storage | MongoDB GridFS (PROJECT_SPEC B-Q1) | Owner, 2026-12-19 |
| Email | Free and working: Nodemailer + free SMTP provider on port 2525, free fallback if needed (B-Q2) | Owner, 2026-12-19 |
| Course coverage | All 8 reverse-check course skills added (B-Q3); rule: apply what the course taught wherever it fits | Owner, 2026-12-19 |
| Other choices | Delegated to Claude as in Projects 1–3; recorded in PROJECT_SPEC Part B §2 (B1–B24) | Claude (delegated), 2026-12-19 |
| Databases | Local MongoDB (Homebrew, already installed) for dev and tests; Atlas only for production, so no account is needed until deploy | Claude (delegated), 2026-12-19 |
| Package versions | Latest majors as installed: Express 5, Mongoose 9, EJS 7, dotenv 18, Nodemailer 10, Multer 2, bcrypt 6 (all course tools; code follows their current APIs) | Claude (delegated), 2026-12-19 |
| Validation status | Validation failures (express-validator and Mongoose) are 400 `VALIDATION_FAILED`, as in B12 | Claude (delegated), 2026-12-19 |
| Seeding the live demo | `npm run seed` refuses `NODE_ENV=production` and any remote database unless `--remote` is passed **and** the database name is typed back; that is how the live Atlas demo data gets created at deploy time | Claude (delegated), 2026-12-19 |
| Demo logins | Recruiter `recruiter@hirehub.demo` / `Recruiter#2026`; applicant `applicant@hirehub.demo` / `Applicant#2026` (public on purpose, demo data only) | Claude (delegated), 2026-12-19 |
| CSRF token location (changes B7) | Signed double-submit cookie (cookie-parser) instead of a token in the session, so login/register forms are protected without creating a session document for every anonymous visitor (Atlas free tier); same protection, OWASP-recommended pattern. Flash messages also use a signed cookie | Claude (delegated), 2026-12-19 |
| Login limiter keys | 5 failures per IP + email and 30 per IP, 15-minute window (B9 plus an IP-wide cap) | Claude (delegated), 2026-12-19 |
| Portal updates | HTML forms can only GET/POST, so edit/close/reopen are `POST /jobs/:id/edit|close|reopen` (no method-override package) | Claude (delegated), 2026-12-19 |
| API details | Invalid `page`/`limit` give 400 (not silently clamped); job detail also shows closed jobs (`status: closed`); lists return a 200-character `summary`; `GET /api/applicants/me` added; recommendations skip jobs already applied to; JWT has `iss`/`aud` | Claude (delegated), 2026-12-19 |
| Application details | `GET /api/applications/:id` added; my applications filter by status; emails go to the applicant (confirmation + each decision), the recruiter is told live (Socket.io) rather than by email; SMTP login is verified at start-up in production | Claude (delegated), 2026-12-19 |
| Socket.io tests | The event → room wiring is tested with a fake `io` (no socket.io-client package); the real socket connection is checked in the browser in Phase 7 | Claude (delegated), 2026-12-19 |
| Docs details | `/api-docs` alone allows inline styles (Swagger UI); `/ops` off unless configured, failure lockout added; Postman collection generated by `npm run postman` and checked by a test | Claude (delegated), 2026-12-19 |
| Deploy config | `render.yaml`: Render generates SESSION_SECRET and JWT_SECRET; Node 24 (`.node-version` + NODE_VERSION); APP_URL defaults to RENDER_EXTERNAL_URL | Claude (delegated), 2026-12-19 |
| Screenshots | README screenshots wait for the browser review (Chrome extension wasn't connected); they go in `docs/screenshots/` (committed), not `/screenshots/` (ignored) | Claude (delegated), 2026-12-19 |
| Hosting region | Atlas M0 on AWS **Mumbai (ap-south-1)** (owner's pick); Render `singapore`, the nearest Render region (Render has no India region; Singapore–Mumbai is a short hop) | Owner + Claude, 2026-12-19 |
| Tests on Render | Render's build runs unit tests only (no database there); the full suite runs locally before every push | Claude (delegated), 2026-12-19 |

---

## Facts checked during planning (2026-12-19)
- Every tool in the brief is in the course PDF (sections 3–6). Nothing in the brief is outside the course.
- Local machine: Node v24.16, npm 11.13, `mongod` and `mongosh` installed (Homebrew).
- Render: free web services block outbound SMTP on ports 25, 465 and 587 since September 2025 (Render changelog and "outbound connections" docs); HTTPS (443) is open. Free services sleep when idle and their disk is temporary.

---

## Open items for the owner
1. **Review and test** with `TESTING.md` §2 (about 20 minutes).
2. **Browser checks** (TESTING.md §1): 360/768/1024/1440, keyboard, console/CSP, live toast, Lighthouse. Claude can run them in a later session once the Claude in Chrome extension is connected; README screenshots are taken at the same time.
3. ✅ **Pushed** (2026-12-19): public repo `Portfolio-Project-4`, branch `main`, topics added. The owner chose to push before the browser checks; Atlas is connected at deploy time.
4. **Deploy (owner accounts needed, Claude gives click-by-click help):**
   - ✅ MongoDB Atlas (2026-12-19): M0 cluster `hirehub` (AWS Mumbai), user `hirehub-app` (readWriteAnyDatabase), IP list 0.0.0.0/0 + owner's IP, connection string ends in `/hirehub`, ping ok, demo data seeded.
   - ✅ Brevo (2026-12-19): free plan (300 emails/day), owner's Gmail verified as sender ("free address" warning accepted: no paid domain, emails may land in Spam), SMTP key `hirehub-render` (standard). **The key expires after 1 year, or after 90 days without any email sent**: if live emails stop, generate a new key in Brevo → SMTP & API and update `SMTP_PASS` on Render. Brevo's "authorized IPs" must stay off (Render has no fixed IPs).
   - ✅ Render (2026-12-19): Blueprint deployed, live at https://hirehub-jcva.onrender.com (Singapore, free). OPS_USER/OPS_PASSWORD set by the owner.
   - ✅ Live demo seeded (before Render). **Re-seed after the live checks** to remove the test applicant "E2E Tester" (same command as before).
   - Check the live site against TESTING.md (real env variables), check the email arrives, then create `v1-live`.

## How to resume
1. Open a terminal in this folder:
   ```bash
   cd ~/Downloads/"Portfolio Projects"/"Portfolio Project 4"
   claude
   ```
2. Say: **"Read PROGRESS.md and continue."** Claude picks up the open items above.

---

## Session log

### 2026-12-19: Phase 0 (planning), started from the Project 3 folder
- Owner pasted the Project 4 brief (kept word for word in PROJECT_SPEC Part A) and asked for: a course comparison, the differences from Projects 1–3, the planning docs in this folder, the number of phases, and full autonomy for Phases 1–8.
- Course check: all brief tools are course tools. Listed the non-course packages we will **not** use and their course replacements (PROJECT_SPEC Part B §1).
- Found two hosting problems with the brief as written: résumé files on Render's temporary disk, and SMTP blocked on Render's free plan. Proposed fixes (B-Q1, B-Q2).
- Reverse course check: 8 course skills that fit but aren't in the brief (B-Q3).
- Proposed 9 phases (0–8). Wrote CLAUDE.md, PROJECT_SPEC.md, PROGRESS.md, INTERVIEW_GUIDE.md (skeleton with planning decisions) and a README skeleton.
- Owner answered all three questions (same session): GridFS for résumés, free email that works well, all 8 course additions. Recorded in PROJECT_SPEC Part B §3, CLAUDE.md and here. Phase 0 complete; Phase 1 starts in a new session in this folder.

### 2026-12-19: Phase 1 (setup)
- `git init` (local identity: Neeraj Nagala + GitHub noreply email), `package.json` (ESM, Node ≥ 22, scripts), course packages installed.
- Config module: pure `buildConfig(env)` + dotenv loader; dev/test defaults, production fails fast; tests can only use a local `*-test` database.
- Winston logger (console + local files, redaction, in-memory recent problems for `/ops`), Mongoose connection with a 5 s timeout, `AppError` family, central error handler, request logger with request ids, own security headers (CSP `'self'`), `/healthz`.
- Base EJS layout with Bootstrap from npm, brand stylesheet (all colour pairs ≥ 7:1 except the focus halo, 5:1), home and error pages.
- Tests: 15 passing (8 unit config, 7 integration). Smoke test: server starts, serves pages, shuts down on SIGTERM; with no database it exits after 5 s with a clear message.

### 2026-12-19: Phase 2 (models)
- Models: Recruiter, Applicant (skills, savedJobs), Job (text index, salary range check, skills), Application (GridFS résumé reference, status + history, unique job+applicant), Session (TTL).
- Plugins: password (bcrypt hook, `comparePassword`, timing-safe dummy compare), toJSON (`id`, no hash). Skills normalised by a setter (`src/lib/skills.js`); status workflow in `src/lib/status-workflow.js` (a Map, see guide §10 #5).
- Custom `MongoSessionStore`, GridFS file service, `scripts/simple-pdf.js` (valid PDFs with no library), `npm run seed` with readline confirmation and production/remote refusal.
- Tests: 40 passing.

### 2026-12-19: Phase 3 (recruiter portal)
- Sessions (custom store, regenerate at login), signed-cookie CSRF, signed-cookie flash messages, current-recruiter loader, login guard with safe `next`, login limiter (`src/lib/attempt-limiter.js`).
- Shared validators (`src/validators/common.js`: `isString` first, `matchedData` only) and portal validators.
- Controllers + views: register, login, logout, dashboard (stats, jobs with counts by one aggregation, latest applications, status filter, pagination), post / view / edit / close / reopen job. Accessible form partials (labels, hints, `aria-invalid`, error summary).
- Tests: 70 passing.

### 2026-12-19: Phase 4 (applicant REST API)
- JWT service (HS256 pinned, issuer/audience, 1 day), Bearer guard that reloads the applicant, separate API login limiter.
- Pure `buildJobSearch` (text index + relevance, escaped location regex, `$all` skills, type), `escapeRegex`, `MinHeap`, `ranking.js` (Set-based match, rankApplications, top-k with heap).
- Endpoints: register, login, jobs list/search/pagination, job detail, recommended, save/unsave (atomic limit), profile get/patch, saved jobs. CORS on `/api` only; API 404 inside the API router; presenters for every JSON shape.
- Tests: 109 passing.

### 2026-12-19: Phase 5 (applications)
- Multer upload (memory, 2 MB, PDF type + `%PDF-` bytes), apply with GridFS storage and orphan clean-up, my applications (+ status filter), one application.
- Recruiter: applicants ranked by skill match with matched/missing skills and match bar, status buttons from the state machine (conditional atomic update + history), résumé download streamed as an attachment.
- EventEmitter bus (`onAsync` logs listener failures) → Nodemailer (JSON in tests, Ethereal in dev, SMTP 2525 in prod, timeouts, escaped templates) and Socket.io (session-authenticated rooms, live toast + dashboard counts).
- Tests: 128 passing, no warnings.

### 2026-12-19: Phase 6 (docs and ops)
- OpenAPI 3.0.3 spec for all 15 API routes + Swagger UI (`/api-docs`, `/api-docs.json`); test compares spec with Express's router, checks `$ref`s, path params and security.
- `/ops` (express-basic-auth + failure lockout): status, counts, recent problems from an in-memory Winston stream.
- Postman v2.1 collection (generated, every route, tests on every request), test-checked.
- Logging review (no personal data or secrets); redaction unit test. CORS done in Phase 4.
- Tests: 140 passing.

### 2026-12-19: Phase 7 (quality pass)
- Database outages now answer 503 (API and portal), `/healthz` 503; tested by disconnecting under a running app.
- Scripted HTML audit of every portal page: no CSP-blocked markup, all fields labelled, one h1, no heading jumps, no duplicate ids. Résumé download and `/api-docs` checked on the running server.
- `TESTING.md`: 143 automated tests by area, manual checklist for the owner.
- **Open:** browser checks (360/768/1024/1440, keyboard, console/CSP, live toast, Lighthouse). The Chrome extension was not connected, so they are listed in TESTING.md §1 for the owner's review or a later session.

### 2026-12-19: Phase 8 (local part)
- README for recruiters (demo logins, what it shows, features, stack, setup, commands, structure), LICENSE (MIT), `render.yaml` Blueprint, `.node-version`.
- INTERVIEW_GUIDE completed: deployment, limitations-and-scaling table, 13 challenges, 60 questions.
- Fresh-clone rehearsal: `npm ci`, 53 unit + 144 full tests pass; production-mode start without dev dependencies: JSON logs, Render URL, Secure cookies + HSTS behind HTTPS proxy only, unreachable SMTP logged without stopping the app, clean SIGTERM. No secrets or logs tracked.
- **Stopped here as agreed:** nothing pushed; waiting for the owner's review.

### 2026-12-19: pushed to GitHub
- Owner ran the app locally (working); Claude re-ran everything possible without the browser on the owner's server: 144/144 tests, page audit (15 checks), an 11-step end-to-end journey (test data removed afterwards), emails confirmed in the Ethereal log. Chrome extension still not connected.
- Owner decided: connect MongoDB Atlas during deployment; push now. Created public repo `Portfolio-Project-4` with `gh`, pushed `main` (commits by the noreply identity), added topics.

### 2026-12-19: deployment started (Atlas)
- Owner asked for step-by-step Atlas guidance; render.yaml region set to singapore to match the Atlas cluster.
- Atlas done: cluster `hirehub` (M0, AWS Mumbai). Atlas auto-created an admin user whose password appeared in a screenshot → deleted it; created `hirehub-app` (readWriteAnyDatabase). The new password also appeared in a screenshot → owner reset it. IP access list: 0.0.0.0/0 (Render) + owner's IP. `mongosh` ping `{ ok: 1 }`; `npm run seed -- --remote` seeded the live demo data. Password entered with `read -s` so it never shows on screen or in chat.
- Brevo done (see open items). Next: Render Blueprint.
- Render live: https://hirehub-jcva.onrender.com. Claude's live checks: health (database up), all pages, HSTS + Secure cookies, CSP, `/ops` 401, search on Atlas data, 11-step end-to-end journey (temporary applicant on the demo domain).
- Two live-only problems found and fixed: (1) seeded `@hirehub.demo` addresses would bounce at Brevo → emails to that domain are skipped; (2) the login limiter never blocked because Render has 3 proxy hops (`req.ip` was an internal address) → `TRUST_PROXY_HOPS`, default 3; verified live (5 failures → 429). Guide challenges #14–15.
- ✅ Owner confirmed (2026-12-19): a real "Application received" email from the live site arrived in the Gmail **inbox** (not spam) via Brevo. Atlas re-seeded afterwards (2 recruiters, 9 jobs, 6 applicants, 11 applications), which removed the test applicants. Checkpoint branch `v1-live` created and pushed.
- ✅ Browser checks (2026-12-19, Chrome extension): layout at 360/768/1024 px + 1280 desktop, no sideways overflow on any page (local portal + live public pages); keyboard-only pass; console clean; live update. Screenshots in `docs/screenshots/` and the README. Logged-in pages were checked on localhost (the demo password is only typed on localhost, not on the public site). Fixed on the way: error summary now takes focus (`public/js/form-errors.js`), dashboard summary cards update live, the status message no longer claims demo accounts were emailed (guide challenges 16–17).
- ✅ Lighthouse 12.8 on the live site (owner asked Claude to run it): portal pages 100/100/100/100 on desktop and mobile; `/api-docs` lower only because of Swagger UI's own page (details in TESTING.md).
- Still open (minor): navbar toggle by keyboard at phone width (the browser window couldn't be narrowed).
- **2026-12-20:** Project 4 complete. Project 5 (TaskSync) was planned from this session; its planning docs are in `../Portfolio Project 5` (CLAUDE.md, PROJECT_SPEC.md, PROGRESS.md, README.md, INTERVIEW_GUIDE.md). Continue there in a new session.
