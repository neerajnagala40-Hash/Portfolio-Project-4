// Turns raw environment variables into one validated, frozen config object.
// Why a pure function (no dotenv, no process.env inside): the unit tests can
// feed it any environment and check that bad ones are refused, without
// touching the real environment of the test process.

const ENVIRONMENTS = ['development', 'test', 'production'];

// Development and test get working defaults so `npm run dev` and `npm test`
// run on a fresh clone with no .env. Production gets none: a missing secret
// there must stop the app at start-up, not fail later on the first login.
const DEV_SECRET = 'dev-only-secret-change-me-dev-only-secret';
const TEST_SECRET = 'test-only-secret-not-for-production-use-1234';

export class ConfigError extends Error {
  constructor(problems) {
    super('Invalid configuration:\n  - ' + problems.join('\n  - '));
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

function toInt(value, fallback) {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isInteger(n) ? n : NaN;
}

function toList(value) {
  if (!value) return [];
  return value.split(',').map(function trim(item) { return item.trim(); }).filter(Boolean);
}

function isLocalMongoUri(uri) {
  return /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri);
}

export function buildConfig(env) {
  const problems = [];
  const nodeEnv = env.NODE_ENV || 'development';
  if (!ENVIRONMENTS.includes(nodeEnv)) {
    problems.push(`NODE_ENV must be one of ${ENVIRONMENTS.join(', ')} (got "${nodeEnv}")`);
  }
  const isProduction = nodeEnv === 'production';
  const isTest = nodeEnv === 'test';

  function secret(name) {
    const value = env[name];
    if (value) {
      if (value.length < 32) problems.push(`${name} must be at least 32 characters`);
      return value;
    }
    if (isProduction) {
      problems.push(`${name} is required in production`);
      return '';
    }
    return isTest ? TEST_SECRET : DEV_SECRET;
  }

  // Tests read TEST_MONGODB_URI only, never MONGODB_URI: a developer's .env
  // points MONGODB_URI at hirehub-dev (or worse, Atlas), and the test suite
  // empties its database before every test.
  let mongoUri;
  if (isTest) {
    mongoUri = env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/hirehub-test';
    if (!isLocalMongoUri(mongoUri) || !/-test(\?|$)/.test(mongoUri)) {
      problems.push('TEST_MONGODB_URI must be a local database whose name ends in "-test"');
    }
  } else {
    mongoUri = env.MONGODB_URI || (isProduction ? '' : 'mongodb://127.0.0.1:27017/hirehub-dev');
    if (!mongoUri) problems.push('MONGODB_URI is required in production');
  }

  const port = toInt(env.PORT, 3000);
  if (!(port >= 0 && port <= 65535)) problems.push('PORT must be a whole number between 0 and 65535');

  // Number of proxies in front of the app. Render (measured 2026-12-19):
  // Cloudflare, Render's load balancer and a local proxy = 3.
  const trustProxyHops = toInt(env.TRUST_PROXY_HOPS, isProduction ? 3 : 0);
  if (!(trustProxyHops >= 0 && trustProxyHops <= 10)) problems.push('TRUST_PROXY_HOPS must be a whole number from 0 to 10');

  const smtpPort = toInt(env.SMTP_PORT, 2525);
  if (Number.isNaN(smtpPort)) problems.push('SMTP_PORT must be a whole number');

  // Production must really deliver email (owner's rule: no fake inbox live).
  const smtp = {
    host: env.SMTP_HOST || '',
    port: smtpPort,
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || ''
  };
  if (isProduction && (!smtp.host || !smtp.user || !smtp.pass)) {
    problems.push('SMTP_HOST, SMTP_USER and SMTP_PASS are required in production');
  }
  const mailFrom = env.MAIL_FROM || 'HireHub <no-reply@hirehub.local>';
  if (isProduction && !env.MAIL_FROM) problems.push('MAIL_FROM is required in production');

  // /ops is protected by basic auth; without credentials it stays switched off.
  const ops = { user: env.OPS_USER || '', password: env.OPS_PASSWORD || '' };
  if (ops.password && ops.password.length < 12) problems.push('OPS_PASSWORD must be at least 12 characters');

  // Render sets RENDER_EXTERNAL_URL (https://<service>.onrender.com) by itself.
  const appUrl = env.APP_URL || env.RENDER_EXTERNAL_URL || `http://localhost:${port}`;
  const sessionSecret = secret('SESSION_SECRET');
  const jwtSecret = secret('JWT_SECRET');

  if (problems.length > 0) throw new ConfigError(problems);

  return Object.freeze({
    env: nodeEnv,
    isProduction,
    isTest,
    isDevelopment: nodeEnv === 'development',
    port,
    trustProxyHops,
    appUrl,
    mongoUri,
    sessionSecret,
    jwt: Object.freeze({ secret: jwtSecret, expiresIn: env.JWT_EXPIRES_IN || '1d' }),
    corsOrigins: Object.freeze(toList(env.CORS_ORIGINS)),
    // Tests expect many 4xx responses; only real errors should show in their output.
    logLevel: env.LOG_LEVEL || (isTest ? 'error' : 'info'),
    // Bcrypt cost 12 in real use; tests use the minimum (4) so hundreds of
    // hashes don't take minutes. The hashing code path is identical.
    bcryptRounds: isTest ? 4 : 12,
    smtp: Object.freeze(smtp),
    mailFrom,
    ops: Object.freeze(ops)
  });
}
