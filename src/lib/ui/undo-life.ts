// An Undo bar's time on screen (round 20, D3). It rises in, and a hairline along its
// foot (the fuse) burns down over the Undo window. The clock stops while a pointer is
// over the bar, while the keyboard is in it, while the page is hidden and while a
// finger holds it (WCAG 2.2.1), and goes on from where it was. It leaves faster than it
// came. On touch it swipes away (swipe-away.ts).
//
// Used by lib/ui/undo-bar.ts and by the bars Add & remove and the Inspiration board
// build for themselves (through window.caUndoLife, as their scripts can't import).

import { onSwipeAway } from './swipe-away';

type Hold = 'hover' | 'focus' | 'hidden' | 'touch';

/** A countdown that can be held. `now` and the timer functions are for the tests. */
export class Clock {
  private left: number;
  private since = 0;
  private timer: ReturnType<typeof setTimeout> | 0 = 0;
  private holds = new Set<Hold>();
  private done = false;

  constructor(
    ms: number,
    private readonly end: () => void,
    private readonly now: () => number = () => performance.now(),
    private readonly later: (fn: () => void, ms: number) => ReturnType<typeof setTimeout> = (fn, ms) => setTimeout(fn, ms),
    private readonly cancel: (t: ReturnType<typeof setTimeout>) => void = (t) => clearTimeout(t),
  ) {
    this.left = ms;
    this.run();
  }
  private run() {
    if (this.done || this.holds.size || this.timer) return;
    this.since = this.now();
    this.timer = this.later(() => { this.timer = 0; this.done = true; this.end(); }, this.left);
  }
  hold(why: Hold) {
    if (this.done) return;
    if (!this.holds.size && this.timer) {
      this.cancel(this.timer);
      this.timer = 0;
      this.left = Math.max(0, this.left - (this.now() - this.since));
    }
    this.holds.add(why);
  }
  release(why: Hold) {
    this.holds.delete(why);
    this.run();
  }
  get held() { return this.holds.size > 0; }
  /** What's left, in ms. */
  get remaining() { return this.done ? 0 : this.timer ? Math.max(0, this.left - (this.now() - this.since)) : this.left; }
  stop() {
    this.done = true;
    if (this.timer) this.cancel(this.timer);
    this.timer = 0;
  }
}

export interface ShowOptions {
  /** Burn the fuse this long, then call onEnd. Without it the bar stays until hidden. */
  ms?: number;
  onEnd?(): void;
  /** Swiped away on touch; without it, swiping hides it. */
  onSwipe?(): void;
}

export interface UndoLife {
  show(o?: ShowOptions): void;
  /** Leave (150 ms, down and out), or `now`, at once. */
  hide(now?: boolean): void;
}

// Lazily, so Clock can be tested without a window.
const reduce = { get matches() { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } };
const curve = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

export function undoLife(bar: HTMLElement): UndoLife {
  const fuse = document.createElement('i');
  fuse.className = 'undo-fuse';
  fuse.setAttribute('aria-hidden', 'true');
  bar.append(fuse);
  let clock: Clock | null = null;
  let burn: Animation | null = null;
  let leaving: Animation | null = null;
  let swiped: (() => void) | undefined;

  const hold = (why: Hold) => { clock?.hold(why); if (clock?.held) burn?.pause(); };
  const release = (why: Hold) => {
    clock?.release(why);
    if (!clock || clock.held || !burn) return;
    // Exactly where the clock is, so the hairline and the time never drift apart.
    burn.currentTime = (burn.effect?.getTiming().duration as number) - clock.remaining;
    burn.play();
  };
  bar.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') hold('hover'); });
  bar.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') release('hover'); });
  // The keyboard in the bar, not a script putting focus on Undo as it shows.
  bar.addEventListener('focusin', (e) => { if ((e.target as Element).matches(':focus-visible')) hold('focus'); });
  bar.addEventListener('focusout', (e) => { if (!bar.contains(e.relatedTarget as Node | null)) release('focus'); });
  bar.addEventListener('swipe:hold', () => hold('touch'));
  bar.addEventListener('swipe:release', () => release('touch'));
  document.addEventListener('visibilitychange', () => (document.hidden ? hold('hidden') : release('hidden')));
  onSwipeAway(bar, () => {
    const fn = swiped;
    hide(true);
    if (fn) fn();
  });

  function stop() {
    clock?.stop();
    clock = null;
    burn?.cancel();
    burn = null;
  }

  function hide(now = false) {
    stop();
    swiped = undefined;
    if (bar.hidden) return;
    leaving?.cancel();
    leaving = null;
    if (now || reduce.matches) { bar.hidden = true; return; }
    const a = bar.animate([{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '0 6px' }], { duration: 150, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
    bar.style.pointerEvents = 'none';
    leaving = a;
    a.onfinish = () => {
      if (leaving !== a) return;
      leaving = null;
      bar.hidden = true;
      bar.style.pointerEvents = '';
      a.cancel();
    };
  }

  function show(o: ShowOptions = {}) {
    const was = bar.hidden || Boolean(leaving);
    stop();
    if (leaving) { leaving.cancel(); leaving = null; bar.style.pointerEvents = ''; }
    swiped = o.onSwipe;
    bar.hidden = false;
    if (was && !reduce.matches) {
      bar.animate([{ opacity: 0, translate: '0 14px', scale: '0.97' }, { opacity: 1, translate: '0 0', scale: '1' }], { duration: 480, easing: curve('--spring-move', 'ease-out') });
    }
    fuse.hidden = !o.ms;
    if (!o.ms) return;
    const ms = o.ms;
    const end = o.onEnd;
    clock = new Clock(ms, () => { clock = null; burn = null; end ? end() : hide(); });
    burn = fuse.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: ms, easing: 'linear', fill: 'forwards' });
    // Shown under a still pointer, or with the page already hidden.
    if (bar.matches(':hover')) hold('hover');
    if (bar.matches(':focus-within') && bar.querySelector(':focus-visible')) hold('focus');
    if (document.hidden) hold('hidden');
  }

  return { show, hide };
}
