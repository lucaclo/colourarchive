// The 33³ table against the grade it is baked from: what the preview, the LUT
// and the Image read is the table, so where it strays from the grade between
// its points the file isn't the grade.
import { bakeTable, lookup } from '../../src/lib/recolour/table.ts';
import { boardAt, choosePhotos, type Ctx, overLimit, readBoards, small64 } from './data.ts';

/** smooth: the table's worst gap from the grade, over every board × photo. */
export const TABLE_LIMIT = 2.5;

/** smooth: 3,000 random colours per board × (no photo, then each of the first three photos). `--only <board>`. */
export async function smooth({ G, params, photos, only }: Ctx): Promise<string[]> {
  const boards = readBoards();
  if (only !== undefined) boardAt(boards, only);
  const chosen = await choosePhotos(photos, 3);
  console.log(`Photos: ${chosen.files.length}, ${chosen.from}; boards: ${only === undefined ? boards.length : `board ${only}`}`);
  const samples = await Promise.all(chosen.files.map(small64));
  const lab = (r: number, g: number, b: number) => G.linearToOklab(G.srgbDecode(r), G.srgbDecode(g), G.srgbDecode(b), new Float64Array(3));
  let worstAll = 0; const rows: string[] = [];
  for (const [bi, b] of boards.entries()) if (only === undefined || bi === only) for (const [k, smp] of [undefined, ...samples].entries()) {
    const g = G.makeGrade(b.map((s) => ({ L: s.L, C: s.C, H: s.H, share: s.share })), params, smp);
    const t = bakeTable(g, 1); let s = 11; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const o1 = new Float64Array(3), o2 = new Float64Array(3); const e: number[] = [];
    for (let i = 0; i < 3000; i++) { const c = [rnd(), rnd(), rnd()]; G.gradeSrgb(g, c[0], c[1], c[2], 1, o1); lookup(t, c[0], c[1], c[2], o2); const x = lab(o1[0], o1[1], o1[2]), y = lab(o2[0], o2[1], o2[2]); e.push(100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])); }
    e.sort((p, q) => q - p); worstAll = Math.max(worstAll, e[0]);
    if (e[0] > TABLE_LIMIT) rows.push(`board ${bi} ${k ? `photo ${k - 1}` : 'no photo'}: p99 ${e[30].toFixed(2)} worst ${e[0].toFixed(2)}`);
  }
  console.log(rows.join('\n') || `all under ${TABLE_LIMIT}`);
  console.log('worst overall', worstAll.toFixed(2));
  return overLimit('smooth: worst table gap', worstAll, TABLE_LIMIT);
}
