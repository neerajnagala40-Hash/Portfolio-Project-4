import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/test-server.js';
import { createClient } from '../helpers/http-client.js';

describe('app basics', function suite() {
  let server;
  let client;

  before(async function start() {
    server = await startTestServer();
    client = createClient(server.baseUrl);
  });

  after(async function stop() {
    await server.close();
  });

  it('GET /healthz reports the database as up', async function test() {
    const response = await client.get('/healthz');
    assert.equal(response.status, 200);
    assert.equal(response.body.status, 'ok');
    assert.equal(response.body.database, 'up');
  });

  it('sends security headers and a request id on every response', async function test() {
    const response = await client.get('/');
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('x-powered-by'), null);
    assert.match(response.headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
  });

  it('serves Bootstrap and the site stylesheet locally', async function test() {
    const bootstrap = await client.get('/vendor/bootstrap/css/bootstrap.min.css');
    const site = await client.get('/css/site.css');
    assert.equal(bootstrap.status, 200);
    assert.equal(site.status, 200);
  });

  it('answers an unknown API route with a JSON 404', async function test() {
    const response = await client.get('/api/nothing-here');
    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { error: { code: 'NOT_FOUND', message: 'This API route does not exist' } });
  });

  it('answers an unknown page with an HTML 404 page', async function test() {
    const response = await client.get('/nothing-here');
    assert.equal(response.status, 404);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.match(response.body, /Page not found/);
  });

  it('rejects malformed JSON with a 400, not a crash', async function test() {
    const response = await client.post('/api/anything', { body: '{"broken": ', headers: { 'content-type': 'application/json' } });
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'BAD_REQUEST');
  });

  it('rejects a body over the size limit with a 413', async function test() {
    const response = await client.post('/api/anything', { json: { text: 'x'.repeat(200_000) } });
    assert.equal(response.status, 413);
    assert.equal(response.body.error.code, 'PAYLOAD_TOO_LARGE');
  });
});
