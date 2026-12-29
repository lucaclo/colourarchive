// Instruments (design playbook, rule 9): a continuous control is drawn as a
// ruler with a needle, and while it moves its value stands large over the
// thing it changes, then goes.
//
//   <input type="range" class="range" data-instrument data-readout="#rc-frame" …>
//
// data-readout names the box the value stands in (the photo). data-unit is
// what follows the number; a 0–100 range reads as %. When the input has an
// <output for="its id">, that text is shown instead, since the page writes it
// on the same input event, before this module's listener (on the document)
// hears it.
//
// The part of the ruler up to the needle is lit from --v, which is kept in
// step with the value however it is set: by hand, or by a page's script.

const SEL = 'input[type="range"][data-instrument]';
/** How long the value stays after the hand lets go. */
const LINGER_MS = 650;

type Readout = { root: HTMLElement; value: HTMLElement; label: HTMLElement; timer: number };
const readouts = new WeakMap<HTMLElement, Readout>();
const wired = new WeakSet<HTMLInputElement>();
const VALUE = typeof HTMLInputElement === 'undefined' ? undefined : Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');

export function shareOf(value: number, min: number, max: number): number {
  if (!(max > min)) return 0;
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}

const num = (s: string, d: number) => (s === '' || !Number.isFinite(Number(s)) ? d : Number(s));

function fill(input: HTMLInputElement) {
  const share = shareOf(Number(VALUE?.get?.call(input) ?? input.value), num(input.min, 0), num(input.max, 100));
  input.style.setProperty('--v', `${(share * 100).toFixed(2)}%`);
}

/** Keeps --v true when a script sets .value, which fires no input event. */
function wire(input: HTMLInputElement) {
  if (wired.has(input)) return;
  wired.add(input);
  if (VALUE?.get && VALUE.set) {
    const { get, set } = VALUE;
    Object.defineProperty(input, 'value', {
      configurable: true,
      get() { return get.call(this); },
      set(v: string) { set.call(this, v); fill(this as HTMLInputElement); },
    });
  }
  fill(input);
}

function labelOf(input: HTMLInputElement): string {
  const by = input.getAttribute('aria-labelledby');
  const named = by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent?.trim() ?? '').filter(Boolean).join(' ') : '';
  return named || input.getAttribute('aria-label') || '';
}

function valueOf(input: HTMLInputElement): string {
  const out = input.id ? document.querySelector(`output[for~="${CSS.escape(input.id)}"]`) : null;
  const said = out?.textContent?.trim();
  if (said) return said;
  const unit = input.dataset.unit ?? (num(input.min, 0) === 0 && num(input.max, 100) === 100 ? '%' : '');
  return `${input.value}${unit}`;
}

function readoutIn(box: HTMLElement): Readout {
  const had = readouts.get(box);
  if (had?.root.isConnected) return had;
  const root = document.createElement('div');
  root.className = 'instrument-readout';
  // The slider itself tells a screen reader its value; this is for the eye.
  root.setAttribute('aria-hidden', 'true');
  const value = document.createElement('span');
  value.className = 'instrument-value';
  const label = document.createElement('span');
  label.className = 'instrument-label';
  root.append(value, label);
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
  box.append(root);
  const r = { root, value, label, timer: 0 };
  readouts.set(box, r);
  return r;
}

function boxOf(input: HTMLInputElement): HTMLElement | null {
  const sel = input.dataset.readout;
  if (!sel) return null;
  try { return document.querySelector<HTMLElement>(sel); } catch { return null; }
}

function show(input: HTMLInputElement, linger: boolean) {
  wire(input);
  fill(input);
  const box = boxOf(input);
  if (!box || input.disabled) return;
  const r = readoutIn(box);
  r.label.textContent = labelOf(input);
  r.value.textContent = valueOf(input);
  clearTimeout(r.timer);
  r.root.classList.add('on');
  if (linger) r.timer = window.setTimeout(() => r.root.classList.remove('on'), LINGER_MS);
}

function letGo(input: HTMLInputElement) {
  const box = boxOf(input);
  const r = box && readouts.get(box);
  if (!r) return;
  clearTimeout(r.timer);
  r.timer = window.setTimeout(() => r.root.classList.remove('on'), LINGER_MS);
}

export function startInstruments() {
  for (const el of document.querySelectorAll<HTMLInputElement>(SEL)) wire(el);
  let held: HTMLInputElement | null = null;
  const at = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLInputElement>(SEL) : null);
  document.addEventListener('pointerdown', (e) => {
    const input = at(e);
    if (!input) return;
    held = input;
    show(input, false);
  }, true);
  const release = () => {
    if (held) letGo(held);
    held = null;
  };
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
  // A drag holds the value up; a key or a wheel shows it and lets it go.
  document.addEventListener('input', (e) => {
    const input = at(e);
    if (input) show(input, held !== input);
  });
  // An instrument a page builds later is wired the first time it is reached.
  document.addEventListener('focusin', (e) => { const input = at(e); if (input) wire(input); });
}
