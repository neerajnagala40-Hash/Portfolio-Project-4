// Recruiter side of applications: status changes and résumé downloads.
import { Application } from '../../models/index.js';
import { canTransition, nextStatuses } from '../../lib/status-workflow.js';
import { findFile, openDownloadStream } from '../../services/files.js';
import appEvents, { EVENTS } from '../../services/events.js';
import { NotFoundError } from '../../errors/app-error.js';
import { setFlash } from '../../middleware/flash.js';
import { safeFilename } from '../../middleware/upload-resume.js';
import { isDemoAddress } from '../../services/email.js';
import logger from '../../config/logger.js';

// An application belongs to a recruiter through its job. Anything else is a 404.
async function loadOwnApplication(req) {
  const application = await Application.findById(req.params.id).populate('applicant', 'name email').populate('job', 'title recruiter');
  if (!application || !application.job || String(application.job.recruiter) !== String(req.recruiter._id)) {
    throw new NotFoundError('Application not found');
  }
  return application;
}

// POST /applications/:id/status  (status = next status)
export async function updateStatus(req, res) {
  const application = await loadOwnApplication(req);
  const jobUrl = `/jobs/${application.job._id}#application-${application._id}`;
  const to = typeof req.body.status === 'string' ? req.body.status : '';
  const from = application.status;

  if (!canTransition(from, to)) {
    const allowed = nextStatuses(from);
    setFlash(res, 'error', allowed.length ? `An application that is "${from}" can only become: ${allowed.join(' or ')}.` : `This application is already "${from}", which is final.`);
    return res.redirect(jobUrl);
  }

  // Conditional update: it only applies if the status is still `from`. If two
  // recruiters on the same account click at once, the second finds nothing
  // to update instead of overwriting the first decision.
  const updated = await Application.findOneAndUpdate(
    { _id: application._id, status: from },
    { $set: { status: to }, $push: { history: { status: to, at: new Date() } } },
    { returnDocument: 'after' }
  );
  if (!updated) {
    setFlash(res, 'error', 'This application was changed by someone else a moment ago. Please check it again.');
    return res.redirect(jobUrl);
  }

  logger.info('Application status changed', { applicationId: String(application._id), from, to, requestId: req.id });
  if (application.applicant) {
    appEvents.emit(EVENTS.APPLICATION_STATUS_CHANGED, {
      applicationId: String(application._id),
      jobTitle: application.job.title,
      company: req.recruiter.company,
      applicantName: application.applicant.name,
      applicantEmail: application.applicant.email,
      from,
      status: to
    });
  }
  // Say what really happens: the email goes out in the background (so "will
  // be"), and demo accounts are never emailed (see sendEmail).
  let note = '';
  if (application.applicant) {
    note = isDemoAddress(application.applicant.email) ? 'This is a demo account, so no email is sent.' : 'They will be emailed.';
  }
  const name = application.applicant ? application.applicant.name : 'The applicant';
  setFlash(res, 'success', `${name} is now ${to}. ${note}`.trim());
  res.redirect(jobUrl);
}

// GET /applications/:id/resume: streams the PDF out of GridFS.
export async function downloadResume(req, res) {
  const application = await loadOwnApplication(req);
  const file = await findFile(application.resume.fileId);
  if (!file) throw new NotFoundError('The résumé file is missing');
  const name = application.applicant ? `${application.applicant.name}-${application.resume.filename}` : application.resume.filename;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Length', String(file.length));
  // attachment: the browser downloads the file rather than rendering it in
  // our origin, so even a malicious PDF can't run as part of the portal.
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename(name)}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  logger.info('Résumé downloaded', { applicationId: String(application._id), requestId: req.id });
  const stream = openDownloadStream(file._id);
  stream.on('error', function onStreamError(error) {
    logger.error('Résumé stream failed', { applicationId: String(application._id), error: error.message });
    res.destroy(error);
  });
  stream.pipe(res);
}

