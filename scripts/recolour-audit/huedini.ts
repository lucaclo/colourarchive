// Huedini's 24 pairs (original pixel → Huedini's graded pixel, from its public
// videos only), read from `<data>/.archive/recolour-bench/hd/`, and the two
// checks scored on them: bench (how near our grade lands to Huedini's, per
// cell of colour) and alloc (does each keep a photo's colours apart).
import fs from 'node:fs';
import path from 'node:path';
import * as Grade from '../../src/lib/recolour/grade.ts';
import { type Ctx, fail, pairsDir, tilde } from './data.ts';

/** The six swatches of each of Huedini's boards in the videos. */
const HEX: Record<string, string[]> = {
  man: ['#a2969b', '#e1dbdf', '#715c5b', '#a7b9cc', '#1e1515', '#6e93a4'],
  neon: ['#130718', '#0a1a5a', '#042b9a', '#5c080c', '#ef0604', '#94090a'],
  mosB: ['#101514', '#59261b', '#2b4c52', '#9a5a25', '#956b58', '#d59b5f'],
  mosC: ['#5d3215', '#271c0f', '#9d551d', '#0a0a0a', '#773702', '#ee982f'],
  mosD: ['#050724', '#131457', '#6051a7', '#292692', '#9d91df', '#995223'],
  dragon: ['#1b201d', '#4e5148', '#b7bab9', '#3d3524', '#747671', '#74521b'],
};
/** The launch video's collage tiles, in the pairs' tile index. The tent isn't graded: left out. */
const TILE = ['womanman', 'goggles', 'hands', 'tent', 'rock', 'mountain', 'portrait', 'skier'];

interface Cell { x: Float64Array[]; h: Float64Array; n: number }
interface HdPhoto { name: string; set: string; pal: number[][]; px: Float64Array[]; cells: Cell[] }

const toLab = (r: number, g: number, b: number) => {
  const o = new Float64Array(3);
  Grade.linearToOklab(Grade.srgbDecode(r / 255), Grade.srgbDecode(g / 255), Grade.srgbDecode(b / 255), o);
  return o;
};
const pal = (k: string) => HEX[k].map((h) => { const o = Grade.hexToOklch(h); return [o.L, o.C * Math.cos(o.H * Math.PI / 180), o.C * Math.sin(o.H * Math.PI / 180), 1 / 6]; });

/** One photo's pairs: up to 1,500 of its colours (OKLab), and Huedini's mean result per 16-level RGB cell of 6 or more. */
function photoOf(name: string, set: string, pairs: number[][]): HdPhoto {
  const m = new Map<number, { x: Float64Array[]; s: number[]; n: number }>();
  const px: Float64Array[] = [];
  pairs.forEach((p, i) => {
    const a = toLab(p[0], p[1], p[2]);
    if (i % Math.max(1, Math.floor(pairs.length / 1500)) === 0) px.push(a);
    const k = (Math.floor(p[0] / 16) * 16 + Math.floor(p[1] / 16)) * 16 + Math.floor(p[2] / 16);
    const c = m.get(k) ?? { x: [], s: [0, 0, 0], n: 0 };
    const b = toLab(p[3], p[4], p[5]);
    c.s[0] += b[0]; c.s[1] += b[1]; c.s[2] += b[2]; c.n++;
    if (c.x.length < 16) c.x.push(a);
    m.set(k, c);
  });
  const cells = [...m.values()].filter((c) => c.n >= 6).map((c) => ({ x: c.x, h: Float64Array.from(c.s.map((v) => v / c.n)), n: c.n }));
  return { name, set, pal: pal(set), px, cells };
}

function readPairs(): HdPhoto[] {
  const dir = pairsDir();
  const read = (set: string): number[][] => {
    const file = path.join(dir, `${set}-pairs.json`);
    if (!fs.existsSync(file)) fail(`No Huedini pairs in ${tilde(dir)}: run \`npm run recolour:audit -- keep-bench\` once.`);
    return JSON.parse(fs.readFileSync(file, 'utf8')) as number[][];
  };
  const photos: HdPhoto[] = [photoOf('man', 'man', read('man')), photoOf('neon', 'neon', read('neon'))];
  for (const set of ['mosB', 'mosC', 'mosD']) {
    const pr = read(set);
    for (let t = 0; t < 8; t++) {
      if (TILE[t] === 'tent') continue;
      const sub = pr.filter((p) => p[8] === t);
      if (sub.length > 300) photos.push(photoOf(`${set}:${TILE[t]}`, set, sub));
    }
  }
  photos.push(photoOf('dragon', 'dragon', read('dragon')));
  return photos;
}

