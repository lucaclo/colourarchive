import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// A private data root, so nothing lands in the repo's photos/. paths.ts reads
// COLOUR_ARCHIVE_DATA when it loads, so this comes before the imports.
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-store-'));
process.env.COLOUR_ARCHIVE_DATA = root;
const {
  MOTION_DIR, STAGING_DIR, stagingDir, keptDir, clipExt, sweepStaging, streamToFile, TooLarge,
  renderLoops, keepFiles, dropStaging, oneAtATime, renderQueue,
} = await import('./store.ts');
const { createHash } = await import('node:crypto');
const { PHOTOS_DIR, IMG_DIR } = await import('../paths.ts');
const { normaliseRecipe } = await import('./recipe.ts');
type LoopJob = import('./render.ts').LoopJob;
type StagedClip = import('./store.ts').StagedClip;

after(() => fs.rm(root, { recursive: true, force: true }));

test('the clips live in Photos/.motion, staging inside it', () => {
  assert.equal(MOTION_DIR, path.join(PHOTOS_DIR, '.motion'));
  assert.equal(STAGING_DIR, path.join(MOTION_DIR, '.staging'));
});

test('only a token or an id makes a path', () => {
  assert.equal(stagingDir('0123456789abcdef'), path.join(STAGING_DIR, '0123456789abcdef'));
  assert.equal(keptDir('0123456789abcdef'), path.join(MOTION_DIR, '0123456789abcdef'));
  for (const bad of ['../../etc', '.staging', '0123456789ABCDEF', '', null, 7]) {
    assert.equal(stagingDir(bad), null, String(bad));
    assert.equal(keptDir(bad), null, String(bad));
  }
});

test('a clip keeps a plain extension, or none that could mean anything', () => {
  assert.equal(clipExt('IMG_0001.MOV'), '.mov');
  assert.equal(clipExt('C0001.MP4'), '.mp4');
  assert.equal(clipExt('loop.gif'), '.gif');
  assert.equal(clipExt('clip'), '.bin');
  assert.equal(clipExt('odd.mp4;rm'), '.bin');
});

test('a clip streams to disk as its token, the first 16 hex of its sha256; past the limit it stops', async () => {
  const bytes = Buffer.alloc(300_000, 7);
  const body = () => new Blob([bytes]).stream();
  const file = path.join(root, 'streamed');
  assert.equal(await streamToFile(body(), file), createHash('sha256').update(bytes).digest('hex').slice(0, 16));
  assert.deepEqual(await fs.readFile(file), bytes);
  await assert.rejects(streamToFile(body(), path.join(root, 'cut'), 100_000), TooLarge);
});

test('staging older than a day is swept; newer staging and other files stay', async () => {
  const old = path.join(STAGING_DIR, 'aaaaaaaaaaaaaaaa');
  const fresh = path.join(STAGING_DIR, 'bbbbbbbbbbbbbbbb');
  const cut = path.join(STAGING_DIR, '.incoming-1234');
  const other = path.join(STAGING_DIR, 'notes.txt');
  await fs.mkdir(old, { recursive: true });
  await fs.mkdir(fresh, { recursive: true });
  await fs.writeFile(path.join(old, 'clip.mov'), 'x');
  await fs.writeFile(cut, 'x');
  await fs.writeFile(other, 'x');
  const dayAndABit = new Date(Date.now() - 25 * 60 * 60 * 1000);
  for (const f of [old, cut, other]) await fs.utimes(f, dayAndABit, dayAndABit);
  assert.equal(await sweepStaging(), 2);
  assert.deepEqual((await fs.readdir(STAGING_DIR)).sort(), ['bbbbbbbbbbbbbbbb', 'notes.txt']);
});

// --- Re-making a photo: new loops replace old ones only when all are made ---

