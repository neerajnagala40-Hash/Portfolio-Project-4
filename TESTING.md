# HireHub: Testing

Two kinds of testing: **automated tests** (run with one command) and a **manual checklist** for the owner's review before anything is pushed.

---

## 1. Automated tests

```bash
npm test             # everything: 149 tests (needs the local MongoDB running)
npm run test:unit    # pure logic only: 55 tests, no database (this is what Render's build runs)
npm run test:integration
```

Tools: Node's built-in test runner (`node:test`) and `node:assert/strict`, nothing else. Integration tests start the real app on a random port (`app.listen(0)`) and send real HTTP requests with Node's `fetch` against the local `hirehub-test` database, which is emptied before each test. Tests can never touch another database: in test mode the config only accepts a local database whose name ends in `-test`.

| Area | File | Tests | What is checked |
|---|---|---|---|
| Config | `unit/config.test.js` | 10 | Dev defaults, production fails fast on missing/short secrets, tests can’t use the dev or a remote database, Render URL fallback, proxy hops |
| Skills | `unit/skills.test.js` | 4 | Lower-case, trimmed, unique; comma strings |
| Status workflow | `unit/status-workflow.test.js` | 6 | Allowed and refused transitions, final states, `__proto__` input |
| Login limiter | `unit/attempt-limiter.test.js` | 5 | Limit, retry time, window expiry, reset, memory cap (fake clock) |
| Pagination | `unit/pagination.test.js` | 4 | Skip maths, clamping, metadata |
| Job search | `unit/job-query.test.js` | 7 | Text search + relevance, escaped location regex, `$all` skills, filters; regex escaping |
| Ranking + heap | `unit/ranking.test.js` | 9 | Skill match score, applicant ranking, min-heap order, top-k equals brute force on 300 random jobs |
| Email + files | `unit/email-and-files.test.js` | 6 | Templates escape HTML, demo addresses never emailed, PDF magic bytes, safe download names |
| Logger | `unit/logger.test.js` | 1 | Passwords, tokens, cookies redacted at any depth |
| Postman | `unit/postman.test.js` | 3 | Collection calls only real routes, covers all of them, every request has a test |
| App basics | `integration/app.test.js` | 7 | `/healthz`, security headers, request id, JSON vs HTML 404, bad JSON 400, body limit 413 |
| Models | `integration/models.test.js` | 15 | bcrypt hook, hidden hash, unique emails, validation, text index, unique application, session store, GridFS round trip, seed |
| Portal auth | `integration/portal-auth.test.js` | 12 | Register, validation, duplicate 409, CSRF 403, login, session rotation, generic 401, lockout 429, logout, safe redirect, array input |
| Portal jobs | `integration/portal-jobs.test.js` | 9 | Login required, post/edit/close/reopen, validation, no mass assignment, other recruiter's job 404, dashboard filter |
| Portal applications | `integration/portal-applications.test.js` | 7 | Ranking on the job page, shortlist → hire with history and emails, refused transition, CSRF, résumé download, other recruiter 404 |
| API auth + profile | `integration/api-auth.test.js` | 12 | Register/login, no password in responses, 72-byte limit, injection objects, 429, missing/bad/expired/`none`/wrong-secret tokens, deleted account, profile update, CORS |
| API jobs | `integration/api-jobs.test.js` | 11 | List, pagination without repeats, search relevance, filters, invalid queries, bracket operators ignored, detail, recommendations, saved jobs, 200 limit |
| API applications | `integration/api-applications.test.js` | 7 | Apply → GridFS + email + live event, duplicates, 3 parallel applies keep 1, fake PDF, 2 MB limit, closed job, my applications |
| API docs | `integration/api-docs.test.js` | 4 | Spec documents exactly the Express routes, `$ref`s resolve, path params, security, Swagger CSP |
| Ops | `integration/ops.test.js` | 4 | Off without credentials, basic auth challenge, page content, lockout |
| Proxy chain | `integration/trust-proxy.test.js` | 3 | Real client found behind Render's 3 proxies, the 1-hop bug reproduced, a faked address ignored |
| Failure paths | `integration/failure-paths.test.js` | 3 | Database down: `/healthz` 503, API 503 within seconds, login page still renders |

**Last run:** 149 / 149 passing, no warnings (2026-12-19, Node 24.16, MongoDB 7.0 local).

### Checked by script (Phase 7)
An HTML audit of every portal page while logged in (home, login, register, 404, dashboard and its filters, post a job, three job pages and their edit forms) found **no** inline scripts, `<style>` blocks, `style` attributes or inline event handlers (so the strict CSP blocks nothing), no unlabelled fields, no duplicate ids, exactly one `h1` per page and no skipped heading levels. Every colour pair in `public/css/site.css` was measured: text pairs 7.2:1 to 18.9:1, the focus halo 5.0:1 (WCAG AA needs 4.5:1 for text and 3:1 for outlines).

