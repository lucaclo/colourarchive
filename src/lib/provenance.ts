// Where a reference came from (round 18, I5): the site it was saved from, when
// it was saved, and when it was shot if the file still says. One quiet line
// under the credit: "flickr.com · Saved Jul 2026 · Shot 2019".

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface ProvenanceRef {
  source?: string | null;
  addedAt?: string | null;
  exif?: { capturedAt?: string | null } | null;
  medium?: string | null;
}

/** The site's own name from a link: "www.flickr.com/photos/…" → "flickr.com". */
export function siteOf(source: string | null | undefined): string {
  if (!source || !/^https?:\/\//i.test(source)) return '';
  try {
    return new URL(source).hostname.replace(/^(www|m)\./i, '');
  } catch {
    return '';
  }
}

export function provenance(ref: ProvenanceRef): string {
  const bits: string[] = [];
  const site = siteOf(ref.source);
  if (site) bits.push(site);
  const saved = ref.addedAt ? new Date(ref.addedAt) : null;
  if (saved && !Number.isNaN(saved.getTime())) bits.push(`Saved ${MONTHS[saved.getUTCMonth()]} ${saved.getUTCFullYear()}`);
  const shot = ref.exif?.capturedAt ? new Date(ref.exif.capturedAt) : null;
  // A year only: a reference's camera clock is someone else's and often wrong by hours.
  // A film scan's date is the scanner's, not the shot's (as in search, #190).
  if (ref.medium !== 'film' && shot && !Number.isNaN(shot.getTime()) && shot.getUTCFullYear() > 1900) bits.push(`Shot ${shot.getUTCFullYear()}`);
  return bits.join(' · ');
}
