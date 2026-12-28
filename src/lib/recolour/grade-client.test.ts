import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bakeLut, DEFAULT_SPACE } from './footage';
import type { PaletteSwatch } from './grade';
import { createGradeClient, type GradeWorker } from './grade-client';
import { regionsJob, work, type GradeJob, type RegionsJob, type WorkReply, type WorkRequest } from './grade-work';
import { bakeTable, tableFromParts } from './table';

const TEAL_ORANGE: PaletteSwatch[] = [
  { L: 0.55, C: 0.09, H: 200, share: 0.35 },
  { L: 0.7, C: 0.13, H: 55, share: 0.25 },
  { L: 0.3, C: 0.01, H: 0, share: 0.25 },
  { L: 0.5, C: 0.18, H: 25, share: 0.05 },
  { L: 0.9, C: 0.03, H: 85, share: 0.1 },
];

function sample(n: number, seed = 5): Float32Array {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  return Float32Array.from({ length: n * 3 }, rnd);
}
const SAMPLE = sample(300);
/** A job told apart from the others by its mix. */
const job = (mix: number, size = 9): GradeJob => ({ palette: TEAL_ORANGE, params: { mix }, sample: SAMPLE, size });

function sameBits(a: Float32Array | Float64Array, b: Float32Array | Float64Array, what: string) {
  assert.equal(a.constructor, b.constructor, `${what}: kind`);
  assert.ok(Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength)), `${what}: bits`);
}

/**
 * A worker as the page has one: what crosses is structured-cloned both ways
 * and the parts are transferred, the jobs run by grade-work.ts. 'manual'
 * answers when the test says, 'auto' on the next task, 'broken' fails to
 * start (an error event, no answer).
 */
class FakeWorker implements GradeWorker {
  onmessage: GradeWorker['onmessage'] = null;
  onerror: GradeWorker['onerror'] = null;
  received: WorkRequest[] = [];
  answered = 0;
  terminated = false;
  constructor(readonly mode: 'manual' | 'auto' | 'broken') {}
  postMessage(message: WorkRequest, transfer: Transferable[]) {
    this.received.push(structuredClone(message, { transfer }));
    if (this.mode === 'auto') setTimeout(() => this.answer(), 0);
    if (this.mode === 'broken') setTimeout(() => this.onerror?.({ message: 'failed to load' } as ErrorEvent), 0);
  }
  /** Answers the oldest job not yet answered. */
  answer() {
    const req = this.received[this.answered++];
    const { reply, transfer } = work(req);
    this.onmessage?.({ data: structuredClone(reply, { transfer }) } as MessageEvent<WorkReply>);
  }
  terminate() {
    this.terminated = true;
  }
}

