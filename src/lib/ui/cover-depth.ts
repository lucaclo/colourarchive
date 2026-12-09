// The cover's subject layer (cover-still.ts, cover-motion.ts) moves a little against
// the title and the photo behind it, which reads as depth (#213). On the Mac, as the
// cover scrolls away it rises up to 8 px further than the page; on the phone it follows
// the tilt, up to 8 px, once "Move with tilt" is on (the Cover picker's foot, kept on
// this device; the iPhone asks for motion when it's turned on). A moving cover goes half
// as far (4 px).
//
// The photo behind still has the subject in it. A still lays copies of its layer under
// it at even steps of the shift (smearSteps), which draw the subject's own edge across
// the gap instead of showing it twice; a moving cover's edge is in motion and under the
// scrim, so it has none. At rest the layer is exactly where it was. The individual
// `translate` property (CSS vars on the layer), which composes with the breath's
// `transform`. The title and the rest stay put. A rAF-throttled scroll handler, not a
// scroll-driven animation: one path for scroll and tilt, and Safari before 26 has no
// `animation-timeline`. Reduce Motion: none of it.

import type { Box } from './title-swap';

/** The furthest a still's subject layer moves, CSS px. */
export const MAX_SHIFT = 8;
/** A moving cover's: its edge isn't covered, so it goes less far. */
export const MOVING_SHIFT = 4;
/** Copies under a still's moved layer. */
export const SMEAR = 6;
/** Degrees of tilt, from where it started, for the full shift. */
export const TILT_RANGE = 20;
/** The tilt's smoothing, ms. */
export const TILT_TAU = 120;
const KEY = 'cover-tilt';

export interface Shift { x: number; y: number }
const ZERO: Shift = { x: 0, y: 0 };

/** As the cover scrolls from 0 to its height, the layer rises up to `max` more than the page. */
export function scrollShift(scrolled: number, height: number, max = MAX_SHIFT): Shift {
  const t = height > 0 ? Math.min(1, Math.max(0, scrolled / height)) : 0;
  return { x: 0, y: -max * t || 0 };
}

/** A shift no longer than `max`. */
export function clampShift(s: Shift, max = MAX_SHIFT): Shift {
  const len = Math.hypot(s.x, s.y);
  return len > max ? { x: (s.x / len) * max, y: (s.y / len) * max } : s;
}

export interface Attitude { beta: number; gamma: number }

/**
 * Where tilt puts the layer: the change from the attitude it started at (`rest`), turned
 * to the screen (`angle`, screen.orientation.angle), TILT_RANGE degrees for the full
 * shift, never past `max`.
 */
export function tiltTarget(rest: Attitude, now: Attitude, angle = 0, max = MAX_SHIFT): Shift {
  const dx = now.gamma - rest.gamma;
  const dy = now.beta - rest.beta;
  const a = (angle * Math.PI) / 180;
  const k = max / TILT_RANGE;
  const x = (dx * Math.cos(a) + dy * Math.sin(a)) * k;
  const y = (dy * Math.cos(a) - dx * Math.sin(a)) * k;
  return clampShift({ x: Math.abs(x) < 1e-9 ? 0 : x, y: Math.abs(y) < 1e-9 ? 0 : y }, max);
}

/** One step of the tilt's smoothing toward `target`, `dt` ms on. */
export function smooth(from: Shift, target: Shift, dt: number): Shift {
  const k = 1 - Math.exp(-Math.max(0, dt) / TILT_TAU);
  return { x: from.x + (target.x - from.x) * k, y: from.y + (target.y - from.y) * k };
}

/** The copies' shifts under a layer moved by `d`: k/(n+1) of it for k = 1…n, nearest rest first. */
export const smearSteps = (d: Shift, n: number): Shift[] =>
  Array.from({ length: n }, (_, i) => ({ x: (d.x * (i + 1)) / (n + 1), y: (d.y * (i + 1)) / (n + 1) }));

/** A box in the cover (CSS px) where the layer under it was drawn before it moved by `d` (title-swap.ts). */
export const unshift = (b: Box, d: Shift): Box => ({ x0: b.x0 - d.x, y0: b.y0 - d.y, x1: b.x1 - d.x, y1: b.y1 - d.y });

/** Put a `.cover-depth` element at `d` (global.css reads the vars). */
export function setShift(el: HTMLElement, d: Shift) {
  if (!d.x && !d.y) {
    el.style.removeProperty('--depth-x');
    el.style.removeProperty('--depth-y');
    return;
  }
  el.style.setProperty('--depth-x', `${d.x.toFixed(2)}px`);
  el.style.setProperty('--depth-y', `${d.y.toFixed(2)}px`);
}

