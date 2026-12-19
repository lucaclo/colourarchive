/**
 * Check the manifest against the files on disk, in both directions.
 *
 *   npm run check:photos            report, exit 1 if anything is out of step
 *   npm run check:photos -- --fix   put it back in step
 *   npm run check:photos -- --orphans   list originals in the photos folder no
 *                                       store entry owns; deletes nothing
 *
 * The fault this exists for: `DSC06090` was listed in `photos.json` with three
 * derivatives and had none of them on disk, so the archive page laid out a slot,
 * asked for `/img/d62b2154e7fee842-2000.avif`, and the reader got a hole. Nothing
 * anywhere compared the two records, so it sat there until a phone's network log
 * happened to be open.
 *
 * `--fix` takes each fault to its own remedy, and only ever the conservative one:
 *
 *   • a missing AVIF          → regenerate it from the untouched original
 *   • a missing legacy WebP   → drop the declaration; WebP has not been generated
 *                               since AVIF became universal, so the file is never
 *                               coming back and only the promise is wrong
 *   • a width never declared  → regenerate the whole set for that photograph
 *   • a missing loop (.mp4)   → render a moving photo's loops again from its
 *                               kept clip in Photos/.motion/<id>
 *   • loops under 50 fps      → make them again at 60 where macOS can
 *                               (src/lib/motion/smooth.ts); not a fault
 *   • opener figures (#220)   → the feature is gone: each `<id>-figure.avif`, the
 *                               `figure` field naming it and opener-figures.json
 *                               are deleted; not a fault
 *   • an orphan file          → left alone unless --prune, because deleting is the
 *                               one action here that cannot be undone by a rebuild
 *
 * A photograph whose original is gone is reported and skipped, never silently
 * dropped from the manifest: an entry with no original and no derivatives is a
 * question for a person, not for a script.
 *
 * The exit code answers one question — is the manifest asserting something that
 * is not there? An orphan is reported at the same volume but does not fail the
 * run: nothing links to it, so it cannot reach a reader, and for a photograph
 * whose original has already been trashed the orphan may be the last copy of it
 * that exists. Deleting that is a decision, so it waits for --prune.
 *
 * **Two records own `public/img`, not one.** The archive keeps `photos.json` and
 * the inspiration board keeps `inspiration.json`, and both run the same pipeline
 * into the same directory. An audit that reads only the archive calls every
 * reference on the board an orphan — and the first run of `--prune` here did
 * exactly that, deleting all thirteen files behind the board and leaving it
 * showing the same holes this command was written to remove. They came back from
 * the originals in `inspiration/`, which is the only reason that is a story
 * rather than a loss. Anything that renders from `/img/` must be in `owners()`.
 */
// The real archive (the Mac app's folder) unless COLOUR_ARCHIVE_DATA says otherwise.
import './use-real-archive.ts';
import fs from 'node:fs/promises';
import path from 'node:path';
import { IMG_DIR, INSPIRATION_DIR, OPENER_FIGURES_PATH, PHOTOS_DIR, imgUrl } from '../src/lib/paths.ts';
import { auditPhotos, auditClean, describeAudit, expectedTags, fileOf, GENERATED } from '../src/lib/derivatives.ts';
import type { Audit } from '../src/lib/derivatives.ts';
import { dropFigures, readStore, replaceDerivatives } from '../src/lib/manifest.ts';
import { readInspStore, replaceInspDerivatives } from '../src/lib/inspiration.ts';
import { renderDerivatives } from '../src/lib/ingest.ts';
import { reattachMotion } from '../src/lib/motion/store.ts';
import { needsSmoothing, smoothPhoto, LOOP_FPS } from '../src/lib/motion/smooth.ts';
import type { Derivative, Photo } from '../src/lib/types.ts';

const args = new Set(process.argv.slice(2));
const FIX = args.has('--fix');
const PRUNE = args.has('--prune');
const ORPHANS = args.has('--orphans');

const listImages = async (): Promise<string[]> => {
  try {
    return await fs.readdir(IMG_DIR);
  } catch {
    return [];
  }
};

/**
 * One record that owns derivatives: which photographs, where their originals
 * live, and how to write a repaired derivative list back to it.
 */
interface Owner {
  label: string;
  photos: Photo[];
  originals: string;
  write: (id: string, derivatives: Derivative[]) => Promise<unknown>;
}

async function owners(): Promise<Owner[]> {
  const [archive, board] = await Promise.all([readStore(), readInspStore()]);
  return [
    { label: 'archive', photos: archive, originals: PHOTOS_DIR, write: replaceDerivatives },
    { label: 'inspiration', photos: board, originals: INSPIRATION_DIR, write: replaceInspDerivatives },
  ];
}

