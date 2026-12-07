// A write sent again with the same key is the same write (round 18, Q1). The
// page makes one key per thing it sends and keeps it across a retry, so when a
// reply is lost and the person presses Send again, the Mac answers with what it
// already saved instead of saving a second copy. Kept in memory: a key only
// has to outlive the minutes in which someone might retry.

const KEEP_MS = 15 * 60_000;
const MAX = 500;
const KEY = /^[A-Za-z0-9-]{8,64}$/;

export function onceKeys<T>() {
  const seen = new Map<string, { at: number; value: T }>();
  return {
    /** What was saved under `key`, if it was, recently. */
    get(key: string | null | undefined, now = Date.now()): T | undefined {
      if (!key || !KEY.test(key)) return undefined;
      const hit = seen.get(key);
      if (!hit || now - hit.at > KEEP_MS) return undefined;
      return hit.value;
    },
    set(key: string | null | undefined, value: T, now = Date.now()) {
      if (!key || !KEY.test(key)) return;
      seen.set(key, { at: now, value });
      if (seen.size > MAX) seen.delete(seen.keys().next().value as string);
    },
  };
}
