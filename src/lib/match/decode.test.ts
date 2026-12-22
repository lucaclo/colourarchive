import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { toWorkingImage } from './decode.ts';
import { fixtureDng, THUMB } from '../raw-fixture.ts';

const sips = await promisify(execFile)('sips', ['--version']).then(() => true, () => false);

test('toWorkingImage: a RAW named .jpeg is decoded at full size, not read as its thumbnail', { skip: !sips && 'sips not found' }, async () => {
  // A GR IV DNG came named "….jpeg"; by its name alone it was analysed at 160 × 120.
  const work = await toWorkingImage(fixtureDng(600, 400), '1797971102000_R0002464.jpeg');
  try {
    assert.deepEqual([work.width, work.height, work.baseline], [600, 400, 'macos'], `not ${THUMB.width} × ${THUMB.height}`);
  } finally {
    await work.cleanup();
  }
});
