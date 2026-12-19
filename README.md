# HireHub

**A job portal backend: one Node.js app with two architectures. Recruiters use a server-rendered portal (MVC, sessions); applicants and any client use a documented REST API (JWT).**

Recruiters post jobs and see every applicant **ranked by how well their skills match the job**, change application status (the applicant is emailed) and download résumés. Applicants search jobs, get recommendations, save jobs, apply with a PDF résumé and follow their applications. New applications appear on the recruiter's dashboard **live**, without a refresh.

> **Live demo:** https://hirehub-jcva.onrender.com · **API docs (Swagger):** https://hirehub-jcva.onrender.com/api-docs
> The free server sleeps when idle: the first request can take about a minute.

| Try it as | Email | Password | Where |
|---|---|---|---|
| Recruiter | `recruiter@hirehub.demo` | `Recruiter#2026` | Portal: [/login](https://hirehub-jcva.onrender.com/login) |
| Applicant | `applicant@hirehub.demo` | `Applicant#2026` | API: [/api-docs](https://hirehub-jcva.onrender.com/api-docs) → `POST /api/auth/login` → **Authorize** |

*(Demo data only; it may be reset at any time. Emails to the demo accounts are not sent; register your own applicant in Swagger to receive real ones.)*

## Screenshots
**Recruiter dashboard:** live counts, your jobs and the latest applications.
![Recruiter dashboard](docs/screenshots/dashboard.jpg)

**A job's applicants, best match first:** the skill-match score, what each applicant has and is missing, and the next allowed status step.
![Applicants ranked by skill match](docs/screenshots/job-applicants.jpg)

<table>
<tr>
<td width="34%"><strong>On a phone (375&nbsp;px)</strong><br><img src="docs/screenshots/mobile-job.jpg" alt="Job page on a phone-width screen"></td>
<td><strong>Applicant REST API in Swagger UI</strong><br><img src="docs/screenshots/swagger.jpg" alt="Swagger UI listing the HireHub API routes"><br><br><strong>Home page</strong><br><img src="docs/screenshots/home.jpg" alt="HireHub home page"></td>
</tr>
</table>

## What it shows
- **Two architectures, one codebase.** MVC with EJS views and session cookies for an internal, form-heavy dashboard; a stateless JSON REST API with JWT for any client (web, mobile, Postman). Both share the same Mongoose models and services.
- **Database design.** Four related collections with validation, a text index for search, a unique compound index that makes double-applying impossible even under concurrent requests, a many-to-many saved-jobs relation, and résumés stored in **MongoDB GridFS**.
- **Algorithms.** Skill-match ranking with hash sets (O(1) lookups), top-k job recommendations with a **min-heap** (O(n log k)), skip/limit pagination with its trade-offs documented.
- **Security built by hand.** bcrypt, session fixation protection, CSRF tokens, login rate limiting with `Retry-After`, NoSQL-injection and ReDoS defences, a strict Content Security Policy, uploads checked by their bytes, no mass assignment, ownership checks that answer 404.
- **Production habits.** Validated config that fails fast, central error handling with one JSON error shape, Winston logs with secret redaction and request ids, a health check that reports database outages (503), graceful shutdown, an ops page behind basic auth.
- **Tested.** 149 automated tests with Node's built-in test runner, including real HTTP requests against a test database, concurrency races and failure paths. A test fails if any API route is missing from the Swagger docs. Lighthouse on the live site: **100 in Performance, Accessibility, Best practices and SEO** on the portal pages (desktop and mobile).

## Features
**Recruiter portal**
- Register / log in / log out (sessions in MongoDB, 8-hour rolling expiry)
- Dashboard: open jobs, application counts by status, latest applications (live via Socket.io)
- Post, edit, close and reopen jobs (title, description, location, type, required skills, salary range)
- Applicants per job ranked by skill match, with matched and missing skills
- Status workflow: applied → shortlisted → hired, or rejected (each change emails the applicant)
- Résumé download (streamed from GridFS)

**Applicant REST API** (full reference at `/api-docs`)

| | |
|---|---|
| `POST /api/auth/register`, `POST /api/auth/login` | JWT (1 day) |
| `GET /api/jobs?search=&location=&skills=&type=&page=&limit=` | Text search by relevance, filters, pagination |
| `GET /api/jobs/:id` | Job detail |
| `GET /api/jobs/recommended` | Best matches for your skills (min-heap) |
| `POST` / `DELETE /api/jobs/:id/save`, `GET /api/applicants/me/saved-jobs` | Saved jobs |
| `POST /api/jobs/:id/apply` | Multipart PDF upload (≤ 2 MB) + confirmation email |
| `GET /api/applications/me`, `GET /api/applications/:id` | Your applications and their status history |
| `GET` / `PATCH /api/applicants/me` | Profile and skills |

## Tech stack
| Area | Tools |
|---|---|
| Runtime | Node.js 24, ES modules, npm, nodemon |
| Web | Express 5, EJS + express-ejs-layouts, Bootstrap 5, body-parser, cookie-parser |
| Data | MongoDB (Atlas in production), Mongoose 9, GridFS (MongoDB driver) |
| Auth | express-session (custom Mongo store), jsonwebtoken, bcrypt, express-basic-auth (ops) |
| Input and files | express-validator, Multer |
| Messaging | Nodemailer (SMTP), Socket.io, Node `events` |
| Docs and ops | swagger-ui-express (hand-written OpenAPI 3), Postman collection, Winston, cors, dotenv |
| Testing | `node:test`, `node:assert`, Node `fetch` |
| Hosting | Render (Blueprint in `render.yaml`), MongoDB Atlas |

No frameworks or libraries beyond these: security headers, CSRF, the session store, rate limiting and the min-heap are written in the project (see `INTERVIEW_GUIDE.md` for why).

## Run it locally
Needs Node.js 22+ and MongoDB running locally (e.g. `brew services start mongodb-community`).

```bash
git clone https://github.com/neerajnagala40-Hash/Portfolio-Project-4.git
cd Portfolio-Project-4
npm install
npm run seed      # demo data in the local hirehub-dev database (asks before wiping)
npm run dev       # http://localhost:3000  ·  API docs: http://localhost:3000/api-docs
```

No `.env` is needed locally: development uses the local database and dev-only secrets, and emails go to an [Ethereal](https://ethereal.email) test inbox (preview links appear in the terminal). For production every variable is listed in `.env.example`, and the app refuses to start if one is missing.

| Command | What it does |
|---|---|
| `npm run dev` | Development server with auto-restart |
| `npm start` | Production start |
| `npm test` | All 149 tests (local MongoDB) |
| `npm run test:unit` | 55 pure-logic tests, no database |
| `npm run seed` | Demo data (refuses production) |
| `npm run postman` | Regenerates the Postman collection |
| `npm run debug` | Starts with the Node inspector (`chrome://inspect`) |

## Project structure
```
src/
  app.js, server.js       Express app (no listen) and production entry point
  config/                 validated config, Winston logger, MongoDB connection
  models/                 Recruiter, Applicant, Job, Application, Session
  controllers/web, api    portal (EJS) and API (JSON) controllers
  routes/                 web, api, docs (Swagger), ops
  middleware/             sessions, CSRF, auth, login limiter, uploads, errors, logging, headers
  services/               email, GridFS files, events, Socket.io, session store, JWT
  lib/                    pure logic: ranking, min-heap, search query, pagination, workflow
  views/                  EJS layouts, pages and partials
  docs/openapi.js         the API specification
tests/unit, tests/integration
docs/postman/             Postman collection
```

## Documentation
- [`INTERVIEW_GUIDE.md`](INTERVIEW_GUIDE.md): architecture, database design, every decision and its alternatives, DSA, security, limitations, challenges and fixes, 60 interview questions
- [`TESTING.md`](TESTING.md): what the tests cover and a manual test checklist
- `/api-docs` (Swagger UI) and [`docs/postman/`](docs/postman/)

## Known limitations
The login limiter and live notifications run in one process (several instances would need Redis); JWTs can't be revoked before they expire; log files are lost on Render restarts (console logs are kept); the free Render service sleeps when idle. Details and the fixes at scale are in the interview guide.

## License
MIT
