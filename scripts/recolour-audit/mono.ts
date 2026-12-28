// A one-hue board on a colourful photo: how much of the photo's own colour
// survives. Separation handing back each colour's whole offset re-made the
// photo's hues under a sepia board; on a one-hue board one hue is the look.
import type { Ctx } from './data.ts';

/** mono: a sepia board and a one-teal board on 2,000 made-up colours (every hue, L 0.3–0.8, C 0.03–0.15). No archive photos. */
export function mono({ G, params }: Ctx): string[] {
  const SEPIA = [
    { L: 0.25, C: 0.04, H: 60, share: 0.25 }, { L: 0.45, C: 0.06, H: 65, share: 0.3 },
    { L: 0.65, C: 0.07, H: 70, share: 0.25 }, { L: 0.85, C: 0.05, H: 75, share: 0.2 },
  ];
  const ONE = [{ L: 0.55, C: 0.1, H: 200, share: 1 }];
  const enc = (L: number, C: number, H: number) => {
    const lin = G.oklabToLinear(L, C * Math.cos((H * Math.PI) / 180), C * Math.sin((H * Math.PI) / 180), new Float64Array(3));
    return [...lin].map((v) => G.srgbEncode(Math.min(1, Math.max(0, v))));
  };
  const px: number[][] = [];
  let s = 3; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < 2000; i++) px.push(enc(0.3 + 0.5 * rnd(), 0.03 + 0.12 * rnd(), 360 * rnd()));
  const photo = Float32Array.from(px.flat());
  const lab = (r: number, g: number, b: number) => G.linearToOklab(G.srgbDecode(r), G.srgbDecode(g), G.srgbDecode(b), new Float64Array(3));
  for (const [name, board, hue] of [['sepia', SEPIA, 67], ['one teal', ONE, 200]] as const) {
    const g = G.makeGrade(board, params, photo);
    const out = new Float64Array(3);
    let off = 0, n = 0, far = 0;
    for (const c of px.slice(0, 600)) {
      G.gradeSrgb(g, c[0], c[1], c[2], 1, out);
      const x = lab(out[0], out[1], out[2]);
      const C = Math.hypot(x[1], x[2]);
      if (C < 0.02) continue;
      const h = ((Math.atan2(x[2], x[1]) * 180) / Math.PI + 360) % 360;
      const gap = Math.abs(((h - hue + 540) % 360) - 180);
      off += gap; n++; if (gap > 60) far++;
    }
    console.log(JSON.stringify(params).padEnd(14), name.padEnd(9), 'mean hue gap from board', (off / n).toFixed(1), '°, share > 60° off', (far / n * 100).toFixed(0) + '%');
  }
  return [];
}
