/**
 * Where an arrow key moves Scout's time.
 *
 * A step never passes a key moment (sunrise, sunset, the edges of golden and
 * blue hour, the first and last direct sun at the pin): it stops on it, and
 * the next press carries on. Within `within` minutes of sunrise and sunset
 * the step is the fine one. Pure, so the cases can be tested; the page passes
 * in the day it already has.
 */

import { MINUTES_PER_DAY, clockMinute } from './daylight';
import { sunTicks, type SunSpan } from './sun-here';

export const FINE_WITHIN_MINUTES = 20;

export interface TimeStepOptions {
  /** Key moments, as minute indices into the day. */
  stops: readonly number[];
  /** Moments the step turns fine around: sunrise and sunset. */
  fineAround: readonly number[];
  /** The step everywhere else, minutes. */
  coarse: number;
  /** The step near `fineAround`, minutes. */
  fine?: number;
  within?: number;
  max?: number;
}

export function stepTime(minute: number, direction: number, options: TimeStepOptions): number {
  const { stops, fineAround, coarse, fine = 1, within = FINE_WITHIN_MINUTES, max = MINUTES_PER_DAY } = options;
  const dir = direction < 0 ? -1 : 1;
  const far = minute + dir * coarse;
  // Fine when the coarse step would reach into a fine zone (the minute it
  // starts from doesn't count, so leaving a zone is a coarse step again).
  const nearSun = fineAround.some((e) =>
    dir > 0 ? minute < e + within && far >= e - within : minute > e - within && far <= e + within,
  );
  let next = minute + dir * (nearSun ? Math.min(fine, coarse) : coarse);
  for (const s of stops) {
    if (dir * (s - minute) > 0 && dir * (s - next) < 0) next = s;
  }
  return Math.min(max, Math.max(0, next));
}

interface DayTimes {
  dayStart: Date;
  sunrise: Date | null;
  sunset: Date | null;
  goldenHour: ReadonlyArray<{ start: Date; end: Date }>;
  blueHour: ReadonlyArray<{ start: Date; end: Date }>;
}

/**
 * The day's key moments for `stepTime`, on the minute the times list prints
 * (`clockMinute`), plus the pin's first and last direct sun.
 */
export function keyMoments(
  times: DayTimes,
  spans: readonly SunSpan[],
  totalMinutes = MINUTES_PER_DAY,
): { stops: number[]; fineAround: number[] } {
  const at = (when: Date | null | undefined) => clockMinute(times.dayStart, when);
  const fineAround = [at(times.sunrise), at(times.sunset)].filter((m): m is number => m != null);
  const edges = [...times.goldenHour, ...times.blueHour].flatMap((w) => [at(w.start), at(w.end)]);
  const ticks = sunTicks(spans, totalMinutes);
  const sun = [ticks.first, ticks.last];
  const stops = [...new Set([...fineAround, ...edges, ...sun].filter((m): m is number => m != null))].sort(
    (a, b) => a - b,
  );
  return { stops, fineAround };
}
