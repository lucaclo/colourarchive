// The moving-photo maker on Add & remove. A clip goes up to the Mac, the
// page brushes the part that keeps moving on its proxy, picks the loop and
// the still, and Add makes it (src/pages/api/motion/*).
//
// upload.astro's inline script can't import, so this hangs off the window:
// `window.motionMaker.open(file)` resolves with the result rows, shaped as
// /api/upload's, or null on Cancel. One clip at a time.
//
// The stage is a canvas at the proxy's own size, CSS-scaled to fit. Each
// frame draws the still, then the playing proxy masked by what was brushed,
// so the stage is the finished photo, give or take the server's crossfade.
// Slow plays the proxy at half speed, as the loop will be.

import { MIN_LOOP, SLOW, defaultRecipe, maxSpan, shownLength } from '../motion/recipe';
import { subjectRect } from '../motion/subject-fit';
import { isBusy, setBusy } from './busy';
import { shutter } from './sound';

export type MakerRow = { filename: string; status: string; error?: string; [key: string]: unknown };

declare global {
  interface Window {
    motionMaker?: { open(file: File): Promise<MakerRow[] | null> };
  }
}

type Clip = {
  token: string; name: string; duration: number; width: number; height: number; fps: number; trimmed: boolean;
  /** This Mac can make the frames in between: Slow is offered. */
  frames?: boolean;
};
type Handle = 'start' | 'end' | 'still';

const STEP = 0.1;
const BIG_STEP = 1;
const SIZE_MIN = 2;
const SIZE_MAX = 30;
const SIZE_DEFAULT = 8;
const TINT = 0.4;
const TINT_FADE = 600;
const SEND_SHARE = 0.8;
const COULDNT = 'Couldn’t add this clip';
const MAKE_FAILED = 'Couldn’t make it';
const NO_SUBJECT = 'No subject found';

