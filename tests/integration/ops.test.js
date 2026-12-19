import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { createApp } from '../../src/app.js';
import { createClient } from '../helpers/http-client.js';
import logger from '../../src/config/logger.js';

function basic(user, password) {
  return 'Basic ' + Buffer.from(`${user}:${password}`).toString('base64');
}

async function listen(app) {
  const server = http.createServer(app);
  await new Promise(function start(resolve) { server.listen(0, '127.0.0.1', resolve); });
  return server;
}

describe('/ops status page', function suite() {
  let enabled;
  let disabled;
  before(async function start() {
    await connectDatabase();
    enabled = await listen(createApp({ ops: { user: 'owner', password: 'a-long-ops-password' } }));
    disabled = await listen(createApp());
  });
  after(async function stop() {
    await new Promise(function close(resolve) { enabled.close(resolve); });
    await new Promise(function close(resolve) { disabled.close(resolve); });
    await disconnectDatabase();
  });

  function clientFor(server) {
    return createClient(`http://127.0.0.1:${server.address().port}`);
  }

  it('is switched off (404) when no ops credentials are configured', async function test() {
    const response = await clientFor(disabled).get('/ops', { headers: { authorization: basic('owner', 'a-long-ops-password') } });
    assert.equal(response.status, 404);
  });

  it('asks for basic auth and refuses wrong credentials', async function test() {
    const client = clientFor(enabled);
    const none = await client.get('/ops');
    assert.equal(none.status, 401);
    assert.match(none.headers.get('www-authenticate'), /Basic realm="HireHub ops"/);
    assert.equal((await client.get('/ops', { headers: { authorization: basic('owner', 'wrong') } })).status, 401);
  });

  it('shows status, counts and recent problems with the right credentials', async function test() {
    logger.warn('Ops test warning');
    const response = await clientFor(enabled).get('/ops', { headers: { authorization: basic('owner', 'a-long-ops-password') } });
    assert.equal(response.status, 200);
    assert.match(response.body, /Database<\/th><td><span class="badge status-hired">up/);
    assert.match(response.body, /Ops test warning/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  });

  it('locks out after repeated wrong passwords', async function test() {
    const client = clientFor(enabled);
    for (let i = 0; i < 10; i += 1) await client.get('/ops', { headers: { authorization: basic('owner', 'guess' + i) } });
    const blocked = await client.get('/ops', { headers: { authorization: basic('owner', 'a-long-ops-password') } });
    assert.equal(blocked.status, 429);
  });
});
