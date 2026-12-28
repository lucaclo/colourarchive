import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bakeLut, DEFAULT_SPACE } from './footage';
import { gradeSrgb, makeGrade, type PaletteSwatch } from './grade';
import { lutJob, makeGradeJob, regionsJob, work, type RegionsJob } from './grade-work';
import { makeRegionGrades, swatchText } from './region-grade';
import { bakeTable, tableFromParts, tableParts } from './table';

const TEAL_ORANGE: PaletteSwatch[] = [
  { L: 0.55, C: 0.09, H: 200, share: 0.35 },
  { L: 0.7, C: 0.13, H: 55, share: 0.25 },
  { L: 0.3, C: 0.01, H: 0, share: 0.25 },
  { L: 0.5, C: 0.18, H: 25, share: 0.05 },
  { L: 0.9, C: 0.03, H: 85, share: 0.1 },
];

/** A photo's sample as the sheet makes one: encoded sRGB triplets, the same every run. */
function sample(n: number, seed = 5): Float32Array {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  return Float32Array.from({ length: n * 3 }, rnd);
}

/** The same numbers to the bit (NaN and −0 included). */
function sameBits(a: Float32Array | Float64Array, b: Float32Array | Float64Array, what: string) {
  assert.equal(a.constructor, b.constructor, `${what}: kind`);
  assert.equal(a.length, b.length, `${what}: length`);
  assert.ok(Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength)), `${what}: bits`);
}

/** The table as bakeTable made it before the parts were split out: each lattice point through the grade. */
function pointByPoint(g: ReturnType<typeof makeGrade>, strength: number, size: number): Float32Array {
  const n = size - 1;
  const data = new Float32Array(size * size * size * 3);
  const out = new Float64Array(3);
  let i = 0;
  for (let b = 0; b < size; b++) for (let gr = 0; gr < size; gr++) for (let r = 0; r < size; r++) {
    gradeSrgb(g, r / n, gr / n, b / n, strength, out);
    data[i++] = out[0];
    data[i++] = out[1];
    data[i++] = out[2];
  }
  return data;
}

const SAMPLE = sample(600);

describe('recolour: the grading worker’s jobs', () => {
  it('makes the parts tableParts makes for the same grade, to the bit', () => {
    for (const size of [17, 33]) {
      const job = makeGradeJob({ palette: TEAL_ORANGE, sample: SAMPLE, size });
      assert.equal(job.size, size);
      sameBits(job.parts, tableParts(job.grade, size), `own grade, ${size}`);
      sameBits(job.parts, tableParts(makeGrade(TEAL_ORANGE, {}, SAMPLE), size), `a fresh grade, ${size}`);
    }
  });

  it('grades the colours alone with no sample, as makeGrade does', () => {
    const job = makeGradeJob({ palette: TEAL_ORANGE, sample: null, size: 9 });
    sameBits(job.parts, tableParts(makeGrade(TEAL_ORANGE), 9), 'no sample');
    assert.equal(job.grade.centres.length, 0);
  });

  it('passes params through', () => {
    const job = makeGradeJob({ palette: TEAL_ORANGE, params: { mix: 0.2 }, sample: SAMPLE, size: 9 });
    assert.equal(job.grade.params.mix, 0.2);
    sameBits(job.parts, tableParts(makeGrade(TEAL_ORANGE, { mix: 0.2 }, SAMPLE), 9), 'mix 0.2');
  });

  for (const size of [17, 33]) {
    it(`blends the parts into bakeTable's table at strengths 0, 0.5 and 1 (${size} points)`, () => {
      const g = makeGrade(TEAL_ORANGE, {}, SAMPLE);
      const { parts } = makeGradeJob({ palette: TEAL_ORANGE, sample: SAMPLE, size });
      for (const s of [0, 0.5, 1]) {
        const t = tableFromParts(parts, size, s);
        assert.equal(t.size, size);
        sameBits(t.data, bakeTable(g, s, size).data, `bakeTable at ${s}`);
        sameBits(t.data, pointByPoint(g, s, size), `point by point at ${s}`);
      }
    });
  }

  it('refuses parts made for another size', () => {
    const { parts } = makeGradeJob({ palette: TEAL_ORANGE, sample: SAMPLE, size: 9 });
    assert.throws(() => tableFromParts(parts, 17, 1), RangeError);
  });

  it('makes a grade that survives a structured clone and gives the same table', () => {
    const job = makeGradeJob({ palette: TEAL_ORANGE, sample: SAMPLE, size: 17 });
    const g = structuredClone(job.grade);
    assert.deepEqual(g, job.grade);
    // What the sheet's what() sends to the Mac.
    for (const k of ['bias', 'light', 'centres', 'sw', 'grey'] as const) {
      assert.ok(g[k] instanceof Float64Array, k);
      sameBits(g[k], job.grade[k], k);
    }
    assert.ok(g.centres.length > 0, 'a sample makes centres');
    assert.deepEqual(Array.from(g.bias), Array.from(job.grade.bias));
    sameBits(tableParts(g, 17), job.parts, 'parts from the clone');
    for (const s of [0.5, 1]) sameBits(bakeTable(g, s, 17).data, tableFromParts(job.parts, 17, s).data, `table from the clone at ${s}`);
  });

  it('bakes the LUT bakeLut bakes, from a cloned grade too', () => {
    const g = makeGrade(TEAL_ORANGE, {}, SAMPLE);
    const want = bakeLut(g, 0.8, DEFAULT_SPACE, 17);
    sameBits(lutJob({ grade: g, strength: 0.8, space: DEFAULT_SPACE, size: 17 }).data, want.data, 'lut');
    sameBits(lutJob({ grade: structuredClone(g), strength: 0.8, space: DEFAULT_SPACE, size: 17 }).data, want.data, 'lut, cloned grade');
    sameBits(lutJob({ grade: null, strength: 1, space: DEFAULT_SPACE, size: 9 }).data, bakeLut(null, 1, DEFAULT_SPACE, 9).data, 'no grade');
  });

  it('answers a request with what it can hand over, and an error as a reply', () => {
    const grade = work({ id: 1, kind: 'grade', job: { palette: TEAL_ORANGE, sample: SAMPLE, size: 9 } });
    assert.ok(grade.reply.ok && grade.reply.kind === 'grade');
    assert.deepEqual(grade.transfer, [grade.reply.result.parts.buffer]);
    const lut = work({ id: 2, kind: 'lut', job: { grade: null, strength: 0, space: DEFAULT_SPACE, size: 9 } });
    assert.ok(lut.reply.ok && lut.reply.kind === 'lut');
    assert.deepEqual(lut.transfer, [lut.reply.result.data.buffer]);
    const bad = work({ id: 3, kind: 'grade', job: { palette: TEAL_ORANGE, size: -1 } });
    assert.equal(bad.reply.id, 3);
    assert.ok(!bad.reply.ok && bad.reply.error.name === 'RangeError', JSON.stringify(bad.reply));
    assert.deepEqual(bad.transfer, []);
  });
});