interface Session {
  file: File;
  resolve: (rows: MakerRow[] | null) => void;
  xhr: XMLHttpRequest | null;
  sent: boolean;
  cancelled: boolean;
  token: string;
  url: string;
  duration: number;
  start: number;
  end: number;
  still: number;
  slow: boolean;
  ready: boolean;
  making: boolean;
  brushed: boolean;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const cents = (n: number) => Math.round(n * 100) / 100;
const secs = (n: number) => `${n.toFixed(1)} s`;

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function button(cls: string, text: string): HTMLButtonElement {
  const b = make('button', cls, text);
  b.type = 'button';
  return b;
}

function sourceVideo(): HTMLVideoElement {
  const v = make('video', 'mm-src');
  v.muted = true;
  v.setAttribute('muted', '');
  v.playsInline = true;
  v.preload = 'auto';
  v.disablePictureInPicture = true;
  v.setAttribute('aria-hidden', 'true');
  v.tabIndex = -1;
  return v;
}

function slider(cls: string, label: string): HTMLDivElement {
  const h = make('div', `mm-handle ${cls}`);
  h.setAttribute('role', 'slider');
  h.setAttribute('aria-label', label);
  h.tabIndex = 0;
  return h;
}

// ---------------------------------------------------------------------------
// The overlay, built once on first use.

type UI = ReturnType<typeof build>;

function build() {
  const root = make('div', 'mm');
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Moving photo');
  root.dataset.modal = '';

  const head = make('div', 'mm-head');
  const cancel = button('btn mm-cancel', 'Cancel');
  const title = make('h2', 'mm-title', 'Moving photo');
  const add = button('btn btn-primary mm-add', 'Add');
  add.disabled = true;
  head.append(cancel, title, add);

  const stage = make('div', 'mm-stage');
  const view = make('div', 'mm-view');
  const still = sourceVideo();
  const loop = sourceVideo();
  const canvas = make('canvas', 'mm-canvas');
  view.append(still, loop, canvas);
  const ring = make('div', 'mm-ring');
  ring.setAttribute('aria-hidden', 'true');
  ring.hidden = true;
  const wait = make('div', 'mm-wait');
  const waitText = make('p', 'mm-wait-text', 'Sending');
  waitText.id = 'mm-wait-text';
  const bar = make('div', 'mm-bar');
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-labelledby', waitText.id);
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', '100');
  bar.setAttribute('aria-valuenow', '0');
  const fill = make('div', 'mm-bar-fill');
  bar.append(fill);
  wait.append(bar, waitText);
  // A failed make: the app's quiet corner note (Add & remove's .inbox-note),
  // title only, the reason one tap away, and a close.
  const note = make('div', 'inbox-note mm-note');
  note.setAttribute('role', 'status');
  note.hidden = true;
  const noteTitle = button('inbox-note-title', '');
  const noteDot = make('span', 'inbox-note-dot');
  noteDot.setAttribute('aria-hidden', 'true');
  const noteText = make('span');
  noteTitle.append(noteDot, noteText);
  const noteClose = button('inbox-note-close', '×');
  noteClose.setAttribute('aria-label', 'Dismiss');
  const noteBody = make('div', 'inbox-note-body');
  noteBody.id = 'mm-note-body';
  noteBody.hidden = true;
  note.append(noteTitle, noteClose, noteBody);
  stage.append(view, ring, wait, note);

  const controls = make('div', 'mm-controls');
  controls.inert = true;
  const time = make('div', 'mm-row mm-time');
  const track = make('div', 'mm-track');
  const rail = make('div', 'mm-rail');
  const span = make('div', 'mm-span');
  const playhead = make('div', 'mm-playhead');
  playhead.setAttribute('aria-hidden', 'true');
  const hStart = slider('mm-start', 'Loop start');
  const hEnd = slider('mm-end', 'Loop end');
  const hStill = slider('mm-still', 'Still');
  track.append(rail, span, playhead, hStart, hEnd, hStill);
  const length = make('span', 'mm-len');
  // Offered only where the Mac can make the frames in between (see ready).
  const slowLabel = make('label', 'mm-slow');
  slowLabel.hidden = true;
  const slow = make('input', 'switch');
  slow.type = 'checkbox';
  slowLabel.append(slow, make('span', '', 'Slow'));
  time.append(track, length, slowLabel);

  const tools = make('div', 'mm-row mm-tools');
  const seg = make('div', 'mm-seg');
  seg.dataset.seg = '';
  seg.setAttribute('role', 'group');
  const brush = button('', 'Brush');
  brush.setAttribute('aria-pressed', 'true');
  const erase = button('', 'Erase');
  erase.setAttribute('aria-pressed', 'false');
  seg.append(brush, erase);
  const sizeLabel = make('label', 'mm-size');
  const size = make('input');
  size.type = 'range';
  size.min = String(SIZE_MIN);
  size.max = String(SIZE_MAX);
  size.step = '1';
  size.value = String(SIZE_DEFAULT);
  sizeLabel.append(make('span', '', 'Size'), size);
  const all = button('btn mm-all', 'All');
  const clear = button('btn mm-clear', 'Clear');
  // The still frame's subject as the brush, or everything but it (the Mac finds it).
  const subject = button('btn mm-subject', 'Subject');
  const rest = button('btn mm-rest', 'Rest');
  tools.append(seg, sizeLabel, all, clear, subject, rest);
  controls.append(time, tools);

  root.append(head, stage, controls);
  document.body.append(root);
  return {
    root, cancel, add, stage, view, still, loop, canvas, ring, wait, waitText, bar, fill,
    controls, track, span, playhead, hStart, hEnd, hStill, length, slowLabel, slow, brush, erase, size, all, clear, subject, rest,
    note, noteTitle, noteText, noteClose, noteBody,
  };
}

// ---------------------------------------------------------------------------

let ui: UI | null = null;
let current: Session | null = null;
let raf = 0;
let w = 0;
let h = 0;
let ctx: CanvasRenderingContext2D | null = null;
const mask = document.createElement('canvas');
const work = document.createElement('canvas');
const tint = document.createElement('canvas');
const mctx = mask.getContext('2d')!;
const wctx = work.getContext('2d')!;
const tctx = tint.getContext('2d')!;
let accent = '#d9b26f';
let mode: 'brush' | 'erase' = 'brush';
let painting = false;
let last = { x: 0, y: 0 };
let tintFrom = 0; // when the last stroke let go; 0 while one is down
let dragging: Handle | null = null;
let grab = 0;
let pendingStill = false;
let pendingLoop: number | null = null;

const fine = matchMedia('(hover: hover) and (pointer: fine)');

/** The page's accent as a colour the canvas takes, or a warm default. */
function readAccent(): string {
  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) return accent;
  probe.fillStyle = '#d9b26f';
  const v = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  if (v) probe.fillStyle = v; // a colour the canvas can't read is ignored
  return String(probe.fillStyle);
}

