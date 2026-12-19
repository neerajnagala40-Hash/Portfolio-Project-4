import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { createClient } from '../helpers/http-client.js';
import { csrfFor, registeredClient, postJob } from '../helpers/portal.js';
import { registerApplicant } from '../helpers/api.js';
import { waitFor } from '../helpers/wait.js';
import { makePdf } from '../../scripts/simple-pdf.js';
import { Application } from '../../src/models/index.js';
import { sentEmails, clearSentEmails } from '../../src/services/email.js';

async function applyAs(apiClient, jobId, applicant) {
  const { token } = await registerApplicant(apiClient, applicant);
  const form = new FormData();
  form.append('resume', new Blob([makePdf([applicant.name])], { type: 'application/pdf' }), 'cv.pdf');
  const response = await apiClient.post(`/api/jobs/${jobId}/apply`, { token, body: form });
  assert.equal(response.status, 201);
  return response.body.data.id;
}

describe('recruiter portal: applicants and status workflow', function suite() {
  let server;
  let recruiter;
  let api;
  let jobId;

  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() {
    await clearDatabase();
    clearSentEmails();
    recruiter = await registeredClient(server.baseUrl);
    jobId = await postJob(recruiter, { skills: 'Node.js, MongoDB, Express, Git' });
    api = createClient(server.baseUrl);
  });

  it('ranks applicants by skill match on the job page', async function test() {
    await applyAs(api, jobId, { name: 'Weak Match', email: 'weak@example.com', skills: ['git'] });
    await applyAs(api, jobId, { name: 'Strong Match', email: 'strong@example.com', skills: ['node.js', 'mongodb', 'express'] });
    await applyAs(api, jobId, { name: 'Full Match', email: 'full@example.com', skills: ['node.js', 'mongodb', 'express', 'git'] });
    const page = await recruiter.get(`/jobs/${jobId}`);
    assert.equal(page.status, 200);
    const order = ['Full Match', 'Strong Match', 'Weak Match'].map(function position(name) { return page.body.indexOf(name); });
    assert.ok(order[0] < order[1] && order[1] < order[2], 'best match first');
    assert.match(page.body, /100% \(4 of 4\)/);
    assert.match(page.body, /25% \(1 of 4\)/);
    assert.match(page.body, /Missing:<\/span> node.js, mongodb, express/);
  });

  it('shortlists then hires an applicant, keeps the history and emails them each time', async function test() {
    const applicationId = await applyAs(api, jobId, { name: 'Asha Applicant', email: 'asha@example.com', skills: ['node.js'] });
    await waitFor(function confirmation() { return sentEmails().length === 1; });

    let _csrf = await csrfFor(recruiter, `/jobs/${jobId}`);
    const shortlist = await recruiter.post(`/applications/${applicationId}/status`, { form: { status: 'shortlisted', _csrf } });
    assert.equal(shortlist.status, 302);
    assert.equal(shortlist.headers.get('location'), `/jobs/${jobId}#application-${applicationId}`);
    _csrf = await csrfFor(recruiter, `/jobs/${jobId}`);
    await recruiter.post(`/applications/${applicationId}/status`, { form: { status: 'hired', _csrf } });

    const application = await Application.findById(applicationId).lean();
    assert.equal(application.status, 'hired');
    assert.deepEqual(application.history.map(function step(h) { return h.status; }), ['applied', 'shortlisted', 'hired']);

    await waitFor(function allEmails() { return sentEmails().length === 3; });
    assert.match(sentEmails()[1].subject, /shortlisted/);
    assert.match(sentEmails()[2].subject, /Congratulations/);
    assert.equal(sentEmails()[2].to, 'asha@example.com');

    const page = await recruiter.get(`/jobs/${jobId}`);
    assert.match(page.body, /Final decision made/);
  });

  it('refuses an impossible change (applied → hired) and explains why', async function test() {
    const applicationId = await applyAs(api, jobId, { name: 'Asha Applicant', email: 'asha@example.com' });
    const _csrf = await csrfFor(recruiter, `/jobs/${jobId}`);
    await recruiter.post(`/applications/${applicationId}/status`, { form: { status: 'hired', _csrf } });
    assert.equal((await Application.findById(applicationId).lean()).status, 'applied');
    const page = await recruiter.get(`/jobs/${jobId}`);
    assert.match(page.body, /can only become: shortlisted or rejected/);
  });

  it('needs a CSRF token to change a status', async function test() {
    const applicationId = await applyAs(api, jobId, { name: 'Asha Applicant', email: 'asha@example.com' });
    const response = await recruiter.post(`/applications/${applicationId}/status`, { form: { status: 'rejected' } });
    assert.equal(response.status, 403);
    assert.equal((await Application.findById(applicationId).lean()).status, 'applied');
  });

  it('downloads the résumé as an attachment, byte for byte', async function test() {
    const applicationId = await applyAs(api, jobId, { name: 'Asha Applicant', email: 'asha@example.com' });
    const response = await recruiter.get(`/applications/${applicationId}/resume`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    assert.equal(response.headers.get('content-disposition'), 'attachment; filename="Asha-Applicant-cv.pdf"');
    assert.ok(Buffer.isBuffer(response.body));
    assert.ok(response.body.equals(makePdf(['Asha Applicant'])));
  });

  it("hides another recruiter's applications and résumés (404)", async function test() {
    const applicationId = await applyAs(api, jobId, { name: 'Asha Applicant', email: 'asha@example.com' });
    const other = await registeredClient(server.baseUrl, { email: 'other@example.com' });
    assert.equal((await other.get(`/applications/${applicationId}/resume`)).status, 404);
    const _csrf = await csrfFor(other, '/dashboard');
    assert.equal((await other.post(`/applications/${applicationId}/status`, { form: { status: 'rejected', _csrf } })).status, 404);
    assert.equal((await Application.findById(applicationId).lean()).status, 'applied');
    assert.equal((await createClient(server.baseUrl).get(`/applications/${applicationId}/resume`)).status, 302);
  });

  it('shows application counts and the latest applications on the dashboard', async function test() {
    await applyAs(api, jobId, { name: 'Asha Applicant', email: 'asha@example.com' });
    const dashboard = await recruiter.get('/dashboard');
    assert.match(dashboard.body, /Asha Applicant<\/a>\s*applied for Node.js Developer/);
    assert.match(dashboard.body, /data-count="total">1</);
  });
});
