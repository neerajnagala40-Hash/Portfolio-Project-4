import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applicationReceivedEmail, statusChangedEmail, escapeHtml } from '../../src/lib/email-templates.js';
import { isPdf, safeFilename } from '../../src/middleware/upload-resume.js';
import { sendEmail, sentEmails, clearSentEmails, isDemoAddress } from '../../src/services/email.js';
import { makePdf } from '../../scripts/simple-pdf.js';

describe('email templates', function suite() {
  it('writes a confirmation with subject, text and HTML', function test() {
    const email = applicationReceivedEmail({ applicantName: 'Asha', jobTitle: 'Node Developer', company: 'Acme' });
    assert.equal(email.subject, 'Application received: Node Developer');
    assert.match(email.text, /Hi Asha/);
    assert.match(email.text, /Node Developer at Acme/);
    assert.match(email.html, /<strong>Node Developer<\/strong>/);
  });

  it('escapes user-provided values in the HTML', function test() {
    const email = applicationReceivedEmail({ applicantName: '<img src=x onerror=alert(1)>', jobTitle: 'Dev "&" <b>', company: 'A&B' });
    assert.doesNotMatch(email.html, /<img/);
    assert.match(email.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.match(email.html, /Dev &quot;&amp;&quot; &lt;b&gt;/);
    assert.equal(escapeHtml(`'`), '&#39;');
  });

  it('has a message for each decision and none for "applied"', function test() {
    assert.match(statusChangedEmail({ applicantName: 'A', jobTitle: 'J', status: 'shortlisted' }).subject, /shortlisted/);
    assert.match(statusChangedEmail({ applicantName: 'A', jobTitle: 'J', status: 'hired' }).subject, /Congratulations/);
    assert.match(statusChangedEmail({ applicantName: 'A', jobTitle: 'J', status: 'rejected' }).text, /not to move forward/);
    assert.equal(statusChangedEmail({ applicantName: 'A', jobTitle: 'J', status: 'applied' }), null);
  });
});

describe('demo addresses', function suite() {
  it('never sends to the seeded demo domain (it would bounce)', async function test() {
    clearSentEmails();
    assert.equal(isDemoAddress('Sara.Khan@HireHub.demo'), true);
    assert.equal(isDemoAddress('someone@hirehub.demo.example.com'), false);
    const result = await sendEmail({ to: 'sara.khan@hirehub.demo', subject: 'x', text: 'x', html: 'x' });
    assert.deepEqual(result, { skipped: true });
    assert.equal(sentEmails().length, 0);
    await sendEmail({ to: 'real@example.com', subject: 'y', text: 'y', html: 'y' });
    assert.equal(sentEmails().length, 1);
  });
});

describe('résumé checks', function suite() {
  it('recognises a PDF by its first bytes, not its name', function test() {
    assert.equal(isPdf(makePdf(['hi'])), true);
    assert.equal(isPdf(Buffer.from('MZ\x90\x00 this is an exe')), false);
    assert.equal(isPdf(Buffer.from('%PDF')), false);
    assert.equal(isPdf('not a buffer'), false);
  });

  it('makes download names safe for headers and paths', function test() {
    assert.equal(safeFilename('My CV (final).pdf'), 'My-CV-final-.pdf');
    assert.equal(safeFilename('../../etc/passwd'), 'passwd.pdf');
    assert.equal(safeFilename('a"; filename="evil.exe'), 'a-filename-evil.exe.pdf');
    assert.equal(safeFilename('Résumé.pdf'), 'Resume.pdf');
    assert.equal(safeFilename(''), 'resume.pdf');
  });
});
