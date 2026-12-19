// Applying for a job and following one's applications (applicant API).
import { Job, Application } from '../../models/index.js';
import { saveFile, deleteFile } from '../../services/files.js';
import appEvents, { EVENTS } from '../../services/events.js';
import { matchSkills } from '../../lib/ranking.js';
import { parsePagination, pageMeta } from '../../lib/pagination.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../errors/app-error.js';
import { isPdf, safeFilename } from '../../middleware/upload-resume.js';
import { validData } from '../../validators/common.js';
import { presentApplication } from './presenters.js';
import logger from '../../config/logger.js';

// POST /api/jobs/:id/apply (multipart/form-data: resume = PDF, coverLetter = text)
export async function apply(req, res) {
  const job = await Job.findById(req.params.id).populate('recruiter', 'company');
  if (!job) throw new NotFoundError('Job not found');
  if (job.status !== 'open') throw new ConflictError('This job is closed and no longer accepts applications');

  if (!req.file) throw new BadRequestError('Attach your résumé as a PDF in the "resume" field', [{ field: 'resume', message: 'A PDF résumé is required' }]);
  if (!isPdf(req.file.buffer)) throw new BadRequestError('The résumé is not a valid PDF file', [{ field: 'resume', message: 'The file content is not a PDF' }]);

  // A quick check first, so a repeat application doesn't store a file just
  // to delete it. The unique index below is still the real guarantee.
  if (await Application.exists({ job: job._id, applicant: req.user._id })) {
    throw new ConflictError('You have already applied for this job');
  }

  const filename = safeFilename(req.file.originalname);
  const fileId = await saveFile(req.file.buffer, { filename, contentType: 'application/pdf', metadata: { applicant: req.user._id, job: job._id } });

  let application;
  try {
    application = await Application.create({
      job: job._id,
      applicant: req.user._id,
      resume: { fileId, filename, size: req.file.size },
      coverLetter: validData(req).coverLetter || ''
    });
  } catch (error) {
    // Two requests at once both passed the check above; the unique index
    // refused the second. Remove its file so no orphan is left in GridFS.
    await deleteFile(fileId).catch(function logCleanup(cleanupError) {
      logger.error('Could not delete an orphaned résumé', { fileId: String(fileId), error: cleanupError.message });
    });
    if (error.code === 11000) throw new ConflictError('You have already applied for this job');
    throw error;
  }

  logger.info('Application created', { applicationId: String(application._id), jobId: String(job._id), requestId: req.id });
  // After the response is decided: email and the live dashboard update
  // happen in listeners and can't slow down or fail this request.
  appEvents.emit(EVENTS.APPLICATION_CREATED, {
    applicationId: String(application._id),
    jobId: String(job._id),
    jobTitle: job.title,
    company: job.recruiter && job.recruiter.company,
    recruiterId: String(job.recruiter._id),
    applicantName: req.user.name,
    applicantEmail: req.user.email,
    matchScore: matchSkills(job.skills, req.user.skills).score,
    appliedAt: application.createdAt
  });

  application.job = job;
  res.status(201).json({ data: presentApplication(application) });
}

// GET /api/applications/me?status=&page=&limit=
export async function myApplications(req, res) {
  const input = validData(req, ['query']);
  const filter = { applicant: req.user._id };
  if (input.status) filter.status = input.status;
  const { page, limit, skip } = parsePagination(input);
  const [applications, total] = await Promise.all([
    Application.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit)
      .populate({ path: 'job', select: 'title location status recruiter', populate: { path: 'recruiter', select: 'company' } }).lean(),
    Application.countDocuments(filter)
  ]);
  res.json({ data: applications.map(presentApplication), ...pageMeta(total, page, limit) });
}

// GET /api/applications/:id: only the applicant's own (others answer 404).
export async function getApplication(req, res) {
  const application = await Application.findOne({ _id: req.params.id, applicant: req.user._id })
    .populate({ path: 'job', select: 'title location status recruiter', populate: { path: 'recruiter', select: 'company' } }).lean();
  if (!application) throw new NotFoundError('Application not found');
  res.json({ data: presentApplication(application) });
}
