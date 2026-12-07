/**
 * Proof the book on Blurb's paper (#170): each page rendered as the PDF
 * renders it, at screen size, through proof.ts. Kept in the print folder by
 * what the page shows and the profile, so a second Proof of an unchanged page
 * is read back, not made again.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { BLURB_PROFILE_PATH, blurbProfile } from './blurb-profile';
import { placements, sideOf, type Page, type Trim, type TrimId } from './book-pages';
import { planBook, renderPage, type BookPlan } from './book-print';
import { PROOF, PROOF_VERSION, buildProofLut, proofPixels, type ProofLut, type ProofMark, type Rect } from './proof';
import { BOOK_PRINT_DIR } from './paths';

export const PROOF_DIR = path.join(BOOK_PRINT_DIR, 'proof');
/** Proof images are this wide (a page in the spread view, at 2×). */
const PROOF_WIDTH = 1000;

export interface ProofPage {
  /** Page number, from 1, as the PDF and the spread view count. */
  n: number;
  /** The proof image's file name in PROOF_DIR. */
  file: string;
  marks: ProofMark[];
}

export class NoProfileError extends Error {
  constructor() { super('Blurb’s profile didn’t download.'); }
}

let lutFor: { hash: string; lut: Promise<ProofLut> } | null = null;

/** The proof table for this profile, built once per profile. */
function proofLut(profile: Buffer, hash: string): Promise<ProofLut> {
  if (lutFor?.hash !== hash) lutFor = { hash, lut: buildProofLut(BLURB_PROFILE_PATH, profile) };
  return lutFor.lut;
}

/** The photographs' rectangles on a page `width` pixels wide, trimmed; null
 *  for a page with none (an opener is judged whole). */
export function photoRects(page: Page, trim: Trim, n: number, width: number): Rect[] | null {
  if (page.kind !== 'photo') return null;
  const s = width / trim.widthMM;
  return placements(page, trim, sideOf(n)).map(({ clip }) => {
    const x = Math.max(0, clip.x), y = Math.max(0, clip.y);
    return { x: x * s, y: y * s, w: (Math.min(trim.widthMM, clip.x + clip.w) - x) * s, h: (Math.min(trim.heightMM, clip.y + clip.h) - y) * s };
  });
}

/** What a page shows, as a key: the same page in the same book proofs the same. */
export function pageKey(page: Page, n: number, plan: Pick<BookPlan, 'trimId' | 'inkFor' | 'fileFor' | 'colophon' | 'notes'>, profileHash: string): string {
  const ids = page.kind === 'photo' ? page.photos.map((p) => p.id) : [];
  const shown = {
    v: PROOF_VERSION, proof: PROOF, profileHash, trim: plan.trimId, side: sideOf(n), page,
    files: ids.map((id) => plan.fileFor.get(id) ?? ''),
    notes: ids.map((id) => plan.notes?.[id] ?? ''),
    ink: page.kind === 'opener' ? plan.inkFor.get(page.chapterKey) ?? '' : '',
    colophon: page.kind === 'colophon' ? plan.colophon : [],
  };
  return createHash('sha1').update(JSON.stringify(shown)).digest('hex');
}

/** Proof every page of the saved book in `trimId`. Throws NoProfileError without Blurb's profile. */
export async function proofBook(trimId: TrimId | undefined, onProgress?: (p: { done: number; total: number; cached: boolean }) => void): Promise<ProofPage[]> {
  const profile = await blurbProfile();
  if (!profile) throw new NoProfileError();
  const profileHash = createHash('sha1').update(profile).digest('hex');
  const plan = await planBook(trimId);
  await fs.mkdir(PROOF_DIR, { recursive: true });
  const out: ProofPage[] = [];
  for (let i = 0; i < plan.pages.length; i++) {
    const n = i + 1;
    const key = pageKey(plan.pages[i], n, plan, profileHash);
    const file = `${key}.jpg`, meta = path.join(PROOF_DIR, `${key}.json`);
    let marks: ProofMark[] | null = null;
    try {
      await fs.access(path.join(PROOF_DIR, file));
      marks = JSON.parse(await fs.readFile(meta, 'utf8')).marks;
    } catch { /* not proofed yet */ }
    const cached = marks !== null;
    if (!marks) {
      const lut = await proofLut(profile, profileHash);
      // The trimmed page, as the spread view draws it: no bleed.
      const trim: Trim = { ...plan.trim, bleedMM: 0 };
      const { jpeg } = await renderPage(plan.pages[i], trim, plan, sideOf(n));
      const { data, info } = await sharp(jpeg).resize({ width: PROOF_WIDTH }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const rects = photoRects(plan.pages[i], trim, n, info.width);
      const r = proofPixels(data, info.channels, lut, rects ? { width: info.width, rects } : undefined);
      if (r.marks.length) console.log(`[book/proof] p. ${n}: ${r.marks.map((m) => m.reason).join(', ')}`, JSON.stringify(r.stats));
      await sharp(r.rgb, { raw: { width: info.width, height: info.height, channels: 3 } }).jpeg({ quality: 86 }).toFile(path.join(PROOF_DIR, file));
      await fs.writeFile(meta, JSON.stringify({ marks: r.marks, stats: r.stats }));
      marks = r.marks;
    }
    out.push({ n, file, marks });
    onProgress?.({ done: n, total: plan.pages.length, cached });
  }
  return out;
}