function setWait(text: string, share: number) {
  if (!ui) return;
  if (ui.waitText.textContent !== text) ui.waitText.textContent = text;
  const pct = Math.round(clamp(share, 0, 1) * 100);
  ui.fill.style.width = `${pct}%`;
  ui.bar.setAttribute('aria-valuenow', String(pct));
}

function syncAdd() {
  if (!ui || !current) return;
  // Not while making: Add stays enabled and busy, so focus stays on it.
  ui.add.disabled = !current.ready || !current.brushed;
}

function hideNote() {
  if (!ui) return;
  ui.note.hidden = true;
  ui.noteBody.hidden = true;
  ui.noteTitle.setAttribute('aria-expanded', 'false');
}

/** "Couldn’t make it" (or `title`), with the server's reason behind a tap when it says more. */
function showNote(reason: string, title = MAKE_FAILED) {
  if (!ui) return;
  hideNote();
  const more = Boolean(reason) && reason !== title;
  ui.noteText.textContent = title;
  ui.noteBody.textContent = more ? reason : '';
  ui.noteTitle.disabled = !more;
  if (more) {
    ui.noteTitle.setAttribute('aria-controls', ui.noteBody.id);
  } else {
    ui.noteTitle.removeAttribute('aria-controls');
    ui.noteTitle.removeAttribute('aria-expanded');
  }
  ui.note.hidden = false;
}

const dropStaging = (token: string, keepalive = false) => {
  if (token) void fetch(`/api/motion/clip?token=${encodeURIComponent(token)}`, { method: 'DELETE', keepalive }).catch(() => {});
};

// --- Brushing ---------------------------------------------------------------

/** Brush radius in proxy pixels: Size is the diameter, as a share of the short side. */
const radius = () => (Number(ui?.size.value ?? SIZE_DEFAULT) / 100) * Math.min(w, h) / 2;

function dab(x: number, y: number) {
  const r = Math.max(1, radius());
  const g = mctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  mctx.globalCompositeOperation = mode === 'erase' ? 'destination-out' : 'source-over';
  mctx.fillStyle = g;
  mctx.beginPath();
  mctx.arc(x, y, r, 0, Math.PI * 2);
  mctx.fill();
  mctx.globalCompositeOperation = 'source-over';
}

/** Dabs from the last one to (x, y), a quarter of the radius apart. */
function strokeTo(x: number, y: number) {
  const step = Math.max(1, radius() * 0.25);
  let dx = x - last.x;
  let dy = y - last.y;
  let dist = Math.hypot(dx, dy);
  while (dist >= step) {
    last = { x: last.x + (dx / dist) * step, y: last.y + (dy / dist) * step };
    dab(last.x, last.y);
    dx = x - last.x;
    dy = y - last.y;
    dist = Math.hypot(dx, dy);
  }
}

function toCanvas(e: PointerEvent): { x: number; y: number } {
  const r = ui!.canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * w, y: ((e.clientY - r.top) / r.height) * h };
}

/** Is anything brushed? Read on let-go, not per move. */
function anyBrushed(): boolean {
  if (!w || !h) return false;
  const data = mctx.getImageData(0, 0, w, h).data;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 8) return true;
  return false;
}

