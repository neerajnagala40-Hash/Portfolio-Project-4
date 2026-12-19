// Recruiter job management: create, view, edit, close and reopen.
import { Job, Application } from '../../models/index.js';
import { rankApplications } from '../../lib/ranking.js';
import { APPLICATION_STATUSES, nextStatuses } from '../../lib/status-workflow.js';
import { JOB_TYPES, CURRENCIES } from '../../models/job.js';
import { NotFoundError } from '../../errors/app-error.js';
import { formErrors, validData } from '../../validators/common.js';
import { setFlash } from '../../middleware/flash.js';
import logger from '../../config/logger.js';

const EMPTY_FORM = { title: '', description: '', location: '', type: 'full-time', skills: '', salaryMin: '', salaryMax: '', currency: 'INR' };

// A recruiter only ever sees their own jobs. Someone else's job id answers
// 404, not 403, so ids can't be used to discover other companies' jobs.
export async function loadOwnJob(req) {
  const job = await Job.findOne({ _id: req.params.id, recruiter: req.recruiter._id });
  if (!job) throw new NotFoundError('Job not found');
  return job;
}

function formFromJob(job) {
  return {
    title: job.title,
    description: job.description,
    location: job.location,
    type: job.type,
    skills: job.skills.join(', '),
    salaryMin: job.salary && job.salary.min !== undefined ? String(job.salary.min) : '',
    salaryMax: job.salary && job.salary.max !== undefined ? String(job.salary.max) : '',
    currency: (job.salary && job.salary.currency) || 'INR'
  };
}

function formFromBody(body) {
  const values = {};
  for (const field of Object.keys(EMPTY_FORM)) values[field] = typeof body[field] === 'string' ? body[field] : EMPTY_FORM[field];
  return values;
}

function jobFromData(data) {
  return {
    title: data.title,
    description: data.description,
    location: data.location,
    type: data.type,
    skills: data.skills,
    salary: { min: data.salaryMin, max: data.salaryMax, currency: data.currency }
  };
}

function renderForm(res, status, { job, values, errors }) {
  res.status(status).render('pages/jobs/form', {
    title: job ? `Edit: ${job.title}` : 'Post a job',
    activeNav: job ? 'dashboard' : 'new-job',
    job,
    values,
    errors,
    jobTypes: JOB_TYPES,
    currencies: CURRENCIES
  });
}

export function newJob(req, res) {
  renderForm(res, 200, { job: null, values: EMPTY_FORM, errors: {} });
}

export async function createJob(req, res) {
  const errors = formErrors(req);
  if (errors) return renderForm(res, 400, { job: null, values: formFromBody(req.body), errors });
  const job = await Job.create({ ...jobFromData(validData(req)), recruiter: req.recruiter._id });
  logger.info('Job created', { jobId: String(job._id), requestId: req.id });
  setFlash(res, 'success', `"${job.title}" is live. Applicants can find it now.`);
  res.redirect(`/jobs/${job._id}`);
}

export async function editJob(req, res) {
  const job = await loadOwnJob(req);
  renderForm(res, 200, { job, values: formFromJob(job), errors: {} });
}

export async function updateJob(req, res) {
  const job = await loadOwnJob(req);
  const errors = formErrors(req);
  if (errors) return renderForm(res, 400, { job, values: formFromBody(req.body), errors });
  const data = jobFromData(validData(req));
  // Only the form's fields are copied; status and recruiter can't be changed here.
  job.set(data);
  // An empty salary box means "not given": clear it rather than keeping the old value.
  if (data.salary.min === undefined) job.set('salary.min', undefined);
  if (data.salary.max === undefined) job.set('salary.max', undefined);
  await job.save();
  setFlash(res, 'success', 'Job updated.');
  res.redirect(`/jobs/${job._id}`);
}

export async function closeJob(req, res) {
  const job = await loadOwnJob(req);
  if (job.status !== 'closed') {
    job.status = 'closed';
    job.closedAt = new Date();
    await job.save();
  }
  setFlash(res, 'success', `"${job.title}" is closed. It no longer appears in search and can't receive applications.`);
  res.redirect(`/jobs/${job._id}`);
}

export async function reopenJob(req, res) {
  const job = await loadOwnJob(req);
  if (job.status !== 'open') {
    job.status = 'open';
    job.closedAt = undefined;
    await job.save();
  }
  setFlash(res, 'success', `"${job.title}" is open again.`);
  res.redirect(`/jobs/${job._id}`);
}

// The job page: details plus every applicant ranked by skill match.
export async function showJob(req, res) {
  const job = await loadOwnJob(req);
  const statusFilter = APPLICATION_STATUSES.includes(req.query.status) ? req.query.status : 'all';
  const applications = await Application.find({ job: job._id })
    .populate('applicant', 'name email headline location skills')
    .lean();
  const counts = { all: applications.length };
  for (const status of APPLICATION_STATUSES) counts[status] = 0;
  for (const application of applications) counts[application.status] += 1;

  // Ranked over all applications (so rank numbers stay the same when filtering), then filtered.
  const ranked = rankApplications(job.skills, applications).map(function addRank(application, index) {
    return { ...application, rank: index + 1, nextStatuses: nextStatuses(application.status) };
  });
  const applicants = statusFilter === 'all' ? ranked : ranked.filter(function byStatus(application) { return application.status === statusFilter; });
  res.render('pages/jobs/show', { title: job.title, activeNav: 'dashboard', job, applicants, counts, statusFilter, statuses: APPLICATION_STATUSES });
}
