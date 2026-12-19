// CSRF protection for portal forms, written by hand (csurf is deprecated and
// not a course tool). "Signed double submit": a random token sits in a signed,
// httpOnly cookie and in a hidden field of every form; a POST must send both,
// and they must match. Another site can make the browser send our cookie,
// but it can't read it, so it can't put the matching value in the form.
// A signed cookie (cookie-parser) rather than the session, so anonymous forms
// (login, register) are protected without creating a session for every visitor.
import crypto from 'node:crypto';
import config from '../config/index.js';
import { ForbiddenError } from '../errors/app-error.js';

export const CSRF_COOKIE = 'hirehub.csrf';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function newToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function setTokenCookie(res, token) {
  res.cookie(CSRF_COOKIE, token, { signed: true, httpOnly: true, sameSite: 'lax', secure: config.isProduction });
}

// Called at login and logout, so a token seen before login is useless after it.
export function rotateCsrfToken(req, res) {
  const token = newToken();
  setTokenCookie(res, token);
  res.locals.csrfToken = token;
}

function tokensMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  // timingSafeEqual: comparison time doesn't reveal how many characters matched.
  return bufferA.length === bufferB.length && crypto.timingSafeEqual(bufferA, bufferB);
}

export default function csrfProtection(req, res, next) {
  let token = req.signedCookies[CSRF_COOKIE];
  if (!token) {
    token = newToken();
    setTokenCookie(res, token);
  }
  res.locals.csrfToken = token;

  if (SAFE_METHODS.has(req.method)) return next();
  // Multipart forms are parsed later by Multer; the portal has none, so every
  // unsafe portal request carries the token in the urlencoded body.
  const sent = req.body && req.body._csrf;
  if (!tokensMatch(sent, req.signedCookies[CSRF_COOKIE])) {
    return next(new ForbiddenError('This form has expired. Please go back, reload the page and try again'));
  }
  next();
}
