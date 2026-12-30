/**
 * By shoot (round 21, L3 of replica/round-15/ideas.md): a second way through
 * the archive, beside colour. Each shoot or roll is a contact sheet.
 *
 * Digital photos group by when they were taken: a gap of 3 h or more between
 * two frames starts a new shoot. Film groups into its rolls (lib/rolls.ts), and
 * a roll is dated by its scans, since a scan's date is all it knows (S4).
 * Undated digital photos are left out. Sheets come newest first.
 *
 * The stored capture time is the camera's wall clock (lib/photo-time.ts), so a
 * day is read off the ISO string's own fields, as the search and the colour
 * calendar read a month. Pure: the Archive's page and the Mac's /api/shoots
 * both call it, so their sheet keys agree.
 */
import { inferRolls, scannedWhen, type Roll, type RollInput } from './rolls';

/** The address By shoot opens at, like an album's: /album/by-shoot. */
export const BY_SHOOT = 'by-shoot';

/** A gap of this long or longer between two frames starts a new shoot. */
export const SHOOT_GAP_MS = 3 * 60 * 60 * 1000;

export interface ShootInput extends RollInput {
  medium?: string;
}

/** What groupShoots reads of an archive photo. */
export const shootInput = (p: { id: string; filename: string; medium?: string; exif: { camera?: string; software?: string; capturedAt?: string } }): ShootInput =>
  ({ id: p.id, filename: p.filename, medium: p.medium, camera: p.exif.camera, software: p.exif.software, capturedAt: p.exif.capturedAt });

interface SheetBase {
  /** Stable while the photos are: the first frame's id, or the roll's key. */
  key: string;
  /** In order: capture order for a shoot, file order for a roll. */
  ids: string[];
  /** id → the number under it: "1", "2", … for a shoot; the roll's own for film ("8", "8b"). */
  frames: Record<string, string>;
}
export interface DigitalSheet extends SheetBase {
  kind: 'digital';
  /** The first and last frames' stored times. */
  first: string;
  last: string;
}
export interface FilmSheet extends SheetBase {
  kind: 'film';
  roll: Roll;
}
export type Sheet = DigitalSheet | FilmSheet;

const timeOf = (iso?: string | null): number => (iso ? Date.parse(iso) : NaN);

export function groupShoots(photos: readonly ShootInput[], gapMs = SHOOT_GAP_MS): Sheet[] {
  const dated = photos
    .filter((p) => p.medium !== 'film')
    .map((p) => ({ p, t: timeOf(p.capturedAt) }))
    .filter((x) => Number.isFinite(x.t))
    .sort((a, b) => a.t - b.t || a.p.id.localeCompare(b.p.id));

  const runs: (typeof dated)[] = [];
  for (const x of dated) {
    const run = runs.at(-1);
    if (run && x.t - run.at(-1)!.t < gapMs) run.push(x);
    else runs.push([x]);
  }

  const sheets: { at: number; sheet: Sheet }[] = runs.map((run) => ({
    at: run[0].t,
    sheet: {
      kind: 'digital',
      key: `shoot-${run[0].p.id}`,
      ids: run.map((x) => x.p.id),
      frames: Object.fromEntries(run.map((x, i) => [x.p.id, String(i + 1)])),
      first: run[0].p.capturedAt!,
      last: run.at(-1)!.p.capturedAt!,
    },
  }));

  const film = photos.filter((p) => p.medium === 'film');
  const filmTime = new Map(film.map((p) => [p.id, timeOf(p.capturedAt)]));
  for (const roll of inferRolls(film)) {
    // When its first frame was scanned; an undated roll goes last.
    const times = roll.ids.map((id) => filmTime.get(id)!).filter(Number.isFinite);
    sheets.push({
      at: times.length ? Math.min(...times) : -Infinity,
      sheet: { kind: 'film', key: roll.key, ids: roll.ids, frames: roll.frames, roll },
    });
  }

  return sheets
    .sort((a, b) => b.at - a.at || (a.sheet.key < b.sheet.key ? -1 : a.sheet.key > b.sheet.key ? 1 : 0))
    .map((s) => s.sheet);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "12 March 2026", "12–13 March 2026", "31 March – 1 April 2026", "31 December 2025 – 1 January 2026". */
export function shootDate(first: string, last: string): string {
  const [y1, m1, d1] = first.slice(0, 10).split('-').map(Number);
  const [y2, m2, d2] = last.slice(0, 10).split('-').map(Number);
  const month = (m: number) => MONTHS[m - 1];
  if (y1 === y2 && m1 === m2) return d1 === d2 ? `${d1} ${month(m1)} ${y1}` : `${d1}–${d2} ${month(m1)} ${y1}`;
  if (y1 === y2) return `${d1} ${month(m1)} – ${d2} ${month(m2)} ${y1}`;
  return `${d1} ${month(m1)} ${y1} – ${d2} ${month(m2)} ${y2}`;
}

/** A sheet's head, without the place (that is the Mac's alone): its name, and for film when it was scanned. */
export function sheetHead(sheet: Sheet): { name: string; scanned: string } {
  if (sheet.kind === 'digital') return { name: shootDate(sheet.first, sheet.last), scanned: '' };
  return { name: `Roll ${sheet.roll.number}`, scanned: scannedWhen(sheet.roll) };
}
