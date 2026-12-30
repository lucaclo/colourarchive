// Counts that roll (round 20, D2). When a count changes while it's on screen, each
// digit turns over to its new value, right to left, so you see which way it went and
// about how far. Nothing rolls on page load, on a count's first showing, with Reduce
// Motion, or in a page nobody is looking at: then the number just changes.
//
// The digits are drawn by CSS (`.roll-d::after`, a column 0 to 9 moved by --d), so the
// element's text stays the plain number: screen readers, live regions, title-swap.ts
// and the e2e tests all read `textContent`, and it says "114 of 117", never a run of
// columns. That copy sits beside the digits, visually hidden; the digits are aria-hidden.

/** Each digit starts this much after the one to its right. */
export const STAGGER_MS = 40;

export interface Slot {
  /** The digit this place shows, or null where the number is shorter (the place folds away). */
  digit: number | null;
  delay: number;
}

/** The places for showing `to` (digits only) in at least `places` places, right-aligned. */
export function rollSlots(to: string, places: number, stagger = STAGGER_MS): Slot[] {
  const n = Math.max(places, to.length);
  const pad = n - to.length;
  return Array.from({ length: n }, (_, i) => ({
    digit: i < pad ? null : Number(to[i - pad]),
    delay: (n - 1 - i) * stagger,
  }));
}

/** The whole numbers in a line of text, in order ("114 of 117" → [114, 117]). */
export const numbersIn = (text: string): number[] => (text.match(/\d+/g) ?? []).map(Number);

/** What a count is made of: words, and the numbers between them. */
export type Part = string | number;

const isCount = (p: Part): p is number => typeof p === 'number' && Number.isInteger(p) && p >= 0;
export const textOf = (parts: Part[]) => parts.map(String).join('');

interface Roll { box: HTMLElement; copy: HTMLElement; places: HTMLElement[]; value: string }
// The rolled line sits in one span, so a parent laid out as flex (the cover's
// kicker, with its hairlines and gap) sees one item, not a piece per word.
interface State { line: HTMLElement; rolls: Roll[]; texts: Text[] }
const states = new WeakMap<HTMLElement, State>();

const reduce = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
// Counts change by themselves while a page loads (filters read back from the last
// visit, a search answered): only a change after someone has done something rolls.
let touched = false;
export function startRoll() {
  const on = (e: Event) => { if (e.isTrusted) touched = true; };
  for (const type of ['pointerdown', 'keydown', 'input']) addEventListener(type, on, { capture: true, passive: true });
}

function canRoll(el: HTMLElement): boolean {
  return touched && !reduce?.matches && document.visibilityState === 'visible' && el.isConnected && el.getClientRects().length > 0;
}

function place(): HTMLElement {
  const d = document.createElement('span');
  d.className = 'roll-d';
  return d;
}

function setPlaces(r: Roll, to: string) {
  // A number longer than before: new places on the left, folded, so they open.
  let added = false;
  while (r.places.length < to.length) {
    const d = place();
    d.classList.add('blank');
    r.box.prepend(d);
    r.places.unshift(d);
    added = true;
  }
  if (added) void r.box.offsetWidth;
  rollSlots(to, r.places.length).forEach((s, i) => {
    const d = r.places[i];
    d.classList.toggle('blank', s.digit === null);
    d.style.setProperty('--d', String(s.digit ?? 0));
    d.style.setProperty('--roll-delay', `${s.delay}ms`);
  });
  r.copy.textContent = to;
  r.value = to;
}

/** A roll showing `from`, at rest. */
function makeRoll(from: string): Roll {
  const box = document.createElement('span');
  box.className = 'roll instant';
  box.setAttribute('aria-hidden', 'true');
  const copy = document.createElement('span');
  copy.className = 'visually-hidden';
  const r: Roll = { box, copy, places: [], value: '' };
  for (let i = 0; i < from.length; i++) { const d = place(); box.append(d); r.places.push(d); }
  setPlaces(r, from);
  return r;
}

/**
 * Show `parts` in `el`, rolling each number that changed since it last showed.
 * `rollTo(el, [12])` for a lone count; `rollTo(el, [114, ' of ', 117])` for a line.
 */
export function rollTo(el: HTMLElement | null | undefined, parts: Part[]) {
  if (!el) return;
  const text = textOf(parts);
  const counts = parts.filter(isCount);
  const words = parts.filter((p) => !isCount(p)).length;
  let st = states.get(el);
  if (st && (st.line.parentNode !== el || el.childNodes.length !== 1)) { states.delete(el); st = undefined; }
  if ((el.textContent ?? '') === text) return;
  const plain = () => { states.delete(el); el.textContent = text; };
  if (!counts.length || !canRoll(el)) return plain();

  if (!st) {
    // First change: the number as it stands becomes digits, then they roll.
    const was = numbersIn(el.textContent ?? '');
    if (was.length !== counts.length) return plain();
    const nodes: Node[] = [];
    const rolls: Roll[] = [];
    const texts: Text[] = [];
    let k = 0;
    for (const p of parts) {
      if (isCount(p)) {
        const r = makeRoll(String(was[k++]));
        rolls.push(r);
        nodes.push(r.box, r.copy);
      } else {
        const t = document.createTextNode(String(p));
        texts.push(t);
        nodes.push(t);
      }
    }
    const line = document.createElement('span');
    line.className = 'roll-line';
    line.append(...nodes);
    el.replaceChildren(line);
    // Each digit's width, measured in the face it's set in, so places can open and fold.
    const size = parseFloat(getComputedStyle(el).fontSize) || 16;
    for (const r of rolls) {
      const w = r.places[0]?.getBoundingClientRect().width ?? 0;
      if (w > 0) r.box.style.setProperty('--roll-w', `${w / size}em`);
    }
    void el.offsetWidth;
    for (const r of rolls) r.box.classList.remove('instant');
    st = { line, rolls, texts };
    states.set(el, st);
  } else if (st.rolls.length !== counts.length || st.texts.length !== words) {
    return plain();
  }

  let w = 0;
  for (const p of parts) if (!isCount(p)) { const t = st.texts[w++]; if (t.data !== p) t.data = String(p); }
  st.rolls.forEach((r, i) => { const to = String(counts[i]); if (r.value !== to) setPlaces(r, to); });
}
