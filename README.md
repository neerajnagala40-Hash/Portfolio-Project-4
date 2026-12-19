# HireHub

**A job portal backend with two architectures in one Node.js app: a server-rendered recruiter portal (MVC, sessions) and a documented REST API for applicants (JWT).**

> 🚧 In progress: planning done; built in Phases 1–8. This README is completed in Phase 8 with screenshots, the live link, demo logins and setup steps.

## Planned features
- **Recruiter portal (Express + EJS + Bootstrap):** register and log in, dashboard, create / edit / close jobs, see applicants ranked by skill match, update application status (emails the applicant), download résumés
- **Applicant REST API (JSON + JWT):** register and log in, search jobs with filters and pagination, apply with a PDF résumé, track applications, update profile and skills
- **Cross-cutting:** validation on every input, central error handling, request and error logging, login rate limiting, Swagger docs at `/api-docs`, a Postman collection, automated tests

## Tech stack
Node.js · Express · EJS · Bootstrap · MongoDB + Mongoose (Atlas) · express-session · JWT · bcrypt · express-validator · Multer · Nodemailer · Winston · Swagger · node:test · Render

## License
MIT
