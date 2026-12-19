import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { Recruiter, Applicant, Job, Application, Session } from '../../src/models/index.js';
import MongoSessionStore from '../../src/services/session-store.js';
import { saveFile, findFile, openDownloadStream, deleteFile } from '../../src/services/files.js';
import { makePdf } from '../../scripts/simple-pdf.js';
import { seed, DEMO } from '../../scripts/seed.js';

const recruiterData = { name: 'Test Recruiter', email: 'Rec@Example.com', password: 'password123', company: 'Acme' };

function jobData(recruiter, overrides = {}) {
  return { title: 'Node Developer', description: 'Build APIs with Node.js and MongoDB for a growing team.', location: 'Remote', skills: ['Node.js', 'MongoDB'], recruiter: recruiter._id, ...overrides };
}

describe('models', function suite() {
  let server;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() { await clearDatabase(); });

  describe('password plugin', function passwordSuite() {
    it('stores a bcrypt hash, never the password', async function test() {
      const recruiter = await Recruiter.create(recruiterData);
      const stored = await Recruiter.findById(recruiter._id).select('+password').lean();
      assert.notEqual(stored.password, 'password123');
      assert.match(stored.password, /^\$2[aby]\$\d{2}\$/);
    });

    it('compares passwords correctly', async function test() {
      await Recruiter.create(recruiterData);
      const recruiter = await Recruiter.findOne({ email: 'rec@example.com' }).select('+password');
      assert.equal(await recruiter.comparePassword('password123'), true);
      assert.equal(await recruiter.comparePassword('wrong-password'), false);
    });

    it('does not load the hash by default or include it in JSON', async function test() {
      await Recruiter.create(recruiterData);
      const recruiter = await Recruiter.findOne({ email: 'rec@example.com' });
      assert.equal(recruiter.password, undefined);
      const withHash = await Recruiter.findOne({ email: 'rec@example.com' }).select('+password');
      const json = withHash.toJSON();
      assert.equal(json.password, undefined);
      assert.equal(json._id, undefined);
      assert.equal(typeof json.id, 'string');
    });

    it('does not re-hash when other fields change', async function test() {
      const recruiter = await Recruiter.create(recruiterData);
      const before = (await Recruiter.findById(recruiter._id).select('+password').lean()).password;
      recruiter.company = 'Acme Ltd';
      await recruiter.save();
      const afterSave = (await Recruiter.findById(recruiter._id).select('+password').lean()).password;
      assert.equal(afterSave, before);
    });
  });

  describe('Recruiter and Applicant', function accountSuite() {
    it('lower-cases emails and refuses a duplicate (unique index)', async function test() {
      await Recruiter.create(recruiterData);
      await assert.rejects(Recruiter.create({ ...recruiterData, email: 'rec@EXAMPLE.com' }), function check(error) {
        assert.equal(error.code, 11000);
        return true;
      });
    });

    it('refuses an invalid email and a short password', async function test() {
      await assert.rejects(Recruiter.create({ ...recruiterData, email: 'not-an-email' }), mongoose.Error.ValidationError);
      await assert.rejects(Applicant.create({ name: 'Al', email: 'a@b.co', password: 'short' }), mongoose.Error.ValidationError);
    });

    it('stores applicant skills in canonical form', async function test() {
      const applicant = await Applicant.create({ name: 'Ann', email: 'ann@example.com', password: 'password123', skills: ['Node.js', 'node.js ', 'React'] });
      assert.deepEqual([...applicant.skills], ['node.js', 'react']);
    });
  });

  describe('Job', function jobSuite() {
    it('creates an open job with normalised skills', async function test() {
      const recruiter = await Recruiter.create(recruiterData);
      const job = await Job.create(jobData(recruiter));
      assert.equal(job.status, 'open');
      assert.equal(job.type, 'full-time');
      assert.deepEqual([...job.skills], ['node.js', 'mongodb']);
    });

    it('refuses a job with no skills, a bad type or min salary above max', async function test() {
      const recruiter = await Recruiter.create(recruiterData);
      await assert.rejects(Job.create(jobData(recruiter, { skills: [] })), /at least one required skill/);
      await assert.rejects(Job.create(jobData(recruiter, { type: 'gig' })), mongoose.Error.ValidationError);
      await assert.rejects(Job.create(jobData(recruiter, { salary: { min: 500, max: 100 } })), /Maximum salary must be at least the minimum/);
    });

    it('finds jobs with the text index', async function test() {
      const recruiter = await Recruiter.create(recruiterData);
      await Job.create(jobData(recruiter, { title: 'Python Data Engineer', description: 'Pipelines and SQL for analytics work every day.', skills: ['python'] }));
      await Job.create(jobData(recruiter));
      const found = await Job.find({ $text: { $search: 'python' } });
      assert.equal(found.length, 1);
      assert.equal(found[0].title, 'Python Data Engineer');
    });
  });

  describe('Application', function applicationSuite() {
    it('starts as applied with history, and refuses double-applying', async function test() {
      const recruiter = await Recruiter.create(recruiterData);
      const job = await Job.create(jobData(recruiter));
      const applicant = await Applicant.create({ name: 'Ann', email: 'ann@example.com', password: 'password123' });
      const resume = { fileId: new mongoose.Types.ObjectId(), filename: 'cv.pdf', size: 100 };
      const application = await Application.create({ job: job._id, applicant: applicant._id, resume });
      assert.equal(application.status, 'applied');
      assert.equal(application.history.length, 1);
      await assert.rejects(Application.create({ job: job._id, applicant: applicant._id, resume }), function check(error) {
        assert.equal(error.code, 11000);
        return true;
      });
    });
  });

  describe('MongoSessionStore', function storeSuite() {
    function call(store, method, ...args) {
      return new Promise(function run(resolve, reject) {
        store[method](...args, function done(error, value) { return error ? reject(error) : resolve(value); });
      });
    }

    it('saves, reads, touches and destroys a session', async function test() {
      const store = new MongoSessionStore();
      const sess = { cookie: { expires: new Date(Date.now() + 60_000).toISOString() }, recruiterId: 'abc' };
      await call(store, 'set', 'sid-1', sess);
      assert.deepEqual(await call(store, 'get', 'sid-1'), sess);
      await call(store, 'touch', 'sid-1', { ...sess, cookie: { expires: new Date(Date.now() + 120_000).toISOString() } });
      await call(store, 'destroy', 'sid-1');
      assert.equal(await call(store, 'get', 'sid-1'), null);
    });

    it('treats an expired session as missing even before the TTL clean-up runs', async function test() {
      const store = new MongoSessionStore();
      await call(store, 'set', 'old', { cookie: { expires: new Date(Date.now() - 1000).toISOString() } });
      assert.equal(await Session.countDocuments({ _id: 'old' }), 1);
      assert.equal(await call(store, 'get', 'old'), null);
    });
  });

  describe('GridFS files', function filesSuite() {
    it('saves a PDF, reads it back byte for byte and deletes it', async function test() {
      const pdf = makePdf(['Hello', 'World']);
      const id = await saveFile(pdf, { filename: 'cv.pdf', contentType: 'application/pdf' });
      const file = await findFile(id);
      assert.equal(file.length, pdf.length);
      assert.equal(file.metadata.contentType, 'application/pdf');
      const chunks = [];
      for await (const chunk of openDownloadStream(id)) chunks.push(chunk);
      assert.ok(Buffer.concat(chunks).equals(pdf));
      await deleteFile(id);
      assert.equal(await findFile(id), null);
      await deleteFile(id); // deleting twice is harmless
    });
  });

  describe('seed', function seedSuite() {
    it('creates the demo accounts with working logins', async function test() {
      const counts = await seed();
      assert.equal(counts.applications, 11);
      const recruiter = await Recruiter.findOne({ email: DEMO.recruiter.email }).select('+password');
      assert.equal(await recruiter.comparePassword(DEMO.recruiter.password), true);
      const applicant = await Applicant.findOne({ email: DEMO.applicant.email }).select('+password');
      assert.equal(await applicant.comparePassword(DEMO.applicant.password), true);
      assert.equal(applicant.savedJobs.length, 2);
    });
  });
});
