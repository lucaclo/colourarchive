import { test } from 'node:test';
import assert from 'node:assert/strict';
import { identityAdjustments } from './adjustments';
import { mutedFromParam, withMuted } from './mute';

const graded = () => {
  const a = identityAdjustments([0, 64, 128, 192, 255]);
  a.exposure = 0.4; a.curve[2].y = 150; a.contrast = 12;
  a.grading.shadows = { hue: 220, sat: 12, lum: 0 }; a.temp = 8;
  a.vibrance = 10; a.hsl.blue.sat = -20; a.clarity = 15; a.grainAmount = 20;
  a.masks = [{ kind: 'sky', label: 'Sky', exposure: -0.3 } as never, { kind: 'subject', label: 'Subject', exposure: 0.2 } as never];
  return a;
};

test('nothing off, the same grade', () => { const a = graded(); assert.equal(withMuted(a, []), a); });
test('tone off: no exposure, a straight curve; colour untouched', () => {
  const m = withMuted(graded(), ['tone']);
  assert.equal(m.exposure, 0);
  assert.ok(m.curve.every((p) => p.x === p.y));
  assert.equal(m.vibrance, 10);
  assert.equal(m.hsl.blue.sat, -20);
});
test('grading off takes the white balance with it, as the preset carries it there', () => {
  const m = withMuted(graded(), ['grading']);
  assert.deepEqual(m.grading.shadows, { hue: 0, sat: 0, lum: 0 });
  assert.equal(m.temp, 0);
  assert.equal(m.grading.blending, 50);
});
test('mixer, saturation and effects each go back to neutral', () => {
  const m = withMuted(graded(), ['mixer', 'saturation', 'effects']);
  assert.equal(m.hsl.blue.sat, 0);
  assert.equal(m.vibrance, 0);
  assert.equal(m.clarity, 0);
  assert.equal(m.grainAmount, 0);
  assert.equal(m.exposure, 0.4);
});
test('one mask off, the other kept', () => {
  const m = withMuted(graded(), ['mask:0']);
  assert.deepEqual(m.masks.map((x) => x.label), ['Subject']);
});
test('the original is never changed', () => {
  const a = graded();
  withMuted(a, ['tone', 'mixer']);
  assert.equal(a.exposure, 0.4);
  assert.equal(a.hsl.blue.sat, -20);
});
test('the query parameter keeps only real moves', () =>
  assert.deepEqual(mutedFromParam('tone, mask:1,../etc,mask:x,mixer'), ['tone', 'mask:1', 'mixer']));
