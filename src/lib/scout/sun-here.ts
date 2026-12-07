/**
 * The pin's day of direct sun, said in a few words and drawn as two ticks.
 *
 * Read off the same light windows the pin tile and the shade mask already use
 * (`skyline.lightWindows`), so the words, the ticks and the shaded track can't
 * disagree. Minutes count from the day's start (solar midnight), the slider's
 * own scale.
 */

import { MINUTES_PER_DAY, formatMinute } from './daylight';

/** A stretch of direct sun: `start` inclusive, `end` exclusive, in minutes. */
export interface SunSpan {
  start: number;
  end: number;
}

interface Window {
  lit: boolean;
  belowHorizon: boolean;
  startMinute: number;
  endMinute: number;
}

/** The lit, above-horizon windows, merged where they touch, in day order. */
export function sunHereSpans(windows: readonly Window[]): SunSpan[] {
  const spans: SunSpan[] = [];
  for (const w of windows) {
    if (!w.lit || w.belowHorizon || w.endMinute <= w.startMinute) continue;
    const last = spans[spans.length - 1];
    if (last && w.startMinute <= last.end) last.end = Math.max(last.end, w.endMinute);
    else spans.push({ start: w.startMinute, end: w.endMinute });
  }
  return spans;
}

/** At most this many spans are listed; any more end in "…". */
const MAX_SPANS = 3;

/**
 * "Sun here 07:05–18:41", "Sun here 07:05–11:20, 13:40–18:41", or
 * "No direct sun today". A pin lit round the whole day (midnight sun with
 * nothing in the way) is "Sun here all day": a span from solar midnight to
 * solar midnight would read as one clock time twice.
 */
export function sunHereLabel(
  spans: readonly SunSpan[],
  dayStart: Date,
  timeZone: string,
  totalMinutes = MINUTES_PER_DAY,
): string {
  if (!spans.length) return 'No direct sun today';
  if (spans.length === 1 && spans[0].start <= 0 && spans[0].end >= totalMinutes) return 'Sun here all day';
  const clock = (minute: number) => formatMinute(dayStart, minute, timeZone);
  const runs = spans.slice(0, MAX_SPANS).map((s) => `${clock(s.start)}–${clock(s.end)}`);
  return `Sun here ${runs.join(', ')}${spans.length > MAX_SPANS ? ', …' : ''}`;
}

/**
 * The first and last direct-sun minutes, for the two ticks on the time bar.
 * An edge of the day is not a moment the sun arrives or leaves, so a span
 * that runs into solar midnight has no tick at that end.
 */
export function sunTicks(
  spans: readonly SunSpan[],
  totalMinutes = MINUTES_PER_DAY,
): { first: number | null; last: number | null } {
  if (!spans.length) return { first: null, last: null };
  const first = spans[0].start;
  const last = spans[spans.length - 1].end;
  return { first: first > 0 ? first : null, last: last < totalMinutes ? last : null };
}

/**
 * The ticks as a background layer for the slider, placed on the same
 * percentage scale as the shade mask under it (`shadeOverlayGradient`).
 * `none` when there is nothing to mark.
 */
export function sunTickGradient(
  ticks: { first: number | null; last: number | null },
  totalMinutes = MINUTES_PER_DAY,
  colour = 'rgb(255 255 255 / 0.7)',
  widthPx = 1,
): string {
  const at = [ticks.first, ticks.last]
    .filter((m): m is number => m != null)
    .map((m) => (m / totalMinutes) * 100)
    .sort((a, b) => a - b);
  if (!at.length) return 'none';
  const half = widthPx / 2;
  const stops: string[] = [];
  for (const p of at) {
    const pct = p.toFixed(3);
    stops.push(
      `transparent calc(${pct}% - ${half}px)`,
      `${colour} calc(${pct}% - ${half}px)`,
      `${colour} calc(${pct}% + ${half}px)`,
      `transparent calc(${pct}% + ${half}px)`,
    );
  }
  return `linear-gradient(to right, ${stops.join(', ')})`;
}