/** A photo's sample with mattes: the top third a blue sky, a block of people below it. */
function withMattes(skyRows: number): Pick<RegionsJob, 'sample' | 'sky' | 'people'> {
  const w = 40, h = 30;
  const sample = new Float32Array(w * h * 3);
  const sky = new Float32Array(w * h);
  const people = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const t = (x + y) / (w + h);
    if (y < skyRows) { sample.set([0.3 + 0.3 * t, 0.5 + 0.2 * t, 0.9], i * 3); sky[i] = 1; }
    else if (x > 20 && y > 18) { sample.set([0.85, 0.62, 0.5], i * 3); people[i] = 1; }
    else sample.set([0.7 * t + 0.1, 0.6, 0.45 - 0.2 * t], i * 3);
  }
  return { sample, sky, people };
}
const BOARD_SKY: PaletteSwatch[] = [{ L: 0.72, C: 0.12, H: 60, share: 0.6 }, { L: 0.86, C: 0.05, H: 85, share: 0.4 }];

describe('recolour: the grading worker’s region job', () => {
  for (const boardSky of [BOARD_SKY, []]) {
    it(`makes makeRegionGrades’ three grades and their parts, to the bit (${boardSky.length ? 'the board’s own sky' : 'no sky on the board'})`, () => {
      const m = withMattes(10);
      const r = regionsJob({ palette: TEAL_ORANGE, params: { ownLight: 1 }, ...m, boardSky, size: 17 });
      const want = makeRegionGrades(TEAL_ORANGE, { ownLight: 1 }, m.sample, m.sky, m.people, boardSky);
      assert.ok(r.sky && want.sky);
      for (const k of ['rest', 'people', 'sky'] as const) {
        const got = r[k]!, g = want[k]!;
        assert.deepEqual(got.grade, g, `${k}: grade`);
        assert.equal(got.size, 17);
        sameBits(got.parts, tableParts(g, 17), `${k}: parts`);
      }
      assert.deepEqual([r.skyShare, r.peopleShare, r.soft], [want.skyShare, want.peopleShare, !boardSky.length]);
      assert.equal(r.skySwatches, swatchText(want.skySwatches));
    });
  }

  it('has no sky grade when the photo has too little sky', () => {
    const r = regionsJob({ palette: TEAL_ORANGE, ...withMattes(0), size: 9 });
    assert.equal(r.sky, null);
    assert.equal(r.skyShare, 0);
    assert.ok(r.peopleShare > 0.1);
  });

  it('survives a structured clone: the same tables from the clone', () => {
    const r = regionsJob({ palette: TEAL_ORANGE, ...withMattes(10), boardSky: BOARD_SKY, size: 9 });
    const c = structuredClone(r);
    for (const k of ['rest', 'people', 'sky'] as const) {
      sameBits(bakeTable(c[k]!.grade, 0.7, 9).data, tableFromParts(r[k]!.parts, 9, 0.7).data, `${k} from the clone`);
    }
  });

  it('answers a request with the three parts to hand over', () => {
    const job = { palette: TEAL_ORANGE, ...withMattes(10), size: 9 };
    const three = work({ id: 4, kind: 'regions', job });
    assert.ok(three.reply.ok && three.reply.kind === 'regions');
    const res = three.reply.result;
    assert.deepEqual(three.transfer, [res.rest.parts.buffer, res.people.parts.buffer, res.sky!.parts.buffer]);
    const two = work({ id: 5, kind: 'regions', job: { ...job, ...withMattes(0) } });
    assert.ok(two.reply.ok && two.reply.kind === 'regions' && two.reply.result.sky === null);
    assert.deepEqual(two.transfer, [two.reply.result.rest.parts.buffer, two.reply.result.people.parts.buffer]);
    const bad = work({ id: 6, kind: 'regions', job: { ...job, size: -1 } });
    assert.ok(!bad.reply.ok && bad.reply.error.name === 'RangeError', JSON.stringify(bad.reply));
    assert.deepEqual(bad.transfer, []);
  });
});
