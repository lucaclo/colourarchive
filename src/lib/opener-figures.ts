/**
 * Each colour chapter's opener figure (#220): one photo's subject, cut out, standing
 * in front of the chapter's name. The photo is Luca's pick ("Opener figure" in the
 * viewer's Chapter menu), else the chapter's first still, in its order, with a
 * single clear subject: worth cutting by #209's rule (`stillWorthCutting`), and
 * then `clearSubject`. Moving photos are passed over: their own cover video does
 * that job. A pick by hand needs only a subject.
 *
 * Made on the Mac, never asked for by a page: masks are lifted lazily, a chapter
 * at a time, in the background the first time the Archive is drawn for an order
 * of photos (`walkOpenerFigures`), and the page shows what's already made. The
 * choice is kept in `opener-figures.json` (private, like the cover); the figure
 * itself, `<id>-figure.avif`, belongs to its photo (`photo.figure`), goes with it
 * and is published with the site.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { readManifest, setFigure } from './manifest';
import { IMG_DIR, OPENER_FIGURES_PATH, imgUrl } from './paths';
import type { Chapter, Manifest, Photo } from './types';
import { makeCoverMask, maskSource } from './motion/cover-mask';
import { oneAtATime } from './motion/store';

export const figureName = (id: string): string => `${id}-figure.avif`;

/** The figure's tall side at most: three times the tallest it's drawn on a phone (~400 px). */
export const FIGURE_MAX = 1200;
/** Alpha below this is the mask's soft fringe, not the subject. */
export const TRIM_THRESHOLD = 24;
/** Room kept round the subject, as a share of its box's longer side. */
export const TRIM_MARGIN = 0.04;

/** What makes a found subject a clear figure (a pick by hand only needs a subject). */
export const CLEAR = {
  /** One subject: its largest piece holds this share of the lifted area. */
  onePiece: 0.8,
  /** Whole in the picture but for its foot: no closer than this share to the left, right or top edge. */
  edge: 0.005,
  /** Drawn sharp: at least this many pixels tall in the photo it's cut from. */
  minHeight: 480,
  /** It stands: no wider than this over its height. */
  maxAspect: 1.25,
};

/** The share of the lifted area in its largest piece (8-connected), on a grid ≤ 256 wide. */
export function largestPiece(alpha: Uint8Array, w: number, h: number, threshold = TRIM_THRESHOLD): number {
  const k = Math.max(1, Math.ceil(w / 256));
  const gw = Math.ceil(w / k), gh = Math.ceil(h / k);
  const on = new Uint8Array(gw * gh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] >= threshold) on[Math.floor(y / k) * gw + Math.floor(x / k)] = 1;
  const seen = new Uint8Array(gw * gh);
  let total = 0, best = 0;
  const stack: number[] = [];
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || seen[i]) continue;
    let size = 0;
    seen[i] = 1;
    stack.push(i);
    while (stack.length) {
      const j = stack.pop()!;
      size++;
      const x = j % gw, y = (j - x) / gw;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const n = ny * gw + nx;
        if (on[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
      }
    }
    total += size;
    if (size > best) best = size;
  }
  return total ? best / total : 0;
}

/**
 * A single clear subject, for a figure found on its own: one piece, whole in the
 * picture but for where it stands (cut by the foot is fine; by a side or the top, a
 * hard straight edge), tall enough in the photo to draw sharp, and standing rather
 * than lying. The mask is `w` × `h`; `photoHeight` is the height of the photo the
 * figure is cut from.
 */
export function clearSubject(alpha: Uint8Array, w: number, h: number, photoHeight: number): boolean {
  const box = trimBox(alpha, w, h, { margin: 0 });
  if (!box) return false;
  const ex = Math.max(1, Math.round(w * CLEAR.edge)), ey = Math.max(1, Math.round(h * CLEAR.edge));
  const inside = box.left >= ex && box.top >= ey && box.left + box.width <= w - ex;
  return inside
    && (box.height / h) * photoHeight >= CLEAR.minHeight
    && box.width / box.height <= CLEAR.maxAspect
    && largestPiece(alpha, w, h) >= CLEAR.onePiece;
}

