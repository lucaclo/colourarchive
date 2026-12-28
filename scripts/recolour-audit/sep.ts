// Colour separation: the photo's own colour groups (k-means, 8), before and
// after each board's grade. Two distinct groups that end within 3 have merged.
import { samplePhoto } from '../../src/lib/recolour/preset.ts';
import { choosePhotos, type Ctx, readBoards } from './data.ts';

/** Seeded uniform 0–1 (mulberry32). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded k-means++ on OKLab triplets (as the classic baselines were scored with). */
function kmeans(lab: Float64Array, k: number, seed = 2015): { centres: Float64Array; share: number[] } {
  const n = lab.length / 3, rand = rng(seed);
  const C = new Float64Array(k * 3);
  const d2 = new Float64Array(n).fill(Infinity);
  const dist = (i: number, j: number) => (lab[3 * i] - C[3 * j]) ** 2 + (lab[3 * i + 1] - C[3 * j + 1]) ** 2 + (lab[3 * i + 2] - C[3 * j + 2]) ** 2;
  let pick = Math.floor(rand() * n);
  for (let j = 0; j < k; j++) {
    C[3 * j] = lab[3 * pick]; C[3 * j + 1] = lab[3 * pick + 1]; C[3 * j + 2] = lab[3 * pick + 2];
    let tot = 0;
    for (let i = 0; i < n; i++) { d2[i] = Math.min(d2[i], dist(i, j)); tot += d2[i]; }
    if (j + 1 < k) {
      let u = rand() * tot;
      pick = n - 1;
      for (let i = 0; i < n; i++) { u -= d2[i]; if (u <= 0) { pick = i; break; } }
    }
  }
  const lab3 = new Int32Array(n).fill(-1);
  const count = new Float64Array(k);
  for (let iter = 0; iter < 100; iter++) {
    let moved = 0;
    for (let i = 0; i < n; i++) {
      let best = 0, bd = Infinity;
      for (let j = 0; j < k; j++) { const d = dist(i, j); if (d < bd) { bd = d; best = j; } }
      if (lab3[i] !== best) { lab3[i] = best; moved++; }
    }
    const S = new Float64Array(k * 3);
    count.fill(0);
    for (let i = 0; i < n; i++) { const j = lab3[i]; count[j]++; for (let c = 0; c < 3; c++) S[3 * j + c] += lab[3 * i + c]; }
    for (let j = 0; j < k; j++) {
      if (count[j] > 0) { for (let c = 0; c < 3; c++) C[3 * j + c] = S[3 * j + c] / count[j]; continue; }
      // An empty cluster takes the colour farthest from its own centre.
      let far = 0, fd = -1;
      for (let i = 0; i < n; i++) { const d = dist(i, lab3[i]); if (d > fd) { fd = d; far = i; } }
      for (let c = 0; c < 3; c++) C[3 * j + c] = lab[3 * far + c];
      moved++;
    }
    if (moved === 0) break;
  }
  return { centres: C, share: [...count].map((v) => v / n) };
}

/** sep: over the first six photos × every board with colour (a swatch of C ≥ 0.04). Read the "room for hues" line. */
export async function sep({ G, params, photos }: Ctx): Promise<string[]> {
  const boards = readBoards().filter((b) => Math.max(...b.map((s) => s.C)) >= 0.04);
  const chosen = await choosePhotos(photos, 6);
  console.log(`Photos: ${chosen.files.length}, ${chosen.from}; boards with colour: ${boards.length}`);
  const roomy = boards.map((b) => G.makeGrade(b).hueRoom > 0.5);
  let merged = 0, distinct = 0, mergedR = 0, distinctR = 0; const ratios: number[] = []; const chromaR: number[] = [];
  for (const file of chosen.files) {
    const s = await samplePhoto(file, 4096);
    const enc = Float32Array.from(s.linear, (v) => G.srgbEncode(v));
    const n = s.n, lab = new Float64Array(n * 3), t = new Float64Array(3);
    for (let i = 0; i < n; i++) { G.linearToOklab(s.linear[3 * i], s.linear[3 * i + 1], s.linear[3 * i + 2], t); lab.set(t, 3 * i); }
    const { centres } = kmeans(lab, 8);
    const label = new Int32Array(n);
    for (let i = 0; i < n; i++) { let b = 0, bd = Infinity; for (let j = 0; j < 8; j++) { const d = (lab[3 * i] - centres[3 * j]) ** 2 + (lab[3 * i + 1] - centres[3 * j + 1]) ** 2 + (lab[3 * i + 2] - centres[3 * j + 2]) ** 2; if (d < bd) { bd = d; b = j; } } label[i] = b; }
    const cnt = new Array<number>(8).fill(0); for (let i = 0; i < n; i++) cnt[label[i]]++;
    for (const [bi, b] of boards.entries()) {
      const g = G.makeGrade(b, params, enc);
      const after = new Float64Array(8 * 3), before = new Float64Array(8 * 3), o = new Float64Array(3);
      let cIn = 0, cOut = 0;
      for (let i = 0; i < n; i++) { G.gradeSrgb(g, enc[3 * i], enc[3 * i + 1], enc[3 * i + 2], 1, o); G.linearToOklab(G.srgbDecode(o[0]), G.srgbDecode(o[1]), G.srgbDecode(o[2]), t); for (let c = 0; c < 3; c++) { after[3 * label[i] + c] += t[c]; before[3 * label[i] + c] += lab[3 * i + c]; } cIn += Math.hypot(lab[3 * i + 1], lab[3 * i + 2]); cOut += Math.hypot(t[1], t[2]); }
      for (let j = 0; j < 8; j++) for (let c = 0; c < 3; c++) { after[3 * j + c] /= Math.max(1, cnt[j]); before[3 * j + c] /= Math.max(1, cnt[j]); }
      let sb = 0, sa = 0;
      for (let x = 0; x < 8; x++) for (let y = x + 1; y < 8; y++) {
        if (cnt[x] < 0.03 * n || cnt[y] < 0.03 * n) continue;
        // Colour only (a, b): lightness kept apart says nothing about two hues becoming one.
        const db = 100 * Math.hypot(before[3 * x + 1] - before[3 * y + 1], before[3 * x + 2] - before[3 * y + 2]);
        const da = 100 * Math.hypot(after[3 * x + 1] - after[3 * y + 1], after[3 * x + 2] - after[3 * y + 2]);
        sb += db; sa += da;
        if (db >= 8) { distinct++; if (da < 3) merged++; if (roomy[bi]) { distinctR++; if (da < 3) mergedR++; } }
      }
      ratios.push(sa / Math.max(1e-9, sb)); chromaR.push(cOut / Math.max(1e-9, cIn));
    }
  }
  const q = (v: number[], p: number) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  console.log(`distinct colour pairs (a/b gap ≥ 8) that end within 3: ${merged} of ${distinct} (${((100 * merged) / distinct).toFixed(1)}%)`);
  console.log(`  on boards with room for hues (hueRoom > 0.5): ${mergedR} of ${distinctR} (${((100 * mergedR) / Math.max(1, distinctR)).toFixed(1)}%)`);
  console.log(`colour spread after / before: median ${q(ratios, 0.5).toFixed(2)}, p10 ${q(ratios, 0.1).toFixed(2)}, p90 ${q(ratios, 0.9).toFixed(2)}`);
  console.log(`mean chroma after / before: median ${q(chromaR, 0.5).toFixed(2)}, p10 ${q(chromaR, 0.1).toFixed(2)}, p90 ${q(chromaR, 0.9).toFixed(2)}`);
  return [];
}
