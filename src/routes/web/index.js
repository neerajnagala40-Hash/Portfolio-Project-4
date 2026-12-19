// Recruiter portal routes (MVC: route → controller → model → EJS view).
// Express 5 passes rejected promises from async handlers to the error
// middleware, so handlers need no try/catch just to call next(error).
import express from 'express';
import cookieParser from 'cookie-parser';
import config from '../../config/index.js';
import { createSessionMiddleware } from '../../middleware/session.js';
import csrfProtection from '../../middleware/csrf.js';
import flash from '../../middleware/flash.js';
import currentRecruiter from '../../middleware/current-recruiter.js';
import { requireRecruiter, redirectIfLoggedIn } from '../../middleware/require-recruiter.js';
import { createLoginLimiter } from '../../middleware/login-limiter.js';
import { registerRules, loginRules } from '../../validators/web-validators.js';
import { jobFormRules } from '../../validators/common.js';
import * as auth from '../../controllers/web/auth-controller.js';
import * as dashboard from '../../controllers/web/dashboard-controller.js';
import * as jobs from '../../controllers/web/jobs-controller.js';
import * as applications from '../../controllers/web/applications-controller.js';

export function createWebRouter({ sessionMiddleware = createSessionMiddleware(), loginLimiter = createLoginLimiter() } = {}) {
  const router = express.Router();

  // Portal pages are personal (names, applicants): never cached by a shared proxy.
  router.use(function noStore(req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  router.use(cookieParser(config.sessionSecret));
  router.use(sessionMiddleware);
  router.use(currentRecruiter);
  router.use(flash);
  router.use(csrfProtection);

  router.get('/', function home(req, res) {
    if (req.recruiter) return res.redirect('/dashboard');
    res.render('pages/home', { title: 'Recruiter portal' });
  });

  router.get('/register', redirectIfLoggedIn, auth.showRegister);
  router.post('/register', redirectIfLoggedIn, registerRules, auth.register);
  router.get('/login', redirectIfLoggedIn, auth.showLogin);
  router.post('/login', redirectIfLoggedIn, loginRules, auth.createLoginHandler(loginLimiter));
  router.post('/logout', auth.logout);

  router.get('/dashboard', requireRecruiter, dashboard.showDashboard);

  router.get('/jobs/new', requireRecruiter, jobs.newJob);
  router.post('/jobs', requireRecruiter, jobFormRules, jobs.createJob);
  router.get('/jobs/:id', requireRecruiter, jobs.showJob);
  router.get('/jobs/:id/edit', requireRecruiter, jobs.editJob);
  router.post('/jobs/:id/edit', requireRecruiter, jobFormRules, jobs.updateJob);
  router.post('/jobs/:id/close', requireRecruiter, jobs.closeJob);
  router.post('/jobs/:id/reopen', requireRecruiter, jobs.reopenJob);

  router.post('/applications/:id/status', requireRecruiter, applications.updateStatus);
  router.get('/applications/:id/resume', requireRecruiter, applications.downloadResume);

  return router;
}
