/**
 * The kept list's next good light (issue #173): which of a spot's coming
 * sunrises and sunsets reads lit first, how to say it, and the order the list
 * shows the spots in. Pure, so the Mac's cache (lib/next-light.ts) and the
 * page share it.
 */

import { isoDateIn, shiftIsoDate } from './daylight';
import { spotKey, type PushSpot } from './push-plan';
import type { SkyEvent } from './sky-week';

export type LightVerdict = 'lit' | 'bare' | 'blocked' | 'unknown';

/** One sunrise or sunset as the Mac read it. */
export interface LightEvent {
  /** The local date of the sunrise or sunset, in the spot's zone. */
  iso: string;
  event: SkyEvent;
  /** The sunrise or sunset, epoch ms. */
  when: number;
  verdict: LightVerdict;
}

/** A spot's next good light: the soonest lit sunrise or sunset to come. */
export interface NextLight {
  iso: string;
  event: SkyEvent;
  when: number;
}

/** The soonest event after `now` that reads lit, or null. */
export function nextLit(events: readonly LightEvent[], now: number): NextLight | null {
  let best: LightEvent | null = null;
  for (const e of events) {
    if (e.verdict !== 'lit' || !(e.when > now)) continue;
    if (!best || e.when < best.when) best = e;
  }
  return best ? { iso: best.iso, event: best.event, when: best.when } : null;
}

/** "Today sunset · lit", "Tomorrow sunrise · lit", "Thu sunset · lit": the day in the spot's own zone. */
export function lightWords(light: NextLight, timeZone: string, now: number): string {
  const today = isoDateIn(new Date(now), timeZone);
  const day = light.iso === today
    ? 'Today'
    : light.iso === shiftIsoDate(today, 1)
      ? 'Tomorrow'
      : new Date(`${light.iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
  return `${day} ${light.event} · lit`;
}

/**
 * The order to show the spots in, as indices into the kept list: those with a
 * light first, soonest at the top, then the rest in kept order. Stable.
 */
export function keptOrder(lights: ReadonlyArray<NextLight | null | undefined>): number[] {
  return lights
    .map((light, index) => ({ index, when: light ? light.when : Infinity }))
    .sort((a, b) => a.when - b.when || a.index - b.index)
    .map((r) => r.index);
}

/** What the page sends the Mac for its kept spots. */
export function lightSpots(
  spots: ReadonlyArray<{ name: string; lat: number; lon: number; timeZone?: string }>,
  fallbackZone: string,
): PushSpot[] {
  return spots.map((s) => ({ key: spotKey(s.lat, s.lon), name: s.name, lat: s.lat, lon: s.lon, timeZone: s.timeZone || fallbackZone }));
}
