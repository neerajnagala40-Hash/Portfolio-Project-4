import { Job, Application } from '../../models/index.js';
import { parsePagination, pageMeta } from '../../lib/pagination.js';
import { APPLICATION_STATUSES } from '../../lib/status-workflow.js';

const JOBS_PER_PAGE = 10;

export async function showDashboard(req, res) {
  const recruiterId = req.recruiter._id;
  const statusFilter = req.query.status === 'open' || req.query.status === 'closed' ? req.query.status : 'all';
  const filter = { recruiter: recruiterId };
  if (statusFilter !== 'all') filter.status = statusFilter;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: JOBS_PER_PAGE, maxLimit: JOBS_PER_PAGE });

  const allJobIds = await Job.find({ recruiter: recruiterId }).distinct('_id');
  const [jobs, total, openCount, statusCounts, recent] = await Promise.all([
    Job.find(filter).sort({ status: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    Job.countDocuments(filter),
    Job.countDocuments({ recruiter: recruiterId, status: 'open' }),
    // One aggregation for every job's counts by status, instead of one query per job.
    Application.aggregate([
      { $match: { job: { $in: allJobIds } } },
      { $group: { _id: { job: '$job', status: '$status' }, count: { $sum: 1 } } }
    ]),
    Application.find({ job: { $in: allJobIds } }).sort({ createdAt: -1 }).limit(5)
      .populate('applicant', 'name').populate('job', 'title').lean()
  ]);

  const countsByJob = new Map();
  const totals = Object.fromEntries(APPLICATION_STATUSES.map(function zero(status) { return [status, 0]; }));
  for (const row of statusCounts) {
    const key = String(row._id.job);
    if (!countsByJob.has(key)) countsByJob.set(key, { total: 0 });
    const counts = countsByJob.get(key);
    counts[row._id.status] = row.count;
    counts.total += row.count;
    totals[row._id.status] += row.count;
  }

  res.render('pages/dashboard', {
    title: 'Dashboard',
    activeNav: 'dashboard',
    jobs: jobs.map(function withCounts(job) { return { ...job, counts: countsByJob.get(String(job._id)) || { total: 0 } }; }),
    stats: { openJobs: openCount, totalJobs: allJobIds.length, applications: Object.values(totals).reduce(function sum(a, b) { return a + b; }, 0), newApplications: totals.applied, shortlisted: totals.shortlisted, hired: totals.hired },
    recent,
    statusFilter,
    pagination: pageMeta(total, page, limit)
  });
}
