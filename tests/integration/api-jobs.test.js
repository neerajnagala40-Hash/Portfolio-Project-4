import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { createClient } from '../helpers/http-client.js';
import { registerApplicant } from '../helpers/api.js';
import { Recruiter, Job, Application, Applicant } from '../../src/models/index.js';

async function makeJobs() {
  const recruiter = await Recruiter.create({ name: 'Rec One', email: 'rec@example.com', password: 'password123', company: 'Acme' });
  const base = { recruiter: recruiter._id, description: 'A long enough description of the role and the team.' };
  const day = 24 * 60 * 60 * 1000;
  const jobs = await Job.create([
    { ...base, title: 'Node.js Backend Developer', location: 'Bengaluru', skills: ['node.js', 'mongodb', 'express'], type: 'full-time', createdAt: new Date(Date.now() - 5 * day) },
    { ...base, title: 'React Frontend Developer', location: 'Pune', skills: ['react', 'css', 'javascript'], type: 'full-time', createdAt: new Date(Date.now() - 4 * day) },
    { ...base, title: 'Data Engineer', location: 'bengaluru (hybrid)', skills: ['python', 'sql'], type: 'contract', createdAt: new Date(Date.now() - 3 * day) },
    { ...base, title: 'Full-stack Developer', location: 'Remote', skills: ['node.js', 'react', 'mongodb'], type: 'full-time', createdAt: new Date(Date.now() - 2 * day) },
    { ...base, title: 'Closed Node Role', location: 'Remote', skills: ['node.js'], type: 'full-time', status: 'closed', createdAt: new Date(Date.now() - day) }
  ]);
  return { recruiter, jobs };
}

function titles(response) {
  return response.body.data.map(function title(job) { return job.title; });
}