### Still to check in a browser
The Chrome extension wasn't connected during Phase 7, so these are open for the owner's review (or a later session):
- [x] Layout at 360, 768, 1024 px and the 1280 px desktop window (dashboard table, job page, forms, navbar collapse); no page overflows sideways (2026-12-19, Chrome; narrow widths measured in a frame of that exact width because the window could not shrink)
- [x] Keyboard only: skip link first, 3px focus ring on every link, field and button (dashboard, job form, register), error summary takes focus and its links jump to the field, status buttons work with Enter (2026-12-19). Navbar toggle not keyboard-tested: the browser window could not be narrowed
- [x] Browser console: no errors on the portal pages, the live `/register` and the live `/api-docs` (all 14 operations rendered); Socket.io connected (2026-12-19)
- [x] Live update: applied through the API with the dashboard open → toast, latest-applications list, the job's row **and the summary cards** update without a refresh (the cards were fixed during this check)
- [x] Lighthouse 12.8 on the **live** site (production server, 2026-12-19), desktop and mobile:

  | Page | Performance | Accessibility | Best practices | SEO |
  |---|---|---|---|---|
  | `/` home | 100 / 100 | 100 / 100 | 100 / 100 | 100 / 100 |
  | `/login` | 100 / 100 | 100 / 100 | 100 / 100 | 100 / 100 |
  | `/register` | 100 / 100 | 100 / 100 | 100 / 100 | 100 / 100 |
  | `/api-docs` (Swagger UI) | 95 / 77 | 89 / 89 | 96 / 93 | 80 / 80 |

  (desktop / mobile). Every point lost on `/api-docs` comes from the Swagger UI library's own page: no viewport or meta description in its template, its heading levels and unlabelled server dropdown, and about 1 MB of its JavaScript (about 4 s first paint on Lighthouse's throttled phone). Left as is: it's a developer tool page, and fixing it would mean replacing the library's HTML.

---

## 2. Manual checklist for the owner

### Set up (once)
```bash
cd ~/Downloads/"Portfolio Projects"/"Portfolio Project 4"
npm install
npm run seed        # answer y: fills hirehub-dev with demo data
npm run dev         # http://localhost:3000
```

| Account | Email | Password | Where |
|---|---|---|---|
| Recruiter | `recruiter@hirehub.demo` | `Recruiter#2026` | Portal: http://localhost:3000/login |
| Applicant | `applicant@hirehub.demo` | `Applicant#2026` | API: http://localhost:3000/api-docs |

### A. Recruiter portal
1. [ ] Open http://localhost:3000, click **Log in**, sign in as the demo recruiter → dashboard with 5 open jobs and 11 applications.
2. [ ] Click **Backend Developer (Node.js)** → applicants listed best match first (Sara Khan at the top), each with a match bar, "Has" and "Missing" skills.
3. [ ] Click **Download résumé** → a PDF downloads and opens.
4. [ ] Click **Shortlist** on an "applied" applicant → green message; the card now offers **Mark as hired** / **Reject**. The terminal (where `npm run dev` runs) shows an **Email preview** link: open it to see the email.
5. [ ] **Post a job** with an empty form → every error is listed at the top and next to its field.
6. [ ] Post a real job → it opens with "is live"; **Edit** it; **Close** it → status "Closed"; **Reopen** it.
7. [ ] Wrong password 6 times on the login page → "Too many failed attempts".
8. [ ] **Log out** → "You have logged out"; http://localhost:3000/dashboard sends you back to log in.

### B. Applicant API (Swagger UI)
1. [ ] Open http://localhost:3000/api-docs.
2. [ ] `POST /api/auth/login` → **Try it out** → Execute (the demo login is pre-filled) → copy the `token`.
3. [ ] **Authorize** (top right) → paste the token.
4. [ ] `GET /api/jobs` with `search` = `developer` → results with a `relevance` score; try `skills` = `node.js,mongodb`.
5. [ ] `GET /api/jobs/recommended` → best matches first, with `matched` and `missing` skills.
6. [ ] Keep the recruiter dashboard open in another window. `POST /api/jobs/{id}/apply` with a job id from step 4 and any PDF → 201, and a **New application** notice appears on the dashboard without a refresh.
7. [ ] Apply to the same job again → 409 "already applied". Try a non-PDF file → 400.
8. [ ] `GET /api/applications/me` → the new application is listed first.

### C. Postman (optional)
Import `docs/postman/HireHub.postman_collection.json`, run **Auth → Log in (demo applicant)**, then the other folders. Every request has tests (see the **Test Results** tab).

### D. Ops page
Add `OPS_USER=owner` and `OPS_PASSWORD=<12+ characters>` to `.env`, restart, open http://localhost:3000/ops → browser login → status, counts, recent warnings.

### E. When things fail
1. [ ] Stop MongoDB (`brew services stop mongodb-community@7.0`) while the app runs → http://localhost:3000/healthz shows `degraded` (503); the API answers 503 "temporarily unavailable". Start it again (`brew services start mongodb-community@7.0`) → back to normal within seconds.
2. [ ] Stop MongoDB, then run `npm run dev` → it exits within about 5 seconds with "Could not connect to MongoDB".

### F. Tests
`npm test` → 149 passing.

## Live site (2026-12-19, https://hirehub-jcva.onrender.com)
- Health: database up (Atlas, Mumbai); every page 200, unknown page 404, `/ops` 401 without login.
- HTTPS headers: HSTS, CSP, `Secure` + `HttpOnly` cookies, `nosniff`, `DENY` framing.
- 11-step end-to-end journey (register → search → recommend → save → apply → duplicate 409 → fake PDF 400 → recruiter ranks → shortlist → applicant sees status → résumé download): all passed.
- Login limiter: 5 wrong passwords → 6th gets 429 with `Retry-After` (after the proxy-hops fix).
- Real email: "Application received" delivered by Brevo to a Gmail inbox.
