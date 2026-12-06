// The sums behind the photo viewer's gestures (photo-view.ts), kept apart so
// they can be tested without a browser.
//
// A photo is drawn at its fitted box, then moved by `translate(x, y) scale(s)`
// about its centre: s is 1 when it fits, x and y are px on screen.

export type Axis = {
  /** The fitted box's centre on this axis, in px from the window's edge. */
  centre: number;
  /** The fitted box's length on this axis. */
  size: number;
  /** The window's length on this axis. */
  view: number;
};

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** How far past an edge the photo gives when dragged `over` px beyond it: one
 *  to one at first, less and less after, never more than `room`. Apple's own
 *  curve (the 0.55 is its constant). */
export function rubber(over: number, room: number, c = 0.55): number {
  const d = Math.abs(over);
  if (!d || !(room > 0)) return 0;
  return Math.sign(over) * (d * room * c) / (room + c * d);
}

/** The drag that would show as `shown` px of give: rubber() the other way, so
 *  a photo caught while it is still settling doesn't jump under the finger. */
export function unrubber(shown: number, room: number, c = 0.55): number {
  const d = Math.min(Math.abs(shown), room * 0.999);
  if (!d || !(room > 0)) return 0;
  return Math.sign(shown) * (d * room) / (c * (room - d));
}

/** Where the photo may rest along one axis at scale `s`. Larger than the
 *  window, its edges stop at the window's. Smaller, it keeps its own place, or
 *  the nearest one that holds it all on screen. */
export function bounds({ centre, size, view }: Axis, s: number): [lo: number, hi: number] {
  const half = (size * s) / 2;
  if (half * 2 > view) return [view - half - centre, half - centre];
  const rest = clamp(0, half - centre, view - half - centre);
  return [rest, rest];
}

/** An offset held to its bounds, giving softly past them. */
export function held(v: number, [lo, hi]: [number, number], room: number): number {
  if (v < lo) return lo + rubber(v - lo, room);
  if (v > hi) return hi + rubber(v - hi, room);
  return v;
}

/** held() the other way. */
export function unheld(v: number, [lo, hi]: [number, number], room: number): number {
  if (v < lo) return lo + unrubber(v - lo, room);
  if (v > hi) return hi + unrubber(v - hi, room);
  return v;
}

/** The offset that keeps the point `at` (px from the window's edge) over the
 *  same part of the photo while the scale goes from `s` to `next`. */
export const zoomAbout = (at: number, centre: number, offset: number, s: number, next: number) =>
  at - centre - (at - centre - offset) * (next / s);

/** Pinching smaller than the fitted photo gives softly, as an edge does. */
export function softScale(s: number, min: number, max: number): number {
  if (s < min) return min * (1 - rubber(1 - s / min, 1, 0.5));
  if (s > max) return max * (1 + rubber(s / max - 1, 1, 0.5));
  return s;
}

/** What letting go of a sideways drag means: the next photo (1), the one
 *  before (-1), or where it was (0). `dx` is the finger's own travel and `x`
 *  where the photo is, further off when it was caught still arriving. A flick
 *  counts however short, unless it goes back against the drag. `v` is px/ms. */
export function page(dx: number, v: number, width: number, x = dx): -1 | 0 | 1 {
  const dir = (n: number) => (n < 0 ? 1 : -1) as -1 | 1;
  if (Math.abs(v) > 0.3 && Math.abs(dx) > 6) return Math.sign(v) === Math.sign(dx) ? dir(dx) : 0;
  if (Math.abs(x) > width / 2) return dir(x);
  return Math.abs(dx) > Math.min(120, width * 0.25) && Math.sign(dx) === Math.sign(x) ? dir(dx) : 0;
}

/** Letting go of an up or down drag: 1 down, -1 up, 0 neither. */
export function pull(dy: number, v: number): -1 | 0 | 1 {
  if (Math.abs(v) > 0.45 && Math.abs(dy) > 12) return Math.sign(v) === Math.sign(dy) ? (dy > 0 ? 1 : -1) : 0;
  if (dy > 110) return 1;
  return dy < -70 ? -1 : 0;
}

export type Sample = { t: number; x: number; y: number };

/** The finger's speed as it let go, px/ms, over its last 80ms. Held still
 *  before lifting, that is nothing. */
export function velocity(samples: Sample[], now: number): { x: number; y: number } {
  const recent = samples.filter((s) => now - s.t <= 80);
  const a = recent[0], b = recent[recent.length - 1];
  const dt = a && b ? b.t - a.t : 0;
  return dt >= 8 ? { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt } : { x: 0, y: 0 };
}

export type Motion = (t: number) => { value: number; speed: number; done: boolean };

/** A spring from where something is, at the speed it has, to where it belongs.
 *  It never bounces on its own, so nothing wobbles that wasn't thrown.
 *  `response` is about how long it takes, in ms; `v` is px/ms. */
export function spring(from: number, to: number, v = 0, response = 340, still = 0.4): Motion {
  const w = (2 * Math.PI) / response;
  const a = from - to;
  const b = v + w * a;
  return (t) => {
    const e = Math.exp(-w * t);
    const value = to + (a + b * t) * e;
    const speed = (b - w * (a + b * t)) * e;
    const done = Math.abs(value - to) < still && Math.abs(speed) < still / 40;
    return done ? { value: to, speed: 0, done } : { value, speed, done };
  };
}

/** Let go of mid-throw: it runs on and slows, as scrolling does, and an edge
 *  in the way catches it on a spring. */
export function glide(from: number, v: number, [lo, hi]: [number, number]): Motion {
  const tau = 325;
  const end = from + v * tau;
  if (from < lo || from > hi || end < lo || end > hi) return spring(from, clamp(end, lo, hi), v, 420);
  return (t) => {
    const e = Math.exp(-t / tau);
    const speed = v * e;
    const done = Math.abs(speed) < 0.01;
    return { value: end - v * tau * e, speed, done };
  };
}

export type Wheel = { deltaX: number; deltaY: number; deltaMode: number; ctrlKey: boolean; wheelDeltaY?: number };

/** A wheel event is a trackpad's pinch, its two fingers scrolling, or a mouse's
 *  wheel. Browsers don't say which; a trackpad reports wheelDeltaY as exactly
 *  minus three times deltaY, and only a trackpad moves sideways. */
export function wheelKind(e: Wheel): 'pinch' | 'scroll' | 'notch' {
  if (e.ctrlKey) return 'pinch';
  if (e.deltaMode !== 0) return 'notch';
  if (e.deltaX !== 0) return 'scroll';
  if (typeof e.wheelDeltaY !== 'number') return 'scroll';
  return Math.abs(e.wheelDeltaY + 3 * e.deltaY) < 1 ? 'scroll' : 'notch';
}

/** The scale at which one pixel of the file is one pixel of the screen. */
export const trueScale = (filePx: number, drawnPx: number, dpr: number) =>
  filePx > 0 && drawnPx > 0 && dpr > 0 ? filePx / (drawnPx * dpr) : 0;

/** What a click or double tap zooms to: true pixels, or twice the size when
 *  the file has little more than the screen already shows. */
export const closeUp = (real: number) => (real >= 1.5 ? real : 2);
