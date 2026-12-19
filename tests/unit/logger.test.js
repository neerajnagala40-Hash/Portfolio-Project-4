import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import winston from 'winston';
import logger from '../../src/config/logger.js';

describe('logger redaction', function suite() {
  it('replaces secrets anywhere in the metadata', async function test() {
    const lines = [];
    const capture = new winston.transports.Stream({
      level: 'info',
      stream: new Writable({ write: function keep(chunk, encoding, done) { lines.push(chunk.toString()); done(); } })
    });
    logger.add(capture);
    const previous = logger.level;
    logger.level = 'info';
    try {
      logger.info('Login attempt', { password: 'hunter2', nested: { token: 'abc.def.ghi', Authorization: 'Bearer x', ok: 'visible' }, list: [{ cookie: 'sid=1' }] });
    } finally {
      logger.level = previous;
      logger.remove(capture);
    }
    const output = lines.join('');
    assert.doesNotMatch(output, /hunter2|abc\.def\.ghi|Bearer x|sid=1/);
    assert.match(output, /\[redacted\]/);
    assert.match(output, /visible/);
  });
});
