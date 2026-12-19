import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildJobSearch } from '../../src/lib/job-query.js';
import escapeRegex from '../../src/lib/escape-regex.js';

describe('buildJobSearch', function suite() {
  it('lists only open jobs, newest first, by default', function test() {
    const { filter, sort, projection } = buildJobSearch({});
    assert.deepEqual(filter, { status: 'open' });
    assert.deepEqual(sort, { createdAt: -1, _id: -1 });
    assert.deepEqual(projection, {});
  });

  it('uses the text index and sorts by relevance for a search', function test() {
    const { filter, sort, projection } = buildJobSearch({ search: '  node developer ' });
    assert.deepEqual(filter.$text, { $search: 'node developer' });
    assert.deepEqual(projection, { score: { $meta: 'textScore' } });
    assert.deepEqual(Object.keys(sort), ['score', 'createdAt', '_id']);
  });

  it('matches location case-insensitively with the text escaped', function test() {
    const { filter } = buildJobSearch({ location: 'Bengaluru (.*)' });
    assert.equal(filter.location.$options, 'i');
    assert.equal(filter.location.$regex, 'Bengaluru \\(\\.\\*\\)');
    assert.ok(new RegExp(filter.location.$regex, 'i').test('bengaluru (.*) office'));
    assert.equal(new RegExp(filter.location.$regex, 'i').test('Bengaluru North'), false);
  });

  it('requires every listed skill, normalised', function test() {
    const { filter } = buildJobSearch({ skills: 'Node.js, MONGODB, node.js' });
    assert.deepEqual(filter.skills, { $all: ['node.js', 'mongodb'] });
  });

  it('combines filters and ignores empty ones', function test() {
    const { filter } = buildJobSearch({ search: ' ', location: '', skills: '', type: 'contract' });
    assert.deepEqual(filter, { status: 'open', type: 'contract' });
  });

  it('caps the search length', function test() {
    const { filter } = buildJobSearch({ search: 'a'.repeat(500) });
    assert.equal(filter.$text.$search.length, 100);
  });
});

describe('escapeRegex', function suite() {
  it('escapes every special character', function test() {
    const nasty = '(a+)+$ [x] {1} | ^ \\ ? *.';
    assert.ok(new RegExp(escapeRegex(nasty)).test(nasty));
    assert.equal(new RegExp('^' + escapeRegex('a.c') + '$').test('abc'), false);
  });
});
