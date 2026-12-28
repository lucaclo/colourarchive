// Round the sun: the glow's chroma by band of light (a halo is a ring brighter
// in colour than either side of it, which the original doesn't have), and the
// lime a partial mix between yellow and teal passes through.
import sharp from 'sharp';
import { boardAt, chooseSun, type Ctx, readBoards } from './data.ts';

/** halo [board=4]: mean output chroma of the sun photo's bright, coloured pixels (L ≥ 0.6, C ≥ 0.04), band by band of light. */
export async function halo({ G, looks, photo, positional }: Ctx): Promise<string[]> {
  const boards = readBoards();
  const bi = Number(positional[0] ?? 4);
  const pal = boardAt(boards, bi);
  const sun = await chooseSun(photo);
  console.log(`Photo: ${sun.from}`);
  const f = sun.files[0];
  const { data } = await sharp(f).rotate().resize({ height: 400 }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const small = Float32Array.from(await sharp(f).rotate().resize(64, 64, { fit: 'inside' }).removeAlpha().toColourspace('srgb').raw().toBuffer(), (v) => v / 255);
  const lab = (r: number, g: number, b: number) => G.linearToOklab(G.srgbDecode(r), G.srgbDecode(g), G.srgbDecode(b), new Float64Array(3));
  const edges = [0.6, 0.66, 0.72, 0.78, 0.84, 0.88, 0.92, 0.95, 0.98, 1.01];
  const rows: string[] = [`L band      ${edges.slice(0, -1).map((e, i) => `${e.toFixed(2)}–${edges[i + 1].toFixed(2)}`.padStart(10)).join('')}`];
  for (const [name, prm] of [['Original', null] as const, ...looks]) {
    const g = prm ? G.makeGrade(pal, prm, small) : null;
    const sum = new Float64Array(edges.length), n = new Float64Array(edges.length); const o = new Float64Array(3);
    for (let i = 0; i < data.length; i += 3) {
      const r = data[i] / 255, gg = data[i + 1] / 255, b = data[i + 2] / 255; const x = lab(r, gg, b);
      if (x[0] < edges[0] || Math.hypot(x[1], x[2]) < 0.04) continue;
      const k = edges.findIndex((e, j) => x[0] >= e && x[0] < edges[j + 1]); if (k < 0) continue;
      if (g) G.gradeSrgb(g, r, gg, b, 1, o); else o.set([r, gg, b]);
      const y = lab(o[0], o[1], o[2]); sum[k] += Math.hypot(y[1], y[2]); n[k]++;
    }
    rows.push(`${name.padEnd(12)}${edges.slice(0, -1).map((_, k) => (n[k] ? (sum[k] / n[k]).toFixed(3) : '·').padStart(10)).join('')}`);
  }
  console.log(`board ${bi}, mean chroma by light band of the sun photo's bright coloured pixels`);
  console.log(rows.join('\n'));
  return [];
}

/** lime [board=11]: the sun photo's pixels the grade turns lime (h 112–160°, C > 0.02), and where they came from. `--lmin` keeps only lighter ones. */
export async function lime({ G, params, photo, positional, lmin }: Ctx): Promise<string[]> {
  const boards = readBoards();
  const bi = Number(positional[0] ?? 11);
  const sw = boardAt(boards, bi).map((s) => ({ L: s.L, C: s.C, H: s.H, share: s.share }));
  const sun = await chooseSun(photo);
  console.log(`Photo: ${sun.from}`);
  console.log('board', bi, sw.map((s) => `L${s.L.toFixed(2)} C${s.C.toFixed(3)} h${s.H | 0} ${(s.share * 100) | 0}%`).join(' | '));
  const file = sun.files[0];
  const full = await sharp(file).rotate().resize({ height: 640 }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const small = await sharp(file).rotate().resize({ height: 64 }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const g = G.makeGrade(sw, params, Float32Array.from(small.data, (v) => v / 255));
  const lab = new Float64Array(3), o = new Float64Array(3), lo = new Float64Array(3);
  const toLab = (r: number, gg: number, b: number, out: Float64Array) => G.linearToOklab(G.srgbDecode(r), G.srgbDecode(gg), G.srgbDecode(b), out);
  let n = 0, limes = 0; const hist = new Map<string, number>();
  for (let i = 0; i < full.data.length; i += 3 * 3) {
    const r = full.data[i] / 255, gg = full.data[i + 1] / 255, b = full.data[i + 2] / 255;
    toLab(r, gg, b, lab);
    G.gradeSrgb(g, r, gg, b, 1, o);
    toLab(o[0], o[1], o[2], lo);
    n++;
    const C = Math.hypot(lo[1], lo[2]); const H = (Math.atan2(lo[2], lo[1]) * 180 / Math.PI + 360) % 360;
    if (lab[0] > (lmin ?? 0) && C > 0.02 && H > 112 && H < 160) {
      limes++;
      const Ci = Math.hypot(lab[1], lab[2]), Hi = (Math.atan2(lab[2], lab[1]) * 180 / Math.PI + 360) % 360;
      const k = `in L${(Math.round(lab[0] * 20) / 20).toFixed(2)} C${(Math.round(Ci * 50) / 50).toFixed(2)} h${Math.round(Hi / 10) * 10} → h${Math.round(H / 10) * 10} C${(Math.round(C * 100) / 100).toFixed(2)}`;
      hist.set(k, (hist.get(k) ?? 0) + 1);
    }
  }
  console.log(`lime pixels ${limes} of ${n} (${(100 * limes / n).toFixed(2)}%)`);
  console.log([...hist].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${v}\t${k}`).join('\n'));
  return [];
}
