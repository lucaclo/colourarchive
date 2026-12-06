// One photograph under your hand: pinch, pan, flick to the next, pull down to
// put it back. The Archive's viewer and Inspiration's enlarged view share it.
//
// The photo follows the fingers one to one, and everything it does on its own
// afterwards (settling, gliding, turning the page) can be caught in mid-air.
// It writes one transform on the photo, which the Notes boxes and a moving
// photo's loop copy, so they come along. The sums are in photo-view-math.ts.

import {
  bounds, clamp, closeUp, glide, held, page, pull, rubber, softScale, spring, trueScale, unheld, unrubber,
  velocity, wheelKind, zoomAbout, type Axis, type Motion, type Sample,
} from './photo-view-math';

/** A photo waiting beside the open one. */
export type Beside = { src: string; srcset: string; shape: number; soft: string };

export type PhotoViewOptions = {
  /** The overlay. Takes every gesture that isn't on something in `skip`. */
  root: HTMLElement;
  img: HTMLImageElement;
  /** The box the photo is fitted in. When it changes, the photo moves there. */
  stage: HTMLElement;
  /** The dark behind the photo, which thins as it's pulled down. */
  room?: HTMLElement | null;
  /** Controls and panels that answer their own touches. */
  skip: string;
  /** Pulled down, flicked down or pinched small: put it away. False: it stays. */
  dismiss: () => boolean;
  /** Dragged up. */
  lift?: () => void;
  /** The photo one along, or null at the ends. Without it there is no paging. */
  beside?: (dir: 1 | -1) => Beside | null;
  /** The next photo has slid into place: show it. */
  step?: (dir: 1 | -1) => void;
  /** One tap of a finger on the photo. */
  tap?: () => void;
  /** A menu is open: a click or tap on the photo only closes that. */
  busy?: () => boolean;
  /** The file's own width in px, and where it is. No address: only the copies. */
  original?: () => { width: number; url: string; copy: number };
  /** Zoomed in (how far, as a share of true pixels) or back to fitting (0). */
  zoomed?: (share: number) => void;
};

const GAP = 24;           // between one photo and the next, as they slide
const DOUBLE = 300;       // ms between the taps of a double tap
const SLOP = 8;           // px before a touch is a drag

