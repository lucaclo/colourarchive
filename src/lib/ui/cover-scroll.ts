// Plays as you scroll (#214): a moving cover stands still until the page scrolls, and
// the first screen of scrolling plays it once through, forward on the way down and
// back on the way up. The cover video is sought to the frame for the scroll, one seek
// at a time, and each frame is drawn as it lands (on `seeked`: a frame callback doesn't
// come for a seek that lands on the frame already shown, as the first one does). Its cover file has a
// keyframe every 4 frames (lib/motion/cover.ts), so a seek decodes 3 frames at most.

/**
 * The time for a scroll of `y` px, where one screen (`screen` px) is the whole video:
 * the middle of the frame shown there, so the first and last frames are reached and
 * a seek never lands between two. 0 to `duration`, whatever the scroll.
 */
export function scrollTime(y: number, screen: number, duration: number, fps: number): number {
  if (!(duration > 0) || !(screen > 0)) return 0;
  const p = Math.min(1, Math.max(0, y / screen));
  if (!(fps > 0)) return p * duration;
  const n = Math.max(1, Math.round(duration * fps));
  return Math.min(duration, (Math.min(n - 1, Math.floor(p * n)) + 0.5) / fps);
}

export interface SeekQueue {
  /** Go to `t`: now if nothing is being sought, else as soon as that lands (only the latest is kept). */
  want(t: number): void;
  /** The seek in flight has landed. */
  done(): void;
  /** Nothing in flight and nothing waiting. */
  readonly idle: boolean;
  /** Another seek is waiting: the one landing now isn't where the scroll is. */
  readonly waiting: boolean;
}

/** One seek in flight at a time; the next is the latest asked for while it was. */
export function seekQueue(seek: (t: number) => void): SeekQueue {
  let busy = false;
  let next: number | null = null;
  let at = NaN;
  const go = (t: number) => {
    if (t === at) return;
    busy = true;
    at = t;
    seek(t);
  };
  return {
    want(t) {
      if (busy) next = t;
      else go(t);
    },
    done() {
      busy = false;
      if (next === null) return;
      const t = next;
      next = null;
      go(t);
    },
    get idle() {
      return !busy && next === null;
    },
    get waiting() {
      return next !== null;
    },
  };
}

export interface Scrub {
  /** Follow the scroll (the cover is on screen). */
  start(): void;
  /** Stop following it, for now. */
  stop(): void;
  /** No seek waiting: the frame landing now is where the scroll is. */
  readonly resting: boolean;
}

/** Seeks `v` to the scroll, from now, and calls `landed` with each frame sought. It never plays it. */
export function scrollScrub(v: HTMLVideoElement, fps: number, landed: () => void): Scrub {
  const queue = seekQueue((t) => { v.currentTime = t; });
  let raf = 0;
  let on = false;
  const update = () => {
    raf = 0;
    if (on && v.duration > 0) queue.want(scrollTime(scrollY, innerHeight, v.duration, fps));
  };
  const onScroll = () => { raf ||= requestAnimationFrame(update); };
  v.addEventListener('seeked', () => {
    landed();
    queue.done();
  });
  v.addEventListener('error', () => queue.done());
  v.addEventListener('loadedmetadata', update);
  return {
    start() {
      if (on) return;
      on = true;
      addEventListener('scroll', onScroll, { passive: true });
      addEventListener('resize', onScroll);
      update();
    },
    stop() {
      on = false;
      cancelAnimationFrame(raf);
      raf = 0;
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onScroll);
    },
    get resting() {
      return !queue.waiting;
    },
  };
}
