// Logs one line per request when it finishes: method, path, status, time.
// A request id ties the request line to any error logged while handling it,
// and is sent back as X-Request-Id so a user can quote it in a bug report.
import crypto from 'node:crypto';
import logger from '../config/logger.js';

export default function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  req.id = crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);

  res.on('finish', function logRequest() {
    // Health checks every few seconds would bury the useful lines.
    if (req.path === '/healthz') return;
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    // req.path, not req.originalUrl: the query string can hold search text
    // (and, by mistake, tokens), and the path is enough to find the route.
    logger.log(level, `${req.method} ${req.baseUrl}${req.path} ${res.statusCode} ${ms.toFixed(1)}ms`, {
      requestId: req.id,
      userType: req.session?.recruiterId ? 'recruiter' : req.user ? 'applicant' : 'guest'
    });
  });
  next();
}
