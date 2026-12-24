// Recolour (#227), the sheet (components/Recolour.astro): a picture's colours on
// another photo. One delegated listener opens it from any `.lb-recolour`, which
// carries the bar's own `data-swatches` ("#rrggbb:share,…") and the picture's
// file name (`data-name`, for the title); the picture itself is the viewer's
// own `#lb-img`, shown beside your photo.
//
// The colours are yours to change (lib/recolour/own.ts): the bar is a row of
// radios, the one picked has its colour, hex, Amount and Remove under it, +
// adds one and Reset gives the picture's back. A `[data-rc-own]` button opens
// the sheet on your own colours with no picture: the last ones you made.
// Every change makes the grade again (once a frame at most) and is what Save
// and the preset send.
//
// The photo is one from the archive (`id`) or one imported for the occasion
// (`token`: the Mac holds it until the sheet closes, never in the archive). Its
// preview is drawn by RecolourPreview through the same table the Mac's Image
// export uses; Strength is baked into that table, once a frame at most.
// Everything the Mac answers with goes through /api/recolour/*.
//
// LUT (#228) opens a small sheet of its own, `#rc-lut`, over this one: the
// grade baked here in the browser for the footage it will be applied to
// (lib/recolour/footage.ts) and downloaded as a .cube for Resolve. An imported
// clip is your photo one frame at a time (the Mac shows each as Rec.709), a
// scrubber under it; its grade is made for its colours pooled over every
// frame, so it doesn't change with the frame.

import { makeGrade, parseSwatches, type Grade, type PaletteSwatch } from '../recolour/grade';
import {
  bakeLut, DEFAULT_LUT_SIZE, DEFAULT_SPACE, LUT_SIZES, lutName, type Footage, type FootageSpace, type Gamut, type LutSize,
} from '../recolour/footage';
import {
  addColour, amountOf, loadOwn, MAX_COLOURS, readSwatches, removeColour, saveOwn, setAmount, setHex,
  writeSwatches, type OwnSwatch,
} from '../recolour/own';
import { bakeTable, toCube } from '../recolour/table';
import { RecolourPreview } from '../recolour/preview-gl';
import { recolourTitle } from '../match/names';
import { isIOS } from '../install';
import { closePicker, openPicker, type PickerItem } from './album-picker';
import { showSaveNote } from './album-api';
import { isBusy, setBusy } from './busy';

/** An imported clip: its frames' times (s), what it was shot in, and its colours pooled over every frame. */
interface Clip { times: number[]; footage: Footage; gamut: Gamut; sample: Float32Array; duration: number }
type Photo = { id: string } | { token: string; clip?: Clip };

const FAILED = 'Couldn’t recolour';
const REFUSED = 'Can’t open this file';
const CLIP_REFUSED = 'Can’t open this clip';
const LUT_FAILED = 'Couldn’t make the LUT';
const NO_GL = 'This browser can’t draw the preview';
const DEFAULT_STRENGTH = '75';
/** Decoded frames of a clip kept for the scrubber. */
const KEEP_FRAMES = 6;
/** The LUT's last footage, gamut and size, kept in this browser. */
const LUT_KEY = 'recolour.lut';

/** The Mac turned it down, in its own words (the reason behind a tap). */
class Refusal extends Error {}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const post = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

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

const store = () => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

