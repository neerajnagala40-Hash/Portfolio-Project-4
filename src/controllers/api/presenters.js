// The public JSON shapes of the API, in one place: a model field added later
// (an internal note, say) doesn't leak into responses by accident.
const SUMMARY_LENGTH = 200;

function companyOf(job) {
  return job.recruiter && typeof job.recruiter === 'object' && job.recruiter.company ? job.recruiter.company : undefined;
}

function summary(text) {
  return text.length <= SUMMARY_LENGTH ? text : text.slice(0, SUMMARY_LENGTH).replace(/\s+\S*$/, '') + '…';
}

export function presentJob(job, { full = true } = {}) {
  const output = {
    id: String(job._id),
    title: job.title,
    company: companyOf(job),
    location: job.location,
    type: job.type,
    skills: job.skills,
    salary: job.salary && (job.salary.min !== undefined || job.salary.max !== undefined) ? { min: job.salary.min, max: job.salary.max, currency: job.salary.currency } : null,
    status: job.status,
    postedAt: job.createdAt,
    closedAt: job.closedAt || undefined
  };
  if (full) output.description = job.description;
  else output.summary = summary(job.description);
  if (job.score !== undefined) output.relevance = Number(job.score.toFixed(3));
  return output;
}

export function presentApplicant(applicant) {
  return {
    id: String(applicant._id),
    name: applicant.name,
    email: applicant.email,
    headline: applicant.headline,
    location: applicant.location,
    skills: applicant.skills,
    savedJobCount: applicant.savedJobs ? applicant.savedJobs.length : 0,
    createdAt: applicant.createdAt,
    updatedAt: applicant.updatedAt
  };
}

export function presentApplication(application) {
  const job = application.job && typeof application.job === 'object' && application.job.title ? application.job : null;
  return {
    id: String(application._id),
    job: job ? { id: String(job._id), title: job.title, company: companyOf(job), location: job.location, status: job.status } : null,
    status: application.status,
    history: application.history.map(function step(item) { return { status: item.status, at: item.at }; }),
    resume: { filename: application.resume.filename, size: application.resume.size },
    coverLetter: application.coverLetter,
    appliedAt: application.createdAt,
    updatedAt: application.updatedAt
  };
}