const reduce = matchMedia('(prefers-reduced-motion: reduce)');
/** On the Mac itself a full-size file costs nothing. */
const onTheMac = /^(localhost|127\.|\[?::1)/.test(location.hostname);

type Place = { x: number; y: number; s: number; fade: number };
type Box = { cx: number; cy: number; w: number; h: number; vw: number; vh: number };

export function startPhotoView(o: PhotoViewOptions) {
  const { root, img, stage } = o;
  let at: Place = { x: 0, y: 0, s: 1, fade: 1 };
  let goal: Place | null = null;      // where a running animation is taking it
  let box: Box = { cx: 0, cy: 0, w: 0, h: 0, vw: 0, vh: 0 };
  let close = false;                  // zoomed in

  // ── Drawing ──────────────────────────────────────────────────────────────
  const sides = ([-1, 1] as const).map((dir) => {
    if (!o.beside) return null;
    const el = document.createElement('div');
    el.className = 'lb-side';
    el.setAttribute('aria-hidden', 'true');
    stage.before(el);
    return { dir, el, there: false };
  });
  const side = (dir: 1 | -1) => sides[dir === 1 ? 1 : 0];

  function measure(): Box {
    // To the fraction, and from the stage: the photo's own box is rounded, and
    // isn't always the fitted one (see crisp).
    const r = root.getBoundingClientRect(), st = stage.getBoundingClientRect();
    const w = Math.min(st.width, st.height * shape());
    return { cx: st.left + st.width / 2 - r.left, cy: st.top + st.height / 2 - r.top, w, h: w / shape(), vw: r.width, vh: r.height };
  }
  const shape = () => Number(img.style.getPropertyValue('--ar')) || 1.5;
  const across = (): Axis => ({ centre: box.cx, size: box.w, view: box.vw });
  const down = (): Axis => ({ centre: box.cy, size: box.h, view: box.vh });
  const real = () => trueScale(o.original?.().width ?? 0, box.w, devicePixelRatio);
  const most = () => Math.max(real(), clamp(real() * 2, 6, 12));   // 100% is always in reach

  let paging = false;
  let laid = false;             // drawn at its size, not scaled to it
  let still = 0;
  function draw() {
    const { x, y, s, fade } = at;
    if (laid) { laid = false; Object.assign(img.style, { position: '', left: '', top: '', width: '', height: '' }); }
    clearTimeout(still);
    if (close) still = window.setTimeout(crisp, 160);
    const moved = Boolean(x || y || s !== 1);
    img.style.transform = moved ? `translate(${x}px, ${y}px) scale(${s})` : '';
    // Only while it moves: a photo at rest on a layer of its own is softer.
    img.style.willChange = moved ? 'transform' : '';
    if (o.room) o.room.style.opacity = fade < 1 ? String(fade) : '';
    root.classList.toggle('pulling', fade < 0.98);
    for (const b of sides) {
      if (!b) continue;
      const on = paging && b.there;
      b.el.style.visibility = on ? 'visible' : '';
      if (on) b.el.style.transform = `translateX(${x + b.dir * (box.vw + GAP)}px)`;
    }
  }
  /** Zoomed in and still, the photo is laid out at the size it has, with its
   *  corner on a whole pixel. Scaled there by a transform, its pixels fall
   *  between the screen's and 100% looks a fifth less sharp than the file. */
  function crisp() {
    if (!close) return;
    sharpen();
    if (raf || fingers.size) return;
    const st = stage.getBoundingClientRect(), r = root.getBoundingClientRect();
    const w = box.w * at.s, h = box.h * at.s;
    const whole = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio;
    laid = true;
    Object.assign(img.style, {
      position: 'absolute', transform: '', willChange: '', width: `${w}px`, height: `${h}px`,
      left: `${whole(box.cx + at.x - w / 2) - (st.left - r.left)}px`, top: `${whole(box.cy + at.y - h / 2) - (st.top - r.top)}px`,
    });
  }
  function setClose(on: boolean) {
    close = on;
    img.classList.toggle('zoomed', on);
    const r = real();
    o.zoomed?.(on ? (r ? at.s / r : at.s) : 0);
  }

  // ── Moving on its own ────────────────────────────────────────────────────
  let raf = 0;
  let soft = false;             // the photo is only finding its new place: a tap isn't catching it
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    goal = null;
    soft = false;
  }
  function run(motions: Partial<Record<keyof Place, Motion>>, to: Place, then?: () => void) {
    stop();
    const end = () => {
      at = { ...to };
      stop();
      draw();
      if (close) o.zoomed?.(real() ? at.s / real() : at.s);
      then?.();
    };
    if (reduce.matches) return end();
    goal = to;
    const began = performance.now();
    const frame = (now: number) => {
      let still = true;
      const next = { ...at };
      for (const k of Object.keys(motions) as (keyof Place)[]) {
        const m = motions[k]!(Math.max(0, now - began));
        next[k] = m.value;
        if (!m.done) still = false;
      }
      if (still) return end();
      at = next;
      draw();
      if (close) o.zoomed?.(real() ? at.s / real() : at.s);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }
  const springTo = (to: Place, v = { x: 0, y: 0 }, then?: () => void, response = 340) =>
    run({
      x: spring(at.x, to.x, v.x, response), y: spring(at.y, to.y, v.y, response),
      s: spring(at.s, to.s, 0, response, 0.002), fade: spring(at.fade, to.fade, 0, response, 0.01),
    }, to, then);

  /** The place nearest (x, y) where a photo at this scale may rest. */
  const resting = (p: Place): Place => {
    const [lx, hx] = bounds(across(), p.s), [ly, hy] = bounds(down(), p.s);
    return { s: p.s, x: clamp(p.x, lx, hx), y: clamp(p.y, ly, hy), fade: 1 };
  };
  const FIT: Place = { x: 0, y: 0, s: 1, fade: 1 };
  function home(v?: { x: number; y: number }) {
    if (close && owed && root.classList.contains('bare')) o.tap?.();
    owed = false;
    setClose(false);
    springTo(FIT, v, () => { paging = false; draw(); });
  }
  function settle(v = { x: 0, y: 0 }) {
    if (at.s <= 1.01) return home(v);
    const s = clamp(at.s, 1, most());
    setClose(true);
    if (s !== at.s) return springTo(resting({ ...at, s }));
    const bx = bounds(across(), s), by = bounds(down(), s);
    const x = glide(at.x, v.x, bx), y = glide(at.y, v.y, by);
    run({ x, y }, resting({ s, fade: 1, x: x(1e6).value, y: y(1e6).value }));
  }

  /** Zoom to a scale, keeping the part of the photo at (cx, cy) where it is. */
  function zoomTo(scale: number, cx = box.vw / 2, cy = box.vh / 2) {
    box = measure();
    const from = goal && close ? goal : at;
    const s = clamp(scale, 1, most());
    if (s <= 1.01) return home();
    const to = resting({
      s, fade: 1,
      x: zoomAbout(cx, box.cx, from.x, from.s, s),
      y: zoomAbout(cy, box.cy, from.y, from.s, s),
    });
    paging = false;
    setClose(true);
    springTo(to);
    sharpen(s);
  }
  const toggle = (cx?: number, cy?: number) => (close ? home() : zoomTo(closeUp(real()), cx, cy));

  // ── The next photo ───────────────────────────────────────────────────────
  /** Each photo's address → the copy of it already decoded, to show at once. */
  const seen = new Map<string, string>();
  function fill(dir: 1 | -1) {
    const b = side(dir);
    if (!b) return;
    const n = o.beside?.(dir) ?? null;
    b.there = Boolean(n);
    if (!n) return b.el.replaceChildren();
    const old = b.el.firstElementChild;
    if (old?.getAttribute('src') === n.src) return;
    const pic = document.createElement('img');
    pic.alt = '';
    pic.sizes = '100vw';
    pic.style.setProperty('--ar', String(n.shape));
    const soft = seen.get(n.src) ?? n.soft;
    if (soft) pic.style.backgroundImage = `url("${soft}")`;
    pic.addEventListener('load', () => { if (pic.currentSrc) seen.set(n.src, pic.currentSrc); }, { once: true });
    pic.srcset = n.srcset;
    pic.src = n.src;
    b.el.replaceChildren(pic);
    pic.decode().catch(() => {});
  }
  /** On to the photo one along. It is the open one from this moment, and comes
   *  the rest of the way on its own; a finger can still catch it. */
  function turn(dir: 1 | -1, v: number) {
    const x = at.x + dir * (box.vw + GAP);
    o.step?.(dir);
    box = measure();
    fill(1);
    fill(-1);
    at = { ...FIT, x };
    paging = true;
    draw();
    run({ x: spring(x, 0, v, 380) }, { ...FIT }, () => { paging = false; draw(); });
  }
  // What stands in for the photo until it has been drawn: the copy that was
  // waiting beside it, or the grid's.
  let covered = 0;
  let shown = '';               // the open photo's own address
  function cover(src: string) {
    covered++;
    img.style.backgroundImage = src ? `url("${src}")` : '';
  }
  img.addEventListener('load', () => {
    const n = covered;
    const off = () => requestAnimationFrame(() => requestAnimationFrame(() => { if (n === covered) img.style.backgroundImage = ''; }));
    img.decode().then(off, off);
  });

  // ── Full-size file ───────────────────────────────────────────────────────
  let sharp = '';             // the original on screen, or on its way
  let rest = 0;
  /** The copies stop at 2000px. Drawn larger than that, the photo gets its file. */
  function sharpen(s = at.s) {
    const f = o.original?.();
    if (!f?.url || f.url === sharp || f.width < f.copy * 1.1 || box.w * s * devicePixelRatio < f.copy * 1.1) return;
    sharp = f.url;
    const full = new Image();
    full.src = f.url;
    full.decode().then(() => {
      if (sharp !== f.url || root.hidden) return;
      cover(img.currentSrc);
      img.srcset = '';
      img.src = f.url;
    }, () => {});
  }

  // ── Fingers, pen and mouse ───────────────────────────────────────────────
  type Mode = 'none' | 'wait' | 'page' | 'pull' | 'pan' | 'pinch';
  let mode: Mode = 'none';
  const fingers = new Map<number, { x: number; y: number }>();
  let from = { x: 0, y: 0, t: 0, caught: false };
  let bound = 0;                // the scale the photo was on its way to when it was caught
  let base: Place = FIT;
  let grip = { d: 1, x: 0, y: 0 };
  let trail: Sample[] = [];
  let lastTap = { t: -1e9, x: 0, y: 0, hid: false };
  let tapTimer = 0;
  let owed = false;             // a double tap's first half put the controls away
  let dragged = -1e9;           // when a mouse last let go of a drag

  const two = () => {
    const [a, b] = [...fingers.values()];
    return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  /** Take hold of the photo where it is, whatever it was doing. */
  function take() {
    const moving = raf !== 0 && !soft;
    stop();
    box = measure();
    return moving;
  }
  function hold(x: number, y: number, t: number, caught: boolean) {
    from = { x, y, t, caught };
    trail = [{ t, x, y }];
    base = close
      ? { ...at, x: unheld(at.x, bounds(across(), at.s), box.vw), y: unheld(at.y, bounds(down(), at.s), box.vh) }
      : { ...at, x: side(at.x < 0 ? 1 : -1)?.there ? at.x : unrubber(at.x, box.vw), y: at.y < 0 ? unrubber(at.y, box.vh * 0.6) : at.y };
  }

  /** Let go of: a zoom that was caught half way still gets where it was going. */
  function goOn(x: number, y: number, v?: { x: number; y: number }) {
    if (bound && bound <= 1.01) return home(v);
    if (bound && Math.abs(bound - at.s) > 0.002) return zoomTo(bound, x, y);
    settle(v);
  }

  root.addEventListener('pointerdown', (e) => {
    const t = e.target as Element;
    if (t.closest(o.skip)) return;
    // Zoomed in, a mouse can take hold beside the photo as well.
    if (e.pointerType === 'mouse' && (e.button !== 0 || (t !== img && !(close && t === root)))) return;
    // The first finger of a new touch: any left over from the last are stale.
    if (e.isPrimary) { fingers.clear(); mode = 'none'; }
    if (mode === 'page' || mode === 'pull' || fingers.size >= 2) return;   // one gesture at a time
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    bound = goal?.s ?? 0;
    const caught = take();
    if (fingers.size === 2) {
      mode = 'pinch';
      grip = two();
      base = { ...at };
      paging = false;
      return;
    }
    hold(e.clientX, e.clientY, e.timeStamp, caught);
    // Caught half way to the next photo, it's already a page turn.
    mode = !close && paging && at.x ? 'page' : 'wait';
  });

  root.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    f.x = e.clientX;
    f.y = e.clientY;
    if (mode === 'pinch') {
      const g = two();
      const s = softScale(base.s * (g.d / grip.d), 1, most());
      at = {
        s, fade: s < 1 ? clamp(1 - (1 - s) * 2.4, 0.2, 1) : 1,
        x: zoomAbout(grip.x, box.cx, base.x, base.s, s) + g.x - grip.x,
        y: zoomAbout(grip.y, box.cy, base.y, base.s, s) + g.y - grip.y,
      };
      if (close !== s > 1.01) setClose(s > 1.01);
      else if (close) o.zoomed?.(real() ? s / real() : s);
      return draw();
    }
    trail.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
    if (trail.length > 12) trail.shift();
    let dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (mode === 'wait') {
      if (Math.hypot(dx, dy) < (e.pointerType === 'mouse' ? 3 : SLOP)) return;
      if (e.pointerType === 'mouse' && !close) { mode = 'none'; if (from.caught) home(); return; }
      mode = close ? 'pan' : Math.abs(dx) > Math.abs(dy) ? 'page' : 'pull';
      // It starts moving from here, so nothing jumps to catch up.
      from.x = e.clientX; from.y = e.clientY;
      dx = dy = 0;
      if (e.pointerType === 'mouse') { img.setPointerCapture(e.pointerId); img.classList.add('grabbing'); }
      if (mode === 'page') paging = true;
    }
    if (mode === 'pan') {
      at.x = held(base.x + dx, bounds(across(), at.s), box.vw);
      at.y = held(base.y + dy, bounds(down(), at.s), box.vh);
    } else if (mode === 'page') {
      const want = base.x + dx;
      at.x = side(want < 0 ? 1 : -1)?.there ? want : rubber(want, box.vw);
    } else if (mode === 'pull') {
      const want = base.y + dy, low = Math.max(0, want);
      at.x = base.x + dx * (low ? 1 : 0.2);
      at.y = low || rubber(want, box.vh * 0.6);
      at.s = 1 - Math.min(0.16, low / 1800);
      at.fade = 1 - Math.min(0.85, low / (box.vh * 0.55));
    } else return;
    draw();
  });

  function letGo(e: PointerEvent) {
    if (!fingers.delete(e.pointerId)) return;
    const was = mode;
    if (was === 'pinch') {
      const [left] = [...fingers.values()];
      if (left && at.s > 1.01) { bound = 0; hold(left.x, left.y, e.timeStamp, true); mode = 'pan'; return; }
      fingers.clear();
      mode = 'none';
      if (at.s < 0.82 && o.dismiss()) return;
      return settle();
    }
    mode = 'none';
    img.classList.remove('grabbing');
    const cancelled = e.type === 'pointercancel';
    const v = cancelled ? { x: 0, y: 0 } : velocity(trail, e.timeStamp);
    if (was === 'pan') { if (e.pointerType === 'mouse') dragged = e.timeStamp; return goOn(e.clientX, e.clientY, v); }
    if (was === 'page') {
      const dir = cancelled ? 0 : page(e.clientX - from.x, v.x, box.vw, at.x);
      return dir && side(dir)?.there ? turn(dir, v.x) : home(v);
    }
    if (was === 'pull') {
      const way = cancelled ? 0 : pull(e.clientY - from.y, v.y);
      if (way === 1 && o.dismiss()) return;
      home(v);
      if (way === -1) o.lift?.();
      return;
    }
    if (was !== 'wait') return;
    // It never moved: a click, a tap, or a hand that stopped it.
    const second = e.timeStamp - lastTap.t < DOUBLE;
    if (cancelled || e.timeStamp - from.t > 450 || (from.caught && e.pointerType !== 'mouse' && !second)) {
      if (from.caught) goOn(e.clientX, e.clientY);
      return;
    }
    const again = second && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40;
    if (o.busy?.()) { if (from.caught) goOn(e.clientX, e.clientY); return; }
    if (e.pointerType === 'mouse') {
      if (e.target !== img) return;                   // beside it: the page's own click
      if (again) {                                    // the second half of a double click: carry on
        const { x, y } = lastTap;
        lastTap.t = -1e9;
        return close ? zoomTo(closeUp(real()), x, y) : home();
      }
      lastTap = { t: e.timeStamp, x: e.clientX, y: e.clientY, hid: false };
      return toggle(e.clientX, e.clientY);
    }
    clearTimeout(tapTimer);
    if (again) {
      lastTap.t = -1e9;
      if (!close) owed = lastTap.hid;
      return toggle(e.clientX, e.clientY);
    }
    lastTap = { t: e.timeStamp, x: e.clientX, y: e.clientY, hid: false };
    if (e.target !== img && !root.classList.contains('bare')) { if (from.caught) goOn(e.clientX, e.clientY); return; }
    // Controls leave at once. Zoomed in, or with them away, the tap waits in
    // case it is the first half of a double one.
    if (close || root.classList.contains('bare')) tapTimer = window.setTimeout(() => { owed = false; o.tap?.(); }, DOUBLE);
    else { o.tap?.(); lastTap.hid = true; }
  }
  root.addEventListener('pointerup', letGo);
  root.addEventListener('pointercancel', letGo);
  // A drag ends in a click too, which would close the photo it just moved.
  root.addEventListener('click', (e) => { if (e.timeStamp - dragged < 80) e.stopPropagation(); }, true);
  img.addEventListener('dragstart', (e) => { if (close) e.preventDefault(); });

  // ── Trackpad and wheel ───────────────────────────────────────────────────
  // A trackpad never says the fingers have lifted: a gesture is over when its
  // events have stopped for a moment.
  const over = () => {
    let timer = 0;
    return (ms: number, then: () => void) => { clearTimeout(timer); timer = window.setTimeout(then, ms); };
  };
  const pinchOver = over(), swipeOver = over();
  /** A zoom begins: a sideways swipe just before it is over, and mustn't send the photo home. */
  const noSwipe = () => { swipe = { ...NONE }; swipeOver(0, () => {}); };
  let pinched = 0;              // the pinch's own scale, past the soft ends

  root.addEventListener('wheel', (e) => {
    if ((e.target as Element).closest(o.skip)) { if (e.ctrlKey) e.preventDefault(); return; }
    e.preventDefault();
    e.stopPropagation();
    if (fingers.size) return;
    const kind = wheelKind(e as WheelEvent & { wheelDeltaY?: number });
    if (kind !== 'scroll') noSwipe();
    if (kind === 'notch') {
      const now = close && goal ? goal.s : at.s;
      return zoomTo(now * (e.deltaY < 0 ? 1.3 : 1 / 1.3), e.clientX, e.clientY);
    }
    if (kind === 'pinch') {
      if (!pinched) { take(); pinched = at.s; paging = false; }
      pinched *= Math.exp(-clamp(e.deltaY, -25, 25) / 100);
      return spread(softScale(pinched, 1, most()), e.clientX, e.clientY, 130);
    }
    if (close) {
      if (raf) take();
      const [lx, hx] = bounds(across(), at.s), [ly, hy] = bounds(down(), at.s);
      at.x = clamp(at.x - e.deltaX, lx, hx);
      at.y = clamp(at.y - e.deltaY, ly, hy);
      return draw();
    }
    sideways(e.deltaX, e.deltaY);
  }, { passive: false });

  function spread(s: number, cx: number, cy: number, wait: number) {
    at = { s, fade: s < 1 ? clamp(1 - (1 - s) * 2.4, 0.2, 1) : 1, x: zoomAbout(cx, box.cx, at.x, at.s, s), y: zoomAbout(cy, box.cy, at.y, at.s, s) };
    if (s >= 1) at = { ...resting(at), fade: 1 };
    if (close !== s > 1.01) setClose(s > 1.01);
    else if (close) o.zoomed?.(real() ? s / real() : s);
    draw();
    if (wait) pinchOver(wait, spreadEnd);
  }
  function spreadEnd() {
    pinched = 0;
    if (at.s < 0.82 && o.dismiss()) return;
    settle();
  }

  // Two fingers sideways turn the page. The trackpad goes on sending after the
  // fingers lift; that tail belongs to the same swipe, until it goes quiet or
  // a new push stands out from it.
  const NONE = { on: false, from: 0, x: 0, spent: false, low: 0 };
  let swipe = { ...NONE };
  function sideways(dx: number, dy: number) {
    if (!o.beside) return;
    const size = Math.abs(dx);
    if (swipe.spent) {
      if (size < swipe.low * 1.8 + 14) {
        swipe.low = Math.min(swipe.low, size);
        return swipeOver(130, () => { swipe = { ...NONE }; });
      }
      swipe = { ...NONE };
    }
    if (!swipe.on) {
      if (size <= Math.abs(dy)) return;
      take();
      paging = true;
      swipe = { ...NONE, on: true, from: at.x };
    }
    swipe.x += dx;
    const dir = swipe.x > 0 ? 1 : -1, there = side(dir)?.there;
    at.x = swipe.from - (there ? swipe.x : -rubber(-swipe.x, box.vw * 0.5));
    if (there && Math.abs(swipe.x) > 90) {
      swipe = { ...NONE, spent: true, low: size };
      swipeOver(130, () => { swipe = { ...NONE }; });
      return turn(dir, clamp(-dx / 16, -4, 4));
    }
    draw();
    swipeOver(90, () => { swipe = { ...NONE }; home(); });
  }

  // Safari's own trackpad pinch. On a touch screen the fingers above do it.
  type Gesture = Event & { scale: number; clientX: number; clientY: number };
  let gesture = 0;
  for (const type of ['gesturestart', 'gesturechange', 'gestureend'] as const) {
    root.addEventListener(type, (ev) => {
      const e = ev as Gesture;
      e.preventDefault();
      if (fingers.size) return;
      if (type === 'gesturestart') { noSwipe(); take(); gesture = at.s; paging = false; }
      else if (type === 'gesturechange' && gesture) spread(softScale(gesture * e.scale, 1, most()), e.clientX, e.clientY, 0);
      else if (gesture) { gesture = 0; spreadEnd(); }
    }, { passive: false });
  }

  // ── The stage changing shape ─────────────────────────────────────────────
  // Details opening, controls going away: the photo moves to its new place
  // from the one it had. A window being resized just takes its new size.
  new ResizeObserver(() => {
    const was = box;
    box = measure();
    if (!box.w || !was.w || root.hidden || fingers.size) return;
    if (was.w === box.w && was.cx === box.cx && was.cy === box.cy && was.vw === box.vw && was.vh === box.vh) return;
    if (was.vw !== box.vw || was.vh !== box.vh || Math.abs(was.w / was.h - box.w / box.h) > 0.02) {
      const to = goal ?? at;
      stop();
      paging = false;
      at = close ? resting(to) : { ...FIT };
      return draw();
    }
    const to = goal ?? at;
    const keep = (p: Place): Place => ({ ...p, s: p.s * (was.w / box.w), x: was.cx + p.x - box.cx, y: was.cy + p.y - box.cy });
    at = keep(at);
    // Barely zoomed, and the room grew: it is just the whole photo again.
    if (close && keep(to).s > 1.01) { stop(); at = resting(keep(to)); return draw(); }
    if (close) setClose(false);
    draw();
    springTo(FIT, undefined, () => { paging = false; draw(); });
    soft = true;
  }).observe(stage);

  const view = {
    /** Before #lb-img is given its new address. */
    standIn(full: string, soft: string) {
      if (sharp === '' && img.currentSrc && img.naturalWidth && shown) seen.set(shown, img.currentSrc);
      shown = full;
      cover(seen.get(full) ?? soft);
    },
    /** Another photo is in #lb-img: forget what was done to the last one. */
    reset() {
      stop();
      fingers.clear();
      mode = 'none';
      at = { ...FIT };
      paging = false;
      sharp = '';
      clearTimeout(rest);
      clearTimeout(tapTimer);
      owed = false;
      setClose(false);
      draw();
      box = measure();
      requestAnimationFrame(() => {
        if (root.hidden) return;
        box = measure();
        fill(1);
        fill(-1);
        if (onTheMac) rest = window.setTimeout(sharpen, 500);
      });
    },
    /** Back to the whole photo. False when it already was. */
    fit() { if (!close) return false; home(); return true; },
    /** A key pressed while the photo is open. True: it was one of these. */
    key(e: KeyboardEvent): boolean {
      const now = (goal ?? at).s;
      if (e.key === '+' || e.key === '=') zoomTo(now * 1.5);
      else if (e.key === '-' || e.key === '_') zoomTo(now / 1.5);
      else if (e.key === '0') home();
      else if (e.key === 'z') toggle();
      else if (close && e.shiftKey && e.key.startsWith('Arrow')) {
        const by = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key] ?? [0, 0];
        const p = goal ?? at;
        springTo(resting({ ...p, x: p.x + by[0] * box.vw * 0.3, y: p.y + by[1] * box.vh * 0.3 }));
      } else return false;
      return true;
    },
    /** How this photo is being looked at, to look at the next one the same way. */
    look() {
      if (!close) return null;
      const p = goal ?? at, r = real();
      return { share: r ? p.s / r : 0, s: p.s, u: (box.vw / 2 - box.cx - p.x) / (box.w * p.s), v: (box.vh / 2 - box.cy - p.y) / (box.h * p.s) };
    },
    lookAgain(l: { share: number; s: number; u: number; v: number } | null) {
      if (!l) return;
      box = measure();
      const r = real();
      // 100% stays 100%; any other size stays the size it was on screen.
      const s = clamp(r && Math.abs(l.share - 1) < 0.02 ? r : l.s, 1, most());
      if (s <= 1.01) return;
      at = resting({ s, fade: 1, x: box.vw / 2 - box.cx - l.u * box.w * s, y: box.vh / 2 - box.cy - l.v * box.h * s });
      setClose(true);
      draw();
    },
    /** Asked for a photo past the last one: it gives, and comes back. */
    nudge(dir: 1 | -1) {
      if (reduce.matches || close) return;
      take();
      paging = false;
      run({ x: spring(at.x, 0, -dir * 0.7) }, { ...FIT });
    },
  };
  view.reset();
  return view;
}

export type PhotoView = ReturnType<typeof startPhotoView>;
