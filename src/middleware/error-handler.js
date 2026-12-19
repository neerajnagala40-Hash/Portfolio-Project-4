// The one place where errors become responses.
// API requests get { error: { code, message, details } }; portal requests get
// an error page. Library errors (Mongoose, body-parser, Multer, JWT) are
// translated into AppErrors first, so clients see one consistent shape.
import mongoose from 'mongoose';
import multer from 'multer';
import config from '../config/index.js';
import logger from '../config/logger.js';
import { AppError, BadRequestError, ConflictError, NotFoundError, PayloadTooLargeError, ValidationFailedError, UnauthorizedError, ServiceUnavailableError } from '../errors/app-error.js';

// Errors that mean "the database can't be reached right now", not "the code is wrong".
const DATABASE_DOWN = new Set(['MongoNotConnectedError', 'MongoServerSelectionError', 'MongooseServerSelectionError', 'MongoNetworkError', 'MongoNetworkTimeoutError', 'MongoTopologyClosedError']);

export function normaliseError(error) {
  if (error instanceof AppError) return error;

  if (error instanceof mongoose.Error.ValidationError) {
    const details = Object.values(error.errors).map(function toDetail(fieldError) {
      return { field: fieldError.path, message: fieldError.message };
    });
    return new ValidationFailedError(details);
  }
  // A malformed id in the URL (/jobs/not-an-id) means "no such thing", not a crash.
  if (error instanceof mongoose.Error.CastError) return new NotFoundError();
  if (error && error.code === 11000) {
    return new ConflictError('That already exists', { fields: Object.keys(error.keyPattern || {}) });
  }
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') return new PayloadTooLargeError('The résumé must be 2 MB or smaller');
    return new BadRequestError('The upload could not be read', { reason: error.code });
  }
  // body-parser marks its errors with a type.
  if (error && error.type === 'entity.too.large') return new PayloadTooLargeError('The request body is too large');
  if (error && error.type === 'entity.parse.failed') return new BadRequestError('The request body is not valid JSON');
  if (error && DATABASE_DOWN.has(error.name)) {
    // 503 tells clients (and Render) to retry later; the details stay in the log.
    return new ServiceUnavailableError('The database is temporarily unavailable. Please try again in a minute');
  }
  if (error && (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError')) {
    return new UnauthorizedError(error.name === 'TokenExpiredError' ? 'Your session has expired. Please log in again' : 'The token is not valid');
  }
  return null;
}

// eslint-disable-next-line no-unused-vars -- Express needs all four arguments to treat this as an error handler.
export default function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const known = normaliseError(error);
  const status = known ? known.status : 500;
  const code = known ? known.code : 'INTERNAL_ERROR';
  // Unknown errors could contain anything (queries, paths); in production
  // the client only learns that something failed, plus the request id.
  const message = known ? known.message : (config.isProduction ? 'Something went wrong' : error.message);
  const details = known ? known.details : undefined;

  if (status >= 500) {
    // The original error (not the friendly 503 text) goes to the log.
    logger.error(error.message, { requestId: req.id, stack: error.stack, path: req.path });
  } else {
    logger.warn(`${code}: ${message}`, { requestId: req.id, path: req.path });
  }

  if (known && known.retryAfterSeconds) res.setHeader('Retry-After', String(known.retryAfterSeconds));

  const wantsJson = req.originalUrl.startsWith('/api') || req.originalUrl.startsWith('/healthz');
  if (wantsJson) {
    const body = { error: { code, message } };
    if (details !== undefined) body.error.details = details;
    if (status >= 500) body.error.requestId = req.id;
    return res.status(status).json(body);
  }

  res.status(status);
  res.render('errors/error', { title: status === 404 ? 'Page not found' : 'Something went wrong', status, message, requestId: req.id }, function sendPage(renderError, html) {
    // If the error page itself can't render, fall back to plain text rather
    // than throwing inside the error handler.
    if (renderError) {
      logger.error('Error page failed to render', { requestId: req.id, error: renderError.message });
      return res.type('text').send(`${status} ${message}`);
    }
    res.send(html);
  });
}
