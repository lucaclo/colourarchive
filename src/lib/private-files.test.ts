// The repository is public, and the archive's photographs, clips and the
// shots made while designing (which show them) stay out of it. 76 such shots
// sat on main for months under .design/ before #233. This fails `npm test`,
// and so CI's verify, the moment git tracks a picture or a video anywhere but
// the app's own icons and data.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const MEDIA = /\.(png|jpe?g|webp|avif|gif|heic|heif|tiff?|dng|arw|cr2|cr3|nef|raf|orf|rw2|mov|mp4|m4v|webm)$/i;
/** Where the app's own pictures live: icons, favicons, its data images. */
const ALLOWED = ['public/', 'desktop/resources/'];
/** Inside those, the archive's derived photos (git-ignored but for .gitkeep). */
const NEVER = ['public/img/'];
/** Folders design skills and scripts save shots in: nothing of theirs is tracked. */
const SHOTS = ['.design/', 'design-shots/'];

function tracked(): string[] | null {
  try {
    return execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

/** The tracked files that should not be: media outside the app's own folders, and anything in a shots folder. */
export function strayFiles(files: readonly string[]): string[] {
  return files.filter((f) => {
    if (SHOTS.some((d) => f.startsWith(d))) return true;
    if (f.endsWith('/.gitkeep')) return false;
    if (NEVER.some((d) => f.startsWith(d))) return true;
    return MEDIA.test(f) && !ALLOWED.some((d) => f.startsWith(d));
  });
}

test('the guard knows a stray from the app’s own pictures', () => {
  assert.deepEqual(strayFiles([
    'public/icon-192.png', 'desktop/resources/icon.png', 'public/data/light-pollution.png', 'public/img/.gitkeep',
    'src/lib/colour.ts', 'public/img/0d70aef098c91c24-640.avif', 'tests/fixtures/photo.JPG', 'notes/clip.mov',
    '.design/review/after.png', 'design-shots/readme.md',
  ]), ['public/img/0d70aef098c91c24-640.avif', 'tests/fixtures/photo.JPG', 'notes/clip.mov', '.design/review/after.png', 'design-shots/readme.md']);
});

test('git tracks no photographs, clips or design shots', (t) => {
  const files = tracked();
  if (!files) return t.skip('not a git checkout');
  assert.deepEqual(strayFiles(files), [], 'tracked, and the repo is public: `git rm --cached` them and ignore their folder');
});
