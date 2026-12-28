// Steps between 8-bit neighbours: the grade at c and at c + 1/255 on one
// channel. A step the eye sees as a band is a jump here. `smooth` samples the
// table at random colours and can miss one; these look for them.
import { boardAt, choosePhotos, type Ctx, overLimit, readBoards, small64 } from './data.ts';

/** steps: the grade's worst step between 8-bit neighbours, over every board × photo. */
export const STEP_LIMIT = 2.5;

/** steps: `n` random 8-bit colours per board × photo (the first three), each against its neighbour on one channel. */
export async function steps({ G, params, photos, n }: Ctx): Promise<string[]> {
  const boards = readBoards();
  const chosen = await choosePhotos(photos, 3);
  console.log(`Photos: ${chosen.files.length}, ${chosen.from}; boards: ${boards.length}`);
  const samples = await Promise.all(chosen.files.map(small64));
  const N = n ?? 40000;
  const lab = (r: number, g: number, b: number) => G.linearToOklab(G.srgbDecode(r), G.srgbDecode(g), G.srgbDecode(b), new Float64Array(3));
  const all: number[] = [];
  let worst = 0, where = '';
  for (const [bi, b] of boards.entries()) for (const [k, smp] of samples.entries()) {
    const g = G.makeGrade(b.map((s) => ({ L: s.L, C: s.C, H: s.H, share: s.share })), params, smp);
    let s = 5 + bi * 7 + k; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const o1 = new Float64Array(3), o2 = new Float64Array(3);
    for (let i = 0; i < N; i++) {
      const c = [Math.floor(rnd() * 255), Math.floor(rnd() * 255), Math.floor(rnd() * 255)].map((v) => v / 255); const d = [...c]; d[i % 3] += 1 / 255;
      G.gradeSrgb(g, c[0], c[1], c[2], 1, o1); G.gradeSrgb(g, d[0], d[1], d[2], 1, o2);
      const x = lab(o1[0], o1[1], o1[2]), y = lab(o2[0], o2[1], o2[2]);
      const e = 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); all.push(e);
      if (e > worst) { worst = e; where = `board ${bi} photo ${k} rgb ${c.map((v) => Math.round(v * 255))} +1 on ${'rgb'[i % 3]}`; }
    }
  }
  all.sort((p, q) => q - p);
  console.log(`${all.length} neighbour pairs: p99.99 ${all[Math.floor(all.length * 1e-4)].toFixed(2)}, over 2 ΔE ${all.filter((e) => e > 2).length}, worst ${worst.toFixed(2)} (${where})`);
  return overLimit('steps: worst step', worst, STEP_LIMIT);
}

/** skin-steps: every 8-bit neighbour in or by skin (`skinness` > 0 at it or at +1 on all three), on a stride. */
export async function skinSteps({ G, params, photos, positional, stride }: Ctx): Promise<string[]> {
  const boards = readBoards();
  const which = (positional[0] ?? '10,11').split(',').map(Number);
  for (const bi of which) boardAt(boards, bi);
  const chosen = await choosePhotos(photos, 3);
  console.log(`Photos: ${chosen.files.length}, ${chosen.from}; boards ${which.join(', ')}`);
  const lab = (r: number, g: number, b: number) => G.linearToOklab(G.srgbDecode(r), G.srgbDecode(g), G.srgbDecode(b), new Float64Array(3));
  const S = stride ?? 3;
  const all: number[] = [];
  let worst = 0, where = '';
  for (const bi of which) for (const [k, file] of chosen.files.entries()) {
    const g = G.makeGrade(boards[bi], params, await small64(file));
    const o1 = new Float64Array(3), o2 = new Float64Array(3);
    for (let r = 40; r < 255; r += S) for (let gg = 20; gg < 240; gg += S) for (let b = 10; b < 230; b += S) {
      const i0 = lab(r / 255, gg / 255, b / 255);
      const i1 = lab((r + 1) / 255, (gg + 1) / 255, (b + 1) / 255);
      if (G.skinness(i0[0], i0[1], i0[2]) <= 0 && G.skinness(i1[0], i1[1], i1[2]) <= 0) continue;
      G.gradeSrgb(g, r / 255, gg / 255, b / 255, 1, o1); const x = lab(o1[0], o1[1], o1[2]);
      for (let ch = 0; ch < 3; ch++) {
        const d = [r, gg, b]; d[ch]++;
        G.gradeSrgb(g, d[0] / 255, d[1] / 255, d[2] / 255, 1, o2); const y = lab(o2[0], o2[1], o2[2]);
        const e = 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); all.push(e);
        if (e > worst) { worst = e; where = `b${bi} photo ${k} ${[r, gg, b]} +${'rgb'[ch]}`; }
      }
    }
  }
  all.sort((p, q) => q - p);
  console.log(JSON.stringify(params), `${all.length} pairs in or by skin: p99.9 ${all[Math.floor(all.length / 1000)].toFixed(2)}, over 2.5 ${all.filter((e) => e > 2.5).length}, worst ${worst.toFixed(2)} (${where})`);
  return [];
}

/**
 * yellow-steps: every 8-bit step among the brightest yellows (R and G 220–254,
 * B 60–199), relight off and on: the sRGB cusp, where the table's corners are
 * clipped and `smooth` and `steps` both miss it.
 */
export async function yellowSteps({ G, params, photos, positional }: Ctx): Promise<string[]> {
  const boards = readBoards();
  const bi = Number(positional[0] ?? 10);
  const pal = boardAt(boards, bi);
  const chosen = await choosePhotos(photos, 3);
  console.log(`Photos: ${chosen.files.length}, ${chosen.from}; board ${bi}`);
  const samples = await Promise.all(chosen.files.map(small64));
  const lab = (r: number, g: number, b: number) => G.linearToOklab(G.srgbDecode(r), G.srgbDecode(g), G.srgbDecode(b), new Float64Array(3));
  for (const prm of [{ ...params, zoneRelight: 0 }, params]) {
    let worst = 0, where = '';
    for (const [k, smp] of samples.entries()) {
      const g = G.makeGrade(pal, prm, smp);
      const o1 = new Float64Array(3), o2 = new Float64Array(3);
      for (let r = 220; r < 255; r++) for (let gg = 220; gg < 255; gg++) for (let b = 60; b < 200; b += 1) for (let ch = 0; ch < 3; ch++) {
        const c = [r, gg, b]; const d = [...c]; d[ch]++;
        G.gradeSrgb(g, c[0] / 255, c[1] / 255, c[2] / 255, 1, o1); G.gradeSrgb(g, d[0] / 255, d[1] / 255, d[2] / 255, 1, o2);
        const x = lab(o1[0], o1[1], o1[2]), y = lab(o2[0], o2[1], o2[2]); const e = 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
        if (e > worst) { worst = e; where = `photo ${k} ${c} +${'rgb'[ch]}`; }
      }
    }
    console.log(JSON.stringify(prm), 'worst step', worst.toFixed(2), where);
  }
  return [];
}
