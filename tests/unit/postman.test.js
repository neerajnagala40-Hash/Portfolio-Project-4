import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createApiRouter } from '../../src/routes/api/index.js';
import { listRoutes } from '../../src/docs/list-routes.js';

describe('Postman collection', function suite() {
  const collection = JSON.parse(fs.readFileSync('docs/postman/HireHub.postman_collection.json', 'utf8'));
  const requests = collection.item.flatMap(function items(folder) { return folder.item; });

  it('is a v2.1 collection with a baseUrl variable', function test() {
    assert.match(collection.info.schema, /v2\.1\.0/);
    assert.ok(collection.variable.some(function isBase(v) { return v.key === 'baseUrl'; }));
  });

  it('only calls routes that exist, and covers every API route', function test() {
    const routes = new Set(listRoutes(createApiRouter(), '/api'));
    const called = new Set();
    for (const item of requests) {
      const pathOnly = '/' + item.request.url.path.join('/');
      const route = `${item.request.method} ${pathOnly.replace(/\{\{(\w+)Id\}\}/g, '{id}')}`;
      assert.ok(routes.has(route), `${item.name}: ${route} is not an API route`);
      called.add(route);
    }
    assert.deepEqual([...called].sort(), [...routes].sort());
  });

  it('has a test script on every request', function test() {
    for (const item of requests) assert.ok(item.event && item.event[0].script.exec.length > 0, item.name);
  });
});
