import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/test-server.js';
import { createClient } from '../helpers/http-client.js';
import { createApiRouter } from '../../src/routes/api/index.js';
import { buildOpenApiSpec } from '../../src/docs/openapi.js';
import { listRoutes, listSpecRoutes } from '../../src/docs/list-routes.js';

function findRefs(value, found = []) {
  if (value && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) {
      if (key === '$ref') found.push(inner);
      else findRefs(inner, found);
    }
  }
  return found;
}

describe('API documentation', function suite() {
  const spec = buildOpenApiSpec();

  it('documents every API route, and only routes that exist', function test() {
    const actual = listRoutes(createApiRouter(), '/api');
    const documented = listSpecRoutes(spec);
    assert.deepEqual(documented, actual);
    assert.ok(actual.length >= 14);
  });

  it('has no broken $ref links', function test() {
    for (const target of findRefs(spec)) {
      const [, section, name] = target.match(/^#\/components\/(\w+)\/(\w+)$/) || [];
      assert.ok(section && spec.components[section] && spec.components[section][name], `broken ${target}`);
    }
  });

  it('declares every path parameter and secures the routes that need a token', function test() {
    for (const [path, item] of Object.entries(spec.paths)) {
      const names = [...path.matchAll(/\{(\w+)\}/g)].map(function name(match) { return match[1]; });
      for (const [method, operation] of Object.entries(item)) {
        const declared = (operation.parameters || []).filter(function inPath(p) { return p.in === 'path'; }).map(function name(p) { return p.name; });
        assert.deepEqual(declared.sort(), names.sort(), `${method} ${path}`);
        assert.ok(operation.summary, `${method} ${path} needs a summary`);
        assert.ok(operation.responses && Object.keys(operation.responses).length > 0, `${method} ${path} needs responses`);
      }
    }
    const protectedRoutes = ['/api/applications/me', '/api/applicants/me', '/api/jobs/recommended'];
    for (const path of protectedRoutes) assert.deepEqual(spec.paths[path].get.security, [{ bearerAuth: [] }], path);
  });

  describe('served', function served() {
    let server;
    let client;
    before(async function start() {
      server = await startTestServer();
      client = createClient(server.baseUrl);
    });
    after(async function stop() { await server.close(); });

    it('serves the spec as JSON and Swagger UI with scripts limited to this origin', async function test() {
      const json = await client.get('/api-docs.json');
      assert.equal(json.status, 200);
      assert.equal(json.body.openapi, '3.0.3');
      const page = await client.get('/api-docs/');
      assert.equal(page.status, 200);
      assert.match(page.body, /swagger-ui/);
      const csp = page.headers.get('content-security-policy');
      assert.match(csp, /script-src 'self'(;|$)/);
      assert.match(csp, /style-src 'self' 'unsafe-inline'/);
      const init = await client.get('/api-docs/swagger-ui-init.js');
      assert.equal(init.status, 200);
      // Elsewhere the strict policy is unchanged.
      assert.match((await client.get('/login')).headers.get('content-security-policy'), /style-src 'self';/);
    });
  });
});
