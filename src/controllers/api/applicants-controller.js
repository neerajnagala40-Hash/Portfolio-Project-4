// The logged-in applicant's own profile and saved jobs.
import { Applicant, Job } from '../../models/index.js';
import { BadRequestError } from '../../errors/app-error.js';
import { validData } from '../../validators/common.js';
import { presentApplicant, presentJob } from './presenters.js';

export function getMe(req, res) {
  res.json({ data: presentApplicant(req.user) });
}

// PATCH /api/applicants/me: only name, headline, location and skills can
// change; email and password are not editable here (no mass assignment).
export async function updateMe(req, res) {
  const changes = validData(req);
  if (Object.keys(changes).length === 0) {
    throw new BadRequestError('Send at least one of: name, headline, location, skills');
  }
  req.user.set(changes);
  await req.user.save();
  res.json({ data: presentApplicant(req.user) });
}

// GET /api/applicants/me/saved-jobs: newest saved first; deleted jobs drop out.
export async function savedJobs(req, res) {
  const applicant = await Applicant.findById(req.user._id).select('savedJobs').lean();
  const ids = applicant.savedJobs;
  const jobs = await Job.find({ _id: { $in: ids } }).populate('recruiter', 'company').lean();
  const byId = new Map(jobs.map(function entry(job) { return [String(job._id), job]; }));
  const ordered = ids.slice().reverse().map(function find(id) { return byId.get(String(id)); }).filter(Boolean);
  res.json({ data: ordered.map(function summary(job) { return presentJob(job, { full: false }); }), total: ordered.length });
}
