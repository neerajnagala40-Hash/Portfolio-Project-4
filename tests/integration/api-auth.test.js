import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { createClient } from '../helpers/http-client.js';
import { applicantData, registerApplicant } from '../helpers/api.js';
import config from '../../src/config/index.js';
import { Applicant } from '../../src/models/index.js';

describe('API: applicant auth and profile', function suite() {
  let server;
  let client;
  before(async function start() {
    server = await startTestServer();
    client = createClient(server.baseUrl);
  });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() { await clearDatabase(); });

  it('registers an applicant and returns a Bearer token without the password', async function test() {
    const response = await client.post('/api/auth/register', { json: applicantData });
    assert.equal(response.status, 201);
    assert.equal(response.body.tokenType, 'Bearer');
    assert.ok(response.body.expiresIn > 80_000);
    assert.equal(response.body.applicant.email, 'asha@example.com');
    assert.deepEqual(response.body.applicant.skills, ['node.js', 'mongodb']);
    assert.equal(response.body.applicant.password, undefined);
    assert.equal(JSON.stringify(response.body).includes('password123'), false);
    const payload = jwt.decode(response.body.token);
    assert.equal(payload.role, 'applicant');
    assert.equal(payload.sub, response.body.applicant.id);
  });

  it('lists every invalid field with a 400', async function test() {
    const response = await client.post('/api/auth/register', { json: { name: 'A', email: 'nope', password: 'short' } });
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'VALIDATION_FAILED');
    const fields = response.body.error.details.map(function field(d) { return d.field; });
    assert.deepEqual(fields.sort(), ['email', 'name', 'password']);
  });

  it('refuses a password longer than bcrypt can check (72 bytes)', async function test() {
    const response = await client.post('/api/auth/register', { json: { ...applicantData, password: 'é'.repeat(40) } });
    assert.equal(response.status, 400);
  });

  it('refuses a duplicate email with a 409', async function test() {
    await registerApplicant(client);
    const response = await client.post('/api/auth/register', { json: { ...applicantData, email: 'ASHA@example.com' } });
    assert.equal(response.status, 409);
    assert.equal(response.body.error.code, 'CONFLICT');
  });

  it('refuses a NoSQL-injection object instead of a string', async function test() {
    await registerApplicant(client);
    const response = await client.post('/api/auth/login', { json: { email: { $gt: '' }, password: { $gt: '' } } });
    assert.equal(response.status, 400);
  });

  it('logs in and gives the same 401 message for a wrong password or unknown email', async function test() {
    await registerApplicant(client);
    const ok = await client.post('/api/auth/login', { json: { email: 'asha@example.com', password: 'password123' } });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.token);
    const wrong = await client.post('/api/auth/login', { json: { email: 'asha@example.com', password: 'nope-nope' } });
    const unknown = await client.post('/api/auth/login', { json: { email: 'ghost@example.com', password: 'nope-nope' } });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.body.error.message, unknown.body.error.message);
  });

  it('rate-limits repeated failed logins with 429 and Retry-After', async function test() {
    await registerApplicant(client);
    for (let i = 0; i < 5; i += 1) {
      await client.post('/api/auth/login', { json: { email: 'asha@example.com', password: 'wrong-pass' } });
    }
    const blocked = await client.post('/api/auth/login', { json: { email: 'asha@example.com', password: 'password123' } });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, 'TOO_MANY_REQUESTS');
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    server.app.locals.apiLoginLimiter.succeeded({ ip: '127.0.0.1' }, 'asha@example.com');
  });

  it('protects /api/applicants/me: no token, a bad token, an expired token, a forged algorithm', async function test() {
    const { applicant } = await registerApplicant(client);
    const none = await client.get('/api/applicants/me');
    assert.equal(none.status, 401);
    assert.equal(none.headers.get('www-authenticate'), 'Bearer');
    assert.equal((await client.get('/api/applicants/me', { token: 'not.a.jwt' })).status, 401);

    const expired = jwt.sign({ role: 'applicant' }, config.jwt.secret, { subject: applicant.id, expiresIn: -10, issuer: 'hirehub', audience: 'hirehub-api' });
    const expiredResponse = await client.get('/api/applicants/me', { token: expired });
    assert.equal(expiredResponse.status, 401);
    assert.match(expiredResponse.body.error.message, /expired/);

    const unsigned = jwt.sign({ role: 'applicant' }, null, { algorithm: 'none', subject: applicant.id, issuer: 'hirehub', audience: 'hirehub-api' });
    assert.equal((await client.get('/api/applicants/me', { token: unsigned })).status, 401);

    const otherSecret = jwt.sign({ role: 'applicant' }, 'some-other-secret-that-is-long-enough-1234', { subject: applicant.id, issuer: 'hirehub', audience: 'hirehub-api' });
    assert.equal((await client.get('/api/applicants/me', { token: otherSecret })).status, 401);
  });

  it("stops a deleted account's token from working", async function test() {
    const { token, applicant } = await registerApplicant(client);
    await Applicant.deleteOne({ _id: applicant.id });
    assert.equal((await client.get('/api/applicants/me', { token })).status, 401);
  });

  it('reads and updates the profile, ignoring fields that cannot be changed', async function test() {
    const { token } = await registerApplicant(client);
    const response = await client.patch('/api/applicants/me', { token, json: { headline: 'Backend developer', skills: 'Express, Node.js, express', email: 'hacker@example.com', password: 'changed-it' } });
    assert.equal(response.status, 200);
    assert.equal(response.body.data.headline, 'Backend developer');
    assert.deepEqual(response.body.data.skills, ['express', 'node.js']);
    assert.equal(response.body.data.email, 'asha@example.com');
    const login = await client.post('/api/auth/login', { json: { email: 'asha@example.com', password: 'password123' } });
    assert.equal(login.status, 200);
    const me = await client.get('/api/applicants/me', { token });
    assert.equal(me.body.data.headline, 'Backend developer');
  });

  it('refuses an empty or invalid profile update', async function test() {
    const { token } = await registerApplicant(client);
    assert.equal((await client.patch('/api/applicants/me', { token, json: {} })).status, 400);
    const tooMany = await client.patch('/api/applicants/me', { token, json: { skills: Array.from({ length: 31 }, function skill(_, i) { return 'skill' + i; }) } });
    assert.equal(tooMany.status, 400);
    assert.match(tooMany.body.error.details[0].message, /At most 30 skills/);
  });

  it('answers CORS preflights only for listed origins', async function test() {
    const response = await fetch(server.baseUrl + '/api/jobs', { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET' } });
    assert.equal(response.headers.get('access-control-allow-origin'), null);
  });
});