const ID = 'feedfacefeedface';
const plan = normaliseRecipe({ start: 0, end: 3, still: 1 }, 6)!;
const probe = { duration: 6, width: 1920, height: 1080, fps: 30, hdr: null, capturedAt: null, offset: null, make: null, model: null, location: null };
const job = { id: ID, clip: 'clip.mov', plan, maskPng: 'mask.png', stillWidth: 1920, probe };
/** Writes "new <width>"; throws at `failAt`. */
const fakeRender = (failAt?: number) => async (j: LoopJob) => {
  if (j.width === failAt) throw new Error(`forced failure at ${failAt}`);
  await fs.writeFile(j.out, `new ${j.width}`);
  return { width: j.width, height: Math.round((j.width * 9) / 16), duration: 2.4 };
};
const loopFile = (w: number) => path.join(IMG_DIR, `${ID}-loop-${w}.mp4`);
const imgFiles = async () => (await fs.readdir(IMG_DIR)).filter((f) => f.includes(ID)).sort();

test('a re-make that fails on its second width leaves the old loops as they were', async () => {
  await fs.mkdir(IMG_DIR, { recursive: true });
  await fs.writeFile(loopFile(960), 'old 960');
  await fs.writeFile(loopFile(1920), 'old 1920');
  await assert.rejects(renderLoops(job, fakeRender(1920)), /forced failure at 1920/);
  assert.equal(await fs.readFile(loopFile(960), 'utf8'), 'old 960');
  assert.equal(await fs.readFile(loopFile(1920), 'utf8'), 'old 1920');
  assert.deepEqual(await imgFiles(), [`${ID}-loop-1920.mp4`, `${ID}-loop-960.mp4`], 'no temporary file left');
});

test('a re-make that succeeds replaces both loops, only when committed', async () => {
  const pending = await renderLoops(job, fakeRender());
  assert.deepEqual(pending.motion, {
    loops: [{ width: 960, mp4: `/img/${ID}-loop-960.mp4` }, { width: 1920, mp4: `/img/${ID}-loop-1920.mp4` }],
    duration: 2.4,
    fps: 30, // not a video, so kept at the clip's rate
  });
  assert.equal(await fs.readFile(loopFile(960), 'utf8'), 'old 960', 'nothing in place before the commit');
  await pending.commit();
  assert.equal(await fs.readFile(loopFile(960), 'utf8'), 'new 960');
  assert.equal(await fs.readFile(loopFile(1920), 'utf8'), 'new 1920');
  assert.deepEqual(await imgFiles(), [`${ID}-loop-1920.mp4`, `${ID}-loop-960.mp4`]);
});

test('discarding a render deletes its temporary files and nothing else', async () => {
  const pending = await renderLoops(job, fakeRender());
  await pending.discard();
  assert.equal(await fs.readFile(loopFile(960), 'utf8'), 'new 960');
  assert.deepEqual(await imgFiles(), [`${ID}-loop-1920.mp4`, `${ID}-loop-960.mp4`]);
});

// --- Keeping the clip before ingest ---------------------------------------

const TOKEN = 'abcdefabcdefabcd';
const staged: StagedClip = { name: 'IMG_1.MOV', clip: 'clip.mov', probe, duration: 6, trimmed: false, createdAt: '2026-12-01T00:00:00.000Z' };
const keptFiles = async () => (await fs.readdir(keptDir(ID)!)).sort();

test('keeping clones the clip, mask and recipe into .motion/<id> and leaves staging whole', async () => {
  const dir = stagingDir(TOKEN)!;
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'clip.mov'), 'the clip');
  await fs.writeFile(path.join(dir, 'mask.png'), 'mask one');
  const kept = await keepFiles(TOKEN, ID, plan, staged);
  await kept.done();
  assert.deepEqual(await keptFiles(), ['clip.mov', 'mask.png', 'recipe.json']);
  assert.equal(await fs.readFile(path.join(keptDir(ID)!, 'clip.mov'), 'utf8'), 'the clip');
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(keptDir(ID)!, 'recipe.json'), 'utf8')).recipe, { start: 0, end: 3, still: 1 });
  assert.equal(await fs.readFile(path.join(dir, 'clip.mov'), 'utf8'), 'the clip', 'staging keeps its clip');
});

