/**
 * Blurb's printer profile (#170): the output intent of the PDF/X-3 files and
 * the paper the proof is made on. Blurb publishes one CMYK profile for its
 * books, "based on the GRACoL2006 reference used in commercial printing"
 * (https://www.blurb.com/color-management). It is downloaded once into the
 * data folder and never committed: the repo is public and the profile is
 * X-Rite's.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { BOOK_PRINT_DIR } from './paths';

export const BLURB_PROFILE_URL = 'https://www.blurb.com/downloads/Blurb_ICC_Profile.icc';
export const BLURB_PROFILE_PATH = path.join(BOOK_PRINT_DIR, 'Blurb_ICC_Profile.icc');

/** Whether `bytes` are an ICC output profile for CMYK, as Blurb's is. */
export function isCmykPrinterProfile(bytes: Uint8Array): boolean {
  if (bytes.length < 132) return false;
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  const size = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  return tag(36) === 'acsp' && tag(12) === 'prtr' && tag(16) === 'CMYK' && size === bytes.length;
}

let pending: Promise<Buffer | null> | null = null;

/**
 * The profile's bytes: from the data folder, else downloaded once and kept
 * there. Null when it can't be had (offline, or Blurb moved it); the caller
 * says so.
 */
export function blurbProfile(opts: { file?: string; url?: string; fetchImpl?: typeof fetch } = {}): Promise<Buffer | null> {
  const file = opts.file ?? BLURB_PROFILE_PATH;
  const job = async (): Promise<Buffer | null> => {
    const kept = await fs.readFile(file).catch(() => null);
    if (kept && isCmykPrinterProfile(kept)) return kept;
    try {
      const res = await (opts.fetchImpl ?? fetch)(opts.url ?? BLURB_PROFILE_URL, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      if (!isCmykPrinterProfile(bytes)) throw new Error('not a CMYK printer profile');
      await fs.mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, bytes);
      await fs.rename(tmp, file);
      return bytes;
    } catch (err) {
      console.warn(`[book] Blurb's profile: ${err instanceof Error ? err.message : err}`);
      return null;
    }
  };
  // One download at a time for the real file; tests pass their own.
  if (opts.file || opts.url || opts.fetchImpl) return job();
  pending ??= job().finally(() => { pending = null; });
  return pending;
}
