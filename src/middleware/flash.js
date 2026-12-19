// One-time messages ("Job posted") that survive a redirect. Kept in a short-
// lived signed cookie (cookie-parser) rather than the session, so they also
// work after logout, when the session is gone.
import config from '../config/index.js';

const FLASH_COOKIE = 'hirehub.flash';

export function setFlash(res, type, message) {
  res.cookie(FLASH_COOKIE, JSON.stringify([{ type, message }]), { signed: true, httpOnly: true, sameSite: 'lax', secure: config.isProduction, maxAge: 60_000 });
}

export default function flash(req, res, next) {
  const raw = req.signedCookies[FLASH_COOKIE];
  res.locals.flash = [];
  if (raw) {
    try {
      const items = JSON.parse(raw);
      if (Array.isArray(items)) res.locals.flash = items.slice(0, 3);
    } catch {
      // A broken cookie is simply ignored.
    }
    res.clearCookie(FLASH_COOKIE);
  }
  next();
}
