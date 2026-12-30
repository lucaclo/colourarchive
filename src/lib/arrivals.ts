import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ARRIVALS_PATH } from './paths';

// Issue #174: photos that came into the archive while Add & remove wasn't
// open. Two ways in: a share from the iPad's Shortcut (an upload the page
// didn't send itself) and the iCloud inbox. One upload request, or one inbox
// scan that added something, is one batch. Add & remove shows every batch not
// yet kept in its Arrived strip; Keep all marks the batches it showed as seen,
// so a batch that lands in between is never cleared unseen.

export type ArrivalVia = 'share' | 'inbox';
export type ArrivalBatch = {
  id: string;
  at: string;
  via: ArrivalVia;
  /** The photos it added, by id, in the order they came. */
  ids: string[];
  /** When Keep all cleared it from the strip. */
  seen?: string;
};
export type ArrivalsLog = { batches: ArrivalBatch[] };

/** Batches kept on file; the oldest kept ones go first when there are more. */
export const BATCH_CAP = 300;

// --- Pure parts ------------------------------------------------------------

/** One batch from what one request or scan added, or null when it added nothing. */
export function newBatch(via: ArrivalVia, ids: readonly string[], at: string): ArrivalBatch | null {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return null;
  const id = createHash('sha256').update(`${via}:${at}:${unique.join(',')}`).digest('hex').slice(0, 12);
  return { id, at, via, ids: unique };
}

/** The log with `batch` added. Past the cap, kept batches go before unseen ones. */
export function withBatch(log: ArrivalsLog, batch: ArrivalBatch, cap = BATCH_CAP): ArrivalsLog {
  const batches = [...log.batches.filter((b) => b.id !== batch.id), batch];
  let over = batches.length - cap;
  if (over <= 0) return { batches };
  const drop = new Set<string>();
  for (const b of batches) if (over > 0 && b.seen) { drop.add(b.id); over--; }
  for (const b of batches) if (over > 0 && !drop.has(b.id)) { drop.add(b.id); over--; }
  return { batches: batches.filter((b) => !drop.has(b.id)) };
}

/**
 * What the strip shows: every batch not yet kept, newest first, holding only
 * the photos still in the archive (`present`). A photo in two batches is shown
 * once, in the newer. Batches left with nothing are dropped.
 */
export function pendingBatches(log: ArrivalsLog, present: ReadonlySet<string>): ArrivalBatch[] {
  const shown = new Set<string>();
  const out: ArrivalBatch[] = [];
  for (const b of [...log.batches].filter((x) => !x.seen).sort((a, z) => z.at.localeCompare(a.at))) {
    const ids = b.ids.filter((id) => present.has(id) && !shown.has(id));
    ids.forEach((id) => shown.add(id));
    if (ids.length) out.push({ ...b, ids });
  }
  return out;
}

/** The log with the named batches marked seen at `at`; how many it marked. */
export function markSeen(log: ArrivalsLog, batchIds: readonly string[], at: string): { log: ArrivalsLog; marked: number } {
  const want = new Set(batchIds);
  let marked = 0;
  const batches = log.batches.map((b) => {
    if (!want.has(b.id) || b.seen) return b;
    marked++;
    return { ...b, seen: at };
  });
  return { log: { batches }, marked };
}

// --- On disk ---------------------------------------------------------------

export async function readArrivals(): Promise<ArrivalsLog> {
  try {
    const raw = JSON.parse(await fs.readFile(ARRIVALS_PATH, 'utf8')) as Partial<ArrivalsLog>;
    return { batches: Array.isArray(raw.batches) ? raw.batches : [] };
  } catch {
    return { batches: [] };
  }
}

async function writeArrivals(log: ArrivalsLog): Promise<void> {
  await fs.mkdir(path.dirname(ARRIVALS_PATH), { recursive: true });
  const tmp = `${ARRIVALS_PATH}.${process.pid}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(log, null, 2)}\n`);
  await fs.rename(tmp, ARRIVALS_PATH);
}

// Read-modify-write, one at a time: a share and an inbox scan can land together.
// On globalThis, so a hot-reloaded copy of this module waits on the same chain.
const g = globalThis as unknown as { __colourArrivals?: Promise<unknown> };
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = (g.__colourArrivals ?? Promise.resolve()).then(fn, fn);
  g.__colourArrivals = run.catch(() => {});
  return run;
}

/** The Mac app's bridge (desktop/server.mjs), told so it can say so when no window is in front. */
const APP = Symbol.for('colour-archive.app');
function tellApp(count: number): void {
  const bridge = (globalThis as Record<symbol, unknown>)[APP] as { arrived?: (n: number) => void } | undefined;
  try {
    bridge?.arrived?.(count);
  } catch { /* the app's note is a nicety; the strip has them either way */ }
}

/** Record one batch: what one share or one inbox scan added. Never throws. */
export async function recordArrival(via: ArrivalVia, ids: readonly string[]): Promise<ArrivalBatch | null> {
  const batch = newBatch(via, ids, new Date().toISOString());
  if (!batch) return null;
  try {
    await locked(async () => writeArrivals(withBatch(await readArrivals(), batch)));
  } catch (err) {
    console.warn('[arrivals] not recorded', err instanceof Error ? err.message : err);
    return null;
  }
  tellApp(batch.ids.length);
  return batch;
}

/** Keep all: mark the named batches seen. How many were marked. */
export function keepArrivals(batchIds: readonly string[]): Promise<number> {
  return locked(async () => {
    const { log, marked } = markSeen(await readArrivals(), batchIds, new Date().toISOString());
    if (marked) await writeArrivals(log);
    return marked;
  });
}