export interface Box { left: number; top: number; width: number; height: number }

/**
 * The subject's box in a `w` × `h` alpha plane (one byte a pixel), grown by `margin`
 * (a share of its longer side) and kept inside the frame. null: nothing there.
 */
export function trimBox(alpha: Uint8Array, w: number, h: number, opts: { threshold?: number; margin?: number } = {}): Box | null {
  const threshold = opts.threshold ?? TRIM_THRESHOLD;
  const margin = opts.margin ?? TRIM_MARGIN;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (alpha[row + x] < threshold) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  const pad = Math.round(Math.max(x1 - x0 + 1, y1 - y0 + 1) * margin);
  const left = Math.max(0, x0 - pad);
  const top = Math.max(0, y0 - pad);
  const right = Math.min(w, x1 + 1 + pad);
  const bottom = Math.min(h, y1 + 1 + pad);
  return { left, top, width: right - left, height: bottom - top };
}

/** A box in one frame (`from`, w × h) moved to another of the same picture (`to`). */
export function scaleBox(box: Box, from: { width: number; height: number }, to: { width: number; height: number }): Box {
  const sx = to.width / from.width;
  const sy = to.height / from.height;
  const left = Math.max(0, Math.floor(box.left * sx));
  const top = Math.max(0, Math.floor(box.top * sy));
  const right = Math.min(to.width, Math.ceil((box.left + box.width) * sx));
  const bottom = Math.min(to.height, Math.ceil((box.top + box.height) * sy));
  return { left, top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
}

/** The figure's edge taken in by this many pixels at its own size (a 3 × 3 minimum each). */
export const EDGE_ERODE = 2;
/** Then alpha under this goes and the rest is stretched to full: the faint fringe falls away, the edge stays soft. */
export const EDGE_FLOOR = 48;
/** A pixel of the edge takes its colour from the solid subject this near. */
export const EDGE_REACH = 2;

/**
 * Take in a cut-out's edge (RGBA, `w` × `h`, straight alpha): Vision's mask is soft,
 * and its outer pixels carry the background behind the subject (a pale halo off a
 * bright beach). Erode the alpha, drop its faintest fringe, and give what's left of
 * the edge the colour of the solid subject beside it. Returns a new buffer.
 */
export function tightenEdges(rgba: Uint8Array, w: number, h: number, opts: { erode?: number; floor?: number; reach?: number } = {}): Uint8Array {
  const erode = opts.erode ?? EDGE_ERODE;
  const floor = opts.floor ?? EDGE_FLOOR;
  const reach = opts.reach ?? EDGE_REACH;
  const out = Uint8Array.from(rgba);
  let alpha = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) alpha[i] = rgba[i * 4 + 3];
  for (let pass = 0; pass < erode; pass++) {
    const next = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let m = 255;
        // Clamped at the frame: a subject cut by the picture's foot keeps that edge.
        for (let dy = -1; dy <= 1; dy++) {
          const row = Math.min(h - 1, Math.max(0, y + dy)) * w;
          for (let dx = -1; dx <= 1; dx++) m = Math.min(m, alpha[row + Math.min(w - 1, Math.max(0, x + dx))]);
        }
        next[y * w + x] = m;
      }
    }
    alpha = next;
  }
  for (let i = 0; i < w * h; i++) alpha[i] = alpha[i] <= floor ? 0 : Math.round(((alpha[i] - floor) * 255) / (255 - floor));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      out[i * 4 + 3] = alpha[i];
      if (alpha[i] === 0 || alpha[i] >= 250) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -reach; dy <= reach; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -reach; dx <= reach; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const j = yy * w + xx;
          if (alpha[j] < 250) continue;
          r += rgba[j * 4]; g += rgba[j * 4 + 1]; b += rgba[j * 4 + 2]; n++;
        }
      }
      if (n) {
        out[i * 4] = Math.round(r / n);
        out[i * 4 + 1] = Math.round(g / n);
        out[i * 4 + 2] = Math.round(b / n);
      }
    }
  }
  return out;
}

