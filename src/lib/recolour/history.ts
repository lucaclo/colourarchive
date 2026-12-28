// Recolour's undo and redo (the overhaul's W5): every change of the colours
// is a step (a hex, the well, Amount, Add, Remove, Reset, a strip tile, a
// colour taken from the picture), 50 kept while the sheet is open. A drag of
// Amount or the colour well is one step: the state before its first input is
// held until its change, and kept only if the drag went somewhere. Pure, so
// it is tested here (history.test.ts); recolour-sheet.ts keeps one.

import type { OwnSwatch } from './own';

/** The picture in the panel, whose colours they are. */
export interface PictureShown {
  /** Its address; '' for none. */
  src: string;
  /** Its file name, for the title. */
  name: string;
  /** Its width over its height. */
  ar: number;
  /** Your own colours, no picture: the paint chips (`is-own`). */
  chips: boolean;
}

/** What one step puts back: the colours and the picture they're from. */
export interface ColoursState {
  colours: OwnSwatch[];
  /** The colour picked in the bar. */
  picked: number;
  /** The picture's own colours (the bar's string), for Reset; '' for your own. */
  pictures: string;
  /** Colours of your own: made from none, or the picture's changed. */
  own: boolean;
  picture: PictureShown;
}

export const HISTORY_LIMIT = 50;

export interface History<T> {
  /** One step: the state before it. A drag under way ends first. */
  record(before: T): void;
  /** A drag's first input: the state before it, held until `end`. Later calls change nothing. */
  begin(before: T): void;
  /** A drag's change: one step, unless it came back where it started. */
  end(now: T): void;
  /** The state before the last step, or null; `now` goes on the redo stack. */
  undo(now: T): T | null;
  /** The state undone last, or null; `now` goes back on the undo stack. */
  redo(now: T): T | null;
  /** Something to undo: a step, or a drag under way. */
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  clear(): void;
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function createHistory<T>(limit = HISTORY_LIMIT, same: (a: T, b: T) => boolean = sameJson): History<T> {
  let past: T[] = [];
  let future: T[] = [];
  /** The state before a drag under way. */
  let held: T | null = null;

  const push = (s: T) => {
    past.push(s);
    while (past.length > limit) past.shift();
  };
  /** A drag under way ends at `now`: its step, if it moved. */
  const settle = (now: T) => {
    const h = held;
    held = null;
    if (h !== null && !same(h, now)) push(h);
  };

  return {
    record(before) {
      settle(before);
      push(before);
      future = [];
    },
    begin(before) {
      if (held !== null) return;
      held = before;
      future = [];
    },
    end(now) {
      settle(now);
    },
    undo(now) {
      settle(now);
      // A step that changed nothing has nothing to give back.
      while (past.length && same(past[past.length - 1], now)) past.pop();
      const back = past.pop();
      if (back === undefined) return null;
      future.push(now);
      return back;
    },
    redo(now) {
      settle(now);
      while (future.length && same(future[future.length - 1], now)) future.pop();
      const next = future.pop();
      if (next === undefined) return null;
      push(now);
      return next;
    },
    get canUndo() {
      return past.length > 0 || held !== null;
    },
    get canRedo() {
      return future.length > 0;
    },
    clear() {
      past = [];
      future = [];
      held = null;
    },
  };
}
