// Applicant register / login for the REST API (JWT).
import { Applicant } from '../../models/index.js';
import { compareWithDummy } from '../../models/plugins/password.js';
import { validData } from '../../validators/common.js';
import { signApplicantToken, expiresInSeconds } from '../../services/tokens.js';
import { ConflictError, TooManyRequestsError, UnauthorizedError } from '../../errors/app-error.js';
import { minutesText } from '../../middleware/login-limiter.js';
import { presentApplicant } from './presenters.js';
import logger from '../../config/logger.js';

function tokenResponse(applicant) {
  const token = signApplicantToken(applicant);
  return { token, tokenType: 'Bearer', expiresIn: expiresInSeconds(token), applicant: presentApplicant(applicant) };
}

export async function register(req, res) {
  const { name, email, password, skills } = validData(req);
  try {
    const applicant = await Applicant.create({ name, email, password, skills });
    logger.info('Applicant registered', { applicantId: String(applicant._id), requestId: req.id });
    res.status(201).json(tokenResponse(applicant));
  } catch (error) {
    if (error.code === 11000) throw new ConflictError('An account with this email already exists. Log in instead', { fields: ['email'] });
    throw error;
  }
}

export function createLoginHandler(limiter) {
  return async function login(req, res) {
    const { email, password } = validData(req);
    const wait = limiter.retryAfter(req, email);
    if (wait > 0) throw new TooManyRequestsError(wait, `Too many failed attempts. Please try again in ${minutesText(wait)}`);

    const applicant = await Applicant.findOne({ email }).select('+password');
    const valid = applicant ? await applicant.comparePassword(password) : await compareWithDummy(password);
    if (!valid) {
      limiter.failed(req, email);
      logger.warn('Applicant login failed', { requestId: req.id });
      throw new UnauthorizedError('Invalid email or password');
    }
    limiter.succeeded(req, email);
    res.json(tokenResponse(applicant));
  };
}