export type FigureCandidate =Pick<Photo, 'id' | 'motion' | 'coverMask'>;
export type FigurePick =
  | { kind: 'figure'; id: string; picked: boolean }
  | { kind: 'ask'; id: string } // its mask isn't lifted yet: lift it, then ask again
  | { kind: 'none' };

/**
 * Which photo a chapter's opener shows, from its photos in order: Luca's pick when
 * it's a still in this chapter with a subject, else the first still with one.
 * Stills not checked yet are asked for in order, so masks are lifted only as far
 * as the first subject. `skip`: photos that couldn't be checked this time.
 */
export function pickFigure(photos: readonly FigureCandidate[], pick?: string | null, skip: ReadonlySet<string> = new Set()): FigurePick {
  const chosen = pick ? photos.find((p) => p.id === pick && !p.motion && !skip.has(p.id)) : undefined;
  if (chosen?.coverMask) return { kind: 'figure', id: chosen.id, picked: true };
  if (chosen && chosen.coverMask === undefined) return { kind: 'ask', id: chosen.id };
  for (const p of photos) {
    if (p.motion || skip.has(p.id)) continue;
    if (p.coverMask === undefined) return { kind: 'ask', id: p.id };
    if (p.coverMask) return { kind: 'figure', id: p.id, picked: false };
  }
  return { kind: 'none' };
}

// --- The kept choice ---------------------------------------------------------

export interface OpenerFigures {
  /** Chapter key → the photo Luca picked. */
  picks: Record<string, string>;
  /** Chapter key → the first photo with a subject, or null for none (found by the walk). */
  found: Record<string, string | null>;
}

const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const idsOnly = <T>(o: unknown, ok: (v: unknown) => v is T): Record<string, T> =>
  Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([, v]) => ok(v)));

export async function readOpenerFigures(file = OPENER_FIGURES_PATH): Promise<OpenerFigures> {
  try {
    const raw = JSON.parse(await fs.readFile(file, 'utf8')) ?? {};
    return {
      picks: idsOnly(raw.picks, isId),
      found: idsOnly(raw.found, (v): v is string | null => v === null || isId(v)),
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error('[opener] could not read', err);
    return { picks: {}, found: {} };
  }
}

let writing: Promise<unknown> = Promise.resolve();
/** Change the kept choice, one change at a time. */
export function updateOpenerFigures(change: (now: OpenerFigures) => OpenerFigures, file = OPENER_FIGURES_PATH): Promise<OpenerFigures> {
  const run = writing.then(async () => {
    const next = change(await readOpenerFigures(file));
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(next));
    await fs.rename(tmp, file);
    return next;
  });
  writing = run.catch(() => {});
  return run;
}

export interface OpenerFigure { id: string; src: string; width: number; height: number; picked: boolean }

/** What a chapter's opener shows: a made figure of the pick, else of the one found; else none. */
export function openerFigureOf(chapter: Pick<Chapter, 'key' | 'photos'>, kept: OpenerFigures): OpenerFigure | null {
  const usable = (id: string | null | undefined) => {
    const p = id ? chapter.photos.find((q) => q.id === id) : undefined;
    return p && !p.motion && p.coverMask && p.figure ? p.figure : null;
  };
  const pick = kept.picks[chapter.key];
  const picked = usable(pick);
  if (picked && pick) return { id: pick, src: picked.avif, width: picked.width, height: picked.height, picked: true };
  const found = kept.found[chapter.key];
  const auto = usable(found);
  return auto && found ? { id: found, src: auto.avif, width: auto.width, height: auto.height, picked: false } : null;
}

