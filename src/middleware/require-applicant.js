// API authentication: "Authorization: Bearer <JWT>". Sets req.user to the applicant.
import mongoose from 'mongoose';
import { Applicant } from '../models/index.js';
import { verifyApplicantToken } from '../services/tokens.js';
import { UnauthorizedError } from '../errors/app-error.js';

export default async function requireApplicant(req, res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    res.setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedError('Send your token as "Authorization: Bearer <token>". Log in at POST /api/auth/login');
  }
  // Throws JsonWebTokenError / TokenExpiredError: the error middleware turns them into 401s.
  const payload = verifyApplicantToken(token);
  if (!mongoose.isValidObjectId(payload.sub)) throw new UnauthorizedError('The token is not valid');
  // One lookup per request: a deleted account's token stops working at once,
  // even though the token itself is still valid until it expires.
  const applicant = await Applicant.findById(payload.sub);
  if (!applicant) throw new UnauthorizedError('This account no longer exists');
  req.user = applicant;
  next();
}