/** bench: the mean gap (OKLab × 100) from Huedini's result per cell, weighted by the cell's pixels, over the 24 pairs. */
export function bench({ G, looks }: Ctx): string[] {
  const photos = readPairs();
  const lin = new Float64Array(3), o = new Float64Array(3), l = new Float64Array(3);
  const enc = (x: ArrayLike<number>) => { G.oklabToLinear(x[0], x[1], x[2], lin); return [0, 1, 2].map((c) => G.srgbEncode(Math.min(1, Math.max(0, lin[c])))); };
  for (const [name, params] of looks) {
    let sab = 0, sl = 0, sall = 0, n = 0;
    for (const p of photos) {
      const sw = HEX[p.set].map((h) => ({ ...G.hexToOklch(h), share: 1 / 6 }));
      const photo = Float32Array.from(p.px.flatMap((x) => enc(x)));
      const g = G.makeGrade(sw, params, photo);
      const tot = p.cells.reduce((t, c) => t + c.n, 0);
      let eab = 0, el = 0, e = 0;
      for (const c of p.cells) {
        let a = 0, b = 0, L = 0;
        for (const x of c.x) { const v = enc(x); G.gradeSrgb(g, v[0], v[1], v[2], 1, o); G.linearToOklab(G.srgbDecode(o[0]), G.srgbDecode(o[1]), G.srgbDecode(o[2]), l); L += l[0]; a += l[1]; b += l[2]; }
        L /= c.x.length; a /= c.x.length; b /= c.x.length;
        const w = c.n / tot;
        eab += w * 100 * Math.hypot(a - c.h[1], b - c.h[2]); el += w * 100 * Math.abs(L - c.h[0]); e += w * 100 * Math.hypot(L - c.h[0], a - c.h[1], b - c.h[2]);
      }
      sab += eab; sl += el; sall += e; n++;
    }
    console.log(name.padEnd(12), `colour ${(sab / n).toFixed(2)}  light ${(sl / n).toFixed(2)}  whole ${(sall / n).toFixed(2)}`);
  }
  return [];
}

/**
 * alloc: does Huedini keep a photo's colours apart, each on its own swatch,
 * where ours blends? Per pair and on average: spread (weighted mean pairwise
 * a/b distance), pairs ≥ 8 apart that end within 3, swatches used, chroma.
 */
