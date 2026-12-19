# Instructions for Claude Code (Portfolio Project 4: HireHub)

**At the start of every session, read `PROGRESS.md`, then `PROJECT_SPEC.md`.** PROGRESS has the current phase, every decision, the open questions and what's next; PROJECT_SPEC has the full specification (the owner's original brief plus the agreed changes in Part B, which win where they differ). Update PROGRESS at the end of every phase and whenever a decision is made.

## Project rules (set by the owner, apply to every phase)
1. **Course tech only** (source: `../Coding Ninjas - What I Learned.pdf`): Node.js, npm, nodemon, ES modules, core modules (fs, path, http, events, readline), Express, EJS, express-ejs-layouts, body-parser, Bootstrap, express-validator, Multer, express-session, cookie-parser, express-basic-auth, jsonwebtoken, bcrypt, cors, Winston, custom error classes, swagger-ui-express, dotenv, Nodemailer, Socket.io, MongoDB, the MongoDB Node driver, Mongoose, Atlas, Node's test runner (`node:test`, `node:assert`), Postman, Git/GitHub, Render. About 5–10% flexibility. If anything outside this seems needed, **stop and ask first**.
   - **Not allowed:** TypeScript, NestJS/Fastify/Koa or any other framework, React or another front-end framework (Project 5), SQL databases, Redis, helmet, connect-mongo, express-rate-limit, csurf, swagger-jsdoc, test libraries (Jest, Vitest, Mocha, Chai, supertest, mongodb-memory-server…), lodash, Cloudinary/S3, GitHub Pages.
   - When a course tool and a new tool both fit, **use the course tool**.
   - **Apply the course fully (owner, 2026-12-19):** "whatever we learned in the course should be applied to the project." Where a course skill fits naturally, use it (hence the 8 additions in PROJECT_SPEC B-Q3).
2. **Function declarations**, not arrow functions, everywhere: route handlers, middleware, controllers, Mongoose hooks and methods, callbacks: `router.get('/jobs', function listJobs(req, res, next) {…})`, `jobs.filter(function isOpen(job) { return job.status === 'open'; })`. Class methods are fine.
3. **Explain after each phase** in plain, non-technical words: what was built, why, and one thing the owner can change to understand it.
4. **Comment decisions in code**: a short "why" wherever a design choice is made.
5. **INTERVIEW_GUIDE.md is written alongside the code**: the 11 sections from `../Project Interview Guide Checklist for every project.pdf`, adapted to this project. Log real problems in §10 as they happen. Add every genuinely relevant question to §11 (no fixed count; the checklist asks for at least 30–40) and rate each one's complexity out of 5:
   - 1: recall
   - 2: explain a choice
   - 3: how it works, plus a trade-off
   - 4: deeper mechanics or a debugging story
   - 5: design under constraints or scaling
6. **README.md is for recruiters**: what it does, tech stack, screenshots, live link, demo logins, how to run.
7. **Commit after every working phase** with a clear message. **Push policy (owner):** all phases (1–8) are built and committed locally; nothing is pushed until the owner has reviewed and tested the project. Then the public repo `Portfolio-Project-4` is created and pushed, deployed on Render with Atlas, and the checkpoint branch `v1-live` is created.
8. **Autonomy:** complete Phases 1–8 without stopping. Ask only when the owner is genuinely needed (a decision outside this spec, an account or login, a push). Accounts (Atlas, email provider, Render) are only needed at deploy time.

## Fixed decisions (don't revisit without asking)
- **Owner's planning answers (2026-12-19), stick to them:**
  1. **Résumés are stored inside MongoDB (GridFS)**, never on the server's disk: the owner's choice, because MongoDB is what the course taught and it fits the portfolio.
  2. **Email: whatever is free and works well.** Nodemailer via a free SMTP provider on port 2525 (e.g. Brevo); if that fails on Render, another free option that really delivers. Never a paid plan; never a fake-only inbox in production.
  3. **All 8 reverse-check course skills are added** (Socket.io, EventEmitter, GridFS, saved jobs, heap recommendations, express-basic-auth `/ops`, readline seed prompt, environments + debugging).
- One Express app with two sides: recruiter portal (MVC, EJS, sessions) at `/`, applicant REST API (JSON, JWT) at `/api`. Swagger at `/api-docs`.
- Development and tests use the **local** MongoDB (`hirehub-dev`, `hirehub-test`); production uses Atlas. Tests never touch production.
- Secrets only in `.env` (never committed); `.env.example` documents every variable. The config module validates them at start-up.
- Pure logic (ranking, status workflow, pagination maths, query building, rate limiter, heap) lives in `src/lib` with no Express, Mongoose or network calls, so `node:test` can test it directly.
- Never log passwords, tokens, cookies or résumé contents.
- Git identity: "Neeraj Nagala" with the GitHub noreply email (`285276624+neerajnagala40-Hash@users.noreply.github.com`), set locally in this repo; never the personal email. Repo: `Portfolio-Project-4`, public.

## Lessons carried over from Projects 1–3
- Check every colour against every background it sits on (WCAG AA 4.5:1 text, 3:1 borders/graphics). One visible focus style. Test at 360 / 768 / 1024 / 1440px and keyboard-only. Run Lighthouse on the running production server, not with nodemon.
- External services fail (database, email): every call needs a timeout, clear errors and logging; the app must start and say what's wrong rather than hang.
- Before deploying, rehearse Render's build from a **fresh clone** (only committed files exist there). Keep test screenshots out of the repo; anchor `.gitignore` rules (`/screenshots/`).
- Serve a Content Security Policy and check every page under it before deploying.
- Test the deployed configuration too (real env variables), not only the local one (Project 3, challenges 7–8).

## Commands (filled in during Phase 1)
- `npm run dev`: nodemon server
- `npm test` / `npm run test:unit`: all tests (needs local MongoDB) / pure-logic tests only (used by Render's build)
- `npm run seed`: demo data in `hirehub-dev`
- `npm start`: production start
