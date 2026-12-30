import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apertureText, dimensionsText, evText, exifText, focalText, isoText, shutterText } from './exif-text';

const N = ' ';

test('the aperture is ƒ, from any of the ways it is stored', () => {
  for (const v of ['f/2.8', 'F2.8', 'f2.8', 2.8, 'ƒ/2.8']) assert.equal(apertureText(v), 'ƒ/2.8', String(v));
  assert.equal(apertureText('f/8'), 'ƒ/8');
});
test('a narrow no-break space stands before seconds and millimetres', () => {
  assert.equal(shutterText('1/250s'), `1/250${N}s`);
  assert.equal(shutterText('1/250'), `1/250${N}s`);
  assert.equal(shutterText('2s'), `2${N}s`);
  assert.equal(shutterText('10 s'), `10${N}s`);
  assert.equal(shutterText(1 / 500), `1/500${N}s`);
  assert.equal(focalText('35mm'), `35${N}mm`);
  assert.equal(focalText(40, true), `40${N}mm eq.`);
});
test('dimensions take ×, a negative EV a real minus', () => {
  assert.equal(dimensionsText(6000, 4000), `6000${N}×${N}4000`);
  assert.equal(evText(-0.3), `−0.3${N}EV`);
  assert.equal(evText(0.7), `+0.7${N}EV`);
  assert.equal(evText(0), `0${N}EV`);
});
test('ISO is named once', () => {
  assert.equal(isoText(100), 'ISO 100');
  assert.equal(isoText('ISO 400'), 'ISO 400');
});
test('values it does not know are left as they were', () => {
  assert.equal(exifText('shutter', 'bulb'), 'bulb');
  assert.equal(exifText('camera', 'SONY ILCE-7CM2'), 'SONY ILCE-7CM2');
  assert.equal(exifText('aperture', ''), '');
});
