import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readHomeCover, readHomeCoverChoice, writeHomeCover, writeHomeScroll, writeHomeTitle } from './home-cover.ts';

const AUTO = { mode: 'auto', reveal: 'slide' } as const;

test('no cover until one is picked, and none again after None', async () => {
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'cover-')), 'cover.json');
  assert.equal(await readHomeCover(file), null);
  await writeHomeCover('a1', file);
  assert.equal(await readHomeCover(file), 'a1');
  await writeHomeCover(null, file);
  assert.equal(await readHomeCover(file), null);
  assert.deepEqual(await fs.readdir(path.dirname(file)), ['cover.json'], 'no temp file left behind');
});

test('Plays as you scroll is kept with the cover, and stays when the photo changes', async () => {
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'cover-')), 'cover.json');
  assert.deepEqual(await readHomeCoverChoice(file), { id: null, scroll: false, title: AUTO }, 'off until turned on');
  await writeHomeCover('a1', file);
  await writeHomeScroll(true, file);
  assert.deepEqual(await readHomeCoverChoice(file), { id: 'a1', scroll: true, title: AUTO });
  await writeHomeCover('b2', file);
  assert.deepEqual(await readHomeCoverChoice(file), { id: 'b2', scroll: true, title: AUTO }, 'another photo, still on');
  assert.equal(await readHomeCover(file), 'b2');
  await writeHomeScroll(false, file);
  assert.equal(await fs.readFile(file, 'utf8'), '{"id":"b2"}', 'off writes the file as it was before');
  await fs.writeFile(file, '{"id":"c3","scroll":"yes"}');
  assert.deepEqual(await readHomeCoverChoice(file), { id: 'c3', scroll: false, title: AUTO }, 'only true is on');
});

test('A moving cover\'s title choice is kept with the cover; auto and slide write nothing', async () => {
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'cover-')), 'cover.json');
  await writeHomeCover('a1', file);
  assert.deepEqual(await writeHomeTitle({ mode: 'reveal' }, file), { mode: 'reveal', reveal: 'slide' });
  assert.deepEqual(await writeHomeTitle({ reveal: 'focus' }, file), { mode: 'reveal', reveal: 'focus' }, 'the other stays');
  await writeHomeCover('b2', file);
  assert.deepEqual((await readHomeCoverChoice(file)).title, { mode: 'reveal', reveal: 'focus' }, 'another photo, same choice');
  await writeHomeTitle({ mode: 'auto', reveal: 'slide' }, file);
  assert.equal(await fs.readFile(file, 'utf8'), '{"id":"b2"}');
  await fs.writeFile(file, '{"id":"c3","coverMode":"sideways","coverReveal":"rise"}');
  assert.deepEqual((await readHomeCoverChoice(file)).title, { mode: 'auto', reveal: 'rise' }, 'an unknown mode reads as auto');
});
