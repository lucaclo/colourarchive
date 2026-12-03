/**
 * The cover's photograph (#202): a different one each day, every photo having its
 * turn before any comes back. Worked out from the photos alone, so the Mac, the
 * phone and the published site agree, with nothing to store and nothing to publish
 * each morning.
 *
 * It plays the days through from the archive's first: a photo never shown goes
 * before the one shown longest ago. A photo joins the day after it was added, so
 * adding one doesn't change today's.
 */
export interface DatedPhoto {
  /** Its content's hash, so this order is as good as shuffled. */
  id: string;
  /** When it was added to the archive. */
  added: Date;
}

/** Whole days, by the clock on the wall. */
const dayOf = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;

export function photoOfDay(photos: readonly DatedPhoto[], now: Date): string | null {
  const coming = [...photos].sort((a, b) => a.added.getTime() - b.added.getTime() || (a.id < b.id ? -1 : 1));
  if (!coming.length) return null;
  const today = dayOf(now);
  const days = coming.map((p) => dayOf(p.added));

  let pick: string | null = coming[0].id; // the archive's first day
  const waiting: string[] = [];
  const shown: string[] = [];
  let next = 0;
  let back = 0;
  for (let day = days[0] + 1; day <= today; day++) {
    const before = next;
    while (next < coming.length && days[next] < day) waiting.push(coming[next++].id);
    if (next > before) waiting.sort().reverse();
    pick = waiting.pop() ?? shown[back++];
    shown.push(pick);
  }
  return pick;
}
