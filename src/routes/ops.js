// /ops: a small status page for the owner (uptime, database, counts, recent
// warnings and errors), behind HTTP basic auth (express-basic-auth).
// Basic auth sends the password with every request, so it's only acceptable
// over HTTPS (Render) and for one admin user; it's switched off (404) unless
// OPS_USER and OPS_PASSWORD are set.
import express from 'express';
import basicAuth from 'express-basic-auth';
import mongoose from 'mongoose';
import config from '../config/index.js';
import { databaseState } from '../config/database.js';
import { getRecentProblems } from '../config/logger.js';
import { createLoginLimiter, minutesText } from '../middleware/login-limiter.js';
import { NotFoundError, TooManyRequestsError } from '../errors/app-error.js';
import { Recruiter, Applicant, Job, Application, Session } from '../models/index.js';

function formatUptime(seconds) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [days && `${days} d`, (days || hours) && `${hours} h`, `${minutes} min`].filter(Boolean).join(' ');
}

export function createOpsRouter({ ops = config.ops, limiter = createLoginLimiter({ maxPerAccount: 10, maxPerIp: 20 }) } = {}) {
  const router = express.Router();
  const enabled = Boolean(ops.user && ops.password);

  router.use('/ops', function opsGuard(req, res, next) {
    if (!enabled) return next(new NotFoundError('Page not found'));
    res.setHeader('Cache-Control', 'no-store');
    // Basic auth has no lockout of its own: the same failure limiter as the logins.
    const wait = limiter.retryAfter(req, 'ops');
    if (wait > 0) return next(new TooManyRequestsError(wait, `Too many failed attempts. Try again in ${minutesText(wait)}`));
    next();
  }, basicAuth({
    // safeCompare runs in constant time, so response timing doesn't leak
    // how much of the password was right. Both checks always run (& not &&).
    authorizer: function checkCredentials(user, password) {
      return Boolean(basicAuth.safeCompare(user, ops.user) & basicAuth.safeCompare(password, ops.password));
    },
    challenge: true,
    realm: 'HireHub ops',
    // The authorizer doesn't receive the request, so failures are counted
    // here (only when credentials were actually sent, not the first challenge).
    unauthorizedResponse: function countFailure(req) {
      if (req.get('authorization')) limiter.failed(req, 'ops');
      return 'Authentication required';
    }
  }), function resetFailures(req, res, next) {
    limiter.succeeded(req, 'ops');
    next();
  });

  router.get('/ops', async function opsPage(req, res) {
    const db = databaseState();
    let counts = null;
    if (db === 'up') {
      const [recruiters, applicants, openJobs, jobs, applications, sessions, resumes] = await Promise.all([
        Recruiter.estimatedDocumentCount(), Applicant.estimatedDocumentCount(), Job.countDocuments({ status: 'open' }), Job.estimatedDocumentCount(),
        Application.estimatedDocumentCount(), Session.countDocuments({ expires: { $gt: new Date() } }),
        mongoose.connection.db.collection('resumes.files').estimatedDocumentCount()
      ]);
      counts = { recruiters, applicants, openJobs, jobs, applications, sessions, resumes };
    }
    const memory = process.memoryUsage();
    res.render('pages/ops', {
      title: 'Ops',
      status: {
        environment: config.env,
        nodeVersion: process.version,
        uptime: formatUptime(Math.round(process.uptime())),
        database: db,
        memoryMb: Math.round(memory.rss / 1024 / 1024),
        heapMb: Math.round(memory.heapUsed / 1024 / 1024),
        email: config.smtp.host ? `SMTP ${config.smtp.host}:${config.smtp.port}` : (config.isTest ? 'test transport' : 'Ethereal (development)')
      },
      counts,
      problems: getRecentProblems()
    });
  });

  return router;
}