export function startRecolour() {
  const found = document.getElementById('rc-sheet');
  if (!found) return;
  const sheet: HTMLElement = found;
  const sub = $('rc-sub');
  const mineFig = $('rc-mine');
  const print = $('rc-print');
  const empty = $('rc-empty');
  const archiveBtn = $<HTMLButtonElement>('rc-archive');
  const importBtn = $<HTMLButtonElement>('rc-import');
  const file = $<HTMLInputElement>('rc-file');
  const line = $('rc-line');
  const changeBtn = $<HTMLButtonElement>('rc-change');
  const sourceFig = $('rc-source-fig');
  const sourceImg = $<HTMLImageElement>('rc-source');
  const bar = $('rc-bar');
  const chips = $('rc-chips');
  const addBtn = $<HTMLButtonElement>('rc-add');
  const resetBtn = $<HTMLButtonElement>('rc-reset');
  const wheelIn = $<HTMLInputElement>('rc-wheel');
  const hexIn = $<HTMLInputElement>('rc-hex');
  const amountIn = $<HTMLInputElement>('rc-amount');
  const amountSay = $('rc-amount-say');
  const removeBtn = $<HTMLButtonElement>('rc-remove');
  const strength = $<HTMLInputElement>('rc-strength');
  const wipeBox = $<HTMLInputElement>('rc-wipe');
  const imageBtn = $<HTMLButtonElement>('rc-image');
  const presetBtn = $<HTMLButtonElement>('rc-preset');
  const lutBtn = $<HTMLButtonElement>('rc-lut-open');
  const word = $('rc-word');
  const scrubRow = $('rc-scrubrow');
  const scrub = $<HTMLInputElement>('rc-scrub');
  const scrubSay = $('rc-scrub-t');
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
  /** The colours changed since the grade was made. */
  let stale = false;
  /** The file names the title is made from: the picture's, and your photo's. */
  let sourceName = '';
  let mineName = '';
  let grade: Grade | null = null;
  let photo: Photo | null = null;
  let preview: RecolourPreview | null = null;
  let canvas: HTMLCanvasElement | null = null;
  /** The wipe, 0–1 across the photo; null with Before / after off. */
  let wipe: number | null = null;
  /** Held down (the photo, or `\`): the original, whole. */
  let holding = false;
  /** The strength the table on the GPU was baked at; -1 for none yet. */
  let baked = -1;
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

  const key = () => `${photo && ('id' in photo ? photo.id : photo.token)}|${strength.value}|${swatches}`;
  const shown = () => sheet.classList.contains('has-photo');
  /** An answer to work started at `mine` that still has somewhere to go. */
  const current = (mine: number) => mine === seq && !sheet.hidden;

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
  /** The grade for the colours as they stand: made again after a change. */
  function currentGrade(): Grade | null {
    if (stale) {
      grade = palette.length ? makeGrade(palette, {}, sample ?? undefined) : null;
      stale = false;
      baked = -1;
    }
    return grade;
  }
  function paint() {
    frame = 0;
    if (!preview || !currentGrade() || !grade) return;
    const s = Number(strength.value);
    if (s !== baked) {
      preview.setTable(bakeTable(grade, s / 100));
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
    baked = -1;
    return preview;
  }
  function lost() {
    const inside = sheet.contains(document.activeElement);
    seq++;
    forget();
    photo = null;
    clearAnswers();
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

  // ── Strength, and what it makes stale ───────────────────────────────────
  function clearAnswers() {
    word.textContent = '';
    if (ready) setReady(null);
  }
  strength.addEventListener('input', () => {
    clearAnswers();
    schedule();
  });

  // ── The two states: your frame empty, or your photo in it ───────────────
  function setSub() {
    const t = recolourTitle(shown() ? mineName : null, sourceName, own);
    sub.textContent = t;
    sub.hidden = !t;
  }
  function setControls(on: boolean) {
    for (const el of [strength, wipeBox, imageBtn, presetBtn]) el.disabled = !on;
  }
  function showEmpty() {
    sheet.classList.remove('has-photo', 'is-holding');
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
   * A clip as your photo, or none: LUT is the export (Save and the preset
   * hidden), the scrubber under it, and the LUT made for the clip's own
   * footage and colours while it is there.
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
    presetBtn.hidden = on;
    lutBtn.classList.toggle('btn-primary', on);
    const n = next?.clip.times.length ?? 0;
    scrubRow.hidden = n < 2;
    if (next && next.token !== was?.token) {
      scrub.max = String(Math.max(0, n - 1));
      scrub.value = '0';
      sayTime(0);
    }
    if (!lut.hidden) drawLut();
  }

  // ── Choosing the photo ──────────────────────────────────────────────────
  async function choose(next: Photo, name: string) {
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
    const waiting = 'id' in next ? archiveBtn : null;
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
      p.setImage(img);
      // The grade is made for this photo: its colours shared out over the
      // swatches. A clip's are pooled over every frame, so no frame changes it.
      sample = clip ? clip.clip.sample : photoSample(img);
      stale = true;
      mineName = name;
      showPhoto(img.naturalWidth / img.naturalHeight || 1.5, clip);
      if (clip) {
        keepFrame(0, img);
        frameShown = 0;
      }
      paint();
      requestAnimationFrame(() => {
        const at = document.activeElement;
        // From the picker or the empty frame, focus would be nowhere: Change is next to the photo.
        if (current(mine) && shown() && (!sheet.contains(at) || empty.contains(at))) changeBtn.focus({ preventScroll: true });
      });
    } catch (err) {
      if (mine !== seq) return;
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
    seq++;
    forget();
    photo = null;
    sample = null;
    clearAnswers();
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
  const what = () => {
    const g = currentGrade();
    return {
      ...(photo && 'id' in photo ? { id: photo.id } : { token: photo && 'token' in photo ? photo.token : '' }),
      swatches,
      strength: Number(strength.value) / 100,
      // The preview's own grade, so the file is what was on screen.
      ...(g ? { bias: Array.from(g.bias), light: Array.from(g.light) } : {}),
    };
  };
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
        const res = await fetch('/api/recolour/image', post(what()));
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
      if (!current(mine)) return;
      console.warn('[recolour] image', err);
      if (ready) setReady(null);
      failed(err);
    } finally {
      setBusy(imageBtn, false);
      imageBtn.style.minWidth = '';
    }
  });

  presetBtn.addEventListener('click', async () => {
    if (!photo || isBusy(presetBtn)) return;
    const k = key();
    const mine = seq;
    setBusy(presetBtn, true);
    try {
      const res = await fetch('/api/recolour/preset', post(what()));
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || typeof data.xmp !== 'string') throw new Refusal(typeof data.error === 'string' ? data.error : '');
      if (!current(mine)) return;
      download(new File([data.xmp], typeof data.filename === 'string' ? data.filename : 'Photo recoloured.xmp', { type: 'application/rdf+xml' }));
      // How close Lightroom gets, until the photo or the strength changes.
      if (key() === k && typeof data.word === 'string') word.textContent = data.word;
    } catch (err) {
      if (!current(mine)) return;
      console.warn('[recolour] preset', err);
      failed(err);
    } finally {
      setBusy(presetBtn, false);
    }
  });

  // ── The LUT, for Resolve ────────────────────────────────────────────────
  function pressIn(seg: HTMLElement, v: string) {
    for (const b of seg.querySelectorAll<HTMLButtonElement>('button[data-v]')) b.setAttribute('aria-pressed', String(b.dataset.v === v));
  }
  const chosenIn = (e: Event) => (e.target as Element).closest<HTMLButtonElement>('button[data-v]')?.dataset.v;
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
    if (sheet.hidden || !lut.hidden) return;
    // Its own Strength, starting at the preview's.
    lutStrength.value = strength.value;
    setSteps(false);
    drawLut();
    lut.hidden = false;
    // After modal.ts has taken note of LUT, to give the focus back to.
    requestAnimationFrame(() => { if (!lut.hidden) sheet.inert = true; });
  }
  function closeLut() {
    if (lut.hidden) return;
    // The sheet first, so modal.ts can put the focus back on LUT.
    sheet.inert = false;
    lut.hidden = true;
  }
  /** The grade the LUT bakes: the preview's own, or with your frame empty the colours' alone. */
  function lutGrade(): Grade | null {
    if (shown()) return currentGrade();
    return palette.length ? makeGrade(palette) : null;
  }
  /** What you chose, kept; a clip's own footage and gamut only while it is your photo. */
  const keepLut = (change: Partial<LutChoice>) => saveLut(store(), { ...loadLut(store()), ...change });
  lutBtn.addEventListener('click', openLut);
  $('rc-lut-close').addEventListener('click', closeLut);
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
    stale = true;
    clearAnswers();
    schedule();
    drawLut();
  });
  lutInfo.addEventListener('click', () => setSteps(lutInfo.getAttribute('aria-expanded') !== 'true'));
  lutDownload.addEventListener('click', async () => {
    if (lut.hidden || isBusy(lutDownload)) return;
    const mine = seq;
    setBusy(lutDownload, true);
    try {
      // A frame for the busy state to show before the table holds the page.
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      if (!current(mine) || lut.hidden) return;
      const space: FootageSpace = { footage: lutChoice.footage, gamut: lutChoice.gamut };
      const { size } = lutChoice;
      const table = bakeLut(lutGrade(), Number(lutStrength.value) / 100, space, size);
      const title = lutName((shown() && mineName) || sourceName || 'Your colours', space, size);
      download(new File([toCube(table, title)], `${title}.cube`, { type: 'text/plain' }));
    } catch (err) {
      console.warn('[recolour] lut', err);
      failed(err, LUT_FAILED);
    } finally {
      setBusy(lutDownload, false);
    }
  });
  // A press on the scrim, begun and ended there, closes it, as the app's other sheets (backdrop.ts).
  let onScrim = false;
  lut.addEventListener('pointerdown', (e) => { onScrim = e.target === lut; });
  // A file dropped here would open in the tab: the LUT sheet takes none.
  for (const ev of ['dragover', 'drop'] as const) lut.addEventListener(ev, (e) => { if (hasFiles(e)) e.preventDefault(); });
  lut.addEventListener('click', (e) => {
    const was = onScrim;
    onScrim = false;
    if (was && e.target === lut) closeLut();
  });
  // The viewers' own keys stay with the viewer, as from the sheet; Escape is the capture listener's.
  lut.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') return;
    if ((e.key === ' ' || e.key === 'Enter') && (e.target as Element).closest('button, input, [role="button"]')) return;
    e.stopPropagation();
  });

  // ── The colours ─────────────────────────────────────────────────────────
  const radios = () => [...bar.querySelectorAll<HTMLButtonElement>('.rc-sw')];
  /** The bar, the chips and the picked colour's row, as the colours stand. */
  function drawColours() {
    picked = Math.min(Math.max(0, picked), colours.length - 1);
    // The radios are kept while their number stays, so the one with the focus keeps it.
    if (bar.children.length !== colours.length) {
      bar.replaceChildren(...colours.map(() => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rc-sw';
        b.setAttribute('role', 'radio');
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
    });
    chips.replaceChildren(...colours.map((c, i) => {
      const d = document.createElement('span');
      d.className = `rc-chip${i === picked ? ' is-on' : ''}`;
      d.dataset.i = String(i);
      d.style.setProperty('--sw', c.hex);
      d.style.setProperty('--share', String(c.share));
      return d;
    }));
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
  }
  /** The colours changed: the bar, the heading, the grade and what Save sends. */
  function changed(next: OwnSwatch[], save = true) {
    colours = next;
    swatches = writeSwatches(colours);
    palette = parseSwatches(swatches);
    stale = true;
    if (!own) {
      own = true;
      setSub();
    }
    if (save) saveOwn(store(), colours);
    clearAnswers();
    drawColours();
    schedule();
  }
  /** Colours to start from: a picture's (`from` its string) or your own. */
  function useColours(next: OwnSwatch[], from: string) {
    colours = next;
    pictures = from;
    own = !from;
    picked = 0;
    swatches = writeSwatches(colours);
    palette = parseSwatches(swatches);
    stale = true;
    drawColours();
  }
  function pick(i: number, focus = false) {
    picked = i;
    drawColours();
    if (focus) radios()[picked]?.focus();
  }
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
  wheelIn.addEventListener('input', () => changed(setHex(colours, picked, wheelIn.value)));
  hexIn.addEventListener('input', () => {
    const v = hexIn.value.trim();
    const hex = (v.startsWith('#') ? v : `#${v}`).toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(hex) && hex !== colours[picked]?.hex) changed(setHex(colours, picked, hex));
  });
  hexIn.addEventListener('blur', () => { hexIn.value = colours[picked]?.hex ?? ''; });
  // Enter settles the field on the colour as it stands, the focus staying in it.
  hexIn.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    hexIn.value = colours[picked]?.hex ?? '';
  });
  amountIn.addEventListener('input', () => changed(setAmount(colours, picked, Number(amountIn.value))));
  addBtn.addEventListener('click', () => {
    const r = addColour(colours, picked);
    if (!r) return;
    picked = r.at;
    changed(r.list);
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
    changed(removeColour(colours, picked));
    radios()[picked]?.focus();
  });
  resetBtn.addEventListener('click', () => {
    useColours(readSwatches(pictures), pictures);
    setSub();
    clearAnswers();
    schedule();
    radios()[0]?.focus();
  });

  // ── Opening and closing ─────────────────────────────────────────────────
  sourceImg.addEventListener('load', () => {
    if (sourceImg.naturalWidth && !sheet.classList.contains('is-own')) sourceFig.style.setProperty('--ar', String(sourceImg.naturalWidth / sourceImg.naturalHeight));
  });
  async function open(btn: HTMLElement) {
    // Your own colours, or the picture's bar.
    const mine = btn.hasAttribute('data-rc-own');
    const text = mine ? '' : btn.dataset.swatches ?? '';
    const sw = mine ? loadOwn(store()) : readSwatches(text);
    if (!sw.length) return;
    // A fullscreen viewer is in the top layer, over everything else: the sheet
    // is a full-screen task of its own, so leave fullscreen first.
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    if (!sheet.hidden || !btn.isConnected) return;
    sourceName = mine ? '' : btn.dataset.name ?? '';
    sample = null;
    useColours(sw, mine ? '' : writeSwatches(sw));
    sheet.classList.toggle('is-own', mine);
    // The viewer underneath: its picture is the one whose colours these are, and closing it closes this too.
    viewer = btn.closest<HTMLElement>('[role="dialog"]');
    const pic = mine ? null : viewer?.querySelector<HTMLImageElement>('#lb-img');
    const src = pic?.currentSrc || pic?.getAttribute('src') || '';
    // Your own colours stand as a square of paint chips.
    sourceFig.style.setProperty('--ar', String(mine ? 1 : pic?.naturalWidth ? pic.naturalWidth / pic.naturalHeight : 1.5));
    if (src) sourceImg.src = src;
    else sourceImg.removeAttribute('src');
    strength.value = DEFAULT_STRENGTH;
    wipeBox.checked = false;
    wipe = null;
    sheet.classList.remove('is-wiping');
    photo = null;
    mineName = '';
    lutChoice = loadLut(store());
    clearAnswers();
    showEmpty();
    watch?.disconnect();
    if (viewer) {
      const v = viewer;
      watch = new MutationObserver(() => { if (v.hidden || !v.classList.contains('show')) close(); });
      watch.observe(v, { attributes: true, attributeFilter: ['hidden', 'class'] });
    }
    sheet.hidden = false;
    // After modal.ts has taken note of the button to come back to.
    requestAnimationFrame(() => { if (!sheet.hidden && viewer) viewer.inert = true; });
  }
  function close() {
    if (sheet.hidden) return;
    // The LUT sheet over it goes first.
    closeLut();
    stopImport();
    seq++;
    chosen++;
    watch?.disconnect();
    watch = null;
    // The picker it opened goes with it.
    if (picking) closePicker();
    forget();
    photo = null;
    grade = null;
    sample = null;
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
  // Escape with the LUT sheet open closes that alone, wherever the focus is.
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || lut.hidden || e.defaultPrevented) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    closeLut();
  }, true);
  // Escape closes this, not the viewer under it; the picker over it closes first.
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || sheet.hidden || e.defaultPrevented) return;
    if (!lut.hidden || document.getElementById('album-picker')?.hidden === false) return;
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
