// The ring cursor (Round 20, D1, and D13's "fades while typing").
//
// A ring tinted to whatever --accent is, difference-blended so it reads over
// any background. It used to be Layout.astro's inline script, which grew it
// to a 54 px disc over anything pressable. On the pages where the ring *is*
// the pointer (`body.ring-pointer`) it now takes the shape of what it is
// over, the way the iPad's pointer does: a control's own rounded rect, a
// little bigger, filled at 14% paper, with the ring and the control both
// leaning a few pixels toward the pointer; a viewfinder over a photograph;
// and the plain 26 px ring everywhere else, following the pointer exactly.
// It snaps from one shape to the next on --spring-move.
//
// Elsewhere (Add & remove, where the system pointer stays) it rides beside
// the pointer as before. Nothing runs on touch.
//
// With Reduce Motion nothing leans and nothing travels: the ring fades out
// of one shape and into the next.

const TOUCH = '(hover: none), (pointer: coarse)';

/** What the ring wraps: things you press that have a shape of their own. */
const CONTROL = [
  'button',
  'a[href]',
  'summary',
  'select',
  '[role="button"]',
  '[role="tab"]',
  'label:has(> input[type="checkbox"], > input[type="radio"])',
].join(',');
/** Pressable, but not wrapped: the colour bands (their colour is the point),
 *  menu rows (they light up on their own), anything on the map, and what
 *  can't be pressed now. */
const PLAIN = '.cs-seg, .spectrum-seg, .pr-seg, [role^="menuitem"], [role="option"], .maplibregl-map *, :disabled, [aria-disabled="true"]';
/** Photographs: the archive's frames (the board's pictures are frames too) and the Book's tiles. */
const PHOTO = '.frame, .book-cell';
/** Wider or taller than this (list rows, the cover) keeps the plain ring. */
const MAX_W = 320;
const MAX_H = 120;
/** Plain mode: what grows the ring, as before. */
const HOVERABLE = 'a, button, .frame, [role="button"], input, textarea, select, .cs-seg, .spectrum-seg, .pr-seg';

const FREE = 26;
const INFLATE = 4;
const RING_LEAN_X = 3;
const RING_LEAN_Y = 1.8;
const CTL_LEAN_X = 1.5;
const CTL_LEAN_Y = 1;
const SNAP_MS = 300;
const VF_W = 38;
const VF_H = 30;

const reduce = matchMedia('(prefers-reduced-motion: reduce)');

const isTextField = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable ||
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && /^(text|search|url|email|number|password|tel)$/.test(el.type)));

/** The corner radius a box is drawn with, in px, at most half its height. */
export function radiusOf(el: Element, w: number, h: number): number {
  const raw = getComputedStyle(el).borderTopLeftRadius;
  const n = parseFloat(raw) || 0;
  const px = raw.trim().endsWith('%') ? (n / 100) * Math.min(w, h) : n;
  return Math.min(px, h / 2);
}

type Aim = { kind: 'wrap' | 'photo' | 'free'; el: Element | null };