describe('API: jobs', function suite() {
  let server;
  let client;
  before(async function start() {
    server = await startTestServer();
    client = createClient(server.baseUrl);
  });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() { await clearDatabase(); });

  it('lists open jobs newest first with pagination metadata, no auth needed', async function test() {
    await makeJobs();
    const response = await client.get('/api/jobs');
    assert.equal(response.status, 200);
    assert.deepEqual(titles(response), ['Full-stack Developer', 'Data Engineer', 'React Frontend Developer', 'Node.js Backend Developer']);
    assert.equal(response.body.total, 4);
    assert.equal(response.body.totalPages, 1);
    assert.equal(response.body.data[0].company, 'Acme');
    assert.ok(response.body.data[0].summary);
    assert.equal(response.body.data[0].description, undefined);
  });

  it('pages with skip/limit and never repeats a job across pages', async function test() {
    await makeJobs();
    const first = await client.get('/api/jobs?limit=3&page=1');
    const second = await client.get('/api/jobs?limit=3&page=2');
    assert.equal(first.body.data.length, 3);
    assert.equal(second.body.data.length, 1);
    assert.equal(first.body.totalPages, 2);
    assert.equal(first.body.hasNextPage, true);
    const all = [...titles(first), ...titles(second)];
    assert.equal(new Set(all).size, 4);
  });

  it('searches the text index and sorts by relevance', async function test() {
    await makeJobs();
    const response = await client.get('/api/jobs?search=developer%20node.js');
    assert.equal(titles(response)[0], 'Node.js Backend Developer');
    assert.ok(response.body.data[0].relevance > 0);
    assert.equal(titles(response).includes('Data Engineer'), false);
  });

  it('filters by location (contains, any case), skills (all of them) and type', async function test() {
    await makeJobs();
    assert.deepEqual(titles(await client.get('/api/jobs?location=BENGALURU')), ['Data Engineer', 'Node.js Backend Developer']);
    assert.deepEqual(titles(await client.get('/api/jobs?skills=Node.js,MongoDB')), ['Full-stack Developer', 'Node.js Backend Developer']);
    assert.deepEqual(titles(await client.get('/api/jobs?type=contract')), ['Data Engineer']);
    assert.deepEqual(titles(await client.get('/api/jobs?location=.*')), []);
  });

  it('refuses invalid query values with a 400', async function test() {
    for (const query of ['limit=0', 'limit=51', 'page=0', 'type=gig', 'search=a&search=b', 'skills=a&skills=b']) {
      const response = await client.get('/api/jobs?' + query);
      assert.equal(response.status, 400, query);
    }
  });

  it('treats bracket operators in the query string as unknown keys, not as MongoDB operators', async function test() {
    await makeJobs();
    // Express 5's simple query parser keeps "skills[$ne]" as a literal key, so
    // no { $ne: … } object is ever built; the filter is ignored.
    const response = await client.get('/api/jobs?skills[$ne]=x&location[$regex]=.*');
    assert.equal(response.status, 200);
    assert.equal(response.body.total, 4);
  });

  it('shows one job in full, including a closed one, and 404s otherwise', async function test() {
    const { jobs } = await makeJobs();
    const open = await client.get(`/api/jobs/${jobs[0]._id}`);
    assert.equal(open.status, 200);
    assert.equal(open.body.data.description, 'A long enough description of the role and the team.');
    assert.equal(open.body.data.company, 'Acme');
    assert.equal(JSON.stringify(open.body).includes('rec@example.com'), false);
    const closed = await client.get(`/api/jobs/${jobs[4]._id}`);
    assert.equal(closed.body.data.status, 'closed');
    assert.equal((await client.get(`/api/jobs/${new mongoose.Types.ObjectId()}`)).status, 404);
    assert.equal((await client.get('/api/jobs/not-an-id')).status, 400);
  });

  it('recommends open jobs by skill match, best first, skipping jobs already applied to', async function test() {
    const { jobs } = await makeJobs();
    const { token, applicant } = await registerApplicant(client, { skills: ['node.js', 'mongodb', 'react'] });
    const response = await client.get('/api/jobs/recommended', { token });
    assert.equal(response.status, 200);
    assert.deepEqual(titles(response), ['Full-stack Developer', 'Node.js Backend Developer', 'React Frontend Developer']);
    assert.equal(response.body.data[0].match.score, 1);
    assert.deepEqual(response.body.data[1].match.missing, ['express']);

    await Application.create({ job: jobs[3]._id, applicant: applicant.id, resume: { fileId: new mongoose.Types.ObjectId(), filename: 'cv.pdf', size: 10 } });
    const after = await client.get('/api/jobs/recommended?limit=1', { token });
    assert.deepEqual(titles(after), ['Node.js Backend Developer']);
  });

  it('tells an applicant without skills how to get recommendations', async function test() {
    await makeJobs();
    const { token } = await registerApplicant(client, { skills: [] });
    const response = await client.get('/api/jobs/recommended', { token });
    assert.deepEqual(response.body.data, []);
    assert.match(response.body.message, /Add skills/);
    assert.equal((await client.get('/api/jobs/recommended')).status, 401);
  });

  it('saves and unsaves jobs (many-to-many), idempotently', async function test() {
    const { jobs } = await makeJobs();
    const { token } = await registerApplicant(client);
    assert.equal((await client.post(`/api/jobs/${jobs[0]._id}/save`, { token })).status, 201);
    assert.equal((await client.post(`/api/jobs/${jobs[0]._id}/save`, { token })).status, 200);
    assert.equal((await client.post(`/api/jobs/${jobs[1]._id}/save`, { token })).status, 201);
    const saved = await client.get('/api/applicants/me/saved-jobs', { token });
    assert.deepEqual(titles(saved), ['React Frontend Developer', 'Node.js Backend Developer']);
    assert.equal((await client.delete(`/api/jobs/${jobs[0]._id}/save`, { token })).status, 204);
    assert.deepEqual(titles(await client.get('/api/applicants/me/saved-jobs', { token })), ['React Frontend Developer']);
    assert.equal((await client.post(`/api/jobs/${new mongoose.Types.ObjectId()}/save`, { token })).status, 404);
  });

  it('refuses to save more than 200 jobs', async function test() {
    const { jobs } = await makeJobs();
    const { token, applicant } = await registerApplicant(client);
    await Applicant.updateOne({ _id: applicant.id }, { savedJobs: Array.from({ length: 200 }, function id() { return new mongoose.Types.ObjectId(); }) });
    const response = await client.post(`/api/jobs/${jobs[0]._id}/save`, { token });
    assert.equal(response.status, 409);
  });
});
