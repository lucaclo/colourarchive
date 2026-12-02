import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditPhotos, auditClean } from '../derivatives.ts';
import type { Photo } from '../types.ts';

// The derivative audit knows a moving photo's loops: owned while declared,
// missing when declared and gone (so a publish build refuses), orphans otherwise.

const ID = '0123456789abcdef';
const moving = {
  id: ID, filename: `clip.${ID}.jpg`, width: 1920,
  derivatives: [640, 1280].map((w) => ({ width: w, avif: `/img/${ID}-${w}.avif` })),
  motion: {
    loops: [{ width: 960, mp4: `/img/${ID}-loop-960.mp4` }, { width: 1920, mp4: `/img/${ID}-loop-1920.mp4` }],
    duration: 2.4,
  },
} as unknown as Photo;
const stills = [`${ID}-640.avif`, `${ID}-1280.avif`];
const loops = [`${ID}-loop-960.mp4`, `${ID}-loop-1920.mp4`];

test('a moving photo with its loops on disk is clean', () => {
  const audit = auditPhotos([moving], [...stills, ...loops]);
  assert.deepEqual(audit.orphans, []);
  assert.deepEqual(audit.missing, []);
  assert.ok(auditClean({ ...audit, undeclared: [] }));
});

test('a loop that’s gone counts as a missing derivative', () => {
  const audit = auditPhotos([moving], [...stills, loops[0]]);
  assert.deepEqual(audit.missing, [{ id: ID, filename: moving.filename, file: loops[1], format: 'mp4', width: 1920 }]);
});

test('a loop no entry declares is an orphan', () => {
  const plain = { ...moving, motion: undefined } as Photo;
  const audit = auditPhotos([plain], [...stills, ...loops]);
  assert.deepEqual(audit.orphans, loops.slice().sort());
  assert.deepEqual(audit.missing, []);
});
