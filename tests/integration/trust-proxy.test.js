// The login limiter must see the real client address behind Render's three
// proxies, and a client must not be able to fake it.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

async function ipSeenWith(hops, forwardedFor) {
  const app = express();
  app.set('trust proxy', hops);
  app.get('/', function echo(req, res) { res.json({ ip: req.ip }); });
  const server = http.createServer(app);
  await new Promise(function start(resolve) { server.listen(0, '127.0.0.1', resolve); });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/`, { headers: { 'x-forwarded-for': forwardedFor } });
    return (await response.json()).ip;
  } finally {
    await new Promise(function stop(resolve) { server.close(resolve); });
  }
}

describe('trust proxy (Render chain: client → Cloudflare → load balancer → local proxy)', function suite() {
  // The header as Render delivers it (documentation addresses).
  const chain = '203.0.113.7, 198.51.100.20, 10.28.91.76';

  it('finds the real client with 3 hops', async function test() {
    assert.equal(await ipSeenWith(3, chain), '203.0.113.7');
  });

  it('with 1 hop sees a Render-internal address instead (the live bug)', async function test() {
    assert.equal(await ipSeenWith(1, chain), '10.28.91.76');
  });

  it('ignores an address the client tries to fake in front of the chain', async function test() {
    assert.equal(await ipSeenWith(3, '6.6.6.6, ' + chain), '203.0.113.7');
  });
});
