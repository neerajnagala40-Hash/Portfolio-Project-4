import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { createClient } from '../helpers/http-client.js';
import { registerApplicant } from '../helpers/api.js';
import { waitFor } from '../helpers/wait.js';
import { makePdf } from '../../scripts/simple-pdf.js';
import { Recruiter, Job, Application } from '../../src/models/index.js';
import { sentEmails, clearSentEmails } from '../../src/services/email.js';
import { forwardApplicationEvents, roomFor } from '../../src/services/realtime.js';

function resumeForm({ bytes = makePdf(['Asha Applicant', 'Node.js']), name = 'asha-cv.pdf', type = 'application/pdf', coverLetter } = {}) {
  const form = new FormData();
  form.append('resume', new Blob([bytes], { type }), name);
  if (coverLetter) form.append('coverLetter', coverLetter);
  return form;
}

async function gridFsCount() {
  return mongoose.connection.db.collection('resumes.files').countDocuments();
}

describe('API: applications', function suite() {
  let server;
  let client;
  let job;
  let recruiter;
  const liveEvents = [];

  before(async function start() {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    // A fake Socket.io server: records what would be sent to which room.
    forwardApplicationEvents({
      to: function to(room) {
        return { emit: function emit(name, payload) { liveEvents.push({ room, name, payload }); } };
      }
    });
  });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() {
    await clearDatabase();
    clearSentEmails();
    liveEvents.length = 0;
    recruiter = await Recruiter.create({ name: 'Rec One', email: 'rec@example.com', password: 'password123', company: 'Acme' });
    job = await Job.create({ title: 'Node.js Developer', description: 'Build APIs with Node.js and MongoDB every day.', location: 'Remote', skills: ['node.js', 'mongodb', 'express', 'git'], recruiter: recruiter._id });
  });

  it('applies with a PDF: stores it in GridFS, emails a confirmation, notifies the recruiter live', async function test() {
    const { token } = await registerApplicant(client);
    const response = await client.post(`/api/jobs/${job._id}/apply`, { token, body: resumeForm({ coverLetter: 'I would love to join.' }) });
    assert.equal(response.status, 201);
    assert.equal(response.body.data.status, 'applied');
    assert.equal(response.body.data.job.title, 'Node.js Developer');
    assert.equal(response.body.data.resume.filename, 'asha-cv.pdf');
    assert.equal(response.body.data.coverLetter, 'I would love to join.');
    assert.equal(await gridFsCount(), 1);

    const [email] = await waitFor(function emailSent() { return sentEmails().length === 1 && sentEmails(); });
    assert.equal(email.to, 'asha@example.com');
    assert.match(email.subject, /Application received: Node.js Developer/);

    assert.equal(liveEvents.length, 1);
    assert.equal(liveEvents[0].room, roomFor(recruiter._id));
    assert.equal(liveEvents[0].name, 'application:new');
    assert.equal(liveEvents[0].payload.applicantName, 'Asha Applicant');
    assert.equal(liveEvents[0].payload.matchScore, 0.5);
    assert.equal(liveEvents[0].payload.applicantEmail, undefined);
  });

  it('refuses a second application and leaves no orphaned file', async function test() {
    const { token } = await registerApplicant(client);
    await client.post(`/api/jobs/${job._id}/apply`, { token, body: resumeForm() });
    const again = await client.post(`/api/jobs/${job._id}/apply`, { token, body: resumeForm() });
    assert.equal(again.status, 409);
    assert.equal(await gridFsCount(), 1);
    assert.equal(await Application.countDocuments(), 1);
  });

  it('keeps exactly one application when two arrive at the same moment', async function test() {
    const { token } = await registerApplicant(client);
    const results = await Promise.all([
      client.post(`/api/jobs/${job._id}/apply`, { token, body: resumeForm() }),
      client.post(`/api/jobs/${job._id}/apply`, { token, body: resumeForm() }),
      client.post(`/api/jobs/${job._id}/apply`, { token, body: resumeForm() })
    ]);
    const statuses = results.map(function status(r) { return r.status; }).sort();
    assert.deepEqual(statuses, [201, 409, 409]);
    assert.equal(await Application.countDocuments(), 1);
    await waitFor(async function noOrphans() { return (await gridFsCount()) === 1; });
  });

  it('refuses a file that is not really a PDF, even when named .pdf', async function test() {
    const { token } = await registerApplicant(client);
    const fake = await client.post(`/api/jobs/${job._id}/apply`, { token, body: resumeForm({ bytes: Buffer.from('MZ fake executable') }) });
    assert.equal(fake.status, 400);
    assert.match(fake.body.error.message, /not a valid PDF/);
    const wrongType = await client.post(`/api/jobs/${job._id}/apply`, { token, body: resumeForm({ name: 'cv.docx', type: 'application/msword' }) });
    assert.equal(wrongType.status, 400);
    assert.equal(await gridFsCount(), 0);
  });

  it('refuses a résumé over 2 MB with a 413', async function test() {
    const { token } = await registerApplicant(client);
    const big = Buffer.concat([makePdf(['big']), Buffer.alloc(2 * 1024 * 1024)]);
    const response = await client.post(`/api/jobs/${job._id}/apply`, { token, body: resumeForm({ bytes: big }) });
    assert.equal(response.status, 413);
    assert.equal(await gridFsCount(), 0);
  });

  it('needs a résumé, a token, an open job and an existing job', async function test() {
    const { token } = await registerApplicant(client);
    const form = new FormData();
    form.append('coverLetter', 'No file here');
    assert.equal((await client.post(`/api/jobs/${job._id}/apply`, { token, body: form })).status, 400);
    assert.equal((await client.post(`/api/jobs/${job._id}/apply`, { body: resumeForm() })).status, 401);
    assert.equal((await client.post(`/api/jobs/${new mongoose.Types.ObjectId()}/apply`, { token, body: resumeForm() })).status, 404);
    await Job.updateOne({ _id: job._id }, { status: 'closed' });
    const closed = await client.post(`/api/jobs/${job._id}/apply`, { token, body: resumeForm() });
    assert.equal(closed.status, 409);
    assert.match(closed.body.error.message, /closed/);
  });

  it('lists my applications newest first, filters by status, and hides other people’s', async function test() {
    const { token } = await registerApplicant(client);
    const other = await Job.create({ title: 'Second Role', description: 'Another long enough job description here.', location: 'Pune', skills: ['git'], recruiter: recruiter._id });
    const first = await client.post(`/api/jobs/${job._id}/apply`, { token, body: resumeForm() });
    await client.post(`/api/jobs/${other._id}/apply`, { token, body: resumeForm() });
    await Application.updateOne({ _id: first.body.data.id }, { status: 'shortlisted' });

    const mine = await client.get('/api/applications/me', { token });
    assert.equal(mine.status, 200);
    assert.deepEqual(mine.body.data.map(function title(a) { return a.job.title; }), ['Second Role', 'Node.js Developer']);
    assert.equal(mine.body.total, 2);
    assert.equal(mine.body.data[0].job.company, 'Acme');
    const shortlisted = await client.get('/api/applications/me?status=shortlisted', { token });
    assert.equal(shortlisted.body.total, 1);
    assert.equal((await client.get('/api/applications/me?status=ghosted', { token })).status, 400);

    const one = await client.get(`/api/applications/${first.body.data.id}`, { token });
    assert.equal(one.status, 200);
    assert.equal(one.body.data.status, 'shortlisted');

    const stranger = await registerApplicant(client, { email: 'stranger@example.com' });
    assert.equal((await client.get(`/api/applications/${first.body.data.id}`, { token: stranger.token })).status, 404);
    assert.equal((await client.get('/api/applications/me', { token: stranger.token })).body.total, 0);
  });
});
