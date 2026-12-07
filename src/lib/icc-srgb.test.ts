import { test } from 'node:test';
import assert from 'node:assert/strict';
import { srgbIccV2 } from './icc-srgb';

// #170: PDF/X-3:2002 is PDF 1.3, which reads version 2 profiles only.
test('the sRGB profile is a version 2 RGB display profile with its tags', () => {
  const b = srgbIccV2();
  assert.equal(b.readUInt32BE(0), b.length, 'the size field is the size');
  assert.equal(b[8], 2, 'version 2');
  assert.equal(b.toString('latin1', 12, 24), 'mntrRGB XYZ ');
  assert.equal(b.toString('latin1', 36, 40), 'acsp');
  const n = b.readUInt32BE(128);
  const tags = Array.from({ length: n }, (_, i) => b.toString('latin1', 132 + i * 12, 136 + i * 12));
  assert.deepEqual(tags.sort(), ['bTRC', 'bXYZ', 'cprt', 'desc', 'gTRC', 'gXYZ', 'rTRC', 'rXYZ', 'wtpt']);
  for (let i = 0; i < n; i++) {
    const off = b.readUInt32BE(136 + i * 12), size = b.readUInt32BE(140 + i * 12);
    assert.ok(off % 4 === 0 && off + size <= b.length, 'each tag is aligned and inside the file');
  }
  assert.equal(srgbIccV2(), b, 'built once');
});
