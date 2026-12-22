import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { gradeSrgb, linearToOklab, makeGrade, srgbDecode, type PaletteSwatch } from './grade';
import { bakeTable, fromCube, identityTable, lookup, toCube } from './table';

const { ffmpeg, hasFfmpeg } = await import('../motion/ffmpeg.ts');
const FFMPEG = await hasFfmpeg();

const TEAL_ORANGE: PaletteSwatch[] = [
  { L: 0.55, C: 0.09, H: 200, share: 0.35 },
  { L: 0.7, C: 0.13, H: 55, share: 0.25 },
  { L: 0.3, C: 0.01, H: 0, share: 0.25 },
  { L: 0.5, C: 0.18, H: 25, share: 0.05 },
  { L: 0.9, C: 0.03, H: 85, share: 0.1 },
];
const PASTEL: PaletteSwatch[] = [
  { L: 0.85, C: 0.06, H: 340, share: 0.4 },
  { L: 0.8, C: 0.07, H: 250, share: 0.3 },
  { L: 0.9, C: 0.02, H: 90, share: 0.3 },
];

const lab = (r: number, g: number, b: number) => linearToOklab(srgbDecode(r), srgbDecode(g), srgbDecode(b), new Float64Array(3));
const dE = (x: ArrayLike<number>, y: ArrayLike<number>) => {
  const a = lab(x[0], x[1], x[2]), b = lab(y[0], y[1], y[2]);
  return 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
};
/** The same colours every run. */
function colours(n: number, seed = 7): number[][] {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  return Array.from({ length: n }, () => [rnd(), rnd(), rnd()]);
}
const pct = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))];

describe('recolour: the table', () => {
  it('is the identity at strength 0', () => {
    const t = bakeTable(makeGrade(TEAL_ORANGE), 0);
    const id = identityTable();
    for (let i = 0; i < t.data.length; i++) assert.ok(Math.abs(t.data[i] - id.data[i]) < 1e-6);
  });

  it('reads its own lattice points back exactly', () => {
    const t = bakeTable(makeGrade(TEAL_ORANGE), 1);
    const out = new Float64Array(3);
    for (const [r, g, b] of [[0, 0, 0], [32, 32, 32], [5, 17, 30], [32, 0, 9]]) {
      lookup(t, r / 32, g / 32, b / 32, out);
      const i = ((b * 33 + g) * 33 + r) * 3;
      for (let c = 0; c < 3; c++) assert.ok(Math.abs(out[c] - t.data[i + c]) < 1e-6);
    }
  });

  // Smooth enough for 33 points: between them, the table says what the grade
  // says. (Neighbouring lattice points can't stay within ΔE 2 of each other's
  // change: plain black and white already moves them 4.5 apart at this spacing.)
  for (const [name, palette] of [['teal and orange', TEAL_ORANGE], ['pastel', PASTEL]] as const) {
    it(`holds the grade between its points (${name})`, () => {
      const g = makeGrade(palette);
      const t = bakeTable(g, 1);
      const a = new Float64Array(3), b = new Float64Array(3);
      const errs = colours(5000).map(([r, gg, bb]) => dE(gradeSrgb(g, r, gg, bb, 1, a), lookup(t, r, gg, bb, b)));
      assert.ok(pct(errs, 0.99) < 1, `p99 ${pct(errs, 0.99)}`);
      assert.ok(Math.max(...errs) < 3, `worst ${Math.max(...errs)}`);
    });
  }

  it('bakes a new strength in well under a frame of a slider drag, a new grade in a few', () => {
    // CI's runners are about 5 times slower than the Mac (19 ms, then 1.6 ms).
    const g = makeGrade(TEAL_ORANGE);
    let t0 = performance.now();
    bakeTable(g, 1);
    const first = performance.now() - t0;
    t0 = performance.now();
    for (let i = 0; i < 10; i++) bakeTable(g, i / 9);
    const next = (performance.now() - t0) / 10;
    assert.ok(next < 16, `a strength ${next.toFixed(1)} ms`);
    assert.ok(first < 250, `a grade ${first.toFixed(1)} ms`);
  });
  it('bakes the same table whatever strengths came before', () => {
    const fresh = bakeTable(makeGrade(TEAL_ORANGE), 0.6);
    const g = makeGrade(TEAL_ORANGE);
    bakeTable(g, 1);
    bakeTable(g, 0.2);
    assert.deepEqual(bakeTable(g, 0.6).data, fresh.data);
    assert.deepEqual(bakeTable(g, 0).data, identityTable().data);
  });
});

describe('recolour: .cube', () => {
  it('parses back to the same table', () => {
    const t = bakeTable(makeGrade(TEAL_ORANGE), 0.7);
    const back = fromCube(toCube(t, 'Test "quoted"'));
    assert.equal(back.size, 33);
    for (let i = 0; i < t.data.length; i++) assert.ok(Math.abs(back.data[i] - t.data[i]) < 1e-6);
  });
  it('writes red fastest, as the format has it', () => {
    const lines = toCube(identityTable(2)).trim().split('\n').slice(4);
    assert.deepEqual(lines.slice(0, 3), ['0.000000 0.000000 0.000000', '1.000000 0.000000 0.000000', '0.000000 1.000000 0.000000']);
  });
  it('refuses a file that isn’t a 3D table', () => {
    assert.throws(() => fromCube('LUT_1D_SIZE 2\n0 0 0\n1 1 1\n'));
  });
});

describe('recolour: ffmpeg reads the table as we do', () => {
  it('agrees within ΔE 0.5 on 1,000 colours (lut3d, tetrahedral, 16-bit)', { skip: !FFMPEG && 'ffmpeg not found' }, async () => {
    const t = bakeTable(makeGrade(TEAL_ORANGE), 0.8);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'recolour-test-'));
    try {
      const cs = colours(1000, 11);
      const input = Buffer.alloc(cs.length * 6);
      cs.forEach((c, i) => c.forEach((v, k) => input.writeUInt16LE(Math.round(v * 65535), i * 6 + k * 2)));
      await fs.writeFile(path.join(dir, 'in.rgb'), input);
      await fs.writeFile(path.join(dir, 'grade.cube'), toCube(t));
      await ffmpeg([
        '-f', 'rawvideo', '-pix_fmt', 'rgb48le', '-s', `${cs.length}x1`, '-i', path.join(dir, 'in.rgb'),
        '-vf', `lut3d=file=${path.join(dir, 'grade.cube')}:interp=tetrahedral`,
        '-f', 'rawvideo', '-pix_fmt', 'rgb48le', path.join(dir, 'out.rgb'),
      ]);
      const out = await fs.readFile(path.join(dir, 'out.rgb'));
      assert.equal(out.length, input.length);
      const mine = new Float64Array(3);
      const errs = cs.map((c, i) => {
        const q = [0, 1, 2].map((k) => input.readUInt16LE(i * 6 + k * 2) / 65535);
        lookup(t, q[0], q[1], q[2], mine);
        return dE(mine, [0, 1, 2].map((k) => out.readUInt16LE(i * 6 + k * 2) / 65535));
      });
      assert.ok(Math.max(...errs) < 0.5, `worst ${Math.max(...errs)}, p99 ${pct(errs, 0.99)}`);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