// --- Move with tilt: kept on this device, off by default -------------------------

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Offered on a touch screen that knows its attitude. */
const canTilt = () => typeof DeviceOrientationEvent !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export function tiltOn(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}
const watchers = new Set<() => void>();
function setTilt(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {}
  for (const f of watchers) f();
}
type Ask = () => Promise<string>;
/** iOS: motion only once asked, from a tap. */
const asker = (): Ask | undefined => (DeviceOrientationEvent as unknown as { requestPermission?: Ask }).requestPermission;

/** The "Move with tilt" switch for the Cover picker's foot; null where it isn't offered. */
export function tiltSwitch(): HTMLLabelElement | null {
  if (!canTilt() || reduced()) return null;
  const label = document.createElement('label');
  label.className = 'pk-tilt';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.className = 'switch';
  input.checked = tiltOn();
  const words = document.createElement('span');
  words.textContent = 'Move with tilt';
  label.append(input, words);
  input.addEventListener('change', async () => {
    if (!input.checked) return setTilt(false);
    const ask = asker();
    let ok = true;
    if (ask) {
      try {
        ok = (await ask.call(DeviceOrientationEvent)) === 'granted';
      } catch {
        ok = false;
      }
    }
    // Refused: it goes back off.
    input.checked = ok;
    setTilt(ok);
  });
  return label;
}

// --- The layer ----------------------------------------------------------------------

/**
 * Move `layer` (a `.cover-depth`) up to `max` px with the scroll on the Mac and the tilt
 * on a phone. `moved` hears each new shift. `now()` is where it is; `stop()` puts it back.
 */
export function moveDepth(layer: HTMLElement, cover: HTMLElement, max: number, moved?: (d: Shift) => void): { stop: () => void; now: () => Shift } {
  let at = ZERO;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches) return { stop: () => {}, now: () => at };

  const fine = matchMedia('(pointer: fine)').matches;
  let scroll = ZERO;
  let tilt = ZERO;
  let target = ZERO;
  let rest: Attitude | null = null;
  let last = 0;
  let raf = 0;
  let stopped = false;

  function frame(t: number) {
    raf = 0;
    if (stopped) return;
    if (fine) {
      const r = cover.getBoundingClientRect();
      scroll = scrollShift(-r.top, r.height, max);
    }
    const dt = last ? t - last : 16;
    last = t;
    tilt = smooth(tilt, target, dt);
    const settled = Math.abs(target.x - tilt.x) < 0.01 && Math.abs(target.y - tilt.y) < 0.01;
    if (settled) tilt = target;
    const sum = clampShift({ x: scroll.x + tilt.x, y: scroll.y + tilt.y }, max);
    // To the hundredth of a pixel, as written.
    const d = { x: Math.round(sum.x * 100) / 100 || 0, y: Math.round(sum.y * 100) / 100 || 0 };
    if (d.x !== at.x || d.y !== at.y) {
      at = d;
      setShift(layer, d);
      moved?.(d);
    }
    if (!settled) schedule();
    else last = 0;
  }
  const schedule = () => {
    if (!raf && !stopped) raf = requestAnimationFrame(frame);
  };

  const onTilt = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    const now = { beta: e.beta, gamma: e.gamma };
    rest ??= now;
    target = tiltTarget(rest, now, screen.orientation?.angle ?? 0, max);
    schedule();
  };
  let tilting = false;
  // Turned on before this page: iOS may want asking again, from the next tap.
  const reAsk = () => {
    removeEventListener('touchend', reAsk);
    asker()?.call(DeviceOrientationEvent).catch(() => {});
  };
  const syncTilt = () => {
    const want = !fine && canTilt() && tiltOn();
    if (want === tilting) return;
    tilting = want;
    if (want) {
      addEventListener('deviceorientation', onTilt);
      if (asker()) addEventListener('touchend', reAsk, { once: true });
    } else {
      removeEventListener('deviceorientation', onTilt);
      removeEventListener('touchend', reAsk);
      rest = null;
      target = ZERO;
      schedule();
    }
  };
  syncTilt();
  watchers.add(syncTilt);
  if (fine) addEventListener('scroll', schedule, { passive: true });
  const resized = new ResizeObserver(schedule);
  resized.observe(cover);
  schedule();

  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    removeEventListener('scroll', schedule);
    removeEventListener('deviceorientation', onTilt);
    removeEventListener('touchend', reAsk);
    watchers.delete(syncTilt);
    reduce.removeEventListener('change', onReduce);
    resized.disconnect();
    at = ZERO;
    setShift(layer, at);
    moved?.(at);
  };
  const onReduce = () => { if (reduce.matches) stop(); };
  reduce.addEventListener('change', onReduce);
  return { stop, now: () => at };
}