export function startRing() {
  if (matchMedia(TOUCH).matches) return;
  const found = document.getElementById('cursor-ring');
  if (!found) return;
  const ring: HTMLElement = found;
  const wraps = document.body.classList.contains('ring-pointer');
  let mx = -100;
  let my = -100;
  let raf = 0;

  // ---- D13: typing in a field puts the ring away until the mouse moves ----
  addEventListener('keydown', (e) => {
    if (isTextField(e.target)) ring.classList.add('typing');
  }, true);
  const moved = (e: PointerEvent) => {
    const yes = e.clientX !== mx || e.clientY !== my;
    mx = e.clientX;
    my = e.clientY;
    if (yes) ring.classList.remove('typing');
    return yes;
  };

  if (!wraps) {
    // Beside the system pointer: the ring as it always was.
    const move = () => { ring.style.transform = `translate(${mx}px, ${my}px) translate(-50%, -50%)`; raf = 0; };
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      moved(e);
      ring.classList.add('show');
      if (!raf) raf = requestAnimationFrame(move);
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => ring.classList.remove('show'));
    document.addEventListener('mouseover', (e) => { if ((e.target as Element).closest?.(HOVERABLE)) ring.classList.add('hover'); });
    document.addEventListener('mouseout', (e) => { if ((e.target as Element).closest?.(HOVERABLE)) ring.classList.remove('hover'); });
    addEventListener('pointerdown', () => ring.classList.add('down'), { passive: true });
    addEventListener('pointerup', () => ring.classList.remove('down'), { passive: true });
    return;
  }

  // ---- D1: the ring takes the shape of what it is over -------------------
  ring.classList.add('wraps');
  // The viewfinder: four corner marks and a centre dot, shown over a photograph.
  for (let i = 0; i < 4; i++) ring.append(document.createElement('i'));
  ring.append(document.createElement('b'));

  let under: Element | null = null; // what the pointer is over
  let aim: Aim = { kind: 'free', el: null };
  let snapT = 0;
  let fadeUntil = 0;
  let fadeT = 0;
  // Coming back into the window, the ring appears where the pointer is: no
  // snap from wherever it was last.
  let jump = true;
  // Radius per control, read once each time the ring arrives on it.
  let radius = 0;
  const freeSize = parseFloat(getComputedStyle(ring).getPropertyValue('--ring-free')) || 0;

  // The control's own lean, eased toward where the pointer says, then let go.
  const lean = new Map<HTMLElement, { x: number; y: number; tx: number; ty: number }>();
  let leanRaf = 0;
  let leanAt = 0;
  function stepLean(now: number) {
    const dt = Math.min(64, now - (leanAt || now));
    leanAt = now;
    const k = 1 - Math.exp(-dt / 70);
    for (const [el, l] of lean) {
      l.x += (l.tx - l.x) * k;
      l.y += (l.ty - l.y) * k;
      const done = Math.abs(l.tx - l.x) < 0.02 && Math.abs(l.ty - l.y) < 0.02;
      if (done) { l.x = l.tx; l.y = l.ty; }
      if (done && l.tx === 0 && l.ty === 0) {
        el.style.translate = '';
        lean.delete(el);
      } else el.style.translate = `${l.x.toFixed(2)}px ${l.y.toFixed(2)}px`;
    }
    const settling = [...lean.values()].some((l) => l.x !== l.tx || l.y !== l.ty);
    leanRaf = settling ? requestAnimationFrame(stepLean) : 0;
    if (!settling) leanAt = 0;
  }
  function leanTo(el: Element | null, x: number, y: number) {
    if (!(el instanceof HTMLElement)) return;
    let l = lean.get(el);
    if (!l) {
      // A control whose stylesheet already moves it with `translate` keeps it.
      if (x === 0 && y === 0) return;
      if (getComputedStyle(el).translate !== 'none') return;
      l = { x: 0, y: 0, tx: 0, ty: 0 };
      lean.set(el, l);
    }
    l.tx = x;
    l.ty = y;
    if (!leanRaf) leanRaf = requestAnimationFrame(stepLean);
  }
  const letGo = () => { for (const el of lean.keys()) leanTo(el, 0, 0); };

  function aimAt(el: Element | null): Aim {
    if (!el || !el.isConnected) return { kind: 'free', el: null };
    const photo = el.closest(PHOTO);
    const ctl = el.closest(CONTROL);
    // A button on a photograph (the board's ×, the Book's ×) is a control; a
    // photograph that is itself a button is a photograph.
    if (photo && !(ctl && photo.contains(ctl) && ctl !== photo)) return { kind: 'photo', el: photo };
    if (!ctl || ctl.matches(PLAIN)) return { kind: 'free', el: null };
    const w = (ctl as HTMLElement).offsetWidth ?? ctl.getBoundingClientRect().width;
    const h = (ctl as HTMLElement).offsetHeight ?? ctl.getBoundingClientRect().height;
    if (!w || !h || w > MAX_W || h > MAX_H) return { kind: 'free', el: null };
    return { kind: 'wrap', el: ctl };
  }

  function place(x: number, y: number, w: number, h: number, r: number) {
    ring.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
    ring.style.width = `${w}px`;
    ring.style.height = `${h}px`;
    ring.style.borderRadius = `${r}px`;
  }

  function draw() {
    raf = 0;
    // Over an open sheet the system pointer is back and the ring is put away
    // (global.css): nothing under it leans then.
    const away = getComputedStyle(ring).display === 'none';
    const next = away ? { kind: 'free' as const, el: null } : aimAt(under);
    if (next.el !== aim.el || next.kind !== aim.kind) {
      if (aim.kind === 'wrap') leanTo(aim.el, 0, 0);
      aim = next;
      if (next.kind === 'wrap' && next.el) {
        const el = next.el as HTMLElement;
        radius = radiusOf(el, el.offsetWidth, el.offsetHeight);
      }
      if (jump) {
        ring.classList.remove('snap');
      } else if (reduce.matches) {
        // No travel: out of the old shape, into the new one.
        ring.classList.add('swap');
        fadeUntil = performance.now() + 90;
        clearTimeout(fadeT);
        fadeT = window.setTimeout(() => { ring.classList.remove('swap'); fadeUntil = 0; schedule(); }, 90);
      } else {
        ring.classList.add('snap');
        clearTimeout(snapT);
        snapT = window.setTimeout(() => ring.classList.remove('snap'), SNAP_MS);
      }
    }
    jump = false;
    if (fadeUntil && performance.now() < fadeUntil) return;
    ring.classList.toggle('wrap', aim.kind === 'wrap');
    ring.classList.toggle('vf', aim.kind === 'photo');
    if (aim.kind === 'wrap' && aim.el) {
      const el = aim.el as HTMLElement;
      const l = lean.get(el);
      const r = el.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      // Where the control stands, without its own lean or a press's scale.
      const cx = r.left + r.width / 2 - (l?.x ?? 0);
      const cy = r.top + r.height / 2 - (l?.y ?? 0);
      const nx = Math.max(-1, Math.min(1, (mx - cx) / (w / 2)));
      const ny = Math.max(-1, Math.min(1, (my - cy) / (h / 2)));
      const still = reduce.matches;
      const ox = still ? 0 : nx * RING_LEAN_X;
      const oy = still ? 0 : ny * RING_LEAN_Y;
      place(cx - w / 2 - INFLATE + ox, cy - h / 2 - INFLATE + oy, w + 2 * INFLATE, h + 2 * INFLATE, radius + INFLATE);
      if (!still) leanTo(el, nx * CTL_LEAN_X, ny * CTL_LEAN_Y);
      return;
    }
    if (aim.kind === 'photo') {
      place(mx - VF_W / 2, my - VF_H / 2, VF_W, VF_H, 2);
      return;
    }
    // A page can draw its free ring larger (Scout's, made for a map): --ring-free.
    const free = freeSize || FREE;
    place(mx - free / 2, my - free / 2, free, free, free / 2);
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(draw); };

  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    moved(e);
    under = e.target as Element;
    if (!ring.classList.contains('show')) jump = true;
    ring.classList.add('show');
    schedule();
  }, { passive: true });
  // What is under a still pointer changes when the page scrolls or a menu
  // closes; the browser says so with an `over`, and a scroll says it too.
  addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    under = e.target as Element;
    schedule();
  }, { passive: true });
  const look = () => {
    if (mx < 0) return;
    under = document.elementFromPoint(mx, my);
    schedule();
  };
  addEventListener('scroll', look, { passive: true, capture: true });
  addEventListener('resize', look, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => {
    ring.classList.remove('show');
    under = null;
    jump = true;
    letGo();
    aim = { kind: 'free', el: null };
  });
  addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') ring.classList.add('down'); }, { passive: true });
  const up = () => {
    ring.classList.remove('down');
    // A press can open, close or move what is under the pointer.
    requestAnimationFrame(look);
    setTimeout(look, SNAP_MS + 60);
  };
  addEventListener('pointerup', up, { passive: true });
  addEventListener('pointercancel', up, { passive: true });
  reduce.addEventListener('change', () => { if (reduce.matches) letGo(); });
}
