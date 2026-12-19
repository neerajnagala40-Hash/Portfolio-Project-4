// Recruiter sessions: the browser holds only a random id in an httpOnly
// cookie; the login itself lives in MongoDB (services/session-store.js).
import session from 'express-session';
import config from '../config/index.js';
import MongoSessionStore from '../services/session-store.js';

export const SESSION_COOKIE = 'hirehub.sid';
const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;

export function createSessionMiddleware() {
  return session({
    name: SESSION_COOKIE,
    secret: config.sessionSecret,
    store: new MongoSessionStore(),
    // No session document for visitors who never log in (bots on /login
    // would otherwise fill the free Atlas tier with empty sessions).
    saveUninitialized: false,
    resave: false,
    // Each request pushes the expiry forward: 8 hours of inactivity logs out.
    rolling: true,
    cookie: {
      httpOnly: true, // page scripts can't read it, so XSS can't steal the login
      sameSite: 'lax', // not sent on cross-site POSTs (CSRF tokens are the second guard)
      secure: config.isProduction, // HTTPS only on Render (needs trust proxy)
      maxAge: EIGHT_HOURS_MS
    }
  });
}