function showRing(e: PointerEvent) {
  if (!ui) return;
  if (!fine.matches || e.pointerType !== 'mouse' || !current?.ready) {
    ui.ring.hidden = true;
    return;
  }
  const stage = ui.stage.getBoundingClientRect();
  const d = radius() * 2 * (ui.canvas.clientWidth / w);
  ui.ring.hidden = false;
  ui.ring.style.width = `${d}px`;
  ui.ring.style.height = `${d}px`;
  ui.ring.style.left = `${e.clientX - stage.left}px`;
  ui.ring.style.top = `${e.clientY - stage.top}px`;
}

let finding = false; // Subject or Rest is asking the Mac

/**
 * Subject: the brush becomes the subject of the still frame. Rest: everything
 * but it. The Mac finds it (POST /api/motion/subject); with none found the
 * brush is left as it was and the corner note says so.
 */
async function fillSubject(which: 'subject' | 'rest', btn: HTMLButtonElement) {
  const s = current;
  if (!ui || !s?.ready || s.making || finding || isBusy(btn)) return;
  finding = true;
  hideNote();
  setBusy(btn, true);
  let img: ImageBitmap | null = null;
  let reason = '';
  try {
    const res = await fetch('/api/motion/subject', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: s.token, at: s.still }),
    });
    if (res.status === 200) img = await createImageBitmap(await res.blob());
    else if (res.status !== 204) {
      const data = await res.json().catch(() => ({}));
      console.warn('[motion] subject:', data.error || `HTTP ${res.status}`);
      if (res.status === 501 && data.error) reason = data.error; // the helper can't run here
    }
  } catch (err) {
    console.warn('[motion] subject:', err);
    reason = 'Connection lost';
  } finally {
    finding = false;
    setBusy(btn, false);
  }
  if (current !== s || !s.ready || s.making) {
    img?.close();
    return;
  }
  if (!img) {
    showNote(reason, NO_SUBJECT);
    return;
  }
  const r = subjectRect(img.width, img.height, w, h);
  mctx.globalCompositeOperation = 'source-over';
  mctx.clearRect(0, 0, w, h);
  if (which === 'rest') {
    mctx.fillStyle = '#fff';
    mctx.fillRect(0, 0, w, h);
    mctx.globalCompositeOperation = 'destination-out';
  }
  mctx.drawImage(img, r.x, r.y, r.w, r.h);
  mctx.globalCompositeOperation = 'source-over';
  img.close();
  s.brushed = anyBrushed();
  tintFrom = performance.now();
  syncAdd();
}

// --- The timeline -----------------------------------------------------------

function paintTimeline() {
  const s = current;
  if (!ui || !s || !s.duration) return;
  const pct = (t: number) => `${(t / s.duration) * 100}%`;
  ui.hStart.style.left = pct(s.start);
  ui.hEnd.style.left = pct(s.end);
  ui.hStill.style.left = pct(s.still);
  ui.span.style.left = pct(s.start);
  ui.span.style.width = pct(s.end - s.start);
  ui.length.textContent = secs(shownLength(s.end - s.start, s.slow));
  const aria = (el: HTMLElement, now: number, min: number, max: number) => {
    el.setAttribute('aria-valuemin', String(cents(min)));
    el.setAttribute('aria-valuemax', String(cents(max)));
    el.setAttribute('aria-valuenow', String(cents(now)));
    el.setAttribute('aria-valuetext', secs(now));
  };
  aria(ui.hStart, s.start, 0, Math.max(0, s.duration - MIN_LOOP));
  aria(ui.hEnd, s.end, Math.min(MIN_LOOP, s.duration), s.duration);
  aria(ui.hStill, s.still, 0, s.duration);
}

function seekStill() {
  if (!ui || !current) return;
  if (ui.still.seeking) {
    pendingStill = true;
    return;
  }
  ui.still.currentTime = current.still;
}

function seekLoop(t: number) {
  if (!ui) return;
  if (ui.loop.seeking) {
    pendingLoop = t;
    return;
  }
  ui.loop.currentTime = t;
}

