// JWTs for applicants: signed with HS256 and a server secret, payload { sub, role }.
// Stateless: any instance can check a token without a database lookup.
// No refresh tokens (documented limitation): a token simply expires after
// JWT_EXPIRES_IN (1 day) and the client logs in again.
import jwt from 'jsonwebtoken';
import config from '../config/index.js';

const ISSUER = 'hirehub';
const AUDIENCE = 'hirehub-api';

export function signApplicantToken(applicant) {
  return jwt.sign({ role: 'applicant' }, config.jwt.secret, {
    subject: String(applicant._id),
    expiresIn: config.jwt.expiresIn,
    algorithm: 'HS256',
    issuer: ISSUER,
    audience: AUDIENCE
  });
}

export function verifyApplicantToken(token) {
  // algorithms is pinned: a token claiming "none" or another algorithm is
  // refused instead of trusted (the classic JWT "alg" attack).
  const payload = jwt.verify(token, config.jwt.secret, { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE });
  if (payload.role !== 'applicant' || typeof payload.sub !== 'string') {
    const error = new Error('Wrong token type');
    error.name = 'JsonWebTokenError';
    throw error;
  }
  return payload;
}

// Seconds until expiry, for the login response.
export function expiresInSeconds(token) {
  const { exp } = jwt.decode(token);
  return exp - Math.floor(Date.now() / 1000);
}
