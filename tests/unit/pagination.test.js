import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parsePagination, pageMeta, MAX_LIMIT } from '../../src/lib/pagination.js';

describe('pagination', function suite() {
  it('defaults to page 1 with 10 per page', function test() {
    assert.deepEqual(parsePagination({}), { page: 1, limit: 10, skip: 0 });
  });

  it('computes skip from page and limit', function test() {
    assert.deepEqual(parsePagination({ page: '3', limit: '20' }), { page: 3, limit: 20, skip: 40 });
  });

  it('clamps the limit and ignores nonsense', function test() {
    assert.equal(parsePagination({ limit: '500' }).limit, MAX_LIMIT);
    assert.deepEqual(parsePagination({ page: '-2', limit: 'abc' }), { page: 1, limit: 10, skip: 0 });
    assert.deepEqual(parsePagination({ page: '1.5', limit: '0' }), { page: 1, limit: 10, skip: 0 });
    assert.equal(parsePagination({ page: '99999999' }).page, 1000);
  });

  it('builds page metadata', function test() {
    assert.deepEqual(pageMeta(25, 2, 10), { page: 2, limit: 10, total: 25, totalPages: 3, hasNextPage: true, hasPrevPage: true });
    assert.deepEqual(pageMeta(0, 1, 10), { page: 1, limit: 10, total: 0, totalPages: 1, hasNextPage: false, hasPrevPage: false });
  });
});