/** Move one handle; the loop keeps within MIN_LOOP..maxSpan by pushing the other. */
function setTime(which: Handle, t: number) {
  const s = current;
  if (!s) return;
  const D = s.duration;
  const longest = maxSpan(s.slow);
  t = cents(clamp(t, 0, D));
  if (which === 'still') {
    s.still = t;
    seekStill();
  } else if (which === 'start') {
    s.start = Math.min(t, cents(D - MIN_LOOP));
    if (s.end - s.start < MIN_LOOP) s.end = cents(Math.min(D, s.start + MIN_LOOP));
    if (s.end - s.start > longest) s.end = cents(s.start + longest);
  } else {
    s.end = Math.max(t, cents(Math.min(MIN_LOOP, D)));
    if (s.end - s.start < MIN_LOOP) s.start = cents(Math.max(0, s.end - MIN_LOOP));
    if (s.end - s.start > longest) s.start = cents(s.end - longest);
  }
  paintTimeline();
}

const valueOf = (which: Handle) => (current ? current[which] : 0);

function timeAt(clientX: number): number {
  if (!ui || !current) return 0;
  const r = ui.track.getBoundingClientRect();
  return ((clientX - r.left) / r.width) * current.duration;
}

function wireHandle(el: HTMLElement, which: Handle) {
  el.addEventListener('pointerdown', (e) => {
    if (!current?.ready) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    el.focus({ preventScroll: true });
    dragging = which;
    grab = timeAt(e.clientX) - valueOf(which);
    if (which !== 'still') ui!.loop.pause();
  });
  el.addEventListener('pointermove', (e) => {
    if (dragging !== which) return;
    setTime(which, timeAt(e.clientX) - grab);
    // Scrub: while a loop handle moves, the stage shows the frame under it.
    if (which !== 'still') seekLoop(valueOf(which));
  });
  const end = () => {
    if (dragging !== which) return;
    dragging = null;
    if (which !== 'still') restartLoop();
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('keydown', (e) => {
    if (!current?.ready) return;
    const now = valueOf(which);
    const next =
      e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? now - STEP
      : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? now + STEP
      : e.key === 'PageDown' ? now - BIG_STEP
      : e.key === 'PageUp' ? now + BIG_STEP
      : e.key === 'Home' ? 0
      : e.key === 'End' ? current.duration
      : null;
    if (next === null) return;
    e.preventDefault();
    setTime(which, next);
    if (which !== 'still') restartLoop();
  });
}

function restartLoop() {
  if (!ui || !current) return;
  seekLoop(current.start);
  ui.loop.play().catch(() => {});
}

/** Slow on or off: the proxy plays as the loop will, and a span too long for it ends sooner. */
function setSlow(on: boolean) {
  const s = current;
  if (!ui || !s) return;
  s.slow = on;
  ui.slow.checked = on;
  const rate = on ? 1 / SLOW : 1;
  ui.loop.defaultPlaybackRate = rate;
  ui.loop.playbackRate = rate;
  if (s.end - s.start > maxSpan(on)) {
    setTime('end', s.start + maxSpan(on));
    restartLoop();
  }
  paintTimeline();
}

// --- The stage --------------------------------------------------------------

function fit() {
  if (!ui || !w || !h) return;
  const W = ui.stage.clientWidth;
  const H = ui.stage.clientHeight;
  if (!W || !H) return;
  const k = Math.min(W / w, H / h);
  ui.view.style.width = `${Math.floor(w * k)}px`;
  ui.view.style.height = `${Math.floor(h * k)}px`;
}

function frame(now: number) {
  raf = 0;
  const s = current;
  if (!ui || !s || !s.ready || !ctx) return;
  const loop = ui.loop;
  // Keep the proxy inside the loop (not while a loop handle is scrubbing).
  if (dragging !== 'start' && dragging !== 'end' && !loop.seeking) {
    if (loop.currentTime >= s.end - 0.02 || loop.currentTime < s.start - 0.05 || loop.ended) seekLoop(s.start);
    if (loop.paused && !s.making) loop.play().catch(() => {});
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(ui.still, 0, 0, w, h);
  wctx.globalCompositeOperation = 'copy';
  wctx.drawImage(loop, 0, 0, w, h);
  wctx.globalCompositeOperation = 'destination-in';
  wctx.drawImage(mask, 0, 0);
  ctx.drawImage(work, 0, 0);
  // While a stroke is down the brushed part is tinted; after, the tint fades.
  const t = painting ? 1 : tintFrom ? 1 - (now - tintFrom) / TINT_FADE : 0;
  if (t > 0) {
    tctx.globalCompositeOperation = 'copy';
    tctx.fillStyle = accent;
    tctx.fillRect(0, 0, w, h);
    tctx.globalCompositeOperation = 'destination-in';
    tctx.drawImage(mask, 0, 0);
    ctx.globalAlpha = TINT * t;
    ctx.drawImage(tint, 0, 0);
    ctx.globalAlpha = 1;
  } else tintFrom = 0;
  ui.playhead.style.left = `${(clamp(loop.currentTime, 0, s.duration) / s.duration) * 100}%`;
  raf = requestAnimationFrame(frame);
}

// --- One clip, from sending to Add -------------------------------------------

type Reply = { ok: true; clip: Clip } | { ok: false; error: string };

function sendClip(s: Session): Promise<Reply | null> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    s.xhr = xhr;
    xhr.open('POST', '/api/motion/clip');
    xhr.setRequestHeader('x-file-name', encodeURIComponent(s.file.name));
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable && current === s) setWait('Sending', (e.loaded / e.total) * SEND_SHARE);
    });
    // Every byte is across: the wait is the Mac reading the clip now.
    xhr.upload.addEventListener('load', () => {
      s.sent = true;
      if (current === s) setWait('Preparing clip', SEND_SHARE);
    });
    xhr.addEventListener('load', () => {
      s.xhr = null;
      try {
        const data = JSON.parse(xhr.responseText);
        if (data.ok) resolve({ ok: true, clip: data as Clip });
        else {
          console.warn(`[motion] ${s.file.name}:`, data.error || `HTTP ${xhr.status}`);
          resolve({ ok: false, error: data.error || COULDNT });
        }
      } catch {
        console.warn(`[motion] ${s.file.name}: server returned ${xhr.status}`);
        resolve({ ok: false, error: COULDNT });
      }
    });
    xhr.addEventListener('error', () => {
      s.xhr = null;
      resolve({ ok: false, error: 'Connection lost' });
    });
    xhr.addEventListener('abort', () => {
      s.xhr = null;
      resolve(null);
    });
    xhr.send(s.file);
  });
}

