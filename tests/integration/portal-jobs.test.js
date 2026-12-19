import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { createClient } from '../helpers/http-client.js';
import { csrfFor, registeredClient, postJob, jobForm } from '../helpers/portal.js';
import { Job } from '../../src/models/index.js';

describe('recruiter portal: jobs', function suite() {
  let server;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() { await clearDatabase(); });

  it('sends a visitor who is not logged in to the login page', async function test() {
    const client = createClient(server.baseUrl);
    for (const path of ['/dashboard', '/jobs/new']) {
      const response = await client.get(path);
      assert.equal(response.status, 302);
      assert.match(response.headers.get('location'), /^\/login/);
    }
  });

  it('posts a job with normalised skills and a salary range', async function test() {
    const client = await registeredClient(server.baseUrl);
    const id = await postJob(client);
    const job = await Job.findById(id).lean();
    assert.equal(job.title, 'Node.js Developer');
    assert.deepEqual(job.skills, ['node.js', 'express', 'mongodb']);
    assert.deepEqual(job.salary, { min: 50000, max: 90000, currency: 'USD' });
    assert.equal(job.status, 'open');
    const page = await client.get(`/jobs/${id}`);
    assert.equal(page.status, 200);
    assert.match(page.body, /is live/);
  });

  it('shows field errors and keeps the values when the job form is invalid', async function test() {
    const client = await registeredClient(server.baseUrl);
    const _csrf = await csrfFor(client, '/jobs/new');
    const response = await client.post('/jobs', { form: { ...jobForm, title: 'x', skills: ' , ', salaryMin: '900', salaryMax: '100', type: 'gig', _csrf } });
    assert.equal(response.status, 400);
    assert.match(response.body, /Title must be 3–120 characters/);
    assert.match(response.body, /Add at least one skill/);
    assert.match(response.body, /Maximum must be at least the minimum/);
    assert.match(response.body, /Choose a job type/);
    assert.match(response.body, /Build and run REST APIs/);
    assert.equal(await Job.countDocuments(), 0);
  });

  it('ignores fields the form does not own (no mass assignment)', async function test() {
    const client = await registeredClient(server.baseUrl);
    const id = await postJob(client, { status: 'closed', recruiter: '64b000000000000000000000' });
    const job = await Job.findById(id).lean();
    assert.equal(job.status, 'open');
    assert.notEqual(String(job.recruiter), '64b000000000000000000000');
  });

  it('edits a job, and clears the salary when the boxes are emptied', async function test() {
    const client = await registeredClient(server.baseUrl);
    const id = await postJob(client);
    const _csrf = await csrfFor(client, `/jobs/${id}/edit`);
    const response = await client.post(`/jobs/${id}/edit`, { form: { ...jobForm, title: 'Senior Node.js Developer', salaryMin: '', salaryMax: '', _csrf } });
    assert.equal(response.status, 302);
    const job = await Job.findById(id).lean();
    assert.equal(job.title, 'Senior Node.js Developer');
    assert.equal(job.salary.min, undefined);
    assert.equal(job.salary.max, undefined);
  });

  it('closes and reopens a job', async function test() {
    const client = await registeredClient(server.baseUrl);
    const id = await postJob(client);
    let _csrf = await csrfFor(client, `/jobs/${id}`);
    await client.post(`/jobs/${id}/close`, { form: { _csrf } });
    let job = await Job.findById(id).lean();
    assert.equal(job.status, 'closed');
    assert.ok(job.closedAt);
    _csrf = await csrfFor(client, `/jobs/${id}`);
    await client.post(`/jobs/${id}/reopen`, { form: { _csrf } });
    job = await Job.findById(id).lean();
    assert.equal(job.status, 'open');
    assert.equal(job.closedAt, undefined);
  });

  it("answers 404 for another recruiter's job, so it can't be seen or changed", async function test() {
    const owner = await registeredClient(server.baseUrl);
    const id = await postJob(owner);
    const other = await registeredClient(server.baseUrl, { email: 'other@example.com' });
    assert.equal((await other.get(`/jobs/${id}`)).status, 404);
    assert.equal((await other.get(`/jobs/${id}/edit`)).status, 404);
    const _csrf = await csrfFor(other, '/dashboard');
    assert.equal((await other.post(`/jobs/${id}/close`, { form: { _csrf } })).status, 404);
    assert.equal((await Job.findById(id).lean()).status, 'open');
  });

  it('answers 404 for a malformed job id', async function test() {
    const client = await registeredClient(server.baseUrl);
    const response = await client.get('/jobs/not-an-id');
    assert.equal(response.status, 404);
    assert.match(response.body, /Page not found|not found/i);
  });

  it('lists the recruiter’s jobs on the dashboard and filters by status', async function test() {
    const client = await registeredClient(server.baseUrl);
    await postJob(client, { title: 'Open Role One' });
    const closedId = await postJob(client, { title: 'Closed Role Two' });
    const _csrf = await csrfFor(client, '/dashboard');
    await client.post(`/jobs/${closedId}/close`, { form: { _csrf } });
    const all = await client.get('/dashboard');
    assert.match(all.body, /Open Role One/);
    assert.match(all.body, /Closed Role Two/);
    const open = await client.get('/dashboard?status=open');
    assert.match(open.body, /Open Role One/);
    assert.doesNotMatch(open.body, /Closed Role Two/);
  });
});
