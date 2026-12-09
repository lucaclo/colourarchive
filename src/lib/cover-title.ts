// How a moving cover treats its title, chosen in the Cover picker and kept with
// the album or the home page's cover, as "Plays as you scroll" is.
//
//   mode    auto: the subject goes in front of the title when it moves, and the title
//           reveals itself when it stands still (motion/stillness.ts); front: always in
//           front; reveal: always the reveal.
//   reveal  slide: the title slides out from behind the subject (the one brushed by
//           hand, else the steady one Vision found), and rises without one; rise: the
//           letters rise from a line; focus: it racks into focus.
//
// Stored only where it differs from auto and slide. Pure: the server, the page and the
// tests share it.

export const MODES = ['auto', 'front', 'reveal'] as const;
export const REVEALS = ['slide', 'rise', 'focus'] as const;
export type TitleMode = (typeof MODES)[number];
export type RevealStyle = (typeof REVEALS)[number];
export interface CoverTitle { mode: TitleMode; reveal: RevealStyle }

export const DEFAULT_TITLE: CoverTitle = { mode: 'auto', reveal: 'slide' };
export const isMode = (v: unknown): v is TitleMode => MODES.includes(v as TitleMode);
export const isReveal = (v: unknown): v is RevealStyle => REVEALS.includes(v as RevealStyle);

/** As stored: absent for the default. */
export interface TitleFields { coverMode?: Exclude<TitleMode, 'auto'>; coverReveal?: Exclude<RevealStyle, 'slide'> }

export const titleOf = (f: { coverMode?: unknown; coverReveal?: unknown }): CoverTitle => ({
  mode: isMode(f.coverMode) ? f.coverMode : 'auto',
  reveal: isReveal(f.coverReveal) ? f.coverReveal : 'slide',
});

export function fieldsOf(t: CoverTitle): TitleFields {
  const out: TitleFields = {};
  if (t.mode !== 'auto') out.coverMode = t.mode;
  if (t.reveal !== 'slide') out.coverReveal = t.reveal;
  return out;
}

/** What a moving cover's video knows: absent before it's made. */
export interface CoverFacts {
  /** It has a subject drawn from Vision's masks. */
  subject: boolean;
  /** Measured: true still, false moves, undefined not yet. */
  still?: boolean;
}

/**
 * front: the subject drawn in front of the title; reveal: the title reveals itself,
 * nothing in front; plain: the title in front, nothing done. Not measured yet, on
 * auto: plain, so a flicker never shows while the Mac measures.
 */
export function decideTitle(facts: CoverFacts | null, mode: TitleMode): 'front' | 'reveal' | 'plain' {
  if (mode === 'reveal') return 'reveal';
  if (!facts?.subject) return 'plain';
  if (mode === 'front') return 'front';
  if (facts.still === undefined) return 'plain';
  return facts.still ? 'reveal' : 'front';
}

/** The style that plays: slide needs a subject to slide out from behind; without one, rise. */
export const styleFor = (reveal: RevealStyle, behind: string | null | undefined): RevealStyle =>
  reveal === 'slide' && !behind ? 'rise' : reveal;