function loadVideo(v: HTMLVideoElement, url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const off = () => {
      v.removeEventListener('loadeddata', done);
      v.removeEventListener('error', fail);
    };
    const done = () => { off(); resolve(); };
    const fail = () => { off(); reject(new Error('the proxy won’t play')); };
    v.addEventListener('loadeddata', done);
    v.addEventListener('error', fail);
    v.src = url;
    // iOS loads nothing until asked to play.
    v.play().catch(() => {});
  });
}

async function load(s: Session) {
  setWait('Sending', 0);
  const reply = await sendClip(s);
  if (reply === null) return; // Cancel stopped the send
  if (!reply.ok) {
    if (current === s) finish([{ filename: s.file.name, status: 'error', error: reply.error }]);
    return;
  }
  s.token = reply.clip.token;
  if (current !== s) {
    dropStaging(s.token); // cancelled while the Mac was reading it
    return;
  }
  setWait('Preparing clip', 0.9);
  try {
    const res = await fetch(`/api/motion/clip?token=${encodeURIComponent(s.token)}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (current !== s) return;
    s.url = URL.createObjectURL(blob);
    await Promise.all([loadVideo(ui!.loop, s.url), loadVideo(ui!.still, s.url)]);
  } catch (err) {
    if (current !== s) return;
    console.warn('[motion] proxy:', err);
    dropStaging(s.token);
    finish([{ filename: s.file.name, status: 'error', error: COULDNT }]);
    return;
  }
  if (current !== s) return;
  ready(s, reply.clip);
}

function ready(s: Session, clip: Clip) {
  if (!ui) return;
  w = ui.loop.videoWidth || clip.width;
  h = ui.loop.videoHeight || clip.height;
  for (const c of [ui.canvas, mask, work, tint]) {
    c.width = w;
    c.height = h;
  }
  ctx = ui.canvas.getContext('2d');
  const own = ui.loop.duration;
  s.duration = Number.isFinite(own) && own > 0 ? Math.min(clip.duration, own) : clip.duration;
  Object.assign(s, defaultRecipe(s.duration));
  ui.slowLabel.hidden = !clip.frames;
  setSlow(false);
  s.ready = true;
  ui.wait.hidden = true;
  ui.controls.inert = false;
  ui.root.classList.add('is-ready');
  ui.root.dataset.ready = '';
  fit();
  paintTimeline();
  ui.still.pause();
  seekStill();
  restartLoop();
  syncAdd();
  if (!raf) raf = requestAnimationFrame(frame);
}

function cancel() {
  const s = current;
  if (!s || s.making) return;
  s.cancelled = true;
  if (s.xhr && !s.sent) s.xhr.abort(); // nothing is staged until the last byte lands
  dropStaging(s.token); // a reply still on its way drops its own (see load)
  finish(null);
}

async function addIt() {
  const s = current;
  if (!ui || !s || !s.ready || !s.brushed || s.making) return;
  s.making = true;
  hideNote();
  setBusy(ui.add, true);
  ui.cancel.disabled = true;
  syncAdd();
  ui.loop.pause();
  // White moves, on black, at the proxy's size.
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const o = out.getContext('2d')!;
  o.fillStyle = '#000';
  o.fillRect(0, 0, w, h);
  o.drawImage(mask, 0, 0);
  const body = { token: s.token, start: s.start, end: s.end, still: s.still, slow: s.slow, mask: out.toDataURL('image/png') };
  let reason = MAKE_FAILED;
  try {
    const res = await fetch('/api/motion/make', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json();
    if (data.ok) {
      s.token = ''; // the Mac has kept the clip with the photo
      shutter();
      finish(data.results as MakerRow[]);
      return;
    }
    console.warn('[motion] make:', data.error || `HTTP ${res.status}`);
    if (data.error) reason = data.error;
  } catch (err) {
    console.warn('[motion] make:', err);
    reason = 'Connection lost';
  } finally {
    setBusy(ui.add, false);
  }
  if (current !== s) return;
  // The work stays as it was; a corner note says it didn't go.
  s.making = false;
  ui.cancel.disabled = false;
  syncAdd();
  showNote(reason);
  ui.add.focus({ preventScroll: true });
}

function finish(rows: MakerRow[] | null) {
  const s = current;
  if (!s || !ui) return;
  current = null;
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  painting = false;
  dragging = null;
  tintFrom = 0;
  pendingStill = false;
  pendingLoop = null;
  for (const v of [ui.loop, ui.still]) {
    v.pause();
    v.removeAttribute('src');
    v.load();
  }
  ui.loop.defaultPlaybackRate = 1;
  ui.loop.playbackRate = 1;
  ui.slow.checked = false;
  ui.slowLabel.hidden = true;
  if (s.url) URL.revokeObjectURL(s.url);
  mctx.clearRect(0, 0, mask.width, mask.height);
  w = 0;
  h = 0;
  ui.root.hidden = true;
  delete ui.root.dataset.ready;
  ui.root.classList.remove('is-ready');
  ui.wait.hidden = false;
  setWait('Sending', 0);
  ui.controls.inert = true;
  setBusy(ui.add, false);
  ui.add.disabled = true;
  ui.cancel.disabled = false;
  ui.ring.hidden = true;
  ui.view.style.width = '';
  ui.view.style.height = '';
  hideNote();
  document.documentElement.classList.remove('mm-open');
  s.resolve(rows);
}

// --- Wiring -------------------------------------------------------------------

function wire(u: UI) {
  u.cancel.addEventListener('click', cancel);
  u.noteTitle.addEventListener('click', () => {
    const open = u.noteBody.hidden;
    u.noteBody.hidden = !open;
    u.noteTitle.setAttribute('aria-expanded', String(open));
  });
  u.noteClose.addEventListener('click', () => {
    hideNote();
    u.add.focus({ preventScroll: true });
  });
  u.add.addEventListener('click', () => void addIt());
  u.root.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    cancel();
  });
  // A drop on the maker is not another upload.
  for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
    u.root.addEventListener(type, (e) => {
      e.stopPropagation();
      if (type === 'dragover' || type === 'drop') e.preventDefault();
    });
  }

  u.canvas.addEventListener('pointerdown', (e) => {
    if (!current?.ready || current.making || e.button > 0) return;
    e.preventDefault();
    u.canvas.setPointerCapture(e.pointerId);
    painting = true;
    tintFrom = 0;
    last = toCanvas(e);
    dab(last.x, last.y);
    showRing(e);
  });
  u.canvas.addEventListener('pointermove', (e) => {
    showRing(e);
    if (!painting) return;
    const points = e.getCoalescedEvents?.() ?? [];
    for (const p of points.length ? points : [e]) {
      const at = toCanvas(p);
      strokeTo(at.x, at.y);
    }
  });
  const letGo = () => {
    if (!painting || !current) return;
    painting = false;
    tintFrom = performance.now();
    current.brushed = anyBrushed();
    syncAdd();
  };
  u.canvas.addEventListener('pointerup', letGo);
  u.canvas.addEventListener('pointercancel', letGo);
  u.canvas.addEventListener('pointerleave', () => { u.ring.hidden = true; });

  const setMode = (next: 'brush' | 'erase') => {
    mode = next;
    u.brush.setAttribute('aria-pressed', String(next === 'brush'));
    u.erase.setAttribute('aria-pressed', String(next === 'erase'));
  };
  u.brush.addEventListener('click', () => setMode('brush'));
  u.erase.addEventListener('click', () => setMode('erase'));
  u.all.addEventListener('click', () => {
    if (!current?.ready) return;
    mctx.globalCompositeOperation = 'source-over';
    mctx.fillStyle = '#fff';
    mctx.fillRect(0, 0, w, h);
    current.brushed = true;
    tintFrom = performance.now();
    syncAdd();
  });
  u.clear.addEventListener('click', () => {
    if (!current?.ready) return;
    mctx.clearRect(0, 0, w, h);
    current.brushed = false;
    syncAdd();
  });
  u.slow.addEventListener('change', () => {
    // Not while making: what was sent is what's made.
    if (current?.ready && !current.making) setSlow(u.slow.checked);
    else u.slow.checked = Boolean(current?.slow);
  });
  u.subject.addEventListener('click', () => void fillSubject('subject', u.subject));
  u.rest.addEventListener('click', () => void fillSubject('rest', u.rest));

  wireHandle(u.hStart, 'start');
  wireHandle(u.hEnd, 'end');
  wireHandle(u.hStill, 'still');
  u.still.addEventListener('seeked', () => {
    if (!pendingStill) return;
    pendingStill = false;
    seekStill();
  });
  u.loop.addEventListener('seeked', () => {
    if (pendingLoop === null) return;
    const t = pendingLoop;
    pendingLoop = null;
    seekLoop(t);
  });
  new ResizeObserver(fit).observe(u.stage);
}

function run(file: File): Promise<MakerRow[] | null> {
  return new Promise((resolve) => {
    if (!ui) {
      ui = build();
      wire(ui);
    }
    accent = readAccent();
    const s: Session = {
      file, resolve, xhr: null, sent: false, cancelled: false, token: '', url: '',
      duration: 0, start: 0, end: 0, still: 0, slow: false, ready: false, making: false, brushed: false,
    };
    current = s;
    document.documentElement.classList.add('mm-open');
    ui.root.hidden = false; // lib/ui/modal.ts moves focus in
    void load(s);
  });
}

let queue: Promise<unknown> = Promise.resolve();

window.motionMaker = {
  open(file) {
    const next = queue.then(() => run(file));
    queue = next.catch(() => {});
    return next;
  },
};

// While the maker is open, a paste is not another upload either.
document.addEventListener('paste', (e) => { if (current) e.stopImmediatePropagation(); }, true);
// Leaving the page drops the staging copy, as Cancel would.
// Not while making: the Mac is using the clip, and keeps it with the photo.
addEventListener('pagehide', () => { if (current?.token && !current.making) dropStaging(current.token, true); });
