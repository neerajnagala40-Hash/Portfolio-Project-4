// Email content as pure functions: { subject, text, html }. Every value that
// came from a user (names, job titles, companies) is HTML-escaped, so a job
// titled "<script>" can't inject markup into someone's inbox.
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, function escapeChar(char) { return ESCAPES[char]; });
}

function layout(title, paragraphs) {
  const body = paragraphs.map(function toParagraph(p) { return `<p style="margin:0 0 16px">${p}</p>`; }).join('');
  return `<!DOCTYPE html><html lang="en"><body style="font-family:Arial,sans-serif;color:#1f2430;line-height:1.5">
<div style="max-width:560px;margin:0 auto;padding:24px">
<p style="font-size:20px;font-weight:bold;color:#283e9e;margin:0 0 16px">HireHub</p>
<h1 style="font-size:18px;margin:0 0 16px">${escapeHtml(title)}</h1>${body}
<p style="font-size:12px;color:#495057;margin-top:32px">You receive this email because you applied for a job on HireHub.</p>
</div></body></html>`;
}

const STATUS_MESSAGES = {
  shortlisted: {
    subject: 'You have been shortlisted',
    line: 'Good news: you have been shortlisted. The recruiter will contact you about the next steps.'
  },
  hired: {
    subject: 'Congratulations, you got the job',
    line: 'Congratulations: the recruiter has marked you as hired. They will be in touch with the details.'
  },
  rejected: {
    subject: 'Update on your application',
    line: 'Thank you for your interest. The recruiter has decided not to move forward with your application this time.'
  }
};

export function applicationReceivedEmail({ applicantName, jobTitle, company }) {
  const where = company ? ` at ${company}` : '';
  const subject = `Application received: ${jobTitle}`;
  const text = `Hi ${applicantName},\n\nWe have received your application for ${jobTitle}${where}. The recruiter will review it, and we will email you when its status changes.\n\nYou can follow it any time with GET /api/applications/me.\n\nHireHub`;
  const html = layout(subject, [
    `Hi ${escapeHtml(applicantName)},`,
    `We have received your application for <strong>${escapeHtml(jobTitle)}</strong>${escapeHtml(where)}. The recruiter will review it, and we will email you when its status changes.`,
    'You can follow it any time in the HireHub app (GET /api/applications/me).'
  ]);
  return { subject, text, html };
}

export function statusChangedEmail({ applicantName, jobTitle, company, status }) {
  const message = STATUS_MESSAGES[status];
  if (!message) return null;
  const where = company ? ` at ${company}` : '';
  const subject = `${message.subject}: ${jobTitle}`;
  const text = `Hi ${applicantName},\n\nYour application for ${jobTitle}${where} has been updated.\n\n${message.line}\n\nHireHub`;
  const html = layout(subject, [
    `Hi ${escapeHtml(applicantName)},`,
    `Your application for <strong>${escapeHtml(jobTitle)}</strong>${escapeHtml(where)} has been updated.`,
    escapeHtml(message.line)
  ]);
  return { subject, text, html };
}