async function audit(): Promise<{ owners: Owner[]; audit: Audit }> {
  const [records, files] = await Promise.all([owners(), listImages()]);
  return { owners: records, audit: auditPhotos(records.flatMap((o) => o.photos), files) };
}

/** Regenerate every derivative for one photograph from its original. */
async function regenerate(photo: Photo, owner: Owner): Promise<'done' | 'no-original'> {
  let buf: Buffer;
  try {
    buf = await fs.readFile(path.join(owner.originals, photo.filename));
  } catch {
    return 'no-original';
  }
  const derivatives = await renderDerivatives(buf, photo.id, photo.width);
  await owner.write(photo.id, derivatives);
  return 'done';
}

/**
 * Drop declarations for files that are gone and are not generated any more.
 *
 * Only WebP qualifies today. The declaration is the whole fault: nothing has
 * written a `.webp` since AVIF became universal, the page reads `avif` alone, and
 * every one of these entries has its AVIF sitting right beside the promise.
 */
async function dropStale(photo: Photo, owner: Owner, present: Set<string>): Promise<boolean> {
  const cleaned = photo.derivatives.map((d) => {
    if (!d.webp || present.has(fileOf(d.webp))) return d;
    const { webp, ...rest } = d;
    return rest;
  });
  if (cleaned.every((d, i) => d === photo.derivatives[i])) return false;
  await owner.write(photo.id, cleaned);
  return true;
}

/** A chapter opener figure's file (#220, removed): only that feature wrote these names. */
const FIGURE_FILE = /^[0-9a-f]{16}-figure\.avif$/;

/**
 * What the removed opener figures (#220) left: photos with a `figure` field, their
 * `<id>-figure.avif` files, and opener-figures.json. Nothing shows them now.
 */
async function leftFigures(photos: Photo[]): Promise<{ photos: number; files: string[]; picks: boolean }> {
  const files = (await listImages()).filter((f) => FIGURE_FILE.test(f));
  const picks = await fs.access(OPENER_FIGURES_PATH).then(() => true, () => false);
  return { photos: photos.filter((p) => p.figure).length, files, picks };
}

/** Take them away: the fields first (under the store's check), then the files. */
async function removeFigures(): Promise<void> {
  const named = await dropFigures();
  // Only names the feature wrote: a field naming any other file deletes nothing.
  const files = new Set([...named, ...(await listImages())].filter((f) => FIGURE_FILE.test(f)));
  for (const file of files) await fs.rm(path.join(IMG_DIR, file), { force: true });
  await fs.rm(OPENER_FIGURES_PATH, { force: true });
  console.log(`  ✓ opener figures removed — ${named.length} photo${named.length === 1 ? '' : 's'}, ${files.size} file${files.size === 1 ? '' : 's'}, ${path.basename(OPENER_FIGURES_PATH)}`);
}

/** The records asserting a file that is not there — the part that fails a run. */
const broken = (report: Audit): number => report.missing.length + report.undeclared.length;

/**
 * Originals in the photos folder that no store entry owns — an import that
 * failed after saving its file left these behind (R13-07). Listed, never
 * deleted: one may be the last copy of a photograph. Dotfiles, `.trash` and
 * `.motion` (moving photos' clips, lib/motion/store.ts) are skipped.
 */
async function listOrphanOriginals(): Promise<void> {
  const owned = new Set((await readStore()).map((p) => p.filename));
  let entries: { name: string; isFile: () => boolean }[] = [];
  try {
    entries = await fs.readdir(PHOTOS_DIR, { withFileTypes: true });
  } catch {
    // No photos folder yet: nothing to list.
  }
  const orphans = entries
    .filter((e) => e.isFile() && !e.name.startsWith('.') && !owned.has(e.name))
    .map((e) => e.name)
    .sort();
  for (const name of orphans) console.log(name);
  console.log(`${orphans.length} file${orphans.length === 1 ? '' : 's'} in ${PHOTOS_DIR} no entry owns`);
}

