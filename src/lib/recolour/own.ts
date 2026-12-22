// Recolour's colours as you edit them (#227, Luca 2026-12-22: "choose my own
// colour palette rather than being forced to choose ones from images"). The
// sheet keeps the swatches as hex and share; the grade and the Mac take the
// bar's own string ("#rrggbb:share,…", grade.ts parseSwatches), so an edited
// palette goes everywhere a picture's does. Pure, so it is tested here
// (own.test.ts); recolour-sheet.ts draws it.

import { turnOnWheel } from '../ryb';

export interface OwnSwatch { hex: string; share: number }

/** As many as the bar shows legibly; parseSwatches keeps 12. */
export const MAX_COLOURS = 8;
/** The fewest percent a colour can have, so each still takes some of the photo. */
export const MIN_AMOUNT = 2;
/** Where your own colours start the first time: teal, orange, cream and a soft black. */
export const DEFAULT_OWN = '#2f6468:0.35,#d0874a:0.25,#e8dfcc:0.2,#1d1f22:0.2';
/** Your last palette, kept in this browser. */
export const OWN_KEY = 'recolour.own';

const HEX = /^#[0-9a-f]{6}$/i;

/** The bar's string to swatches, shares summing to 1; anything malformed left out. */
export function readSwatches(text: string): OwnSwatch[] {
  const list = text.split(',').map((x) => x.trim().split(':'))
    .filter(([hex, share]) => HEX.test(hex ?? '') && Number(share) > 0)
    .slice(0, MAX_COLOURS)
    .map(([hex, share]) => ({ hex: hex.toLowerCase(), share: Number(share) }));
  return normalise(list);
}

/** Swatches to the bar's string, shares to 3 places. */
export const writeSwatches = (list: OwnSwatch[]) =>
  normalise(list).map((s) => `${s.hex}:${Number(s.share.toFixed(3)) || 0.001}`).join(',');

function normalise(list: OwnSwatch[]): OwnSwatch[] {
  const sum = list.reduce((t, s) => t + s.share, 0);
  return sum > 0 ? list.map((s) => ({ ...s, share: s.share / sum })) : list;
}

/** A colour's share as the percent it is shown as. */
export const amountOf = (list: OwnSwatch[], i: number) => Math.round((list[i]?.share ?? 0) * 100);

/**
 * Colour `i` takes `pct` percent of the photo; the others keep their
 * proportions in the rest, none under MIN_AMOUNT. A lone colour has all of it.
 */
export function setAmount(list: OwnSwatch[], i: number, pct: number): OwnSwatch[] {
  if (list.length < 2 || !list[i]) return normalise(list);
  const min = MIN_AMOUNT / 100;
  const v = Math.min(1 - min * (list.length - 1), Math.max(min, pct / 100));
  const base = normalise(list);
  // Share the rest by proportion; any that would fall under the least is held
  // there, and the others share what is left, until none falls under.
  const held = new Set<number>();
  for (;;) {
    const left = 1 - v - min * held.size;
    const free = base.reduce((t, s, j) => (j === i || held.has(j) ? t : t + s.share), 0);
    const n = base.length - 1 - held.size;
    const at = (j: number) => (free > 0 ? (base[j].share / free) * left : left / n);
    const low = base.findIndex((_, j) => j !== i && !held.has(j) && at(j) < min);
    if (low < 0) return base.map((s, j) => ({ ...s, share: j === i ? v : held.has(j) ? min : at(j) }));
    held.add(low);
  }
}

/** Colour `i` as `hex`. */
export const setHex = (list: OwnSwatch[], i: number, hex: string): OwnSwatch[] =>
  HEX.test(hex) ? list.map((s, j) => (j === i ? { ...s, hex: hex.toLowerCase() } : s)) : list;

/**
 * A new colour after `i`: its complement on the painter's wheel (a grey has
 * none, so a light or a dark grey instead), with an even share. Null at the most.
 */
export function addColour(list: OwnSwatch[], i: number): { list: OwnSwatch[]; at: number } | null {
  if (list.length >= MAX_COLOURS) return null;
  const from = list[i]?.hex ?? '#808080';
  const n = parseInt(from.slice(1), 16);
  const light = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) > 128;
  const hex = turnOnWheel(from, 180) ?? (light ? '#3a3a3a' : '#d8d2c4');
  const at = Math.min(list.length, i + 1);
  const share = 1 / (list.length + 1);
  const scaled = list.map((s) => ({ ...s, share: s.share * (1 - share) }));
  scaled.splice(at, 0, { hex, share });
  return { list: normalise(scaled), at };
}

/** Colour `i` gone, the others sharing its part. One colour always stays. */
export const removeColour = (list: OwnSwatch[], i: number): OwnSwatch[] =>
  list.length < 2 ? list : normalise(list.filter((_, j) => j !== i));

/** Your last palette, or the one to start from. */
export function loadOwn(store: Pick<Storage, 'getItem'> | null): OwnSwatch[] {
  let saved = '';
  try {
    saved = store?.getItem(OWN_KEY) ?? '';
  } catch {
    // Private browsing, or storage off: start from the default.
  }
  const list = readSwatches(saved);
  return list.length ? list : readSwatches(DEFAULT_OWN);
}

export function saveOwn(store: Pick<Storage, 'setItem'> | null, list: OwnSwatch[]) {
  try {
    store?.setItem(OWN_KEY, writeSwatches(list));
  } catch {
    // Full, or off: it is only a convenience.
  }
}
