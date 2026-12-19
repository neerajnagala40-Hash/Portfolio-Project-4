// Builds the Express app. It does not listen: server.js does that in
// production, and the integration tests call app.listen(0) on a random port.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import expressLayouts from 'express-ejs-layouts';
import bodyParser from 'body-parser';
import config from './config/index.js';
import { databaseState } from './config/database.js';
import securityHeaders from './middleware/security-headers.js';
import requestLogger from './middleware/request-logger.js';
import notFound from './middleware/not-found.js';
import errorHandler from './middleware/error-handler.js';
import { createWebRouter } from './routes/web/index.js';
import { createSessionMiddleware } from './middleware/session.js';
import { createLoginLimiter } from './middleware/login-limiter.js';
import { createApiRouter } from './routes/api/index.js';
import * as viewHelpers from './views/helpers.js';
import { createDocsRouter } from './routes/docs.js';
import { createOpsRouter } from './routes/ops.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

// Options let tests inject a login limiter with a fake clock.
export function createApp({ loginLimiter = createLoginLimiter(), apiLoginLimiter = createLoginLimiter(), ops } = {}) {
  const app = express();
  // Created once and shared: Socket.io (server.js) reads the same sessions
  // to know which recruiter a live connection belongs to.
  const sessionMiddleware = createSessionMiddleware();
  app.locals.sessionMiddleware = sessionMiddleware;
  app.locals.loginLimiter = loginLimiter;
  // A separate limiter for the API: the same email can be a recruiter and an applicant.
  app.locals.apiLoginLimiter = apiLoginLimiter;

  // Render puts one proxy in front of the app; without this, req.secure is
  // false and req.ip is the proxy's address (which would put every user in
  // the same login-limiter bucket).
  if (config.isProduction) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.set('view engine', 'ejs');
  app.set('views', path.join(here, 'views'));
  app.use(expressLayouts);
  app.set('layout', 'layouts/main');
  app.locals.fmt = viewHelpers;

  app.use(securityHeaders);
  app.use(requestLogger);

  // Static files before sessions: CSS and images don't need a session lookup.
  // Bootstrap comes from the npm package rather than a CDN so the CSP can stay 'self'.
  const staticOptions = { maxAge: config.isProduction ? '7d' : 0 };
  app.use('/vendor/bootstrap', express.static(path.join(root, 'node_modules/bootstrap/dist'), staticOptions));
  app.use(express.static(path.join(root, 'public'), staticOptions));

  // Small limits: no route needs a big JSON or form body (résumés go through Multer).
  // extended: false parses forms with querystring, which never builds nested
  // objects, one less way to smuggle { "$gt": "" } into a query.
  app.use(bodyParser.json({ limit: '100kb' }));
  app.use(bodyParser.urlencoded({ extended: false, limit: '100kb' }));

  app.get('/healthz', function healthCheck(req, res) {
    const db = databaseState();
    // 503 when the database is down so Render's health check notices.
    res.status(db === 'up' ? 200 : 503).json({ status: db === 'up' ? 'ok' : 'degraded', database: db, uptimeSeconds: Math.round(process.uptime()) });
  });

  // Docs and /ops before the portal router: they need no session or CSRF cookie.
  app.use(createDocsRouter());
  app.use(createOpsRouter(ops ? { ops } : undefined));
  // TEMPORARY diagnostic (removed in the next commit): echoes the caller's own proxy chain.
  app.get('/healthz/proxy', function proxyDiagnostic(req, res) {
    res.json({ ip: req.ip, ips: req.ips, forwardedFor: req.get('x-forwarded-for'), socket: req.socket.remoteAddress, headers: Object.keys(req.headers).filter(function proxyish(h) { return /forward|client|cf-|real|render/i.test(h); }) });
  });
  app.use('/api', createApiRouter({ loginLimiter: apiLoginLimiter }));
  app.use('/', createWebRouter({ sessionMiddleware, loginLimiter }));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
