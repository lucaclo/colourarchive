// Done where you pressed (round 20, D7). After a copy, a save or a share has really
// finished, the button says so itself: its icon turns into a tick that draws, its word
// into what happened ("Copied", "Saved"), and both come back after DONE_MS. A button
// with no icon gets the tick before its word. The word is also said, politely, in the
// page's one live region (announce.ts), as a button's own text isn't read when it changes.
// Failures keep the quiet corner note; this is only for things that worked.

/** How long the answer stays on the button. */
export const DONE_MS = 1800;
/** Long enough for the way back (the slowest of the transitions in global.css). */
const BACK_MS = 340;

const SVG = 'http://www.w3.org/2000/svg';

interface Shown { timer: number; undo(): void }
const shown = new WeakMap<HTMLElement, Shown>();

function tick(): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('done-tick');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', 'M5 12.5l4.5 4.5L19 7.5');
  path.setAttribute('pathLength', '20');
  svg.append(path);
  return svg;
}

/** Say `word` in the page's live region (lib/ui/announce.ts). */
function say(word: string) {
  const region = document.getElementById('ca-announce');
  if (!region) return;
  region.textContent = '';
  requestAnimationFrame(() => { region.textContent = word; });
}

export function doneOn(btn: HTMLElement | null | undefined, word: string, ms = DONE_MS) {
  if (!btn || !btn.isConnected) return;
  say(word);
  const again = shown.get(btn);
  if (again) {
    clearTimeout(again.timer);
    btn.classList.add('is-done');
    again.timer = window.setTimeout(() => back(btn), ms);
    return;
  }
  const label = btn.querySelector<HTMLElement>('.btn-label, .lb-word') ?? btn;
  const icon = btn.querySelector<SVGSVGElement>(':scope > svg:not(.done-tick), :scope > .btn-icon > svg');
  const undo: (() => void)[] = [];
  // Where each neighbour stands, to tell if a tick that opens room would push one onto another line.
  const row = btn.parentElement;
  const tops = row ? [...row.children].map((c) => (c as HTMLElement).offsetTop) : [];

  // The word: what it said, with what happened laid over it in the same place.
  const old = [...label.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
  if (old.length) {
    const words = document.createElement('span');
    words.className = 'done-words';
    const a = document.createElement('span');
    a.className = 'done-a';
    a.setAttribute('aria-hidden', 'true');
    const b = document.createElement('span');
    b.className = 'done-b';
    b.textContent = word;
    old[0].before(words);
    a.append(...old);
    words.append(a, b);
    undo.push(() => { if (words.isConnected) words.replaceWith(...a.childNodes); });
  }

  const t = tick();
  if (icon) {
    // Over the icon, at its size, so nothing else moves.
    const r = btn.getBoundingClientRect();
    const k = btn.offsetWidth / (r.width || 1);
    const i = icon.getBoundingClientRect();
    if (getComputedStyle(btn).position === 'static') {
      btn.style.position = 'relative';
      undo.push(() => { btn.style.position = ''; });
    }
    t.classList.add('done-over');
    t.style.left = `${(i.left - r.left) * k - btn.clientLeft}px`;
    t.style.top = `${(i.top - r.top) * k - btn.clientTop}px`;
    t.style.width = `${i.width * k}px`;
    t.style.height = `${i.height * k}px`;
    icon.classList.add('done-base');
    icon.after(t);
    undo.push(() => icon.classList.remove('done-base'));
  } else {
    const box = document.createElement('span');
    box.className = 'done-tickbox';
    box.append(t);
    // With the new word, so the two stay together where a longer old word
    // sets the width (Scout's centred menu rows).
    const said = label.querySelector('.done-b');
    if (said) said.prepend(box);
    else if (label.firstChild) label.firstChild.before(box);
    else label.prepend(box);
    // In a full row (the viewer's tools on a phone) the room it opens would
    // send a neighbour to the next line: then only the word changes.
    box.style.transition = 'none';
    box.style.width = '1.45em';
    const pushes = Boolean(row) && [...row!.children].some((c, i) => i < tops.length && (c as HTMLElement).offsetTop !== tops[i]);
    box.style.width = '';
    void box.offsetWidth;
    box.style.transition = '';
    if (pushes) box.remove();
    else undo.push(() => box.remove());
  }
  undo.push(() => t.remove());

  // Laid out first, then turned, so the change is a transition.
  void btn.offsetWidth;
  btn.classList.add('is-done');
  shown.set(btn, {
    timer: window.setTimeout(() => back(btn), ms),
    undo: () => { for (const u of undo.reverse()) u(); },
  });
}

function back(btn: HTMLElement) {
  const s = shown.get(btn);
  if (!s) return;
  btn.classList.remove('is-done');
  s.timer = window.setTimeout(() => {
    shown.delete(btn);
    s.undo();
  }, BACK_MS);
}