// --- Making a figure ---------------------------------------------------------

export type FigureOutcome =
  | { status: 'ok'; figure: NonNullable<Photo['figure']> }
  | { status: 'none' } // no subject worth cutting
  | { status: 'unclear' } // a subject, but not a clear figure (asked for `clear` only)
  | { status: 'missing' }
  | { status: 'moving' }
  | { status: 'unavailable' };

const photoOf = async (id: string) => (await readManifest()).chapters.flatMap((c) => c.photos).find((p) => p.id === id);

/**
 * A still's figure, made if it hasn't been: its mask lifted (#209) if need be, the
 * photo cut to it, trimmed to the subject with a little room, as a transparent AVIF.
 * `clear`: only for a single clear subject (`clearSubject`), as a figure found on
 * its own must be; a pick by hand needs only a subject.
 */
export function makeFigure(id: string, opts: { clear?: boolean } = {}): Promise<FigureOutcome> {
  return oneAtATime(`figure:${id}`, async (): Promise<FigureOutcome> => {
    let photo = await photoOf(id);
    if (!photo) return { status: 'missing' };
    if (photo.motion) return { status: 'moving' };
    if (photo.coverMask === undefined) {
      const lifted = await makeCoverMask(id);
      if (lifted.status !== 'ok') return lifted;
      photo = await photoOf(id);
      if (!photo) return { status: 'missing' };
    }
    if (!photo.coverMask) return { status: 'none' };
    if (photo.figure && !opts.clear) return { status: 'ok', figure: photo.figure };
    const src = maskSource(photo);
    if (!src) return { status: 'missing' };

    const maskFile = path.join(IMG_DIR, path.basename(photo.coverMask.png));
    const { data: alpha, info: m } = await sharp(maskFile).extractChannel(3).raw().toBuffer({ resolveWithObject: true });
    const box = trimBox(alpha, m.width, m.height);
    if (!box) return { status: 'none' };
    const meta = await sharp(src).metadata();
    const full = { width: meta.width ?? 0, height: meta.height ?? 0 };
    if (!full.width || !full.height) return { status: 'missing' };
    if (opts.clear && !clearSubject(alpha, m.width, m.height, full.height)) return { status: 'unclear' };
    if (photo.figure) return { status: 'ok', figure: photo.figure };
    const cut = scaleBox(box, m, full);
    const subject = await sharp(maskFile).extractChannel(3).extract(box)
      .resize(cut.width, cut.height, { fit: 'fill' }).raw().toBuffer();
    const name = figureName(id);
    const part = path.join(IMG_DIR, `.${name}.${randomUUID().slice(0, 8)}.part.avif`);
    try {
      // Two steps: sharp orders a pipeline its own way, and removeAlpha would drop the joined mask.
      const colour = await sharp(src).extract(cut).removeAlpha().toColourspace('srgb').raw().toBuffer();
      const rgba = await sharp(colour, { raw: { width: cut.width, height: cut.height, channels: 3 } })
        .joinChannel(subject, { raw: { width: cut.width, height: cut.height, channels: 1 } })
        .raw().toBuffer();
      const sized = await sharp(rgba, { raw: { width: cut.width, height: cut.height, channels: 4 } })
        .resize(FIGURE_MAX, FIGURE_MAX, { fit: 'inside', withoutEnlargement: true })
        .raw().toBuffer({ resolveWithObject: true });
      // At the size it's kept: the mask's soft fringe, which carries the background, taken in.
      const { width: fw, height: fh } = sized.info;
      const made = await sharp(tightenEdges(sized.data, fw, fh), { raw: { width: fw, height: fh, channels: 4 } })
        .avif({ quality: 62, effort: 4 })
        .toFile(part);
      await fs.rename(part, path.join(IMG_DIR, name));
      const figure = { avif: imgUrl(name), width: made.width, height: made.height };
      if (!(await setFigure(id, figure))) {
        await fs.rm(path.join(IMG_DIR, name), { force: true });
        return { status: 'missing' };
      }
      console.log(`[opener] ${id}: figure ${made.width}×${made.height}`);
      return { status: 'ok', figure };
    } finally {
      await fs.rm(part, { force: true });
    }
  });
}

