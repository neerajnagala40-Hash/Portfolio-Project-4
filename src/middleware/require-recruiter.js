import { setFlash } from './flash.js';

// Only accept a local path as the place to return to after login:
// "//evil.example" or "https://evil.example" would be an open redirect.
export function safeNextPath(value) {
  return typeof value === 'string' && /^\/(?![/\\])[\w\-./?=&%]*$/.test(value) ? value : '/dashboard';
}

export function requireRecruiter(req, res, next) {
  if (req.recruiter) return next();
  setFlash(res, 'error', 'Please log in to continue.');
  const nextPath = req.method === 'GET' ? `?next=${encodeURIComponent(req.originalUrl)}` : '';
  res.redirect(`/login${nextPath}`);
}

export function redirectIfLoggedIn(req, res, next) {
  if (req.recruiter) return res.redirect('/dashboard');
  next();
}
