import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { createClient } from '../helpers/http-client.js';
import { csrfFor, recruiterForm, registeredClient } from '../helpers/portal.js';
import { Recruiter, Session } from '../../src/models/index.js';

describe('recruiter portal: register, login, logout', function suite() {
  let server;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() { await clearDatabase(); });

  it('shows the login form with a CSRF token and no session yet', async function test() {
    const client = createClient(server.baseUrl);
    const page = await client.get('/login');
    assert.equal(page.status, 200);
    assert.match(page.body, /name="_csrf"/);
    assert.equal(client.cookies.has('hirehub.sid'), false);
    assert.equal(await Session.countDocuments(), 0);
  });

  it('registers a recruiter and lands on the dashboard', async function test() {
    const client = await registeredClient(server.baseUrl);
    const dashboard = await client.get('/dashboard');
    assert.equal(dashboard.status, 200);
    assert.match(dashboard.body, /Riya Recruiter/);
    assert.match(dashboard.body, /Welcome to HireHub/);
    const stored = await Recruiter.findOne({ email: 'riya@example.com' }).select('+password').lean();
    assert.notEqual(stored.password, 'password123');
  });

  it('shows every validation error and keeps the typed values (but not passwords)', async function test() {
    const client = createClient(server.baseUrl);
    const _csrf = await csrfFor(client, '/register');
    const response = await client.post('/register', { form: { name: 'R', email: 'bad', company: 'Acme', password: 'short', confirmPassword: 'other', _csrf } });
    assert.equal(response.status, 400);
    assert.match(response.body, /Name must be 2–80 characters/);
    assert.match(response.body, /Enter a valid email address/);
    assert.match(response.body, /Password must be at least 8 characters/);
    assert.match(response.body, /The passwords do not match/);
    assert.match(response.body, /value="Acme"/);
    assert.doesNotMatch(response.body, /value="short"/);
  });

  it('refuses a second account with the same email (409)', async function test() {
    await registeredClient(server.baseUrl);
    const client = createClient(server.baseUrl);
    const _csrf = await csrfFor(client, '/register');
    const response = await client.post('/register', { form: { ...recruiterForm, email: 'RIYA@example.com', _csrf } });
    assert.equal(response.status, 409);
    assert.match(response.body, /already exists/);
  });

  it('refuses a form post without a valid CSRF token (403)', async function test() {
    const client = createClient(server.baseUrl);
    await client.get('/register');
    const missing = await client.post('/register', { form: recruiterForm });
    assert.equal(missing.status, 403);
    const forged = await client.post('/register', { form: { ...recruiterForm, _csrf: 'forged-token' } });
    assert.equal(forged.status, 403);
    assert.equal(await Recruiter.countDocuments(), 0);
  });

  it('logs in with the right password and gives a new session id', async function test() {
    await registeredClient(server.baseUrl);
    const client = createClient(server.baseUrl);
    const _csrf = await csrfFor(client);
    const response = await client.post('/login', { form: { email: 'riya@example.com', password: 'password123', _csrf } });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/dashboard');
    const cookie = response.headers.getSetCookie().find(function isSession(c) { return c.startsWith('hirehub.sid='); });
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.equal((await client.get('/dashboard')).status, 200);
  });

  it('rotates the session id at login (no session fixation)', async function test() {
    await registeredClient(server.baseUrl);
    const client = createClient(server.baseUrl);
    // A session that exists before login (e.g. planted by an attacker).
    client.cookies.set('hirehub.sid', 's%3Aplanted.invalid');
    const _csrf = await csrfFor(client);
    await client.post('/login', { form: { email: 'riya@example.com', password: 'password123', _csrf } });
    assert.notEqual(client.cookies.get('hirehub.sid'), 's%3Aplanted.invalid');
  });

  it('gives the same message for a wrong password and an unknown email', async function test() {
    await registeredClient(server.baseUrl);
    const client = createClient(server.baseUrl);
    const _csrf = await csrfFor(client);
    const wrongPassword = await client.post('/login', { form: { email: 'riya@example.com', password: 'wrong-password', _csrf } });
    const unknownEmail = await client.post('/login', { form: { email: 'nobody@example.com', password: 'wrong-password', _csrf } });
    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownEmail.status, 401);
    assert.match(wrongPassword.body, /Invalid email or password/);
    assert.match(unknownEmail.body, /Invalid email or password/);
  });

  it('locks login after 5 failures for that email and says when to retry (429)', async function test() {
    await registeredClient(server.baseUrl);
    const client = createClient(server.baseUrl);
    const _csrf = await csrfFor(client);
    for (let i = 0; i < 5; i += 1) {
      await client.post('/login', { form: { email: 'riya@example.com', password: 'wrong-password', _csrf } });
    }
    const blocked = await client.post('/login', { form: { email: 'riya@example.com', password: 'password123', _csrf } });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    assert.match(blocked.body, /Too many failed attempts/);
    server.app.locals.loginLimiter.succeeded({ ip: '127.0.0.1' }, 'riya@example.com');
  });

  it('logs out: the session is deleted and the dashboard needs a login again', async function test() {
    const client = await registeredClient(server.baseUrl);
    const _csrf = await csrfFor(client, '/dashboard');
    const response = await client.post('/logout', { form: { _csrf } });
    assert.equal(response.status, 302);
    assert.equal(await Session.countDocuments(), 0);
    const dashboard = await client.get('/dashboard');
    assert.equal(dashboard.status, 302);
    assert.match(dashboard.headers.get('location'), /^\/login\?next=/);
  });

  it('returns to the requested page after login, but never to another site', async function test() {
    await registeredClient(server.baseUrl);
    const client = createClient(server.baseUrl);
    const _csrf = await csrfFor(client);
    const local = await client.post('/login', { form: { email: 'riya@example.com', password: 'password123', next: '/jobs/new', _csrf } });
    assert.equal(local.headers.get('location'), '/jobs/new');

    const other = createClient(server.baseUrl);
    const token = await csrfFor(other);
    const evil = await other.post('/login', { form: { email: 'riya@example.com', password: 'password123', next: '//evil.example', _csrf: token } });
    assert.equal(evil.headers.get('location'), '/dashboard');
  });

  it('refuses an array or object where a string is expected', async function test() {
    const client = createClient(server.baseUrl);
    const _csrf = await csrfFor(client);
    const response = await client.post('/login', { body: `email=a%40b.co&email=c%40d.co&password=x&_csrf=${encodeURIComponent(_csrf)}`, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    assert.equal(response.status, 400);
  });
});