async function main() {
  if (ORPHANS) return listOrphanOriginals();

  const first = await audit();
  const records = first.owners;
  let report = first.audit;
  console.log(describeAudit(report).join('\n'));
  // Loops made before they were smooth: nothing missing, so the exit code doesn't change.
  const slow = records.flatMap((o) => o.photos).filter((p) => needsSmoothing(p.motion));
  if (slow.length) console.log(`${slow.length} moving photo${slow.length === 1 ? '' : 's'} under 50 fps${FIX ? '' : ' (--fix)'}`);
  // Opener figures left from #220: not a fault either.
  const left = await leftFigures(records.find((o) => o.label === 'archive')?.photos ?? []);
  const figures = left.photos > 0 || left.files.length > 0 || left.picks;
  if (figures) {
    console.log(`Opener figures left from #220: ${left.photos} photo${left.photos === 1 ? '' : 's'}, ${left.files.length} file${left.files.length === 1 ? '' : 's'}${left.picks ? `, ${path.basename(OPENER_FIGURES_PATH)}` : ''}${FIX ? '' : ' (--fix)'}`);
  }

  if (auditClean(report) && !PRUNE && !(FIX && (slow.length || figures))) return;

  if (!FIX && !PRUNE) {
    if (broken(report)) console.log('\nRun with --fix to put the files back in step with the manifest.');
    if (report.orphans.length) console.log('Run with --prune to delete the files no entry owns.');
    process.exit(broken(report) ? 1 : 0);
  }

  if (FIX) {
    const present = new Set((await listImages()).filter((f) => !f.startsWith('.')));
    // Which record a photograph belongs to decides where its original is read
    // from and which store the repair is written back to.
    const byId = new Map<string, { photo: Photo; owner: Owner }>();
    for (const owner of records) for (const photo of owner.photos) byId.set(photo.id, { photo, owner });

    // Every photograph with a declared-but-absent AVIF, or a width the source is
    // large enough for that nothing declares. Both are answered by one render.
    const rerender = new Set<string>();
    for (const m of report.missing) if (m.format === GENERATED) rerender.add(m.id);
    for (const u of report.undeclared) rerender.add(u.id);

    // Declarations for a format nothing generates any more — a rewrite, not a render.
    const staleOnly = new Set<string>();
    for (const m of report.missing) if (m.format !== GENERATED && m.format !== 'mp4' && !rerender.has(m.id)) staleOnly.add(m.id);

    // A moving photo's missing loop: rendered again from its kept clip, mask
    // and recipe in Photos/.motion/<id> (src/lib/motion/store.ts).
    for (const id of new Set(report.missing.filter((m) => m.format === 'mp4').map((m) => m.id))) {
      const name = byId.get(id)?.photo.filename ?? id;
      const motion = await reattachMotion(id).catch((err) => {
        console.warn(err);
        return null;
      });
      if (motion) console.log(`  ✓ ${name} — rendered loops ${motion.loops.map((l) => l.width).join(', ')}`);
      else console.log(`  ✗ ${name} — no clip in ${path.basename(PHOTOS_DIR)}/.motion to render its loops from, left as it is`);
    }

    // Loops under 50 fps (the ones just rendered again are already smooth, or can't be).
    for (const photo of slow) {
      const outcome = await smoothPhoto(photo.id).catch((err) => {
        console.warn(err);
        return 'kept' as const;
      });
      if (outcome === 'smooth') console.log(`  ✓ ${photo.filename} — loops at ${LOOP_FPS} fps`);
      else if (outcome === 'kept') console.log(`  · ${photo.filename} — loops kept at their own rate`);
    }

    console.log('');
    for (const id of rerender) {
      const found = byId.get(id);
      if (!found) continue;
      const { photo, owner } = found;
      const tags = expectedTags(photo.width).join(', ');
      const outcome = await regenerate(photo, owner);
      if (outcome === 'no-original') {
        console.log(`  ✗ ${photo.filename} — no original in ${path.basename(owner.originals)}/, left as it is`);
      } else {
        console.log(`  ✓ ${photo.filename} — rendered ${tags} (${owner.label})`);
      }
    }
    for (const id of staleOnly) {
      const found = byId.get(id);
      if (!found) continue;
      if (await dropStale(found.photo, found.owner, present)) {
        console.log(`  ✓ ${found.photo.filename} — dropped a declaration for a format no longer generated`);
      }
    }
    if (figures) await removeFigures();
  }

  if (PRUNE) {
    // Re-audit first: a --fix run just claimed files that were orphans a moment ago.
    report = (await audit()).audit;
    console.log('');
    for (const file of report.orphans) {
      await fs.rm(path.join(IMG_DIR, file), { force: true });
      console.log(`  ✓ deleted ${imgUrl(file)} — no entry owned it`);
    }
  }

  const after = (await audit()).audit;
  console.log(`\n${describeAudit(after).join('\n')}`);
  if (broken(after)) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
