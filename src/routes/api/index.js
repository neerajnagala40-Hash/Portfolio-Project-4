// Applicant REST API (JSON, JWT). Stateless: no sessions or cookies here.
import express from 'express';
import cors from 'cors';
import config from '../../config/index.js';
import requireApplicant from '../../middleware/require-applicant.js';
import notFound from '../../middleware/not-found.js';
import { createLoginLimiter } from '../../middleware/login-limiter.js';
import { rejectInvalid } from '../../validators/common.js';
import * as rules from '../../validators/api-validators.js';
import * as auth from '../../controllers/api/auth-controller.js';
import * as jobs from '../../controllers/api/jobs-controller.js';
import * as applicants from '../../controllers/api/applicants-controller.js';
import * as applications from '../../controllers/api/applications-controller.js';
import { uploadResume } from '../../middleware/upload-resume.js';

export function createApiRouter({ loginLimiter = createLoginLimiter() } = {}) {
  const router = express.Router();

  // CORS only on /api, and only for listed origins (e.g. the Project 5 React app).
  // No credentials: the API uses a Bearer token, never cookies.
  router.use(cors({
    origin: function checkOrigin(origin, callback) {
      // No Origin header: Postman, curl, server-to-server. CORS is a browser rule.
      callback(null, !origin || config.corsOrigins.includes(origin));
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    exposedHeaders: ['Retry-After', 'X-Request-Id'],
    maxAge: 600
  }));
  router.use(function noStore(req, res, next) {
    // Responses can be personal (profile, applications): never cached by proxies.
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get('/', function apiIndex(req, res) {
    res.json({ name: 'HireHub API', version: '1.0.0', docs: '/api-docs' });
  });

  router.post('/auth/register', rules.registerRules, rejectInvalid, auth.register);
  router.post('/auth/login', rules.loginRules, rejectInvalid, auth.createLoginHandler(loginLimiter));

  router.get('/jobs', rules.searchJobsRules, rejectInvalid, jobs.listJobs);
  // Before /jobs/:id, or "recommended" would be read as a job id.
  router.get('/jobs/recommended', requireApplicant, rules.recommendedRules, rejectInvalid, jobs.recommendedJobs);
  router.get('/jobs/:id', rules.jobIdRule, rejectInvalid, jobs.getJob);
  router.post('/jobs/:id/save', requireApplicant, rules.jobIdRule, rejectInvalid, jobs.saveJob);
  router.delete('/jobs/:id/save', requireApplicant, rules.jobIdRule, rejectInvalid, jobs.unsaveJob);

  // Auth before Multer: a request without a valid token is refused before
  // its 2 MB upload is read into memory.
  router.post('/jobs/:id/apply', requireApplicant, rules.jobIdRule, rejectInvalid, uploadResume, rules.applyRules, rejectInvalid, applications.apply);
  router.get('/applications/me', requireApplicant, rules.myApplicationsRules, rejectInvalid, applications.myApplications);
  router.get('/applications/:id', requireApplicant, rules.applicationIdRule, rejectInvalid, applications.getApplication);

  router.get('/applicants/me', requireApplicant, applicants.getMe);
  router.patch('/applicants/me', requireApplicant, rules.updateProfileRules, rejectInvalid, applicants.updateMe);
  router.get('/applicants/me/saved-jobs', requireApplicant, applicants.savedJobs);

  // Unknown /api paths end here with a JSON 404, instead of falling through
  // to the portal (cookies, sessions) before reaching the 404.
  router.use(notFound);

  return router;
}
