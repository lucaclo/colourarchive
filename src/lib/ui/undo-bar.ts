// "Album deleted · Undo" and "Sorted · Undo": the bar Add & remove and the
// Inspiration board show after a removal (.undo-bar in global.css), for the same
// six seconds, for albums. One at a time. Its time on screen, the fuse and the
// swipe are undo-life.ts.

import { undoLife, type UndoLife } from './undo-life';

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
let life: UndoLife;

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
  life = undoLife(el);
}

/** Show the bar; returns its Undo button, for a caller that moves focus to it. */
export function showUndoBar(bar: UndoBar): HTMLButtonElement {
  build();
  hideUndoBar();
  now = bar;
  words.textContent = bar.text;
  life.show({ ms: UNDO_MS, onEnd: hideUndoBar, onSwipe: hideUndoBar });
  return button;
}

export function hideUndoBar() {
  if (!now) return;
  const bar = now;
  now = null;
  bar.gone?.();
  life.hide();
}
