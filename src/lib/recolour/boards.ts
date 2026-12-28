import { oklchToHex } from '../colour-search';
import type { Manifest } from '../types';

// "From Inspiration" (the overhaul's W7): every Inspiration picture with
// colours, as Recolour's strip shows them under your photo. Both pages that
// have the sheet pass the list (components/Recolour.astro's `boards`), made
// here from the board's manifest. The mapping is pure, so it is tested here
// (boards.test.ts).

export interface RecolourBoard {
  id: string;
  /** The picture's file name, which the title is made from. */
  name: string;
  /** Its colours as the viewer's bar has them: "#rrggbb:share,…". */
  swatches: string;
  /** Its picture for the panel: the smallest derivative at least THUMB_WIDTH wide, else the largest. */
  thumb: string;
  /** Its width over its height. */
  ar: number;
}

/** Wide enough for the panel's picture at its largest (400 px, at 2×). */
export const THUMB_WIDTH = 800;

/** Every picture on the board with at least one colour, in the board's order. */
export function boardsOf(manifest: Pick<Manifest, 'chapters'>): RecolourBoard[] {
  return manifest.chapters.flatMap((ch) => ch.photos).filter((p) => (p.palette?.length ?? 0) > 0).map((p) => {
    const sizes = [...p.derivatives].sort((a, b) => a.width - b.width);
    const thumb = sizes.find((d) => d.width >= THUMB_WIDTH) ?? sizes[sizes.length - 1];
    return {
      id: p.id,
      name: p.filename,
      // As the board's own frames carry them (inspiration.astro's data-swatches).
      swatches: (p.palette ?? []).map((s) => `${oklchToHex(s)}:${s.share}`).join(','),
      thumb: thumb?.avif ?? '',
      ar: p.width > 0 && p.height > 0 ? p.width / p.height : 1.5,
    };
  });
}

/** The board's pictures with colours, from its manifest. */
export async function recolourBoards(): Promise<RecolourBoard[]> {
  // Only here: the board's module brings the ingest pipeline with it.
  const { readInspManifest } = await import('../inspiration');
  return boardsOf(await readInspManifest());
}
