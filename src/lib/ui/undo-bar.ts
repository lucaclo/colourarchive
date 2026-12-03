// "Album deleted · Undo" and "Sorted · Undo": the bar Add & remove and the
// Inspiration board show after a removal (.undo-bar in global.css), for the same
// six seconds, for albums. One at a time.

export const UNDO_MS = 6000;

interface UndoBar {
  text: string;
  undo(): void;
  /** Gone, by Undo, by time or by hideUndoBar. */
  gone?(): void;
}

let el: HTMLElement | null = null;
let words: HTMLElement;
let button: HTMLButtonElement;
let now: UndoBar | null = null;
let timer = 0;

function build() {
  if (el) return;
  el = document.createElement('div');
  el.className = 'undo-bar';
  el.setAttribute('role', 'status');
  el.hidden = true;
  words = document.createElement('span');
  button = document.createElement('button');
  button.type = 'button';
  button.className = 'undo-btn';
  button.textContent = 'Undo';
  button.addEventListener('click', () => {
    const bar = now;
    hideUndoBar();
    bar?.undo();
  });
  el.append(words, button);
  document.body.append(el);
}

/** Show the bar; returns its Undo button, for a caller that moves focus to it. */
export function showUndoBar(bar: UndoBar): HTMLButtonElement {
  build();
  hideUndoBar();
  now = bar;
  words.textContent = bar.text;
  el!.hidden = false;
  timer = window.setTimeout(hideUndoBar, UNDO_MS);
  return button;
}

export function hideUndoBar() {
  if (!now) return;
  const bar = now;
  now = null;
  clearTimeout(timer);
  bar.gone?.();
  el!.hidden = true;
}