test('a slow recipe is kept slow, and reads back as the same plan (a restore makes it slow again)', async () => {
  const slowPlan = normaliseRecipe({ start: 0, end: 2, still: 1, slow: true }, 6)!;
  const kept = await keepFiles(TOKEN, ID, slowPlan, staged);
  await kept.done();
  const saved = JSON.parse(await fs.readFile(path.join(keptDir(ID)!, 'recipe.json'), 'utf8'));
  assert.deepEqual(saved.recipe, { start: 0, end: 2, still: 1, slow: true });
  assert.deepEqual(normaliseRecipe(saved.recipe, saved.duration), slowPlan);
  // Back as it was for the tests after.
  await (await keepFiles(TOKEN, ID, plan, staged)).done();
});

test('slow loops: asked slow, their pass twice as long; refused when they can’t be slowed', async () => {
  const slowJob = { ...job, plan: normaliseRecipe({ start: 0, end: 3, still: 1, slow: true }, 6)! };
  const asked: boolean[] = [];
  const pending = await renderLoops(slowJob, fakeRender(), async (_files, slow) => {
    asked.push(slow);
    return 60;
  });
  assert.deepEqual(asked, [true]);
  assert.equal(pending.motion.duration, 4.8, 'the slowed length');
  assert.equal(pending.motion.fps, 60);
  await pending.discard();
  const plain = await renderLoops(job, fakeRender(), async (_files, slow) => {
    asked.push(slow);
    return null;
  });
  assert.equal(plain.motion.duration, 2.4);
  await plain.discard();
  assert.deepEqual(asked, [true, false]);
  await assert.rejects(renderLoops(slowJob, fakeRender(), async () => null), /couldn’t slow/);
  assert.deepEqual(await imgFiles(), [`${ID}-loop-1920.mp4`, `${ID}-loop-960.mp4`], 'no temporary file left');
});

test('undo puts back the kept folder a re-make replaced; done lets the old one go', async () => {
  const dir = stagingDir(TOKEN)!;
  await fs.writeFile(path.join(dir, 'mask.png'), 'mask two');
  const kept = await keepFiles(TOKEN, ID, plan, staged);
  assert.equal(await fs.readFile(path.join(keptDir(ID)!, 'mask.png'), 'utf8'), 'mask two');
  await kept.undo();
  assert.equal(await fs.readFile(path.join(keptDir(ID)!, 'mask.png'), 'utf8'), 'mask one');
  const again = await keepFiles(TOKEN, ID, plan, staged);
  await again.done();
  assert.equal(await fs.readFile(path.join(keptDir(ID)!, 'mask.png'), 'utf8'), 'mask two');
  assert.deepEqual((await fs.readdir(STAGING_DIR)).filter((n) => n.startsWith('.tmp-')), [], 'nothing left over');
});

test('keeping fails when staging has no clip, and leaves the folder there before', async () => {
  await assert.rejects(keepFiles(TOKEN, ID, plan, { ...staged, clip: 'gone.mov' }));
  assert.equal(await fs.readFile(path.join(keptDir(ID)!, 'mask.png'), 'utf8'), 'mask two');
  assert.deepEqual((await fs.readdir(STAGING_DIR)).filter((n) => n.startsWith('.tmp-')), []);
});

// --- Turns -----------------------------------------------------------------

test('dropping a clip waits for a make of it to finish', async () => {
  const order: string[] = [];
  const making = oneAtATime(TOKEN, async () => {
    await new Promise((r) => setTimeout(r, 50));
    order.push('made');
  });
  const dropped = dropStaging(TOKEN).then((ok) => order.push(`dropped ${ok}`));
  await Promise.all([making, dropped]);
  assert.deepEqual(order, ['made', 'dropped true']);
  await assert.rejects(fs.access(stagingDir(TOKEN)!));
});

test('heavy renders run one at a time across the app', async () => {
  let running = 0;
  let most = 0;
  const work = () => renderQueue(async () => {
    most = Math.max(most, ++running);
    await new Promise((r) => setTimeout(r, 10));
    running--;
  });
  await Promise.all([work(), work(), work().then(() => { throw new Error('one fails'); }).catch(() => {}), work()]);
  assert.equal(most, 1);
});
