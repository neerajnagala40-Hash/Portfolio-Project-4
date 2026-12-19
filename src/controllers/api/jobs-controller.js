// Public job search and detail, plus recommendations and saved jobs (applicants).
import { Job, Applicant, Application } from '../../models/index.js';
import { MAX_SAVED_JOBS } from '../../models/applicant.js';
import { buildJobSearch } from '../../lib/job-query.js';
import { parsePagination, pageMeta } from '../../lib/pagination.js';
import { topMatchingJobs } from '../../lib/ranking.js';
import { NotFoundError, ConflictError } from '../../errors/app-error.js';
import { validData } from '../../validators/common.js';
import { presentJob } from './presenters.js';

const COMPANY_ONLY = 'company';

// GET /api/jobs?search=&location=&skills=&type=&page=&limit=
export async function listJobs(req, res) {
  const input = validData(req, ['query']);
  const { filter, sort, projection } = buildJobSearch(input);
  const { page, limit, skip } = parsePagination(input);
  // Two queries in parallel: the page itself and the total for page numbers.
  const [jobs, total] = await Promise.all([
    Job.find(filter, projection).sort(sort).skip(skip).limit(limit).populate('recruiter', COMPANY_ONLY).lean(),
    Job.countDocuments(filter)
  ]);
  const meta = pageMeta(total, page, limit);
  res.json({ data: jobs.map(function summary(job) { return presentJob(job, { full: false }); }), ...meta });
}

// GET /api/jobs/:id: closed jobs are still shown (with status "closed"), so
// links in emails and "my applications" keep working after a job closes.
export async function getJob(req, res) {
  const job = await Job.findById(req.params.id).populate('recruiter', COMPANY_ONLY).lean();
  if (!job) throw new NotFoundError('Job not found');
  res.json({ data: presentJob(job) });
}

// GET /api/jobs/recommended?limit=: top-k open jobs by skill match (min-heap).
export async function recommendedJobs(req, res) {
  const { limit } = validData(req, ['query']);
  const k = limit ? Number(limit) : 10;
  if (req.user.skills.length === 0) {
    return res.json({ data: [], message: 'Add skills to your profile (PATCH /api/applicants/me) to get recommendations' });
  }
  const appliedJobIds = await Application.find({ applicant: req.user._id }).distinct('job');
  // Only jobs sharing at least one skill are read (index on status + skills),
  // streamed through a cursor so memory stays O(k) however many jobs exist.
  const cursor = Job.find({ status: 'open', skills: { $in: req.user.skills }, _id: { $nin: appliedJobIds } })
    .select('title description location type skills salary status createdAt recruiter')
    .lean()
    .cursor();
  const best = await topMatchingJobs(cursor, req.user.skills, k);
  await Job.populate(best.map(function jobOf(item) { return item.job; }), { path: 'recruiter', select: COMPANY_ONLY });
  res.json({
    data: best.map(function present(item) {
      return { ...presentJob(item.job, { full: false }), match: { score: Number(item.match.score.toFixed(3)), matched: item.match.matched, missing: item.match.missing } };
    })
  });
}

// POST /api/jobs/:id/save: idempotent; saving twice is not an error.
export async function saveJob(req, res) {
  const exists = await Job.exists({ _id: req.params.id });
  if (!exists) throw new NotFoundError('Job not found');
  // One atomic update: $addToSet never adds a duplicate, and the filter on
  // savedJobs.<max-1> only matches while the list has room, so two requests
  // at once can't push it past the limit.
  const result = await Applicant.updateOne(
    { _id: req.user._id, [`savedJobs.${MAX_SAVED_JOBS - 1}`]: { $exists: false } },
    { $addToSet: { savedJobs: req.params.id } },
    // Without this, Mongoose adds $set: { updatedAt } and every call reports
    // "modified", so a repeat save looked new (found by a test).
    { timestamps: false }
  );
  if (result.matchedCount === 0) {
    const alreadySaved = req.user.savedJobs.some(function same(id) { return String(id) === req.params.id; });
    if (!alreadySaved) throw new ConflictError(`You can save up to ${MAX_SAVED_JOBS} jobs. Remove one first`);
  }
  res.status(result.modifiedCount === 1 ? 201 : 200).json({ data: { jobId: req.params.id, saved: true } });
}

// DELETE /api/jobs/:id/save
export async function unsaveJob(req, res) {
  await Applicant.updateOne({ _id: req.user._id }, { $pull: { savedJobs: req.params.id } }, { timestamps: false });
  res.status(204).end();
}
