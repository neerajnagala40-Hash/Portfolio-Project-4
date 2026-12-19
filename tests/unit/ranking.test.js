import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { matchSkills, rankApplications, topMatchingJobs } from '../../src/lib/ranking.js';
import MinHeap from '../../src/lib/min-heap.js';

describe('matchSkills', function suite() {
  it('scores the share of required skills the applicant has', function test() {
    assert.deepEqual(matchSkills(['node.js', 'mongodb', 'express', 'git'], ['git', 'node.js', 'react']), { score: 0.5, matched: ['node.js', 'git'], missing: ['mongodb', 'express'] });
  });

  it('scores 0 when nothing is required or nothing matches', function test() {
    assert.equal(matchSkills([], ['node.js']).score, 0);
    assert.equal(matchSkills(['python'], []).score, 0);
  });
});

describe('rankApplications', function suite() {
  it('sorts by match score, then by who applied first', function test() {
    const ranked = rankApplications(['node.js', 'mongodb'], [
      { id: 'late-full', applicant: { skills: ['node.js', 'mongodb'] }, createdAt: '2026-01-03' },
      { id: 'none', applicant: { skills: ['python'] }, createdAt: '2026-01-01' },
      { id: 'early-full', applicant: { skills: ['mongodb', 'node.js', 'css'] }, createdAt: '2026-01-02' },
      { id: 'half', applicant: { skills: ['node.js'] }, createdAt: '2026-01-01' }
    ]);
    assert.deepEqual(ranked.map(function id(item) { return item.id; }), ['early-full', 'late-full', 'half', 'none']);
    assert.equal(ranked[2].match.score, 0.5);
  });

  it('copes with a deleted applicant', function test() {
    const [only] = rankApplications(['node.js'], [{ applicant: null, createdAt: '2026-01-01' }]);
    assert.equal(only.match.score, 0);
  });
});

describe('MinHeap', function suite() {
  it('pops items smallest first', function test() {
    const heap = new MinHeap(function compare(a, b) { return a - b; });
    for (const n of [5, 3, 9, 1, 7, 1, 8]) heap.push(n);
    const out = [];
    while (heap.size > 0) out.push(heap.pop());
    assert.deepEqual(out, [1, 1, 3, 5, 7, 8, 9]);
    assert.equal(heap.pop(), undefined);
  });

  it('replaceTop swaps the minimum and keeps heap order', function test() {
    const heap = new MinHeap(function compare(a, b) { return a - b; });
    [4, 6, 8].forEach(function add(n) { heap.push(n); });
    assert.equal(heap.replaceTop(7), 4);
    assert.equal(heap.peek(), 6);
  });
});

describe('topMatchingJobs', function suite() {
  function job(id, skills, day) {
    return { id, skills, createdAt: `2026-01-${String(day).padStart(2, '0')}` };
  }
  const jobs = [
    job('a', ['node.js', 'mongodb'], 1),
    job('b', ['python', 'sql'], 2),
    job('c', ['node.js', 'react', 'css', 'html'], 3),
    job('d', ['node.js'], 4),
    job('e', ['node.js', 'mongodb'], 5)
  ];

  it('returns the k best matches, best first, newer first on ties', async function test() {
    const best = await topMatchingJobs(jobs, ['node.js', 'mongodb'], 3);
    assert.deepEqual(best.map(function id(item) { return item.job.id; }), ['e', 'd', 'a']);
  });

  it('agrees with "score everything and sort" (brute force) on random data', async function test() {
    const skills = ['a', 'b', 'c', 'd', 'e', 'f'];
    const random = Array.from({ length: 300 }, function make(_, i) {
      return job('j' + i, skills.filter(function pick() { return Math.random() < 0.4; }), (i % 28) + 1);
    });
    const mine = ['a', 'c', 'f'];
    const heap = await topMatchingJobs(random, mine, 10);
    const brute = random
      .map(function score(j) { return { job: j, match: matchSkills(j.skills, mine) }; })
      .filter(function matched(x) { return x.match.score > 0; })
      .sort(function order(x, y) { return y.match.score - x.match.score || new Date(y.job.createdAt) - new Date(x.job.createdAt); })
      .slice(0, 10);
    assert.deepEqual(heap.map(function s(x) { return [x.match.score, x.job.createdAt]; }), brute.map(function s(x) { return [x.match.score, x.job.createdAt]; }));
  });

  it('returns nothing for an applicant without skills, or k = 0', async function test() {
    assert.deepEqual(await topMatchingJobs(jobs, [], 5), []);
    assert.deepEqual(await topMatchingJobs(jobs, ['node.js'], 0), []);
  });
});