// --- Finding each chapter's figure, in the background ------------------------

/** A chapter's first still with a single clear subject, its figure made; null for none. */
async function findFor(key: string): Promise<string | null | 'unavailable'> {
  const skip = new Set<string>();
  for (;;) {
    const chapter = (await readManifest()).chapters.find((c) => c.key === key);
    if (!chapter) return null;
    const next = pickFigure(chapter.photos, null, skip);
    if (next.kind === 'none') return null;
    try {
      // 'ask' lifts the mask (and, with a subject, makes the figure); 'figure' makes it if need be.
      const made = await makeFigure(next.id, { clear: true });
      if (made.status === 'unavailable') return 'unavailable';
      if (made.status === 'ok') return next.id;
      skip.add(next.id);
    } catch (err) {
      console.error(`[opener] ${next.id}: couldn’t make a figure`, err);
      skip.add(next.id);
    }
  }
}

/** The order of every chapter's photos, and which move: what the walk depends on. */
export const walkSignature = (m: Pick<Manifest, 'chapters'>): string =>
  m.chapters.map((c) => `${c.key}:${c.photos.map((p) => (p.motion ? `${p.id}~` : p.id)).join(',')}`).join('|');

let walked = '';
let walking = false;
let again = false;

/**
 * Find each chapter's figure, once for this order of photos, without holding up the
 * page that asked. A page drawn meanwhile shows the figures made so far.
 */
export function walkOpenerFigures(manifest: Pick<Manifest, 'chapters'>): void {
  const signature = walkSignature(manifest);
  if (signature === walked) return;
  if (walking) {
    again = true;
    return;
  }
  walking = true;
  void (async () => {
    try {
      const keys = manifest.chapters.map((c) => c.key);
      for (const key of keys) {
        const found = await findFor(key);
        if (found === 'unavailable') break; // no Command Line Tools: the plain openers stay
        await updateOpenerFigures((now) => ({ ...now, found: { ...now.found, [key]: found } }));
      }
      await updateOpenerFigures((now) => ({ ...now, found: Object.fromEntries(Object.entries(now.found).filter(([k]) => keys.includes(k))) }));
    } catch (err) {
      console.error('[opener] the walk stopped', err);
    } finally {
      walked = signature;
      walking = false;
      if (again) {
        again = false;
        walkOpenerFigures(await readManifest());
      }
    }
  })();
}

// --- Luca's pick -------------------------------------------------------------

export type PickOutcome =
  | { status: 'ok'; key: string; figure: OpenerFigure | null }
  | { status: 'none' }
  | { status: 'unclear' }
  | { status: 'missing' }
  | { status: 'moving' }
  | { status: 'unavailable' };

/** Make this photo its chapter's opener figure (`on`), or give the opener back to the one found. */
export async function pickOpenerFigure(id: string, on: boolean): Promise<PickOutcome> {
  const chapter = (await readManifest()).chapters.find((c) => c.photos.some((p) => p.id === id));
  if (!chapter) return { status: 'missing' };
  if (on) {
    const made = await makeFigure(id);
    if (made.status !== 'ok') return made;
  }
  const kept = await updateOpenerFigures((now) => {
    const picks = { ...now.picks };
    if (on) picks[chapter.key] = id;
    else if (picks[chapter.key] === id) delete picks[chapter.key];
    return { ...now, picks };
  });
  const fresh = (await readManifest()).chapters.find((c) => c.key === chapter.key);
  return { status: 'ok', key: chapter.key, figure: fresh ? openerFigureOf(fresh, kept) : null };
}
