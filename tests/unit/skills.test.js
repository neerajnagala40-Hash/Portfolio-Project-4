import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseSkills, normaliseSkill } from '../../src/lib/skills.js';

describe('normaliseSkills', function suite() {
  it('lower-cases, trims and collapses spaces', function test() {
    assert.equal(normaliseSkill('  Node.JS  '), 'node.js');
    assert.equal(normaliseSkill('React   Native'), 'react native');
  });

  it('removes duplicates and blanks, keeping first-seen order', function test() {
    assert.deepEqual(normaliseSkills(['Node.js', 'mongodb', 'NODE.JS', ' ', 'Express']), ['node.js', 'mongodb', 'express']);
  });

  it('accepts a comma-separated string from a form', function test() {
    assert.deepEqual(normaliseSkills('HTML, css,  JavaScript,'), ['html', 'css', 'javascript']);
  });

  it('turns empty input into an empty list', function test() {
    assert.deepEqual(normaliseSkills(undefined), []);
    assert.deepEqual(normaliseSkills(''), []);
    assert.deepEqual(normaliseSkills([]), []);
  });
});
