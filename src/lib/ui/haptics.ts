// Light ticks you feel (Round 20, D8), on touch devices only, at a few
// moments: a segment changing, Scout's sheet settling at a height, Scout's time
// bar reaching sunrise, golden hour's start or end, noon or sunset, a photo
// going Out in Review, a switch turned, and Undo. Never on scroll, and nothing
// waits on it.
//
// Android vibrates for 8 ms. Safari (iOS 18 and later) has no vibrate, but
// ticks when a switch control is toggled through its label, so a hidden one is
// clicked. Apple may close that; then nothing happens, which is fine.

/** The events that tick. Anything else (a scroll, a tap, a page) never does. */
export const TICK_ON = ['segment', 'detent', 'moment', 'out', 'switch', 'undo'] as const;
export type TickOn = (typeof TICK_ON)[number];

export const ticksOn = (event: string): event is TickOn => (TICK_ON as readonly string[]).includes(event);

/** How near a moment the time bar holds on it, in minutes. */
export const DETENT_MIN = 7;

export interface Scrub {
  /** The minute the bar shows. */
  minute: number;
  /** The moment it is holding on, if any. */
  held: number | null;
}

/**
 * The time bar under a finger at `raw` minutes, from where it was. Within
 * DETENT_MIN of a moment it holds on the moment (a soft detent); crossing or
 * reaching one ticks, once, until it lets go of it again.
 */
export function scrubTo(from: Scrub, raw: number, moments: readonly number[], detent = DETENT_MIN): Scrub & { tick: boolean } {
  const near = moments.find((m) => Math.abs(raw - m) <= detent) ?? null;
  const minute = near ?? raw;
  const tick = moments.some((m) => from.held !== m && ((from.minute < m && minute >= m) || (from.minute > m && minute <= m)));
  return { minute, held: near, tick };
}

const touch = () => typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;

let label: HTMLLabelElement | null = null;

/** The hidden switch Safari ticks for. Its events stop at it, so no page hears them. */
function iosSwitch(): HTMLLabelElement {
  if (label) return label;
  label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = 'position:fixed;left:-100px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  label.append(input);
  for (const type of ['click', 'input', 'change']) label.addEventListener(type, (e) => e.stopPropagation());
  document.body.append(label);
  return label;
}

export function tick(on: TickOn) {
  if (!ticksOn(on) || !touch()) return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(8);
      return;
    }
    iosSwitch().click();
  } catch {
    /* no haptics here */
  }
}

/** What doesn't need a page's own code: a switch turned, an Undo pressed. */
const UNDO = '.undo-btn, #book-undo-btn, #rv-undo, #rc-undo';

export function startHaptics() {
  document.addEventListener('change', (e) => {
    if (e.isTrusted && e.target instanceof HTMLInputElement && e.target.matches('input.switch')) tick('switch');
  });
  document.addEventListener('click', (e) => {
    if (e.isTrusted && e.target instanceof Element && e.target.closest(UNDO)) tick('undo');
  });
}
