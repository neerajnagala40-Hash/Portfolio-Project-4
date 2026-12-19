// Security headers written by hand instead of helmet (not a course tool).
// Everything the pages load (Bootstrap, our CSS/JS, Socket.io's client) is
// served from this origin, so the Content Security Policy can stay at 'self'.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  // 'self' covers same-origin WebSockets (Socket.io) in current browsers.
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

export function cspFor(overrides = {}) {
  // Lets one route (Swagger UI) relax a single directive without
  // weakening every other page.
  return CSP.split('; ').map(function applyOverride(directive) {
    const name = directive.split(' ')[0];
    return overrides[name] ? `${name} ${overrides[name]}` : directive;
  }).join('; ');
}

export default function securityHeaders(req, res, next) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  // HSTS only where HTTPS is guaranteed (Render). Sending it on localhost
  // would make the browser refuse plain http://localhost for other projects.
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  next();
}
