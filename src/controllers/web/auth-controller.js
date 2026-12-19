// Recruiter register / login / logout (sessions).
import { Recruiter } from '../../models/index.js';
import { compareWithDummy } from '../../models/plugins/password.js';
import { formErrors, validData } from '../../validators/common.js';
import { rotateCsrfToken } from '../../middleware/csrf.js';
import { setFlash } from '../../middleware/flash.js';
import { safeNextPath } from '../../middleware/require-recruiter.js';
import { minutesText } from '../../middleware/login-limiter.js';
import { SESSION_COOKIE } from '../../middleware/session.js';
import logger from '../../config/logger.js';

const GENERIC_LOGIN_ERROR = 'Invalid email or password.';

// Old values go back into the form; passwords never do.
function formValues(body, fields) {
  const values = {};
  for (const field of fields) values[field] = typeof body[field] === 'string' ? body[field] : '';
  return values;
}

// A new session id at login stops "session fixation": an id planted in the
// browser before login is worthless afterwards.
function startSession(req, res, recruiter) {
  return new Promise(function regenerate(resolve, reject) {
    req.session.regenerate(function regenerated(error) {
      if (error) return reject(error);
      req.session.recruiterId = String(recruiter._id);
      req.session.save(function saved(saveError) {
        if (saveError) return reject(saveError);
        rotateCsrfToken(req, res);
        resolve();
      });
    });
  });
}

export function showRegister(req, res) {
  res.render('pages/auth/register', { title: 'Create a recruiter account', activeNav: 'register', values: {}, errors: {} });
}

export async function register(req, res) {
  const errors = formErrors(req);
  const values = formValues(req.body, ['name', 'email', 'company']);
  if (errors) {
    return res.status(400).render('pages/auth/register', { title: 'Create a recruiter account', activeNav: 'register', values, errors });
  }
  const data = validData(req);
  try {
    const recruiter = await Recruiter.create({ name: data.name, email: data.email, company: data.company, password: data.password });
    await startSession(req, res, recruiter);
    logger.info('Recruiter registered', { recruiterId: String(recruiter._id), requestId: req.id });
    setFlash(res, 'success', `Welcome to HireHub, ${recruiter.name}. Post your first job to start receiving applications.`);
    res.redirect('/dashboard');
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).render('pages/auth/register', { title: 'Create a recruiter account', activeNav: 'register', values, errors: { email: 'An account with this email already exists. Log in instead.' } });
    }
    throw error;
  }
}

export function showLogin(req, res) {
  res.render('pages/auth/login', { title: 'Log in', activeNav: 'login', values: {}, errors: {}, next: safeNextPath(req.query.next) });
}

export function createLoginHandler(limiter) {
  return async function login(req, res) {
    const values = formValues(req.body, ['email']);
    const next = safeNextPath(req.body.next);
    function renderLogin(status, errors) {
      return res.status(status).render('pages/auth/login', { title: 'Log in', activeNav: 'login', values, errors, next });
    }

    const errors = formErrors(req);
    if (errors) return renderLogin(400, errors);
    const { email, password } = validData(req);

    const wait = limiter.retryAfter(req, email);
    if (wait > 0) {
      res.setHeader('Retry-After', String(wait));
      return renderLogin(429, { form: `Too many failed attempts. Please try again in ${minutesText(wait)}.` });
    }

    const recruiter = await Recruiter.findOne({ email }).select('+password');
    // Same work and same message whether the email exists or not, so the
    // form can't be used to find out who has an account.
    const valid = recruiter ? await recruiter.comparePassword(password) : await compareWithDummy(password);
    if (!valid) {
      limiter.failed(req, email);
      logger.warn('Recruiter login failed', { requestId: req.id });
      return renderLogin(401, { form: GENERIC_LOGIN_ERROR });
    }

    limiter.succeeded(req, email);
    await startSession(req, res, recruiter);
    res.redirect(next);
  };
}

export function logout(req, res, next) {
  req.session.destroy(function destroyed(error) {
    if (error) return next(error);
    res.clearCookie(SESSION_COOKIE);
    rotateCsrfToken(req, res);
    setFlash(res, 'success', 'You have logged out.');
    res.redirect('/login');
  });
}
