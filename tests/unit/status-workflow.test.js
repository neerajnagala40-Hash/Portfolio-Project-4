import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { canTransition, nextStatuses, isFinal, isValidStatus } from '../../src/lib/status-workflow.js';

describe('application status workflow', function suite() {
  it('allows the forward path applied → shortlisted → hired', function test() {
    assert.equal(canTransition('applied', 'shortlisted'), true);
    assert.equal(canTransition('shortlisted', 'hired'), true);
  });

  it('allows rejection from applied or shortlisted', function test() {
    assert.equal(canTransition('applied', 'rejected'), true);
    assert.equal(canTransition('shortlisted', 'rejected'), true);
  });

  it('refuses skipping steps, going backwards and leaving a final status', function test() {
    assert.equal(canTransition('applied', 'hired'), false);
    assert.equal(canTransition('shortlisted', 'applied'), false);
    assert.equal(canTransition('hired', 'applied'), false);
    assert.equal(canTransition('rejected', 'shortlisted'), false);
    assert.equal(canTransition('applied', 'applied'), false);
  });

  it('refuses unknown statuses', function test() {
    assert.equal(canTransition('applied', 'ghosted'), false);
    assert.equal(canTransition('__proto__', 'hired'), false);
    assert.equal(isValidStatus('ghosted'), false);
    assert.deepEqual(nextStatuses('ghosted'), []);
  });

  it('marks hired and rejected as final', function test() {
    assert.equal(isFinal('hired'), true);
    assert.equal(isFinal('rejected'), true);
    assert.equal(isFinal('applied'), false);
  });

  it('returns a copy, so callers cannot change the rules', function test() {
    nextStatuses('applied').push('hired');
    assert.deepEqual(nextStatuses('applied'), ['shortlisted', 'rejected']);
  });
});
