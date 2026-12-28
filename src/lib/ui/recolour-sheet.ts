// Recolour (#227), the sheet (components/Recolour.astro): a picture's colours on
// another photo. One delegated listener opens it from any `.lb-recolour`, which
// carries the bar's own `data-swatches` ("#rrggbb:share,…") and the picture's
// file name (`data-name`, for the title); the picture itself is the viewer's
// own `#lb-img`, shown in the panel.
//
// The colours are yours to change (lib/recolour/own.ts): the band is a row of
// radios, the one picked has its colour, hex and Amount under it, Add adds
// one, Remove takes it away and Reset gives the picture's back. A tap on the
// picture takes its colour there (lib/recolour/pick.ts). Every change is a
// step to undo (lib/recolour/history.ts: Undo, ⌘Z, ⇧⌘Z). A `[data-rc-own]`
// button opens the sheet on your own colours with no picture: the last ones
// you made.
//
// The photo is one from the archive (`id`) or one imported for the occasion
// (`token`: the Mac holds it until the sheet closes, never in the archive). Its
// preview is drawn by RecolourPreview through the same table the Mac's Image
// export uses. The grade is made in a worker (lib/recolour/grade-client.ts,
// the overhaul's W3): coarse (17 points) while a colour is dragged, 33 once
// it rests; Strength is only a blend of its parts, here. Save, Lightroom and
// the LUT wait for the grade of the colours as they stand. Light (on: the
// board's light; off: the photo's own) goes into every grade and request.
// Your last archive photo, Strength and Light are kept in this browser
// (lib/recolour/session.ts) and the sheet opens on them; with no photo kept,
// on the archive's first, so it opens on a recolour. Change shows the archive
// as a contact sheet on the stage. The ground takes the working colours
// (photo-tint.ts), and so do Lightroom's and the LUT's.
//
// "From Inspiration" (W7) is your photo under each Inspiration picture's
// colours, graded in the worker as the tiles come into view; a tap uses that
// picture's colours.
//
// Lightroom and LUT open small sheets of their own over this one. Lightroom
// says how close its preset gets before you download it (a dry run of
// /api/recolour/preset). LUT (#228): the grade baked for the footage it will
// be applied to (lib/recolour/footage.ts) and downloaded as a .cube for
// Resolve. An imported clip is your photo one frame at a time (the Mac shows
// each as Rec.709), a scrubber under it; its grade is made for its colours
// pooled over every frame, so it doesn't change with the frame.
// Everything the Mac answers with goes through /api/recolour/*.

import { parseSwatches, type Grade, type PaletteSwatch } from '../recolour/grade';
import {
  DEFAULT_LUT_SIZE, DEFAULT_SPACE, LUT_SIZES, lutName, type Footage, type FootageSpace, type Gamut, type LutSize,
} from '../recolour/footage';
import {
  addColour, amountOf, loadOwn, MAX_COLOURS, readSwatches, removeColour, saveOwn, setAmount, setHex,
  writeSwatches, type OwnSwatch,
} from '../recolour/own';
import { lookup, TABLE_SIZE, tableFromParts, toCube } from '../recolour/table';
import { createGradeClient, type GradeClient } from '../recolour/grade-client';
import type { GradeJob, GradeResult } from '../recolour/grade-work';
import { createHistory, type ColoursState, type PictureShown } from '../recolour/history';
import { readSession, writeSession } from '../recolour/session';
import { blockAround, containedPixel, meanHex } from '../recolour/pick';
import type { RecolourBoard } from '../recolour/boards';
import { RecolourPreview } from '../recolour/preview-gl';
import { recolourTitle } from '../match/names';
import { isIOS } from '../install';
import { closePicker, fromFrame, openPicker, type PickerItem } from './album-picker';
import { showSaveNote } from './album-api';
import { isBusy, setBusy } from './busy';
import { applyTint, contrast, TOOL_TINT } from './photo-tint';

/** An imported clip: its frames' times (s), what it was shot in, and its colours pooled over every frame. */
interface Clip { times: number[]; footage: Footage; gamut: Gamut; sample: Float32Array; duration: number }
type Photo = { id: string } | { token: string; clip?: Clip };

const FAILED = 'Couldn’t recolour';
const REFUSED = 'Can’t open this file';
const CLIP_REFUSED = 'Can’t open this clip';
const LUT_FAILED = 'Couldn’t make the LUT';
const NO_GL = 'This browser can’t draw the preview';
/** Decoded frames of a clip kept for the scrubber. */
const KEEP_FRAMES = 6;
/** The LUT's last footage, gamut and size, kept in this browser. */
const LUT_KEY = 'recolour.lut';
/** Lightroom's last As (Sliders or Profile), kept in this browser. */
const LR_KEY = 'recolour.lr';
/** Lattice points a side while a colour is dragged, and in the strip's tiles. */
const COARSE = 17;
/** A drag rests this long before the fine grade. */
const REST_MS = 150;
/** Lightroom asks for its word this long after a change in it. */
const WORD_MS = 250;
/** The strip's copy of your photo, in pixels tall: its tiles are 64 px, at 2×. */
const STRIP_H = 128;

/** The Mac turned it down, in its own words (the reason behind a tap). */
class Refusal extends Error {}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const post = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

/** Work let go on purpose: a newer job took its place, the photo changed, the sheet closed. */
const isAbort = (err: unknown) => (err as Error | null)?.name === 'AbortError';
const gone = () => new DOMException('No longer wanted', 'AbortError');

async function refusal(res: Response): Promise<Refusal> {
  const data = await res.json().catch(() => ({}));
  return new Refusal(typeof data.error === 'string' ? data.error : '');
}

/** The name in `content-disposition: attachment; filename*=UTF-8''…`. */
function fileName(res: Response, fallback: string): string {
  const m = (res.headers.get('content-disposition') ?? '').match(/filename\*=UTF-8''([^;]+)/i);
  if (!m) return fallback;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return fallback;
  }
}

function download(file: File) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');

/** The corner note, with the reason behind a tap unless that only says the title again. */
const failed = (err: unknown, title = FAILED) => {
  const why = err instanceof Refusal ? err.message : '';
  showSaveNote(why === title ? '' : why, title);
};

/** A clip, by its type or its name: the Mac opens it with ffmpeg. */
const isClipFile = (f: File) => f.type.startsWith('video/') || /\.(mp4|mov|m4v)$/i.test(f.name);

/** The clip in the Mac's answer, or null if it isn't one. */
function readClip(data: Record<string, unknown>): Clip | null {
  const { times, footage, gamut, sample, duration } = data;
  if (!Array.isArray(times) || !times.length || !times.every((t) => Number.isFinite(t))) return null;
  if (footage !== 'slog3' && footage !== 'rec709') return null;
  if (gamut !== 'cine' && gamut !== 'sgamut3') return null;
  if (!Array.isArray(sample) || sample.length < 3 || !sample.every((v) => Number.isFinite(v))) return null;
  const last = times[times.length - 1] as number;
  return { times: times as number[], footage, gamut, sample: Float32Array.from(sample as number[]), duration: Number.isFinite(duration) ? (duration as number) : last };
}

/** A frame's time as the scrubber says it: "0:02.4". */
function clock(t: number): string {
  const d = Math.max(0, Math.round(t * 10));
  return `${Math.floor(d / 600)}:${((d % 600) / 10).toFixed(1).padStart(4, '0')}`;
}

interface LutChoice { footage: Footage; gamut: Gamut; size: LutSize }
/** The LUT's last choices, or Luca's own (S-Log3, S-Gamut3.Cine, 65). */
function loadLut(s: Pick<Storage, 'getItem'> | null): LutChoice {
  let saved: Record<string, unknown> = {};
  try {
    const v: unknown = JSON.parse(s?.getItem(LUT_KEY) ?? 'null');
    if (v && typeof v === 'object') saved = v as Record<string, unknown>;
  } catch {
    // Private browsing, storage off, or not ours: the defaults.
  }
  const size = LUT_SIZES.find((n) => n === saved.size);
  return {
    footage: saved.footage === 'slog3' || saved.footage === 'rec709' ? saved.footage : DEFAULT_SPACE.footage,
    gamut: saved.gamut === 'cine' || saved.gamut === 'sgamut3' ? saved.gamut : DEFAULT_SPACE.gamut,
    size: size ?? DEFAULT_LUT_SIZE,
  };
}
function saveLut(s: Pick<Storage, 'setItem'> | null, c: LutChoice) {
  try {
    s?.setItem(LUT_KEY, JSON.stringify(c));
  } catch {
    // Full, or off: it is only a convenience.
  }
}

type LrKind = 'sliders' | 'profile';
/** Lightroom's last As, or Sliders. */
function loadLr(s: Pick<Storage, 'getItem'> | null): LrKind {
  try {
    const v: unknown = JSON.parse(s?.getItem(LR_KEY) ?? 'null');
    if (v && typeof v === 'object' && (v as Record<string, unknown>).as === 'profile') return 'profile';
  } catch {
    // Private browsing, storage off, or not ours: Sliders.
  }
  return 'sliders';
}
function saveLr(s: Pick<Storage, 'setItem'> | null, as: LrKind) {
  try {
    s?.setItem(LR_KEY, JSON.stringify({ as }));
  } catch {
    // Full, or off: it is only a convenience.
  }
}

