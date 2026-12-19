import { NotFoundError } from '../errors/app-error.js';

export default function notFound(req, res, next) {
  next(new NotFoundError(req.path.startsWith('/api') ? 'This API route does not exist' : 'Page not found'));
}