function withWorkers(mode: FakeWorker['mode']) {
  const workers: FakeWorker[] = [];
  const client = createGradeClient({
    startWorker: () => {
      const w = new FakeWorker(mode);
      workers.push(w);
      return w;
    },
  });
  return { client, workers };
}
const mixOf = (req: WorkRequest) => (req.kind === 'grade' || req.kind === 'regions' ? req.job.params?.mix : undefined);
/** A region job (sky in the top rows, people in a block), told apart by its mix. */
function regionJob(mix: number, size = 9): RegionsJob {
  const n = SAMPLE.length / 3;
  const sky = Float32Array.from({ length: n }, (_, i) => (i < n / 3 ? 1 : 0));
  const people = Float32Array.from({ length: n }, (_, i) => (i > (2 * n) / 3 ? 1 : 0));
  return { palette: TEAL_ORANGE, params: { mix }, sample: SAMPLE, sky, people, size };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
/** A job the queue forgets never settles: the timeout makes that this test's failure, not a hang. */
const test = (name: string, fn: () => Promise<void>) => it(name, { timeout: 5_000 }, fn);

describe('recolour: the grading client', () => {
  test('runs the latest job of a channel: one waiting is replaced and rejects with an AbortError', async () => {
    const { client, workers } = withWorkers('manual');
    const a = client.grade('preview', job(0.3));
    const b = client.grade('preview', job(0.4));
    const c = client.grade('preview', job(0.5));
    await assert.rejects(b, { name: 'AbortError' });
    assert.equal(workers.length, 1);
    assert.deepEqual(workers[0].received.map(mixOf), [0.3], 'only the running job went to the worker');
    workers[0].answer();
    assert.equal((await a).grade.params.mix, 0.3, 'the running job still finishes');
    assert.deepEqual(workers[0].received.map(mixOf), [0.3, 0.5], 'then the newest, not the replaced one');
    workers[0].answer();
    assert.equal((await c).grade.params.mix, 0.5);
  });

  test('runs the latest job of a channel on this thread too', async () => {
    const client = createGradeClient({ startWorker: () => null });
    const a = client.grade('preview', job(0.3));
    const b = client.grade('preview', job(0.4));
    const c = client.grade('preview', job(0.5));
    await assert.rejects(b, { name: 'AbortError' });
    assert.equal((await a).grade.params.mix, 0.3);
    assert.equal((await c).grade.params.mix, 0.5);
  });

  test('keeps the channels apart: none cancels or waits for another', async () => {
    const { client, workers } = withWorkers('manual');
    const p1 = client.grade('preview', job(0.3));
    const p2 = client.grade('preview', job(0.4));
    const s1 = client.grade('strip', job(0.5));
    const s2 = client.grade('strip', job(0.6));
    const l1 = client.lut({ grade: null, strength: 1, space: DEFAULT_SPACE, size: 9 });
    const g1 = client.grade('lut', job(0.7));
    const settled: string[] = [];
    for (const [name, p] of Object.entries({ p1, p2, s1, s2, l1, g1 })) p.then(() => settled.push(name), () => settled.push(`${name} rejected`));
    assert.equal(workers.length, 3, 'a worker a channel');
    const [preview, strip, lut] = workers;
    // The strip answers while the preview's job is still running.
    strip.answer();
    await tick();
    assert.deepEqual(settled, ['s1']);
    strip.answer();
    lut.answer();
    lut.answer();
    preview.answer();
    preview.answer();
    await tick();
    assert.deepEqual(settled.sort(), ['g1', 'l1', 'p1', 'p2', 's1', 's2']);
    assert.deepEqual([await p1, await p2, await s1, await s2, await g1].map((r) => r.grade.params.mix), [0.3, 0.4, 0.5, 0.6, 0.7]);
    sameBits((await l1).data, bakeLut(null, 1, DEFAULT_SPACE, 9).data, 'lut');
  });

  test('rejects a job the worker fails, and runs the next', async () => {
    const { client } = withWorkers('auto');
    const bad = client.grade('preview', { ...job(0.3), size: -1 });
    const next = client.grade('preview', job(0.4));
    await assert.rejects(bad, { name: 'RangeError' });
    assert.equal((await next).grade.params.mix, 0.4);
  });

  test('rejects a job that can’t be sent to the worker, and runs the next', async () => {
    const { client } = withWorkers('auto');
    const bad = client.grade('preview', { ...job(0.3), params: { mix: 0.3, note: () => 0 } as unknown as GradeJob['params'] });
    const next = client.grade('preview', job(0.4));
    await assert.rejects(bad, { name: 'DataCloneError' });
    assert.equal((await next).grade.params.mix, 0.4);
  });

  test('gives the same grade, parts, table and LUT from the worker as on this thread', async () => {
    const inWorker = withWorkers('auto').client;
    const here = createGradeClient({ startWorker: () => null });
    // In Node there is no Worker: the default runs here too, as does a worker that throws.
    const byDefault = createGradeClient();
    const throws = createGradeClient({ startWorker: () => { throw new Error('blocked'); } });
    const big = { ...job(0.58, 33) };
    const [w, h, d, t] = await Promise.all([inWorker, here, byDefault, throws].map((c) => c.grade('preview', big)));
    for (const [name, r] of Object.entries({ here: h, byDefault: d, throws: t })) {
      assert.deepEqual(w.grade, r.grade, `${name}: grade`);
      sameBits(w.parts, r.parts, `${name}: parts`);
      assert.equal(w.size, r.size);
    }
    // The worker's grade on this thread: tables, the LUT and what() as the sheet reads them.
    for (const s of [0, 0.5, 1]) sameBits(tableFromParts(w.parts, 33, s).data, bakeTable(h.grade, s, 33).data, `table at ${s}`);
    sameBits(bakeLut(w.grade, 0.8, DEFAULT_SPACE, 9).data, bakeLut(h.grade, 0.8, DEFAULT_SPACE, 9).data, 'bakeLut from the worker’s grade');
    for (const k of ['bias', 'light', 'centres'] as const) assert.deepEqual(Array.from(w.grade[k]), Array.from(h.grade[k]), k);
    assert.ok(w.grade.centres.length > 0);
    const lutJob = { grade: h.grade, strength: 0.8, space: DEFAULT_SPACE, size: 17 };
    sameBits((await inWorker.lut(lutJob)).data, (await here.lut(lutJob)).data, 'lut job');
  });

  test('runs on this thread when the worker fails to start, and starts no more', async () => {
    const { client, workers } = withWorkers('broken');
    const here = createGradeClient({ startWorker: () => null });
    const r = await client.grade('preview', job(0.3));
    const want = await here.grade('preview', job(0.3));
    assert.deepEqual(r.grade, want.grade);
    sameBits(r.parts, want.parts, 'parts');
    assert.ok(workers[0].terminated);
    assert.equal((await client.grade('strip', job(0.4))).grade.params.mix, 0.4);
    assert.equal((await client.grade('preview', job(0.5))).grade.params.mix, 0.5);
    assert.equal(workers.length, 1, 'no second try');
  });

  test('runs region jobs in a channel’s queue: the latest wins, a grade job replaces one waiting', async () => {
    const { client, workers } = withWorkers('manual');
    const a = client.regions('preview', regionJob(0.3));
    const b = client.regions('preview', regionJob(0.4));
    const c = client.grade('preview', job(0.5));
    const d = client.regions('preview', regionJob(0.6));
    await assert.rejects(b, { name: 'AbortError' });
    await assert.rejects(c, { name: 'AbortError' });
    workers[0].answer();
    const ra = await a;
    assert.equal(ra.rest.grade.params.mix, 0.3);
    assert.equal(ra.rest.grade.params.skinKeep, 0);
    assert.equal(ra.people.grade.params.skinKeep, 1);
    workers[0].answer();
    assert.equal((await d).rest.grade.params.mix, 0.6);
    assert.deepEqual(workers[0].received.map(mixOf), [0.3, 0.6]);
  });

  test('gives the same region grades and parts from the worker as on this thread', async () => {
    const inWorker = withWorkers('auto').client;
    const here = createGradeClient({ startWorker: () => null });
    const j = regionJob(0.58, 17);
    const [w, h] = await Promise.all([inWorker.regions('strip', j), here.regions('strip', j)]);
    const want = regionsJob(j);
    assert.ok(want.sky && w.sky && h.sky);
    for (const k of ['rest', 'people', 'sky'] as const) {
      assert.deepEqual(w[k]!.grade, want[k]!.grade, `${k}: grade`);
      sameBits(w[k]!.parts, want[k]!.parts, `${k}: worker parts`);
      sameBits(h[k]!.parts, want[k]!.parts, `${k}: parts here`);
    }
    assert.deepEqual([w.skyShare, w.peopleShare, w.skySwatches, w.soft], [want.skyShare, want.peopleShare, want.skySwatches, want.soft]);
  });

  test('stops: what runs or waits rejects with an AbortError, and a later job starts again', async () => {
    const { client, workers } = withWorkers('manual');
    const running = client.grade('preview', job(0.3));
    const waiting = client.grade('preview', job(0.4));
    client.terminate();
    await assert.rejects(running, { name: 'AbortError' });
    await assert.rejects(waiting, { name: 'AbortError' });
    assert.ok(workers[0].terminated);
    const again = client.grade('preview', job(0.5));
    assert.equal(workers.length, 2);
    workers[1].answer();
    assert.equal((await again).grade.params.mix, 0.5);
    // On this thread a stop drops the job before it runs.
    const here = createGradeClient({ startWorker: () => null });
    const dropped = here.grade('preview', job(0.3));
    here.terminate();
    await assert.rejects(dropped, { name: 'AbortError' });
  });
});