/** The pages' list of Inspiration pictures with colours (`#rc-boards`), whatever of it is well formed. */
function readBoards(): RecolourBoard[] {
  let list: unknown;
  try {
    list = JSON.parse(document.getElementById('rc-boards')?.textContent ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  return list.filter((b): b is RecolourBoard => Boolean(b) && typeof b.id === 'string' && typeof b.name === 'string'
    && typeof b.swatches === 'string' && typeof b.thumb === 'string' && typeof b.ar === 'number' && b.ar > 0);
}

/** A small copy of a photo for the grade: encoded sRGB triplets, 0–1, about 4,096 of them. */
function photoSample(img: HTMLImageElement): Float32Array {
  const k = Math.min(1, Math.sqrt(4096 / Math.max(1, img.naturalWidth * img.naturalHeight)));
  const w = Math.max(1, Math.round(img.naturalWidth * k));
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return new Float32Array(0);
  ctx.drawImage(img, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h * 3);
  for (let i = 0, j = 0; i < px.length; i += 4, j += 3) {
    out[j] = px[i] / 255;
    out[j + 1] = px[i + 1] / 255;
    out[j + 2] = px[i + 2] / 255;
  }
  return out;
}

/** The photo about STRIP_H pixels tall, for the strip's tiles. */
function stripCopy(img: HTMLImageElement): ImageData | null {
  if (!img.naturalWidth || !img.naturalHeight) return null;
  const h = Math.min(STRIP_H, img.naturalHeight);
  const w = Math.max(1, Math.round((h * img.naturalWidth) / img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

const store = () => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

/** One picture in "From Inspiration". */
interface Tile {
  board: RecolourBoard;
  li: HTMLLIElement;
  button: HTMLButtonElement;
  print: HTMLElement;
  canvas: HTMLCanvasElement | null;
  /** Its colours as the sheet writes them, to know when they are the ones in use. */
  norm: string;
  palette: PaletteSwatch[];
  /** Its grade's parts for your photo, and the strip's generation they were made in. */
  made: GradeResult | null;
  gen: number;
  /** The Strength its canvas was drawn at. */
  blended: number;
}

export function startRecolour() {
  const found = document.getElementById('rc-sheet');
  if (!found) return;
  const sheet: HTMLElement = found;
  const sub = $('rc-sub');
  const mineFig = $('rc-mine');
  const print = $('rc-print');
  const empty = $('rc-empty');
  const contact = $('rc-contact');
  const archiveBtn = $<HTMLButtonElement>('rc-archive');
  const importBtn = $<HTMLButtonElement>('rc-import');
  const file = $<HTMLInputElement>('rc-file');
  const line = $('rc-line');
  const changeBtn = $<HTMLButtonElement>('rc-change');
  const stripSec = $('rc-strip');
  const stripList = $('rc-strip-list');
  const stripCount = $('rc-strip-count');
  const sourceFig = $('rc-source-fig');
  const pic = $('rc-pic');
  const sourceImg = $<HTMLImageElement>('rc-source');
  const loupe = $('rc-loupe');
  const count = $('rc-count');
  const bar = $('rc-bar');
  const chips = $('rc-chips');
  const addBtn = $<HTMLButtonElement>('rc-add');
  const removeBtn = $<HTMLButtonElement>('rc-remove');
  const undoBtn = $<HTMLButtonElement>('rc-undo');
  const resetBtn = $<HTMLButtonElement>('rc-reset');
  const wheelIn = $<HTMLInputElement>('rc-wheel');
  const hexIn = $<HTMLInputElement>('rc-hex');
  const amountIn = $<HTMLInputElement>('rc-amount');
  const amountSay = $('rc-amount-say');
  const strength = $<HTMLInputElement>('rc-strength');
  const lightBox = $<HTMLInputElement>('rc-light');
  const wipeBox = $<HTMLInputElement>('rc-wipe');
  const imageBtn = $<HTMLButtonElement>('rc-image');
  const lrBtn = $<HTMLButtonElement>('rc-lr-open');
  const lutBtn = $<HTMLButtonElement>('rc-lut-open');
  const scrubRow = $('rc-scrubrow');
  const scrub = $<HTMLInputElement>('rc-scrub');
  const scrubSay = $('rc-scrub-t');
  const lr = $('rc-lr');
  const lrAs = $('rc-lr-as');
  const lrStrength = $<HTMLInputElement>('rc-lr-strength');
  const lrDownload = $<HTMLButtonElement>('rc-lr-download');
  const lrWord = $('rc-lr-word');
  const lut = $('rc-lut');
  const lutFootage = $('rc-lut-footage');
  const lutGamutRow = $('rc-lut-gamut-row');
  const lutGamut = $('rc-lut-gamut');
  const lutSize = $('rc-lut-size');
  const lutForRow = $('rc-lut-for-row');
  const lutFor = $('rc-lut-for');
  const lutStrength = $<HTMLInputElement>('rc-lut-strength');
  const lutDownload = $<HTMLButtonElement>('rc-lut-download');
  const lutInfo = $<HTMLButtonElement>('rc-lut-info');
  const lutSteps = $('rc-lut-steps');
  const boards = readBoards();

  let swatches = '';
  let palette: PaletteSwatch[] = [];
  /** The colours as you see and change them; `swatches` and `palette` are made from them. */
  let colours: OwnSwatch[] = [];
  /** The one picked in the bar. */
  let picked = 0;
  /** The picture's own colours, for Reset; '' for your own. */
  let pictures = '';
  /** Colours of your own: made from none, or the picture's changed. */
  let own = false;
  /** Your photo's colours, about 4,096 of them, that the grade is made for. */
  let sample: Float32Array | null = null;
  /** The file names the title is made from: the picture's, and your photo's. */
  let sourceName = '';
  let mineName = '';
  /** The panel's picture's width over its height, and your photo's. */
  let sourceAr = 1.5;
  let mineAr = 1.5;
  let photo: Photo | null = null;
  let preview: RecolourPreview | null = null;
  let canvas: HTMLCanvasElement | null = null;
  /** The wipe, 0–1 across the photo; null with Before / after off. */
  let wipe: number | null = null;
  /** Held down (the photo, or `\`): the original, whole. */
  let holding = false;
  let frame = 0;
  /** Bumped by every new photo, Change and every close: a late answer for an old one is dropped. */
  let seq = 0;
  /** Bumped by every choice of photo and every close: an import that lands after one is let go. */
  let chosen = 0;
  let viewer: HTMLElement | null = null;
  let watch: MutationObserver | null = null;
  /** The album picker is open over the sheet, from "From your archive". */
  let picking = false;
  /** iPhone and iPad: an Image that took longer than the tap counts waits here, and the button says Share. */
  let ready: { key: string; file: File } | null = null;
  /** The clip on screen as your photo, if it is one. */
  let onScreen: { token: string; clip: Clip } | null = null;
  /** Its frames decoded so far, by index; the latest one asked for is the one shown. */
  const clipFrames = new Map<number, HTMLImageElement>();
  let frameAsk = 0;
  /** The frame drawn now: the scrubber goes back to it if another can't be opened. */
  let frameShown = 0;
  /** The upload on its way, so closing the sheet stops it. */
  let importing: AbortController | null = null;
  /** The LUT's footage, gamut and size: the last ones used, or a clip's own while it is your photo. */
  let lutChoice = loadLut(store());
  /** For: a clip's own colours ("This clip"), or none ("Any footage"). */
  let forClip = true;
  /** Every change of the colours, to undo. */
  const history = createHistory<ColoursState>();

  const key = () => `${photo && ('id' in photo ? photo.id : photo.token)}|${strength.value}|${swatches}|${lightBox.checked}`;
  const shown = () => sheet.classList.contains('has-photo');
  /** An answer to work started at `mine` that still has somewhere to go. */
  const current = (mine: number) => mine === seq && !sheet.hidden;
  const pickerOpen = () => document.getElementById('album-picker')?.hidden === false;

  // ── The grade, in the worker ────────────────────────────────────────────
  let client: GradeClient | null = null;
  const grader = () => (client ??= createGradeClient());
  /** Bumped by every change the grade depends on: the colours, Light, the photo's colours. */
  let ask = 0;
  /** The latest grade here, and the change it was asked for. */
  let made: { ask: number; res: GradeResult } | null = null;
  /** The preview's latest job, so an export can wait for it. */
  let latest: { ask: number; done: Promise<void> } | null = null;
  /** The fine grade after a drag rests. */
  let rest = 0;
  /** Jobs on their way, for `data-grading` on the sheet. */
  let grading = 0;
  /** What the table on the GPU was made from, and at what strength; -1 for none yet. */
  let bakedFrom: GradeResult | null = null;
  let baked = -1;

  /** Light off: the photo keeps its own lightness. */
  const ownLight = () => !lightBox.checked;
  const params = (): GradeJob['params'] => (ownLight() ? { ownLight: 1 } : {});

  /** The preview's grade at `size` points, shown once it comes unless something newer already has. */
  function askPreview(size: number): Promise<void> {
    const want = ask;
    const mine = seq;
    grading++;
    sheet.dataset.grading = '';
    const done: Promise<void> = grader().grade('preview', { palette, params: params(), sample, size }).then(
      (res) => {
        if (mine !== seq || sheet.hidden) return;
        // Answers come in the order asked: a newer change's, or a finer one for this, may be here already.
        if (made && (made.ask > want || (made.ask === want && made.res.size >= res.size))) return;
        made = { ask: want, res };
        schedule();
      },
      (err) => {
        if (latest?.done === done) latest = null;
        if (!isAbort(err)) throw err;
      },
    ).finally(() => {
      if (--grading <= 0) {
        grading = 0;
        delete sheet.dataset.grading;
      }
    });
    latest = { ask: want, done };
    return done;
  }
  function gradeFailed(err: unknown) {
    if (isAbort(err) || sheet.hidden) return;
    console.warn('[recolour] grade', err);
    failed(err);
  }
  /** The colours, Light or the photo's colours changed: the preview's grade again, coarse while a colour is dragged. */
  function regrade(dragged = false) {
    ask++;
    clearTimeout(rest);
    clearAnswers();
    if (!shown() || !preview) return;
    if (dragged) {
      askPreview(COARSE).catch(gradeFailed);
      rest = window.setTimeout(() => askPreview(TABLE_SIZE).catch(gradeFailed), REST_MS);
    } else {
      askPreview(TABLE_SIZE).catch(gradeFailed);
    }
  }
  /**
   * The grade of the colours as they stand, waiting for one on its way: what
   * Save, Lightroom and the LUT send. An AbortError once `mine` is let go.
   */
  async function settledGrade(mine: number): Promise<Grade | null> {
    for (;;) {
      if (!current(mine)) throw gone();
      if (!palette.length) return null;
      if (made && made.ask === ask) return made.res.grade;
      if (latest && latest.ask === ask) await latest.done;
      else await askPreview(TABLE_SIZE);
    }
  }
  /** With your frame empty, the LUT is the colours' own grade. */
  async function coloursAlone(): Promise<Grade | null> {
    if (!palette.length) return null;
    return (await grader().grade('lut', { palette, params: params(), sample: null, size: 2 })).grade;
  }

  // ── Forgetting an import ────────────────────────────────────────────────
  function release(token: string, beacon = false) {
    const body = JSON.stringify({ token });
    if (beacon && navigator.sendBeacon?.('/api/recolour/forget', new Blob([body], { type: 'application/json' }))) return;
    void fetch('/api/recolour/forget', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {});
  }
  function forget(beacon = false) {
    if (!photo || !('token' in photo)) return;
    const { token } = photo;
    photo = null;
    release(token, beacon);
  }

  // ── The preview ─────────────────────────────────────────────────────────
  function placeLine() {
    line.hidden = wipe === null || holding || !canvas || !shown();
    if (line.hidden || wipe === null) return;
    line.style.left = `${wipe * 100}%`;
    line.setAttribute('aria-valuenow', String(Math.round(wipe * 100)));
  }
  function paint() {
    frame = 0;
    const res = made?.res;
    if (!preview || !res) return;
    const s = Number(strength.value);
    // Strength is a blend of the grade's parts: no worker.
    if (res !== bakedFrom || s !== baked) {
      preview.setTable(tableFromParts(res.parts, res.size, s / 100));
      bakedFrom = res;
      baked = s;
    }
    // Held: the whole photo left of the line, as it was.
    preview.setWipe(holding ? 1 : wipe);
    preview.render();
    placeLine();
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };

  function dropPreview() {
    cancelAnimationFrame(frame);
    frame = 0;
    const p = preview;
    const c = canvas;
    preview = null;
    canvas = null;
    bakedFrom = null;
    baked = -1;
    c?.remove();
    // Lets its context go, which says webglcontextlost: no longer the live canvas's.
    p?.destroy();
  }
  function ensurePreview(): RecolourPreview {
    if (preview) return preview;
    const c = document.createElement('canvas');
    c.className = 'rc-canvas';
    c.tabIndex = -1;
    c.addEventListener('keydown', onWipeKey);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    // The GPU took it back (iOS after the background, too many contexts): back to the empty frame.
    c.addEventListener('webglcontextlost', () => { if (c === canvas) lost(); });
    print.prepend(c);
    try {
      preview = new RecolourPreview(c);
    } catch (err) {
      c.remove();
      throw err;
    }
    canvas = c;
    bakedFrom = null;
    baked = -1;
    return preview;
  }
  function lost() {
    const inside = sheet.contains(document.activeElement);
    seq++;
    forget();
    photo = null;
    clearAnswers();
    clearStrip();
    dropPreview();
    showEmpty();
    if (inside) archiveBtn.focus({ preventScroll: true });
    showSaveNote(NO_GL, FAILED);
  }

  // ── The wipe, and holding for the original ──────────────────────────────
  const setWipe = (at: number) => {
    wipe = Math.min(1, Math.max(0, at));
    schedule();
  };
  function onWipeKey(e: KeyboardEvent) {
    if (wipe === null) return;
    const step = e.shiftKey ? 0.1 : 0.02;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') setWipe(wipe - step);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') setWipe(wipe + step);
    else if (e.key === 'Home') setWipe(0);
    else if (e.key === 'End') setWipe(1);
    else return;
    e.preventDefault();
  }
  line.addEventListener('keydown', onWipeKey);
  function setHolding(on: boolean) {
    if (holding === on) return;
    holding = on;
    sheet.classList.toggle('is-holding', on);
    schedule();
  }
  let dragging = false;
  const dragTo = (x: number) => {
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    setWipe((x - r.left) / r.width);
  };
  // With Before / after on, a press drags the line; off, holding the photo shows the original.
  print.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    if (e.button !== 0 || !canvas || !shown() || (t !== canvas && t !== line)) return;
    e.preventDefault();
    print.setPointerCapture(e.pointerId);
    if (wipe === null) {
      setHolding(true);
      return;
    }
    t.focus({ preventScroll: true });
    dragging = true;
    dragTo(e.clientX);
  });
  print.addEventListener('pointermove', (e) => { if (dragging) dragTo(e.clientX); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    print.addEventListener(ev, () => {
      dragging = false;
      setHolding(false);
    });
  }
  // `\` is Lightroom's before key, as in Match.
  addEventListener('keyup', (e) => { if (e.key === '\\') setHolding(false); });
  wipeBox.addEventListener('change', () => {
    wipe = wipeBox.checked ? 0.5 : null;
    sheet.classList.toggle('is-wiping', wipeBox.checked);
    schedule();
  });

  // ── Strength and Light, and what they make stale ────────────────────────
  function clearAnswers() {
    lrAsked++;
    lrWord.textContent = '';
    if (ready) setReady(null);
  }
  strength.addEventListener('input', () => {
    clearAnswers();
    schedule();
  });
  strength.addEventListener('change', () => {
    writeSession(store(), { strength: Number(strength.value) });
    reblendStrip();
  });
  lightBox.addEventListener('change', () => {
    writeSession(store(), { light: lightBox.checked });
    regrade();
    restrip(false);
  });

  // ── The two states: your frame empty, or your photo in it ───────────────
  function setSub() {
    const t = recolourTitle(shown() ? mineName : null, sourceName, own);
    sub.textContent = t;
    sub.hidden = !t;
  }
  function setControls(on: boolean) {
    for (const el of [strength, lightBox, wipeBox, imageBtn, lrBtn]) el.disabled = !on;
  }
  function showEmpty() {
    makeContact();
    sheet.classList.remove('has-photo', 'is-holding', 'is-developing');
    holding = false;
    dragging = false;
    empty.classList.remove('over');
    mineFig.style.setProperty('--ar', '1.5');
    setControls(false);
    setClip(null);
    setSub();
    placeLine();
  }
  function showPhoto(ar: number, clip: { token: string; clip: Clip } | null = null) {
    mineFig.style.setProperty('--ar', String(ar));
    sheet.classList.add('has-photo');
    setControls(true);
    setClip(clip);
    setSub();
  }
  /**
   * A clip as your photo, or none: LUT is the export (Save and Lightroom
   * hidden, no strip), the scrubber under it, and the LUT made for the clip's
   * own footage and colours while it is there.
   */
  function setClip(next: { token: string; clip: Clip } | null) {
    const was = onScreen;
    onScreen = next;
    if (next?.token !== was?.token) {
      clipFrames.clear();
      frameAsk++;
      if (next) {
        lutChoice = { ...lutChoice, footage: next.clip.footage, gamut: next.clip.gamut };
        forClip = true;
      } else {
        lutChoice = loadLut(store());
      }
    }
    const on = Boolean(next);
    sheet.classList.toggle('is-clip', on);
    imageBtn.hidden = on;
    lrBtn.hidden = on;
    lutBtn.classList.toggle('btn-primary', on);
    const n = next?.clip.times.length ?? 0;
    scrubRow.hidden = n < 2;
    if (next && next.token !== was?.token) {
      scrub.max = String(Math.max(0, n - 1));
      scrub.value = '0';
      sayTime(0);
    }
    setStrip();
    if (!lut.hidden) drawLut();
  }

  // ── Choosing the photo ──────────────────────────────────────────────────
  /** A photo lands in the frame: it develops, as the Archive's do (Reduce Motion: a plain fade). */
  function develop() {
    sheet.classList.remove('is-developing');
    void sheet.offsetWidth;
    sheet.classList.add('is-developing');
  }
  /** `from`: the button that waits for a photo from the archive (the contact sheet's print), else From your archive. */
  async function choose(next: Photo, name: string, from: HTMLElement | null = null) {
    const mine = ++seq;
    chosen++;
    if (photo && 'token' in photo && !('token' in next && next.token === photo.token)) forget();
    photo = next;
    clearAnswers();
    if (!RecolourPreview.supported()) {
      forget();
      photo = null;
      showEmpty();
      showSaveNote(NO_GL, FAILED);
      return;
    }
    // A clip shows its first frame.
    const clip = 'token' in next && next.clip ? { token: next.token, clip: next.clip } : null;
    const q = 'id' in next ? `id=${encodeURIComponent(next.id)}` : `token=${encodeURIComponent(next.token)}${clip ? '&frame=0' : ''}`;
    // An import is already busy in Import; a photo from the archive waits in its button.
    const waiting = 'id' in next ? from ?? archiveBtn : null;
    setBusy(waiting, true);
    let url = '';
    try {
      const res = await fetch(`/api/recolour/source?${q}`);
      if (!res.ok) throw await refusal(res);
      url = URL.createObjectURL(await res.blob());
      const img = new Image();
      img.src = url;
      await img.decode();
      if (!current(mine)) return;
      let p: RecolourPreview;
      try {
        p = ensurePreview();
      } catch (err) {
        console.warn('[recolour] preview', err);
        forget();
        photo = null;
        showEmpty();
        showSaveNote(NO_GL, FAILED);
        return;
      }
      // The grade is made for this photo: its colours shared out over the
      // swatches. A clip's are pooled over every frame, so no frame changes it.
      // Shown once its grade is here, so the photo never shows ungraded.
      sample = clip ? clip.clip.sample : photoSample(img);
      ask++;
      await settledGrade(mine);
      if (!current(mine)) return;
      p.setImage(img);
      mineName = name;
      mineAr = img.naturalWidth / img.naturalHeight || 1.5;
      showPhoto(mineAr, clip);
      develop();
      if (clip) {
        keepFrame(0, img);
        frameShown = 0;
      } else {
        newStrip(img);
      }
      // Kept for next time: a photo from the archive, never an import (D1).
      if ('id' in next) writeSession(store(), { photo: next.id });
      paint();
      requestAnimationFrame(() => {
        const at = document.activeElement;
        // From the picker or the contact sheet, focus would be nowhere: Change is next to the photo.
        // Not from Lightroom or LUT, open over the sheet.
        if (current(mine) && shown() && lr.hidden && lut.hidden && (!sheet.contains(at) || empty.contains(at))) changeBtn.focus({ preventScroll: true });
      });
    } catch (err) {
      if (mine !== seq || isAbort(err)) return;
      console.warn('[recolour] source', err);
      forget();
      photo = null;
      if (!sheet.hidden) failed(err, clip ? CLIP_REFUSED : FAILED);
    } finally {
      setBusy(waiting, false);
      if (url) URL.revokeObjectURL(url);
    }
  }

  /** Every archive photo by chapter, in the Archive's order: the page's own frames, or the list it was given. */
  let given: PickerItem[] | null = null;
  function archivePhotos(): { from: string[]; items?: PickerItem[] } {
    const text = document.getElementById('rc-photos')?.textContent;
    if (text) {
      given ??= JSON.parse(text) as PickerItem[];
      return { from: given.map((p) => p.id), items: given };
    }
    const frames = [...document.querySelectorAll<HTMLElement>('.archive .frame')].sort((a, b) => Number(a.dataset.rank) - Number(b.dataset.rank));
    return { from: frames.map((f) => f.dataset.id ?? '').filter(Boolean) };
  }
  /** An archive photo's file name, for the title. */
  const nameOf = (id: string) =>
    document.querySelector<HTMLElement>(`.archive .frame[data-id="${CSS.escape(id)}"]`)?.dataset.file
    ?? given?.find((p) => p.id === id)?.file ?? '';
  archiveBtn.addEventListener('click', () => {
    const { from, items } = archivePhotos();
    picking = true;
    openPicker({ from, cover: null, items, byChapter: true, label: 'From your archive', pick: (id) => {
      // A photo from the archive instead of the one on its way: that upload stops.
      stopImport();
      return choose({ id }, nameOf(id));
    } });
  });
  document.addEventListener('picker-closed', () => { picking = false; });

  // ── With no photo: your archive as a contact sheet ─────────────────────
  /** The picker's photos, in its order, with its thumbnails. */
  function archiveItems(): PickerItem[] {
    const { from, items } = archivePhotos();
    if (items) return items;
    const byId = new Map([...document.querySelectorAll<HTMLElement>('.archive .frame')].map((f) => [f.dataset.id ?? '', f]));
    return from.flatMap((id) => {
      const f = byId.get(id);
      return f ? [fromFrame(f)] : [];
    });
  }
  /** Made at each opening, the archive as it stands; crop marks round the two ways in with none to show. */
  let contactMade = false;
  function makeContact() {
    if (contactMade) return;
    contactMade = true;
    contact.replaceChildren(...archiveItems().map((f) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rc-contact-item';
      b.dataset.id = f.id;
      b.setAttribute('aria-label', f.label);
      b.style.setProperty('--frame-bg', f.bg);
      if (f.ar && Number.isFinite(f.ar)) b.style.setProperty('--ar', String(f.ar));
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.draggable = false;
      img.alt = '';
      img.src = f.thumb;
      b.append(img);
      return b;
    }));
    empty.classList.toggle('is-contact', contact.childElementCount > 0);
  }
  // A tap, or Enter, chooses one, as the picker does.
  contact.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.rc-contact-item');
    const id = b?.dataset.id;
    if (!b || !id || isBusy(b)) return;
    stopImport();
    void choose({ id }, nameOf(id), b);
  });

  async function importFile(f: File) {
    if (isBusy(importBtn)) return;
    const asked = chosen;
    // A clip goes as it is, its name in a header; a photo as a form.
    const isClip = isClipFile(f);
    const refused = isClip ? CLIP_REFUSED : REFUSED;
    const ctl = new AbortController();
    importing = ctl;
    setBusy(importBtn, true);
    try {
      let res: Response;
      if (isClip) {
        res = await fetch('/api/recolour/clip', { method: 'POST', body: f, headers: { 'x-file-name': encodeURIComponent(f.name) }, signal: ctl.signal });
      } else {
        const form = new FormData();
        form.append('file', f);
        res = await fetch('/api/recolour/import', { method: 'POST', body: form, signal: ctl.signal });
      }
      const data = await res.json().catch(() => ({}));
      if (res.status === 413 || res.status === 415) {
        const why = typeof data.error === 'string' && data.error !== refused ? data.error : '';
        if (!sheet.hidden && chosen === asked) showSaveNote(why, refused);
        return;
      }
      if (!res.ok || !data.ok || typeof data.token !== 'string') throw new Refusal(typeof data.error === 'string' ? data.error : '');
      // Closed while it was on its way, or another photo was chosen meanwhile: the Mac lets it go at once.
      if (sheet.hidden || chosen !== asked) {
        release(data.token);
        return;
      }
      const clip = isClip ? readClip(data) : null;
      if (isClip && !clip) {
        release(data.token);
        throw new Refusal('');
      }
      await choose(clip ? { token: data.token, clip } : { token: data.token }, f.name);
    } catch (err) {
      if (sheet.hidden || chosen !== asked) return;
      console.warn('[recolour] import', err);
      failed(err, isClip ? CLIP_REFUSED : FAILED);
    } finally {
      // Closing let it go and freed Import already; a later import is its own.
      if (importing === ctl) {
        importing = null;
        setBusy(importBtn, false);
      }
    }
  }
  /** Stop an upload on its way (the sheet closed): the Mac drops what it got, and Import is free again. */
  function stopImport() {
    const ctl = importing;
    importing = null;
    ctl?.abort();
    setBusy(importBtn, false);
  }
  // Import opens the file chooser at once; a photo dropped anywhere on the sheet imports too.
  importBtn.addEventListener('click', () => { if (!isBusy(importBtn)) file.click(); });
  file.addEventListener('change', () => {
    const f = file.files?.[0];
    file.value = '';
    if (f) void importFile(f);
  });
  sheet.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (!shown()) empty.classList.add('over');
  });
  sheet.addEventListener('dragleave', (e) => {
    if (!sheet.contains(e.relatedTarget as Node | null)) empty.classList.remove('over');
  });
  sheet.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    empty.classList.remove('over');
    const f = e.dataTransfer?.files[0];
    if (f) void importFile(f);
  });

  // Change: back to the empty frame. The preview's canvas stays for the next photo.
  changeBtn.addEventListener('click', () => {
    sheet.classList.remove('is-loading');
    seq++;
    forget();
    photo = null;
    sample = null;
    writeSession(store(), { photo: null });
    clearAnswers();
    clearStrip();
    showEmpty();
    archiveBtn.focus({ preventScroll: true });
  });

  // ── A clip's frames ─────────────────────────────────────────────────────
  function sayTime(k: number) {
    const t = clock(onScreen?.clip.times[k] ?? 0);
    scrub.setAttribute('aria-valuetext', t);
    scrubSay.textContent = t;
  }
  /** Frame k of the clip on screen, from the Mac once, then kept; the grade stays as it is. */
  async function showFrame(k: number) {
    const on = onScreen;
    if (!on || !photo || !('token' in photo) || photo.token !== on.token) return;
    const ask = ++frameAsk;
    const mine = seq;
    let img = clipFrames.get(k);
    if (!img) {
      let url = '';
      try {
        const res = await fetch(`/api/recolour/source?token=${encodeURIComponent(on.token)}&frame=${k}`);
        if (!res.ok) throw await refusal(res);
        url = URL.createObjectURL(await res.blob());
        const next = new Image();
        next.src = url;
        await next.decode();
        if (onScreen !== on) return;
        keepFrame(k, next);
        img = next;
      } catch (err) {
        if (ask !== frameAsk || !current(mine) || onScreen !== on) return;
        console.warn('[recolour] frame', err);
        scrub.value = String(frameShown);
        sayTime(frameShown);
        failed(err, CLIP_REFUSED);
        return;
      } finally {
        if (url) URL.revokeObjectURL(url);
      }
    }
    // A later frame was asked for meanwhile, or the clip went: that one wins.
    if (ask !== frameAsk || !current(mine) || onScreen !== on || !preview) return;
    keepFrame(k, img);
    frameShown = k;
    preview.setImage(img);
    schedule();
  }
  /**
   * Keep a decoded frame, the most recent few only: 24 frames at 2048 px are
   * over 200 MB of pictures, too much for a phone.
   */
  function keepFrame(k: number, img: HTMLImageElement) {
    clipFrames.delete(k);
    clipFrames.set(k, img);
    while (clipFrames.size > KEEP_FRAMES) clipFrames.delete(clipFrames.keys().next().value as number);
  }
  scrub.addEventListener('input', () => {
    const k = Number(scrub.value);
    sayTime(k);
    void showFrame(k);
  });

  // ── Exports ─────────────────────────────────────────────────────────────
  /** What Save and Lightroom send: the colours as they stand, with the preview's own grade for them. */
  async function what(mine: number) {
    const g = await settledGrade(mine);
    return {
      ...(photo && 'id' in photo ? { id: photo.id } : { token: photo && 'token' in photo ? photo.token : '' }),
      swatches,
      strength: Number(strength.value) / 100,
      // The preview's own grade, so the file is what was on screen.
      // Its group centres too, empty when the preview made none, so the Mac keeps none either.
      ...(g ? { bias: Array.from(g.bias), light: Array.from(g.light), centres: Array.from(g.centres) } : {}),
      ...(ownLight() ? { ownLight: true } : {}),
    };
  }
  function setReady(now: typeof ready) {
    ready = now;
    imageBtn.textContent = now ? 'Share' : 'Save';
    imageBtn.classList.toggle('is-ready', Boolean(now));
  }
  async function share(f: File) {
    try {
      await navigator.share({ files: [f] });
    } catch (err) {
      // Closed without choosing: nothing to say.
      if ((err as Error).name !== 'AbortError') throw err;
    }
    setReady(null);
  }
  imageBtn.addEventListener('click', async () => {
    if (!photo || isBusy(imageBtn)) return;
    const k = key();
    const mine = seq;
    // The way Save works (save-photos.ts): a download on the Mac, the share sheet on iPhone and iPad.
    const sharing = isIOS(navigator.userAgent, navigator.maxTouchPoints) && typeof navigator.canShare === 'function';
    imageBtn.style.minWidth = `${imageBtn.offsetWidth}px`;
    setBusy(imageBtn, true);
    try {
      let f = ready?.key === k ? ready.file : null;
      if (!f) {
        const res = await fetch('/api/recolour/image', post(await what(mine)));
        if (!res.ok) throw await refusal(res);
        const blob = await res.blob();
        f = new File([blob], fileName(res, 'Photo recoloured.jpg'), { type: blob.type || 'image/jpeg' });
      }
      // Closed, or another photo, while it was made: it has nowhere to go.
      if (!current(mine)) return;
      if (!sharing) {
        download(f);
        return;
      }
      if (!navigator.canShare({ files: [f] })) throw new Error('this can’t be shared');
      if (navigator.userActivation?.isActive !== false) {
        try {
          await share(f);
          return;
        } catch (err) {
          if ((err as Error).name !== 'NotAllowedError') throw err;
        }
      }
      // Changed while it was made: the next tap makes it again.
      if (key() === k) setReady({ key: k, file: f });
    } catch (err) {
      if (!current(mine) || isAbort(err)) return;
      console.warn('[recolour] image', err);
      if (ready) setReady(null);
      failed(err);
    } finally {
      setBusy(imageBtn, false);
      imageBtn.style.minWidth = '';
    }
  });

  // ── The small sheets over this one: Lightroom and LUT ──────────────────
  function pressIn(seg: HTMLElement, v: string) {
    for (const b of seg.querySelectorAll<HTMLButtonElement>('button[data-v]')) b.setAttribute('aria-pressed', String(b.dataset.v === v));
  }
  const chosenIn = (e: Event) => (e.target as Element).closest<HTMLButtonElement>('button[data-v]')?.dataset.v;
  /** Open a small sheet: the sheet under it inert once modal.ts has taken note of its button, to give the focus back to. */
  function openCard(card: HTMLElement) {
    card.hidden = false;
    requestAnimationFrame(() => { if (!card.hidden) sheet.inert = true; });
  }
  /** Close it: the sheet first, so modal.ts can put the focus back on its button. */
  function closeCard(card: HTMLElement) {
    if (card.hidden) return;
    sheet.inert = false;
    card.hidden = true;
  }
  /** A small sheet's scrim, drops and keys, as the app's other sheets. */
  function wireCard(card: HTMLElement, close: () => void) {
    // A press on the scrim, begun and ended there, closes it (backdrop.ts).
    let onScrim = false;
    card.addEventListener('pointerdown', (e) => { onScrim = e.target === card; });
    card.addEventListener('click', (e) => {
      const was = onScrim;
      onScrim = false;
      if (was && e.target === card) close();
    });
    // A file dropped here would open in the tab: the small sheets take none.
    for (const ev of ['dragover', 'drop'] as const) card.addEventListener(ev, (e) => { if (hasFiles(e)) e.preventDefault(); });
    // The viewers' own keys stay with the viewer, as from the sheet; Escape is the capture listener's.
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') return;
      if ((e.key === ' ' || e.key === 'Enter') && (e.target as Element).closest('button, input, [role="button"]')) return;
      e.stopPropagation();
    });
  }

  // ── Lightroom: Sliders or a Profile, its word before the download ──────
  let lrKind: LrKind = loadLr(store());
  let lrTimer = 0;
  /** Bumped by every change in it and every close: a late word for an older state is dropped. */
  let lrAsked = 0;
  const lrKey = () => JSON.stringify([key(), lrStrength.value, lrKind]);
  async function lrBody(mine: number, dry: boolean) {
    return { ...(await what(mine)), strength: Number(lrStrength.value) / 100, kind: lrKind, ...(dry ? { dry: true } : {}) };
  }
  /** How close the preset gets, asked before it is downloaded. */
  async function askWord() {
    clearTimeout(lrTimer);
    if (lr.hidden || !photo) return;
    const n = ++lrAsked;
    const mine = seq;
    const k = lrKey();
    try {
      const res = await fetch('/api/recolour/preset', post(await lrBody(mine, true)));
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Refusal(typeof data.error === 'string' ? data.error : '');
      if (n !== lrAsked || lrKey() !== k || !current(mine) || lr.hidden) return;
      lrWord.textContent = typeof data.word === 'string' ? data.word : '';
    } catch (err) {
      // No word is said then; Download says what went wrong, if it does.
      if (!isAbort(err) && n === lrAsked && current(mine)) console.warn('[recolour] word', err);
    }
  }
  function lrChanged() {
    lrAsked++;
    lrWord.textContent = '';
    clearTimeout(lrTimer);
    lrTimer = window.setTimeout(() => void askWord(), WORD_MS);
  }
  function openLr() {
    if (sheet.hidden || !lr.hidden || !lut.hidden || !photo || lrBtn.disabled) return;
    // Its own Strength, starting at the preview's.
    lrStrength.value = strength.value;
    lrKind = loadLr(store());
    pressIn(lrAs, lrKind);
    lrWord.textContent = '';
    openCard(lr);
    void askWord();
  }
  function closeLr() {
    clearTimeout(lrTimer);
    lrAsked++;
    closeCard(lr);
  }
  lrBtn.addEventListener('click', openLr);
  $('rc-lr-close').addEventListener('click', closeLr);
  wireCard(lr, closeLr);
  lrAs.addEventListener('click', (e) => {
    const v = chosenIn(e);
    if ((v !== 'sliders' && v !== 'profile') || v === lrKind) return;
    lrKind = v;
    saveLr(store(), v);
    pressIn(lrAs, v);
    lrChanged();
  });
  lrStrength.addEventListener('input', lrChanged);
  lrDownload.addEventListener('click', async () => {
    if (lr.hidden || !photo || isBusy(lrDownload)) return;
    const mine = seq;
    const k = lrKey();
    setBusy(lrDownload, true);
    try {
      const res = await fetch('/api/recolour/preset', post(await lrBody(mine, false)));
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || typeof data.xmp !== 'string') throw new Refusal(typeof data.error === 'string' ? data.error : '');
      if (!current(mine)) return;
      download(new File([data.xmp], typeof data.filename === 'string' ? data.filename : 'Photo recoloured.xmp', { type: 'application/rdf+xml' }));
      if (lrKey() === k && !lr.hidden && typeof data.word === 'string') {
        lrAsked++;
        lrWord.textContent = data.word;
      }
    } catch (err) {
      if (!current(mine) || isAbort(err)) return;
      console.warn('[recolour] preset', err);
      failed(err);
    } finally {
      setBusy(lrDownload, false);
    }
  });

  // ── The LUT, for Resolve ────────────────────────────────────────────────
  /** The LUT sheet's choices as they stand; Gamut only for S-Log3, For only for a clip. */
  function drawLut() {
    pressIn(lutFootage, lutChoice.footage);
    pressIn(lutGamut, lutChoice.gamut);
    pressIn(lutSize, String(lutChoice.size));
    pressIn(lutFor, forClip ? 'clip' : 'any');
    lutGamutRow.hidden = lutChoice.footage !== 'slog3';
    lutForRow.hidden = !onScreen;
  }
  function setSteps(open: boolean) {
    lutInfo.setAttribute('aria-expanded', String(open));
    lutSteps.hidden = !open;
  }
  function openLut() {
    if (sheet.hidden || !lut.hidden || !lr.hidden) return;
    // Its own Strength, starting at the preview's.
    lutStrength.value = strength.value;
    setSteps(false);
    drawLut();
    openCard(lut);
  }
  const closeLut = () => closeCard(lut);
  /** What you chose, kept; a clip's own footage and gamut only while it is your photo. */
  const keepLut = (change: Partial<LutChoice>) => saveLut(store(), { ...loadLut(store()), ...change });
  lutBtn.addEventListener('click', openLut);
  $('rc-lut-close').addEventListener('click', closeLut);
  wireCard(lut, closeLut);
  lutFootage.addEventListener('click', (e) => {
    const v = chosenIn(e);
    if (v !== 'slog3' && v !== 'rec709') return;
    lutChoice = { ...lutChoice, footage: v };
    keepLut({ footage: v });
    drawLut();
  });
  lutGamut.addEventListener('click', (e) => {
    const v = chosenIn(e);
    if (v !== 'cine' && v !== 'sgamut3') return;
    lutChoice = { ...lutChoice, gamut: v };
    keepLut({ gamut: v });
    drawLut();
  });
  lutSize.addEventListener('click', (e) => {
    const size = LUT_SIZES.find((n) => String(n) === chosenIn(e));
    if (!size) return;
    lutChoice = { ...lutChoice, size };
    keepLut({ size });
    drawLut();
  });
  // For sets the preview's grade too, so it shows what the LUT will do.
  lutFor.addEventListener('click', (e) => {
    const v = chosenIn(e);
    if ((v !== 'clip' && v !== 'any') || !onScreen || forClip === (v === 'clip')) return;
    forClip = v === 'clip';
    sample = forClip ? onScreen.clip.sample : null;
    regrade();
    drawLut();
  });
  lutInfo.addEventListener('click', () => setSteps(lutInfo.getAttribute('aria-expanded') !== 'true'));
  lutDownload.addEventListener('click', async () => {
    if (lut.hidden || isBusy(lutDownload)) return;
    const mine = seq;
    setBusy(lutDownload, true);
    try {
      const space: FootageSpace = { footage: lutChoice.footage, gamut: lutChoice.gamut };
      const { size } = lutChoice;
      // The preview's own grade, or with your frame empty the colours' alone; baked in the worker.
      const g = shown() ? await settledGrade(mine) : await coloursAlone();
      const table = await grader().lut({ grade: g, strength: Number(lutStrength.value) / 100, space, size });
      if (!current(mine) || lut.hidden) return;
      const title = lutName((shown() && mineName) || sourceName || 'Your colours', space, size);
      download(new File([toCube(table, title)], `${title}.cube`, { type: 'text/plain' }));
    } catch (err) {
      if (!current(mine) || isAbort(err)) return;
      console.warn('[recolour] lut', err);
      failed(err, LUT_FAILED);
    } finally {
      setBusy(lutDownload, false);
    }
  });

  // ── The colours ─────────────────────────────────────────────────────────
  const radios = () => [...bar.querySelectorAll<HTMLButtonElement>('.rc-sw')];
  /** The bar, the chips, the count and the picked colour's row, as the colours stand. */
  function drawColours() {
    picked = Math.min(Math.max(0, picked), colours.length - 1);
    // The radios are kept while their number stays, so the one with the focus keeps it.
    if (bar.children.length !== colours.length) {
      bar.replaceChildren(...colours.map(() => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rc-sw';
        b.setAttribute('role', 'radio');
        const hex = document.createElement('span');
        hex.className = 'rc-sw-hex';
        hex.setAttribute('aria-hidden', 'true');
        b.append(hex);
        return b;
      }));
    }
    radios().forEach((b, i) => {
      const c = colours[i];
      b.setAttribute('aria-checked', String(i === picked));
      b.setAttribute('aria-label', `${c.hex}, ${amountOf(colours, i)}%`);
      b.tabIndex = i === picked ? 0 : -1;
      b.style.setProperty('--sw', c.hex);
      b.style.setProperty('--share', String(c.share));
      // Its hex in black or white, whichever reads on it (one of them is always 4.5:1 or more).
      b.style.setProperty('--on', contrast(c.hex, '#ffffff') >= contrast(c.hex, '#000000') ? '#fff' : '#000');
      const say = b.querySelector('.rc-sw-hex');
      if (say) say.textContent = c.hex;
    });
    // The ground, and Lightroom's and the LUT's, in the working colours.
    for (const el of [sheet, lr, lut]) applyTint(el, swatches, TOOL_TINT);
    chips.replaceChildren(...colours.map((c, i) => {
      const d = document.createElement('span');
      d.className = `rc-chip${i === picked ? ' is-on' : ''}`;
      d.dataset.i = String(i);
      d.style.setProperty('--sw', c.hex);
      d.style.setProperty('--share', String(c.share));
      return d;
    }));
    count.textContent = String(colours.length);
    const c = colours[picked];
    if (c) {
      wheelIn.value = c.hex;
      if (document.activeElement !== hexIn) hexIn.value = c.hex;
      amountIn.value = String(amountOf(colours, picked));
    }
    // A lone colour has all of it, past the slider's end.
    const pct = colours.length < 2 ? 100 : Number(amountIn.value);
    amountSay.textContent = `${pct}%`;
    amountIn.disabled = colours.length < 2;
    amountIn.setAttribute('aria-valuetext', `${pct}%`);
    removeBtn.disabled = colours.length < 2;
    addBtn.disabled = colours.length >= MAX_COLOURS;
    resetBtn.hidden = !pictures || !own;
    markBoards();
  }
  /** The colours changed: the bar, the heading, the grade and what Save sends. `dragged`: an input of the well or Amount. */
  function changed(next: OwnSwatch[], dragged = false) {
    colours = next;
    swatches = writeSwatches(colours);
    palette = parseSwatches(swatches);
    if (!own) {
      own = true;
      setSub();
    }
    saveOwn(store(), colours);
    drawColours();
    regrade(dragged);
  }
  /** Colours to start from: a picture's (`from` its string) or your own. */
  function useColours(next: OwnSwatch[], from: string) {
    colours = next;
    pictures = from;
    own = !from;
    picked = 0;
    swatches = writeSwatches(colours);
    palette = parseSwatches(swatches);
    drawColours();
  }
  function pick(i: number, focus = false) {
    picked = i;
    drawColours();
    if (focus) radios()[picked]?.focus();
  }

  // ── Undo and redo ───────────────────────────────────────────────────────
  /** The panel's picture as it stands. */
  const pictureNow = (): PictureShown => ({
    src: sourceImg.getAttribute('src') ?? '', name: sourceName, ar: sourceAr, chips: sheet.classList.contains('is-own'),
  });
  const snapshot = (): ColoursState => ({ colours: colours.map((c) => ({ ...c })), picked, pictures, own, picture: pictureNow() });
  const drawUndo = () => { undoBtn.hidden = !history.canUndo; };
  /** One step to undo: the state before `change`, kept if it changed anything. */
  function step(change: () => void) {
    const before = snapshot();
    change();
    if (JSON.stringify(snapshot()) !== JSON.stringify(before)) history.record(before);
    drawUndo();
  }
  /** A drag of the well or Amount: one step, from its first input to its change. */
  const dragStarts = () => { history.begin(snapshot()); drawUndo(); };
  const dragEnds = () => { history.end(snapshot()); drawUndo(); };
  function setSourceAr(ar: number) {
    sourceAr = ar;
    sourceFig.style.setProperty('--ar', String(ar));
    pic.style.setProperty('--ar', String(ar));
  }
  /** The picture in the panel: whose colours they are (or your own colours' chips). */
  function showPicture(p: PictureShown) {
    sourceName = p.name;
    sheet.classList.toggle('is-own', p.chips);
    if ((sourceImg.getAttribute('src') ?? '') !== p.src) {
      if (p.src) sourceImg.src = p.src;
      else sourceImg.removeAttribute('src');
    }
    setSourceAr(p.ar);
  }
  function restore(s: ColoursState) {
    colours = s.colours.map((c) => ({ ...c }));
    picked = s.picked;
    pictures = s.pictures;
    own = s.own;
    swatches = writeSwatches(colours);
    palette = parseSwatches(swatches);
    if (own) saveOwn(store(), colours);
    showPicture(s.picture);
    setSub();
    drawColours();
    regrade();
  }
  function undoRedo(redo: boolean) {
    const had = document.activeElement === undoBtn;
    const s = redo ? history.redo(snapshot()) : history.undo(snapshot());
    if (s) restore(s);
    drawUndo();
    // Nothing more to undo: the focus stays in the colours, not on a button gone.
    if (had && undoBtn.hidden) radios()[picked]?.focus();
  }
  undoBtn.addEventListener('click', () => undoRedo(false));
  // ⌘Z and ⇧⌘Z (Ctrl on others), anywhere in the sheet but a text field, which keeps its own.
  addEventListener('keydown', (e) => {
    if (sheet.hidden || e.defaultPrevented || !lut.hidden || !lr.hidden || pickerOpen()) return;
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'z') return;
    if ((e.target as Element | null)?.closest?.('input[type="text"], input:not([type]), textarea, [contenteditable]:not([contenteditable="false"])')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    undoRedo(e.shiftKey);
  }, true);

  bar.addEventListener('click', (e) => {
    const i = radios().indexOf((e.target as Element).closest('.rc-sw') as HTMLButtonElement);
    if (i >= 0) pick(i, true);
  });
  bar.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (step) pick((picked + step + colours.length) % colours.length, true);
    else if (e.key === 'Home') pick(0, true);
    else if (e.key === 'End') pick(colours.length - 1, true);
    else return;
    e.preventDefault();
  });
  chips.addEventListener('click', (e) => {
    const i = Number((e.target as HTMLElement).closest<HTMLElement>('.rc-chip')?.dataset.i);
    // The chips take no focus: it goes to the colour's radio, inside the sheet.
    if (Number.isInteger(i)) pick(i, true);
  });
  wheelIn.addEventListener('input', () => {
    dragStarts();
    changed(setHex(colours, picked, wheelIn.value), true);
  });
  wheelIn.addEventListener('change', dragEnds);
  hexIn.addEventListener('input', () => {
    const v = hexIn.value.trim();
    const hex = (v.startsWith('#') ? v : `#${v}`).toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(hex) && hex !== colours[picked]?.hex) step(() => changed(setHex(colours, picked, hex)));
  });
  hexIn.addEventListener('blur', () => { hexIn.value = colours[picked]?.hex ?? ''; });
  // Enter settles the field on the colour as it stands, the focus staying in it.
  hexIn.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    hexIn.value = colours[picked]?.hex ?? '';
  });
  amountIn.addEventListener('input', () => {
    dragStarts();
    changed(setAmount(colours, picked, Number(amountIn.value)), true);
  });
  amountIn.addEventListener('change', dragEnds);
  addBtn.addEventListener('click', () => {
    const r = addColour(colours, picked);
    if (!r) return;
    step(() => {
      picked = r.at;
      changed(r.list);
    });
    // Straight on to choosing it: the colour well has the focus (Add may now be
    // off, at the most), and the browser's picker opens where it lets a page.
    wheelIn.focus();
    try {
      wheelIn.showPicker?.();
    } catch {
      // Not allowed here: the well is focused for a tap or Space.
    }
  });
  removeBtn.addEventListener('click', () => {
    if (colours.length < 2) return;
    step(() => changed(removeColour(colours, picked)));
    radios()[picked]?.focus();
  });
  resetBtn.addEventListener('click', () => {
    step(() => {
      useColours(readSwatches(pictures), pictures);
      setSub();
      regrade();
    });
    radios()[0]?.focus();
  });

  // ── A colour taken from the picture ─────────────────────────────────────
  /** The panel's picture at its own size, read once a picture. */
  let pickFrom: { src: string; ctx: CanvasRenderingContext2D; width: number; height: number } | null = null;
  function pickSource() {
    const src = sourceImg.currentSrc || sourceImg.src;
    const { naturalWidth: width, naturalHeight: height } = sourceImg;
    if (!src || !sourceImg.complete || !width || !height) return null;
    if (pickFrom?.src === src) return pickFrom;
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(sourceImg, 0, 0);
    pickFrom = { src, ctx, width, height };
    return pickFrom;
  }
  /** The picture's colour under a point on screen: 5 × 5 of its own pixels; null off it, or with none. */
  function colourAt(x: number, y: number): string | null {
    if (sheet.classList.contains('is-own')) return null;
    const p = pickSource();
    if (!p) return null;
    const r = sourceImg.getBoundingClientRect();
    const at = containedPixel({ width: r.width, height: r.height }, p, x - r.left, y - r.top);
    if (!at) return null;
    const b = blockAround(at.x, at.y, p.width, p.height);
    try {
      return meanHex(p.ctx.getImageData(b.x, b.y, b.w, b.h).data);
    } catch {
      // A picture from another site can't be read.
      return null;
    }
  }
  const take = (hex: string) => {
    if (hex !== colours[picked]?.hex) step(() => changed(setHex(colours, picked, hex)));
  };
  // A click sets the picked colour, where the button came up (a click event's
  // own coordinates are whole pixels, several of the picture's); a finger or a
  // pen shows it in the ring first and sets it on release.
  let clicking: number | null = null;
  let touching: number | null = null;
  function showLoupe(x: number, y: number) {
    const hex = colourAt(x, y);
    const r = pic.getBoundingClientRect();
    loupe.style.left = `${x - r.left}px`;
    loupe.style.top = `${y - r.top}px`;
    if (hex) loupe.style.setProperty('--sw', hex);
    loupe.hidden = !hex;
  }
  pic.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || touching !== null || sheet.classList.contains('is-own') || !pickSource()) return;
    if (e.pointerType === 'mouse') {
      clicking = e.button === 0 ? e.pointerId : null;
      return;
    }
    e.preventDefault();
    touching = e.pointerId;
    pic.setPointerCapture(e.pointerId);
    showLoupe(e.clientX, e.clientY);
  });
  pic.addEventListener('pointermove', (e) => { if (e.pointerId === touching) showLoupe(e.clientX, e.clientY); });
  pic.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse') {
      const was = clicking;
      clicking = null;
      const hex = was === e.pointerId ? colourAt(e.clientX, e.clientY) : null;
      if (hex) take(hex);
      return;
    }
    if (e.pointerId !== touching) return;
    touching = null;
    loupe.hidden = true;
    const hex = colourAt(e.clientX, e.clientY);
    if (hex) take(hex);
  });
  for (const ev of ['pointercancel', 'lostpointercapture'] as const) {
    pic.addEventListener(ev, (e) => {
      if (ev === 'pointercancel' && e.pointerId === clicking) clicking = null;
      if (e.pointerId !== touching) return;
      touching = null;
      loupe.hidden = true;
    });
  }

  // ── From Inspiration: your photo under each picture's colours ───────────
  let tiles: Tile[] = [];
  const byLi = new Map<Element, Tile>();
  /** Bumped by a new photo and by Light: tiles made before are made again. */
  let stripGen = 0;
  /** Your photo, small, as the tiles draw it. */
  let stripPixels: ImageData | null = null;
  let stripQueue: Tile[] = [];
  let stripBusy = false;
  let blendFrame = 0;
  /** The tiles in view, or nearly. */
  const seen = new Set<Tile>();
  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
      for (const en of entries) {
        const t = byLi.get(en.target);
        if (!t) continue;
        if (en.isIntersecting) {
          seen.add(t);
          enqueue(t);
        } else {
          seen.delete(t);
        }
      }
    }, { root: stripList, rootMargin: '0px 240px' })
    : null;
  function buildTiles() {
    if (tiles.length || !boards.length) return;
    tiles = boards.flatMap((board) => {
      const sw = readSwatches(board.swatches);
      if (!sw.length) return [];
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'rc-tile';
      button.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-label', board.name);
      const printEl = document.createElement('span');
      printEl.className = 'rc-tile-print';
      const band = document.createElement('span');
      band.className = 'rc-tile-band';
      band.replaceChildren(...sw.map((s) => {
        const i = document.createElement('i');
        i.style.setProperty('--sw', s.hex);
        i.style.setProperty('--share', String(s.share));
        return i;
      }));
      button.append(printEl, band);
      li.append(button);
      const norm = writeSwatches(sw);
      const t: Tile = { board, li, button, print: printEl, canvas: null, norm, palette: parseSwatches(norm), made: null, gen: -1, blended: -1 };
      button.addEventListener('click', () => useBoard(t));
      byLi.set(li, t);
      return [t];
    });
    stripList.replaceChildren(...tiles.map((t) => t.li));
    stripCount.textContent = tiles.length ? String(tiles.length) : '';
    for (const t of tiles) io?.observe(t.li);
    markBoards();
  }
  /** Shown with a photo (not a clip) and a picture with colours to show it under. */
  function setStrip() {
    stripSec.hidden = !(shown() && !onScreen && tiles.length > 0 && stripPixels);
  }
  /** The tile whose colours are the ones in use. */
  function markBoards() {
    for (const t of tiles) t.button.setAttribute('aria-pressed', String(t.norm === swatches));
  }
  function enqueue(t: Tile) {
    if (t.gen === stripGen || stripQueue.includes(t)) return;
    stripQueue.push(t);
    void pump();
  }
  /** One tile at a time, each awaited: the strip's channel drops a job left waiting. */
  async function pump() {
    if (stripBusy) return;
    stripBusy = true;
    try {
      while (stripQueue.length && !sheet.hidden) {
        const t = stripQueue.shift() as Tile;
        if (t.gen === stripGen || !seen.has(t) || stripSec.hidden || !stripPixels) continue;
        const gen = stripGen;
        const mine = seq;
        try {
          const res = await grader().grade('strip', { palette: t.palette, params: params(), sample, size: COARSE });
          // A new photo or Light meanwhile: the tile is asked for again.
          if (gen !== stripGen || mine !== seq || sheet.hidden) continue;
          t.made = res;
          t.gen = gen;
          drawTile(t, true);
        } catch (err) {
          if (!isAbort(err)) console.warn('[recolour] strip', err);
        }
      }
    } finally {
      stripBusy = false;
    }
  }
  /** A tile through its table at the sheet's Strength; `fresh`, a new canvas (it fades in). */
  function drawTile(t: Tile, fresh: boolean) {
    const src = stripPixels;
    if (!src || !t.made) return;
    const s = Number(strength.value);
    const table = tableFromParts(t.made.parts, t.made.size, s / 100);
    const out = new ImageData(src.width, src.height);
    const d = src.data;
    const o = out.data;
    const c = new Float64Array(3);
    for (let i = 0; i < d.length; i += 4) {
      lookup(table, d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, c);
      o[i] = c[0] * 255;
      o[i + 1] = c[1] * 255;
      o[i + 2] = c[2] * 255;
      o[i + 3] = 255;
    }
    let cv = t.canvas;
    if (fresh || !cv) {
      cv = document.createElement('canvas');
      cv.width = src.width;
      cv.height = src.height;
      t.print.replaceChildren(cv);
      t.canvas = cv;
    }
    cv.getContext('2d')?.putImageData(out, 0, 0);
    t.blended = s;
  }
  /** A new photo (`clear`: the old tiles go) or Light: every tile made again as it is seen. */
  function restrip(clear: boolean) {
    stripGen++;
    stripQueue = [];
    cancelAnimationFrame(blendFrame);
    for (const t of tiles) {
      t.made = null;
      if (clear) {
        t.canvas = null;
        t.print.replaceChildren();
      }
    }
    if (stripPixels) for (const t of seen) enqueue(t);
  }
  function newStrip(img: HTMLImageElement) {
    buildTiles();
    stripPixels = stripCopy(img);
    for (const t of tiles) t.print.style.setProperty('--ar', String(mineAr));
    setStrip();
    restrip(true);
  }
  function clearStrip() {
    stripPixels = null;
    restrip(true);
    setStrip();
  }
  /** Strength changed: each tile blended again from its parts, two a frame. */
  function reblendStrip() {
    cancelAnimationFrame(blendFrame);
    const s = Number(strength.value);
    const todo = tiles.filter((t) => t.made && t.gen === stripGen && t.blended !== s);
    const next = () => {
      for (let n = 0; n < 2; n++) {
        const t = todo.shift();
        if (!t) {
          blendFrame = 0;
          return;
        }
        if (t.made && t.gen === stripGen) drawTile(t, false);
      }
      blendFrame = requestAnimationFrame(next);
    };
    blendFrame = requestAnimationFrame(next);
  }
  /** A tap on a tile: that picture's colours, and the panel's picture becomes it. */
  function useBoard(t: Tile) {
    const sw = readSwatches(t.board.swatches);
    if (!sw.length) return;
    step(() => {
      useColours(sw, writeSwatches(sw));
      showPicture({ src: t.board.thumb, name: t.board.name, ar: t.board.ar, chips: false });
      setSub();
      regrade();
    });
  }
  buildTiles();

  // ── Opening and closing ─────────────────────────────────────────────────
  sourceImg.addEventListener('load', () => {
    if (sourceImg.naturalWidth && !sheet.classList.contains('is-own')) setSourceAr(sourceImg.naturalWidth / sourceImg.naturalHeight);
  });
  /** Bumped by every opening and close: the photo it opened on has landed, or not, for this one. */
  let opening = 0;
  async function open(btn: HTMLElement) {
    // Your own colours, or the picture's bar.
    const yours = btn.hasAttribute('data-rc-own');
    const text = yours ? '' : btn.dataset.swatches ?? '';
    const sw = yours ? loadOwn(store()) : readSwatches(text);
    if (!sw.length) return;
    // A fullscreen viewer is in the top layer, over everything else: the sheet
    // is a full-screen task of its own, so leave fullscreen first.
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    if (!sheet.hidden || !btn.isConnected) return;
    sample = null;
    history.clear();
    useColours(sw, yours ? '' : writeSwatches(sw));
    // The viewer underneath: its picture is the one whose colours these are, and closing it closes this too.
    viewer = btn.closest<HTMLElement>('[role="dialog"]');
    const viewImg = yours ? null : viewer?.querySelector<HTMLImageElement>('#lb-img');
    // Your own colours stand as a square of paint chips.
    showPicture({
      src: viewImg?.currentSrc || viewImg?.getAttribute('src') || '',
      name: yours ? '' : btn.dataset.name ?? '',
      ar: yours ? 1 : viewImg?.naturalWidth ? viewImg.naturalWidth / viewImg.naturalHeight : 1.5,
      chips: yours,
    });
    // Strength and Light as you left them.
    const kept = readSession(store());
    strength.value = String(kept.strength);
    lightBox.checked = kept.light;
    wipeBox.checked = false;
    wipe = null;
    sheet.classList.remove('is-wiping');
    photo = null;
    mineName = '';
    lutChoice = loadLut(store());
    clearAnswers();
    contactMade = false;
    showEmpty();
    drawUndo();
    watch?.disconnect();
    if (viewer) {
      const v = viewer;
      watch = new MutationObserver(() => { if (v.hidden || !v.classList.contains('show')) close(); });
      watch.observe(v, { attributes: true, attributeFilter: ['hidden', 'class'] });
    }
    sheet.hidden = false;
    // After modal.ts has taken note of the button to come back to.
    requestAnimationFrame(() => { if (!sheet.hidden && viewer) viewer.inert = true; });
    // Your last photo from the archive, if it is still there, else the archive's
    // first: as "From your archive" would. The contact sheet waits till it lands.
    const { from } = archivePhotos();
    const start = kept.photo && from.includes(kept.photo) ? kept.photo : from[0];
    if (!start) return;
    const n = ++opening;
    sheet.classList.add('is-loading');
    void choose({ id: start }, nameOf(start)).finally(() => { if (n === opening) sheet.classList.remove('is-loading'); });
  }
  function close() {
    if (sheet.hidden) return;
    opening++;
    sheet.classList.remove('is-loading');
    // The small sheets over it go first.
    closeLut();
    closeLr();
    stopImport();
    seq++;
    chosen++;
    watch?.disconnect();
    watch = null;
    // The picker it opened goes with it.
    if (picking) closePicker();
    forget();
    photo = null;
    sample = null;
    made = null;
    latest = null;
    clearTimeout(rest);
    client?.terminate();
    client = null;
    history.clear();
    pickFrom = null;
    touching = null;
    loupe.hidden = true;
    clearStrip();
    dropPreview();
    showEmpty();
    const v = viewer;
    viewer = null;
    // Closed because the viewer is closing: the viewer gives the focus back
    // itself, so its Recolour button, about to be hidden, stays inert until
    // modal.ts has looked for somewhere to put the focus.
    const going = Boolean(v && (v.hidden || !v.classList.contains('show')));
    if (v && !going) v.inert = false;
    sheet.hidden = true;
    sourceImg.removeAttribute('src');
    if (v && going) requestAnimationFrame(() => { v.inert = false; });
  }

  document.addEventListener('click', (e) => {
    const btn = (e.target as Element | null)?.closest?.<HTMLElement>('.lb-recolour, [data-rc-own]');
    if (btn && sheet.hidden) void open(btn);
  });
  $('rc-close').addEventListener('click', close);
  // Escape with Lightroom or LUT open closes that alone, wherever the focus is.
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || (lut.hidden && lr.hidden) || e.defaultPrevented) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    closeLut();
    closeLr();
  }, true);
  // Escape closes this, not the viewer under it; the picker over it closes first.
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || sheet.hidden || e.defaultPrevented) return;
    if (!lut.hidden || !lr.hidden || pickerOpen()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    close();
  }, true);
  // The viewers' own keys (next photo, slideshow, zoom) stay with the viewer.
  // Tab is modal.ts's; Enter and Space on a button are its own, and press.ts's.
  sheet.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') return;
    if ((e.key === ' ' || e.key === 'Enter') && (e.target as Element).closest('button, input, [role="button"]')) return;
    e.stopPropagation();
    if (e.key === '\\' && canvas && shown() && !(e.target as Element).closest('input, textarea, select')) {
      e.preventDefault();
      setHolding(true);
    }
  });
  addEventListener('pagehide', () => {
    forget(true);
    close();
  });
}
