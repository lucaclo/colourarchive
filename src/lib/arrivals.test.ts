import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

// A private data root and inbox: paths.ts fixes its folders when it loads, so
// this comes before the imports.
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'arrivals-'));
const inbox = path.join(root, 'inbox');
process.env.COLOUR_ARCHIVE_DATA = root;
process.env.COLOUR_ARCHIVE_INBOX = inbox;
const { newBatch, withBatch, pendingBatches, markSeen, readArrivals, keepArrivals } = await import('./arrivals');
const { POST: uploadPost } = await import('../pages/api/upload');
const { scanInbox } = await import('./inbox');
const { ARRIVALS_PATH } = await import('./paths');

after(() => fs.rm(root, { recursive: true, force: true }));

const picture = (r: number, g: number, b: number) =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: { r, g, b } } }).jpeg().toBuffer();

/** A multipart upload like the Shortcut's: no Origin, the photos under `photos`. */
async function upload(files: { name: string; buf: Buffer }[], extra: Record<string, string> = {}) {
  const fd = new FormData();
  for (const f of files) fd.append('photos', new File([new Uint8Array(f.buf)], f.name, { type: 'image/jpeg' }));
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  const res = await uploadPost({ request: new Request('http://localhost/api/upload', { method: 'POST', body: fd }) } as never);
  return (await res.json()) as { ok: boolean; results: { id: string; status: string }[] };
}

const present = (...ids: string[]) => new Set(ids);

test('newBatch: what one request or scan added, once each; nothing added is no batch', () => {
  const b = newBatch('share', ['a', 'b', 'a', ''], '2026-12-30T10:00:00.000Z');
  assert.deepEqual(b && { via: b.via, ids: b.ids }, { via: 'share', ids: ['a', 'b'] });
  assert.equal(newBatch('inbox', [], '2026-12-30T10:00:00.000Z'), null);
});

test('pendingBatches: only batches not yet kept, newest first, photos still in the archive', () => {
  let log = { batches: [] as NonNullable<ReturnType<typeof newBatch>>[] };
  const first = newBatch('inbox', ['a', 'b'], '2026-12-30T09:00:00.000Z')!;
  const second = newBatch('share', ['c'], '2026-12-30T10:00:00.000Z')!;
  log = withBatch(withBatch(log, first), second);
  assert.deepEqual(pendingBatches(log, present('a', 'b', 'c')).map((b) => b.ids), [['c'], ['a', 'b']]);
  // Kept: the strip was cleared of both.
  log = markSeen(log, [first.id, second.id], '2026-12-30T11:00:00.000Z').log;
  assert.deepEqual(pendingBatches(log, present('a', 'b', 'c')), []);
  // Only what came after the strip was cleared counts.
  const third = newBatch('share', ['d', 'e'], '2026-12-30T12:00:00.000Z')!;
  log = withBatch(log, third);
  assert.deepEqual(pendingBatches(log, present('a', 'b', 'c', 'd')).map((b) => b.ids), [['d']], 'e was removed since');
});

test('markSeen: only the batches named, so one that landed meanwhile stays', () => {
  const a = newBatch('share', ['a'], '2026-12-30T09:00:00.000Z')!;
  const b = newBatch('share', ['b'], '2026-12-30T09:05:00.000Z')!;
  const { log, marked } = markSeen({ batches: [a, b] }, [a.id, 'nope'], '2026-12-30T10:00:00.000Z');
  assert.equal(marked, 1);
  assert.deepEqual(pendingBatches(log, present('a', 'b')).map((x) => x.id), [b.id]);
});

test('withBatch: past the cap, kept batches go before unseen ones', () => {
  const at = (m: number) => `2026-12-30T10:${String(m).padStart(2, '0')}:00.000Z`;
  let log = { batches: [newBatch('share', ['x'], at(0))!] };
  log = markSeen(log, [log.batches[0].id], at(1)).log;
  for (let i = 1; i <= 3; i++) log = withBatch(log, newBatch('share', [`p${i}`], at(i))!, 3);
  assert.deepEqual(log.batches.map((b) => b.ids[0]), ['p1', 'p2', 'p3']);
});

test('one upload request is one batch; the page’s own uploads are not arrivals', async () => {
  const before = (await readArrivals()).batches.length;
  const r = await upload([{ name: 'DSC01001.jpg', buf: await picture(200, 40, 40) }, { name: 'DSC01002.jpg', buf: await picture(40, 200, 40) }]);
  assert.deepEqual(r.results.map((x) => x.status), ['added', 'added']);
  let log = await readArrivals();
  assert.equal(log.batches.length, before + 1, 'two photos, one request, one batch');
  assert.deepEqual(log.batches.at(-1)!.ids.sort(), r.results.map((x) => x.id).sort());
  assert.equal(log.batches.at(-1)!.via, 'share');

  const own = await upload([{ name: 'DSC01003.jpg', buf: await picture(40, 40, 200) }], { from: 'page' });
  assert.equal(own.results[0].status, 'added');
  log = await readArrivals();
  assert.equal(log.batches.length, before + 1, 'sent from Add & remove itself: not an arrival');

  // The same photo again is already in: nothing arrived.
  await upload([{ name: 'again.jpg', buf: await picture(200, 40, 40) }]);
  assert.equal((await readArrivals()).batches.length, before + 1);
});

test('one inbox scan is one batch', async () => {
  await fs.mkdir(inbox, { recursive: true });
  await fs.writeFile(path.join(inbox, 'DSC02001.jpg'), await picture(220, 180, 30));
  await fs.writeFile(path.join(inbox, 'DSC02002.jpg'), await picture(30, 180, 220));
  const before = (await readArrivals()).batches.length;
  await scanInbox(); // first sight: the files have to settle first
  // Seen long enough ago that the next scan reads them, without waiting the 4 s.
  const state = (globalThis as unknown as { __colourInbox: { seen: Map<string, { since: number }> } }).__colourInbox;
  for (const s of state.seen.values()) s.since -= 10_000;
  const log = await scanInbox();
  assert.equal(log.added.length, 2);
  const batches = (await readArrivals()).batches;
  assert.equal(batches.length, before + 1, 'two photos, one scan, one batch');
  assert.equal(batches.at(-1)!.via, 'inbox');
  assert.deepEqual([...batches.at(-1)!.ids].sort(), log.added.map((a) => a.id).sort());
});

test('Keep all marks the batches seen, and that holds after a restart', async () => {
  const shown = pendingBatches(await readArrivals(), present(...(await readArrivals()).batches.flatMap((b) => b.ids)));
  assert.ok(shown.length >= 2, 'the share and the scan above');
  assert.equal(await keepArrivals(shown.map((b) => b.id)), shown.length);
  assert.equal(await keepArrivals(shown.map((b) => b.id)), 0, 'kept already');
  // A fresh process, as after the server restarts, reads what is on disk.
  const script = `
    const { readArrivals, pendingBatches } = await import(${JSON.stringify(path.resolve('src/lib/arrivals.ts'))});
    const log = await readArrivals();
    console.log(JSON.stringify(pendingBatches(log, new Set(log.batches.flatMap((b) => b.ids))).length));`;
  const out = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], { env: { ...process.env, COLOUR_ARCHIVE_DATA: root }, encoding: 'utf8' });
  assert.equal(out.trim(), '0', 'nothing left in the strip');
  assert.ok((await fs.readFile(ARRIVALS_PATH, 'utf8')).includes('"seen"'));
});
