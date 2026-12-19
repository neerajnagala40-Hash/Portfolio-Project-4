// Loads the logged-in recruiter (if any) for every portal request, so
// controllers and views can use req.recruiter / currentRecruiter.
import { Recruiter } from '../models/index.js';

export default async function currentRecruiter(req, res, next) {
  const id = req.session && req.session.recruiterId;
  if (!id) return next();
  const recruiter = await Recruiter.findById(id);
  if (!recruiter) {
    // The account was deleted while logged in: end the stale session.
    return req.session.destroy(function destroyed() { next(); });
  }
  req.recruiter = recruiter;
  res.locals.currentRecruiter = recruiter;
  next();
}
