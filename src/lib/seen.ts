// When each photo was last opened in the photo viewer (round 18, A3), for
// Not seen lately. One small file on the Mac, git-ignored, never published.
import fs from 'node:fs/promises';
import path from 'node:path';
import { SEEN_PATH } from './paths';

export async function readSeen(): Promise<Record<string, string>> {
  try {
    const data = JSON.parse(await fs.readFile(SEEN_PATH, 'utf8'));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

let queue: Promise<unknown> = Promise.resolve();

/** Notes a photo as opened now. Writes one at a time, so two opens never lose one. */
export function markSeen(id: string, at = new Date()): Promise<void> {
  const run = queue.then(async () => {
    const seen = await readSeen();
    seen[id] = at.toISOString();
    await fs.mkdir(path.dirname(SEEN_PATH), { recursive: true });
    const tmp = `${SEEN_PATH}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(seen));
    await fs.rename(tmp, SEEN_PATH);
  });
  queue = run.catch(() => {});
  return run;
}