export function alloc({ G, params, quiet }: Ctx): string[] {
  const photos = readPairs();
  const lin = new Float64Array(3), o = new Float64Array(3), l = new Float64Array(3);
  const enc = (x: ArrayLike<number>) => { G.oklabToLinear(x[0], x[1], x[2], lin); return [0, 1, 2].map((c) => G.srgbEncode(Math.min(1, Math.max(0, lin[c])))); };
  const prm = { ...G.DEFAULT_PARAMS, ...params };
  const tot = { sp: [0, 0, 0], merged: [0, 0], used: [0, 0, 0], same: 0, dist: [0, 0], C: [0, 0, 0], n: 0 };
  const rows: string[] = [];
  for (const p of photos) {
    const sw = p.pal.map(([L, a, b]) => ({ L, C: Math.hypot(a, b), H: ((Math.atan2(b, a) * 180 / Math.PI) + 360) % 360, share: 1 / 6 }));
    const photo = Float32Array.from(p.px.flatMap((x) => enc(x)));
    const g = G.makeGrade(sw, prm, photo);
    const cells = p.cells.map((c) => {
      const m = [0, 0, 0], u = [0, 0, 0];
      for (const x of c.x) { m[0] += x[0]; m[1] += x[1]; m[2] += x[2]; const v = enc(x); G.gradeSrgb(g, v[0], v[1], v[2], 1, o); G.linearToOklab(G.srgbDecode(o[0]), G.srgbDecode(o[1]), G.srgbDecode(o[2]), l); u[0] += l[0]; u[1] += l[1]; u[2] += l[2]; }
      const k = c.x.length;
      return { n: c.n, orig: m.map((v) => v / k), hue: [...c.h], ours: u.map((v) => v / k) };
    });
    const W = cells.reduce((t, c) => t + c.n, 0);
    const ab = (x: number[], y: number[]) => 100 * Math.hypot(x[1] - y[1], x[2] - y[2]);
    type Key = 'orig' | 'hue' | 'ours';
    const spread = (key: Key) => { let s = 0, w = 0; for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) { const ww = cells[i].n * cells[j].n; s += ww * ab(cells[i][key], cells[j][key]); w += ww; } return s / w; };
    const sp = [spread('orig'), spread('hue'), spread('ours')];
    let apart = 0; const mg = [0, 0];
    for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) { const ww = cells[i].n * cells[j].n; if (ab(cells[i].orig, cells[j].orig) < 8) continue; apart += ww; if (ab(cells[i].hue, cells[j].hue) < 3) mg[0] += ww; if (ab(cells[i].ours, cells[j].ours) < 3) mg[1] += ww; }
    const near = (x: number[]) => { let b = -1, d = Infinity; p.pal.forEach((s, j) => { const e = Math.hypot(x[0] - s[0], x[1] - s[1], x[2] - s[2]); if (e < d) { d = e; b = j; } }); return [b, d * 100]; };
    const eff = (key: Key) => { const u = new Array<number>(p.pal.length).fill(0); for (const c of cells) u[near(c[key])[0]] += c.n / W; return Math.exp(-u.reduce((t, v) => t + (v > 0 ? v * Math.log(v) : 0), 0)); };
    const used = [eff('orig'), eff('hue'), eff('ours')];
    let same = 0, dh = 0, dou = 0;
    for (const c of cells) { const a = near(c.hue), b = near(c.ours); if (a[0] === b[0]) same += c.n / W; dh += a[1] * c.n / W; dou += b[1] * c.n / W; }
    const chroma = (key: Key) => cells.reduce((t, c) => t + 100 * Math.hypot(c[key][1], c[key][2]) * c.n / W, 0);
    const C = [chroma('orig'), chroma('hue'), chroma('ours')];
    rows.push(`${p.name.padEnd(16)} spread ${sp.map((v) => v.toFixed(1)).join(' / ')}  merged H ${(100 * mg[0] / (apart || 1)).toFixed(0)}% us ${(100 * mg[1] / (apart || 1)).toFixed(0)}%  swatches ${used.map((v) => v.toFixed(1)).join(' / ')}  same ${(100 * same).toFixed(0)}%  to swatch H ${dh.toFixed(1)} us ${dou.toFixed(1)}  C ${C.map((v) => v.toFixed(1)).join(' / ')}`);
    for (let k = 0; k < 3; k++) { tot.sp[k] += sp[k] / sp[0]; tot.used[k] += used[k]; tot.C[k] += C[k] / C[0]; }
    tot.merged[0] += mg[0] / (apart || 1); tot.merged[1] += mg[1] / (apart || 1); tot.same += same; tot.dist[0] += dh; tot.dist[1] += dou; tot.n++;
  }
  if (!quiet) console.log(rows.join('\n'));
  const n = tot.n;
  console.log(`\nMEAN over ${n}  (original / Huedini / ours)\n spread kept    ${tot.sp.map((v) => (v / n).toFixed(2)).join(' / ')}\n chroma kept    ${tot.C.map((v) => (v / n).toFixed(2)).join(' / ')}\n merged pairs   Huedini ${(100 * tot.merged[0] / n).toFixed(1)}%  ours ${(100 * tot.merged[1] / n).toFixed(1)}%\n swatches used  ${tot.used.map((v) => (v / n).toFixed(2)).join(' / ')}  (effective number, of 6)\n same nearest swatch as Huedini  ${(100 * tot.same / n).toFixed(0)}%\n distance to nearest swatch  Huedini ${(tot.dist[0] / n).toFixed(1)}  ours ${(tot.dist[1] / n).toFixed(1)}`);
  return [];
}
