// Skin through every photo × board grade, as the baked table ships it: how far
// its hue drifts, how much leaves skin's hues, how much chroma it keeps.
import { samplePhoto } from '../../src/lib/recolour/preset.ts';
import { bakeTable, lookup } from '../../src/lib/recolour/table.ts';
import { choosePhotos, type Ctx, readBoards } from './data.ts';

/** skin: a grid of skin colours (OKLCh L .45–.80, C .04–.11, h 40–70) through each grade's table (the first six photos). */
export async function skin({ G, params, photos }: Ctx): Promise<string[]> {
  const boards = readBoards();
  const chosen = await choosePhotos(photos, 6);
  console.log(`Photos: ${chosen.files.length}, ${chosen.from}; boards: ${boards.length}`);
  const hueGap = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
  const l = new Float64Array(3), o = new Float64Array(3);
  const lchOf = (r: number, g: number, b: number) => { G.linearToOklab(G.srgbDecode(r), G.srgbDecode(g), G.srgbDecode(b), l); return [l[0], Math.hypot(l[1], l[2]), ((Math.atan2(l[2], l[1]) * 180) / Math.PI + 360) % 360]; };
  const fromLch = (L: number, C: number, H: number) => { const lin = new Float64Array(3); G.oklabToLinear(L, C * Math.cos(H * Math.PI / 180), C * Math.sin(H * Math.PI / 180), lin); if (lin.some((v) => v < 0 || v > 1)) return null; return [...lin].map((v) => G.srgbEncode(v)); };
  const grid: number[][] = [];
  for (let L = 0.45; L <= 0.81; L += 0.07) for (let C = 0.04; C <= 0.111; C += 0.035) for (let H = 40; H <= 70; H += 10) { const c = fromLch(L, C, H); if (c) grid.push(c); }
  const drifts: number[] = [], ratios: number[] = [], rowOff: number[] = [], rowDrift: number[] = [], dL: number[] = [];
  const offRows: string[] = [];
  let greys = 0;
  for (const [k, file] of chosen.files.entries()) {
    const sample = await samplePhoto(file, 4096);
    const enc = Float32Array.from(sample.linear, (v: number) => G.srgbEncode(v));
    for (let bi = 0; bi < boards.length; bi++) {
      const t = bakeTable(G.makeGrade(boards[bi], params, enc), 1);
      let out = 0, sum = 0;
      for (const c of grid) {
        const a = lchOf(c[0], c[1], c[2]); lookup(t, c[0], c[1], c[2], o); const b = lchOf(o[0], o[1], o[2]);
        // Hue only where it still has one: a grey board's black and white is no drift.
        const d = b[1] < 0.02 ? 0 : hueGap(a[2], b[2]); if (b[1] >= 0.02) drifts.push(d); else greys++; sum += d; ratios.push(b[1] / a[1]); dL.push(b[0] - a[0]);
        if (b[1] > 0.03 && (b[2] < 20 || b[2] > 95)) out++;
      }
      rowOff.push(out / grid.length); rowDrift.push(sum / grid.length);
      if (out / grid.length > 0.05) offRows.push(`photo ${k}/b${bi} ${(100 * out / grid.length).toFixed(0)}%`);
    }
  }
  const q = (v: number[], p: number) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  console.log(`skin hue drift (all colours): median ${q(drifts, 0.5).toFixed(1)}°, p90 ${q(drifts, 0.9).toFixed(1)}°, worst ${Math.max(...drifts).toFixed(1)}°`);
  console.log(`per grade mean drift: median ${q(rowDrift, 0.5).toFixed(1)}°, p90 ${q(rowDrift, 0.9).toFixed(1)}°`);
  console.log(`chroma kept: p10 ${q(ratios, 0.1).toFixed(2)}, median ${q(ratios, 0.5).toFixed(2)}, p90 ${q(ratios, 0.9).toFixed(2)}; lightness change p10 ${q(dL, 0.1).toFixed(3)} p90 ${q(dL, 0.9).toFixed(3)}`);
  console.log(`skin turned grey: ${greys} colours (grey boards: ${boards.filter((b) => Math.max(...b.map((s) => s.C)) < 0.03).length})`);
  console.log(`grades pushing over 5% of skin out of skin hues: ${offRows.length} of ${rowOff.length}${offRows.length ? ' — ' + offRows.slice(0, 14).join(', ') : ''}`);
  return [];
}
