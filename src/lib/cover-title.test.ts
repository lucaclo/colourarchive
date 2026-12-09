import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideTitle, fieldsOf, styleFor, titleOf } from './cover-title.ts';

test('auto: in front when the subject moves, the reveal when it stands still, plain until measured', () => {
  assert.equal(decideTitle({ subject: true, still: false }, 'auto'), 'front');
  assert.equal(decideTitle({ subject: true, still: true }, 'auto'), 'reveal');
  assert.equal(decideTitle({ subject: true }, 'auto'), 'plain', 'no flicker while the Mac measures');
  assert.equal(decideTitle({ subject: false }, 'auto'), 'plain');
  assert.equal(decideTitle(null, 'auto'), 'plain', 'no cover video yet');
});

test('the override wins: front needs a subject, reveal needs nothing', () => {
  assert.equal(decideTitle({ subject: true, still: true }, 'front'), 'front');
  assert.equal(decideTitle({ subject: false }, 'front'), 'plain');
  assert.equal(decideTitle({ subject: true, still: false }, 'reveal'), 'reveal');
  assert.equal(decideTitle(null, 'reveal'), 'reveal');
});

test('slide without a subject to slide from rises', () => {
  assert.equal(styleFor('slide', null), 'rise');
  assert.equal(styleFor('slide', '/img/a-cover-solid.png'), 'slide');
  assert.equal(styleFor('focus', null), 'focus');
});

test('stored only where it differs from auto and slide; anything else reads as the default', () => {
  assert.deepEqual(fieldsOf({ mode: 'auto', reveal: 'slide' }), {});
  assert.deepEqual(fieldsOf({ mode: 'front', reveal: 'rise' }), { coverMode: 'front', coverReveal: 'rise' });
  assert.deepEqual(titleOf({ coverMode: 'sideways', coverReveal: 3 }), { mode: 'auto', reveal: 'slide' });
});
