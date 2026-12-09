// Whether a moving cover's subject actually moves. Vision lifts a subject from
// every frame on its own, so a subject that stands still (a pagoda, a facade) still
// comes back a little different each time: an edge that flickers, a wing that drops
// out for a frame. Drawn in front of the title, that flicker takes letters away for no
// reason anyone can see. So the cover video's masks are read back once, small, and
// judged: a subject whose outline mostly stays where it is counts as still, and the
// cover reveals its title instead (lib/ui/title-reveal.ts).
//
// Measured on the cover video itself, picture over masks, at MEASURE_WIDTH:
//   motion  how much the picture changes under the subject over a tenth of a second,
//           in gray levels (0–255): a tram crossing the street changes it by ~17, a
//           snowy pagoda by ~1.4 (only the snow). Its mask may flicker all it likes;
//           what's under it doesn't move. Still: under MAX_MOTION.
//   steady  the share of the mean subject that is subject in nearly every frame
//           (STEADY_FRAMES), kept for the log.
//
// The steady part, kept as `solid`, is what the title slides out from behind; only
// pieces of a fair size, so a stray speck never makes a solid subject.
//
// Pure, so it's tested on its own; cover.ts feeds it frames from ffmpeg.

/** The masks are measured this many pixels wide. */
export const MEASURE_WIDTH = 256;
/** On in at least this share of frames: part of the steady subject. */
export const STEADY_FRAMES = 0.9;
/** The picture is compared this many seconds apart. */
export const MOTION_GAP_S = 0.1;
/** Still: the picture under the subject changes by less than this, in gray levels. */
export const MAX_MOTION = 5;
/** A piece of the solid subject is at least this share of the frame. */
export const MIN_PIECE = 0.004;
/** The solid subject is at least this share of the frame, or there's none. */
export const MIN_SOLID = 0.01;

export interface Stillness {
  frames: number;
  /** Gray levels (see above). */
  motion: number;
  /** 0–1 (see above). */
  steady: number;
  still: boolean;
  /** The steady subject, 0 or 255 per pixel, w × h; null when there's none worth sliding behind. */
  solid: Uint8Array | null;
  width: number;
  height: number;
}

/** Keeps only the 4-connected pieces of `on` at least `min` pixels big. */
export function keepPieces(on: Uint8Array, w: number, h: number, min: number): Uint8Array {
  const out = new Uint8Array(w * h);
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const piece: number[] = [];
  for (let start = 0; start < on.length; start++) {
    if (!on[start] || seen[start]) continue;
    piece.length = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      piece.push(i);
      const x = i % w;
      const next = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
      for (const j of next) {
        if (j >= 0 && j < on.length && on[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    if (piece.length >= min) for (const i of piece) out[i] = 255;
  }
  return out;
}

/**
 * Judges a cover video's frames, each the picture (w × h, gray) over its mask (w × h,
 * subject over 127), at `fps`. Frames with no subject are left out of the mean, but
 * count against `steady`. No subject in any frame: not still, no solid.
 */
export function judge(frames: Uint8Array[], w: number, h: number, fps: number): Stillness {
  const n = frames.length;
  const size = w * h;
  const counts = new Uint16Array(size);
  let area = 0;
  let withSubject = 0;
  for (const f of frames) {
    let sum = 0;
    for (let i = 0; i < size; i++) {
      if (f[size + i] > 127) {
        counts[i]++;
        sum++;
      }
    }
    if (sum) withSubject++;
    area += sum;
  }
  if (!withSubject) return { frames: n, motion: 0, steady: 0, still: false, solid: null, width: w, height: h };
  const mean = area / withSubject;

  // The picture's change under the subject (in either frame), frames `gap` apart.
  const gap = Math.max(1, Math.round(fps * MOTION_GAP_S));
  let diff = 0;
  let under = 0;
  for (let k = gap; k < n; k++) {
    const a = frames[k - gap];
    const b = frames[k];
    for (let i = 0; i < size; i++) {
      if (a[size + i] > 127 || b[size + i] > 127) {
        diff += Math.abs(a[i] - b[i]);
        under++;
      }
    }
  }
  const motion = under ? diff / under : 0;

  const need = Math.ceil(n * STEADY_FRAMES);
  const core = new Uint8Array(size);
  let coreArea = 0;
  for (let i = 0; i < size; i++) {
    if (counts[i] >= need) {
      core[i] = 1;
      coreArea++;
    }
  }
  const steady = mean ? Math.min(1, coreArea / mean) : 0;
  const kept = keepPieces(core, w, h, Math.max(1, Math.round(MIN_PIECE * size)));
  let keptArea = 0;
  for (let i = 0; i < size; i++) if (kept[i]) keptArea++;
  const solid = keptArea >= MIN_SOLID * size ? kept : null;
  return { frames: n, motion, steady, still: motion < MAX_MOTION, solid, width: w, height: h };
}

/** The measuring size for a w × h mask: MEASURE_WIDTH wide, an even height, never wider than it is. */
export function measureSize(w: number, h: number): { width: number; height: number } {
  const width = Math.min(MEASURE_WIDTH, w);
  const height = Math.max(2, 2 * Math.round((h * width) / w / 2));
  return { width, height };
}

/** Splits a stream of raw gray frames into frames of `frameBytes`, handing each to `take`. */
export function frameSplitter(frameBytes: number, take: (frame: Uint8Array) => void): (chunk: Buffer) => void {
  let buf: Buffer = Buffer.alloc(0);
  return (chunk) => {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    while (buf.length >= frameBytes) {
      take(new Uint8Array(buf.subarray(0, frameBytes)));
      buf = buf.subarray(frameBytes);
    }
  };
}
