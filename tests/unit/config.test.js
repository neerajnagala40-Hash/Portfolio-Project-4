import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildConfig, ConfigError } from '../../src/config/build-config.js';

const strongSecret = 'x'.repeat(40);
const productionEnv = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net/hirehub',
  SESSION_SECRET: strongSecret,
  JWT_SECRET: strongSecret,
  SMTP_HOST: 'smtp.example.com',
  SMTP_USER: 'user',
  SMTP_PASS: 'pass',
  MAIL_FROM: 'HireHub <jobs@example.com>'
};

describe('buildConfig', function suite() {
  it('gives development working defaults with no .env', function test() {
    // Arrange + Act
    const config = buildConfig({});
    // Assert
    assert.equal(config.env, 'development');
    assert.equal(config.mongoUri, 'mongodb://127.0.0.1:27017/hirehub-dev');
    assert.equal(config.port, 3000);
    assert.ok(config.sessionSecret.length >= 32);
  });

  it('accepts a complete production environment', function test() {
    const config = buildConfig(productionEnv);
    assert.equal(config.isProduction, true);
    assert.equal(config.bcryptRounds, 12);
    assert.ok(Object.isFrozen(config));
  });

  it('refuses production without secrets and lists every problem', function test() {
    assert.throws(function build() { buildConfig({ NODE_ENV: 'production' }); }, function check(error) {
      assert.ok(error instanceof ConfigError);
      assert.ok(error.problems.some(function has(p) { return p.includes('MONGODB_URI'); }));
      assert.ok(error.problems.some(function has(p) { return p.includes('SESSION_SECRET'); }));
      assert.ok(error.problems.some(function has(p) { return p.includes('JWT_SECRET'); }));
      assert.ok(error.problems.some(function has(p) { return p.includes('SMTP_HOST'); }));
      return true;
    });
  });

  it('refuses short secrets', function test() {
    assert.throws(function build() { buildConfig({ ...productionEnv, JWT_SECRET: 'short' }); }, /JWT_SECRET must be at least 32/);
  });

  it('never lets tests use MONGODB_URI (the developer database)', function test() {
    const config = buildConfig({ NODE_ENV: 'test', MONGODB_URI: 'mongodb://127.0.0.1:27017/hirehub-dev' });
    assert.equal(config.mongoUri, 'mongodb://127.0.0.1:27017/hirehub-test');
  });

  it('refuses a remote or non-test database for tests', function test() {
    assert.throws(function build() { buildConfig({ NODE_ENV: 'test', TEST_MONGODB_URI: 'mongodb+srv://u:p@atlas.example.net/hirehub-test' }); }, /TEST_MONGODB_URI/);
    assert.throws(function build() { buildConfig({ NODE_ENV: 'test', TEST_MONGODB_URI: 'mongodb://127.0.0.1:27017/hirehub-dev' }); }, /TEST_MONGODB_URI/);
  });

  it('refuses an unknown NODE_ENV and a bad PORT', function test() {
    assert.throws(function build() { buildConfig({ NODE_ENV: 'staging' }); }, /NODE_ENV/);
    assert.throws(function build() { buildConfig({ PORT: 'eighty' }); }, /PORT/);
  });

  it("uses Render's external URL when APP_URL is not set", function test() {
    assert.equal(buildConfig({ ...productionEnv, RENDER_EXTERNAL_URL: 'https://hirehub.onrender.com' }).appUrl, 'https://hirehub.onrender.com');
    assert.equal(buildConfig({ ...productionEnv, APP_URL: 'https://jobs.example.com', RENDER_EXTERNAL_URL: 'https://x.onrender.com' }).appUrl, 'https://jobs.example.com');
  });

  it('trusts 3 proxy hops in production (Render) and none locally, unless overridden', function test() {
    assert.equal(buildConfig(productionEnv).trustProxyHops, 3);
    assert.equal(buildConfig({}).trustProxyHops, 0);
    assert.equal(buildConfig({ ...productionEnv, TRUST_PROXY_HOPS: '1' }).trustProxyHops, 1);
    assert.throws(function build() { buildConfig({ TRUST_PROXY_HOPS: 'many' }); }, /TRUST_PROXY_HOPS/);
  });

  it('splits CORS_ORIGINS into a clean list', function test() {
    const config = buildConfig({ CORS_ORIGINS: 'http://localhost:5173, https://example.com ,' });
    assert.deepEqual([...config.corsOrigins], ['http://localhost:5173', 'https://example.com']);
  });
});
