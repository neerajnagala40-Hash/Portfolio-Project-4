// What clients see when something outside the code fails.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startTestServer } from '../helpers/test-server.js';
import { createClient } from '../helpers/http-client.js';
import { connectDatabase } from '../../src/config/database.js';

describe('failure paths: database unavailable', function suite() {
  let server;
  let client;
  before(async function start() {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    await mongoose.disconnect();
  });
  after(async function stop() {
    await connectDatabase();
    await server.close();
  });

  it('reports itself as degraded on /healthz (503), so Render notices', async function test() {
    const response = await client.get('/healthz');
    assert.equal(response.status, 503);
    assert.equal(response.body.status, 'degraded');
  });

  it('answers API requests quickly with a 503, not a hang or a vague 500', async function test() {
    const started = Date.now();
    const response = await client.get('/api/jobs');
    assert.equal(response.status, 503);
    assert.equal(response.body.error.code, 'SERVICE_UNAVAILABLE');
    assert.match(response.body.error.message, /temporarily unavailable/);
    assert.ok(Date.now() - started < 6000);
  });

  it('shows the recruiter an error page with a 503', async function test() {
    const response = await client.post('/api/auth/login', { json: { email: 'a@b.co', password: 'whatever1' } });
    assert.equal(response.status, 503);
    const page = await client.get('/login');
    // The login page itself needs no database, so it still renders.
    assert.equal(page.status, 200);
  });
});
