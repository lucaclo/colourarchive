/**
 * Compare grades (#231, 0.4): blind A/B rounds of Recolour grades, judged on
 * /compare (⌘K "Compare grades").
 *
 *   npm run compare -- make <spec.json>
 *       spec: { name, versions: { <name>: <grade params> }, photos: [ids],
 *               boards: [ids], pairs?: [[versionA, versionB]] }
 *       Renders each version once per photo and board (2048 px long edge,
 *       JPEG q 90, the grade at strength 1) into the round's folder, and
 *       pairs them up: every pair of versions unless `pairs` says which.
 *   npm run compare -- scores [round]
 *       Bradley–Terry strengths with 95% bootstrap intervals, and how many
 *       picks went Left, Right and Same. The newest round unless named.
 *
 * Rounds live in the data folder (`.archive/compare/<round>/`), never in git.
 * Photos are the archive's, boards the inspiration board's. Point it at a
 * throwaway archive with COLOUR_ARCHIVE_DATA.
 */
// The real archive (the Mac app's folder) unless COLOUR_ARCHIVE_DATA says otherwise.
import './use-real-archive.ts';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { scores } from '../src/lib/compare/scores.ts';
import {
  asChoices, CHOICES_FILE, isRoundName, listRounds, pickCounts, readPicks, readRound, ROUND_FILE, roundDir, versionPairs,
  type Pair, type Round,
} from '../src/lib/compare/rounds.ts';
import { COMPARE_DIR, INSPIRATION_MANIFEST } from '../src/lib/paths.ts';
import { DEFAULT_PARAMS, makeGrade, srgbEncode, type GradeParams, type PaletteSwatch } from '../src/lib/recolour/grade.ts';
import { samplePhoto } from '../src/lib/recolour/preset.ts';
import { findSource } from '../src/lib/recolour/source.ts';
import { bakeTable, lookup } from '../src/lib/recolour/table.ts';

const LONG_EDGE = 2048;
const QUALITY = 90;
const tilde = (p: string) => p.replace(os.homedir(), '~');

function usage(): never {
  console.error('Usage: npm run compare -- make <spec.json>\n       npm run compare -- scores [round]');
  process.exit(1);
}
function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

interface Spec {
  name: string;
  versions: Record<string, Partial<GradeParams>>;
  photos: string[];
  boards: string[];
  pairs: [string, string][];
}

/** The spec, checked: a new round's name, known grade params, ids, and pairs of its own versions. */
function readSpec(raw: unknown): Spec {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (!isRoundName(s.name)) fail('name: letters, digits, "-", "_" or ".", up to 80, not starting with "." (it names a folder)');
  const versions = (s.versions && typeof s.versions === 'object' ? s.versions : null) as Record<string, unknown> | null;
  const names = versions ? Object.keys(versions) : [];
  if (names.length < 2) fail('versions: at least two, each { <grade param>: number }');
  for (const v of names) {
    if (!v.trim() || v.length > 60) fail(`versions: "${v}" — a name of 1 to 60 characters`);
    const params = versions![v];
    if (!params || typeof params !== 'object' || Array.isArray(params)) fail(`versions.${v}: an object of grade params`);
    for (const [k, x] of Object.entries(params)) {
      if (!(k in DEFAULT_PARAMS)) fail(`versions.${v}.${k}: not a grade param (see DEFAULT_PARAMS in src/lib/recolour/grade.ts)`);
      if (typeof x !== 'number' || !Number.isFinite(x)) fail(`versions.${v}.${k}: a number`);
    }
  }
  const ids = (key: 'photos' | 'boards') => {
    const list = s[key];
    if (!Array.isArray(list) || !list.length || !list.every((x) => typeof x === 'string' && x)) fail(`${key}: a list of ids`);
    return [...new Set(list as string[])];
  };
  let pairs: [string, string][];
  if (s.pairs === undefined) pairs = versionPairs(names);
  else {
    if (!Array.isArray(s.pairs) || !s.pairs.length) fail('pairs: a list of [versionA, versionB]');
    pairs = (s.pairs as unknown[]).map((p) => {
      if (!Array.isArray(p) || p.length !== 2 || !names.includes(p[0]) || !names.includes(p[1]) || p[0] === p[1]) {
        fail(`pairs: ${JSON.stringify(p)} — two different versions named in versions`);
      }
      return [p[0], p[1]] as [string, string];
    });
    // The same two versions twice (either way round) would give two pairs one id,
    // and the page would then refuse the whole round.
    const seen = new Set<string>();
    for (const [a, b] of pairs) {
      const key = [a, b].sort().join('\n');
      if (seen.has(key)) fail(`pairs: ${a} and ${b} twice`);
      seen.add(key);
    }
  }
  return { name: s.name as string, versions: versions as Spec['versions'], photos: ids('photos'), boards: ids('boards'), pairs };
}

const hash = (...parts: string[]) => crypto.createHash('sha1').update(parts.join('\n')).digest('hex');

/** The inspiration board's palettes, by id. */
async function boardPalettes(): Promise<Map<string, PaletteSwatch[]>> {
  const out = new Map<string, PaletteSwatch[]>();
  let m: { chapters?: { photos?: { id: string; palette?: PaletteSwatch[] }[] }[] };
  try {
    m = JSON.parse(await fs.readFile(INSPIRATION_MANIFEST, 'utf8'));
  } catch {
    return out;
  }
  for (const c of m.chapters ?? []) for (const p of c.photos ?? []) if (p.palette?.length) out.set(p.id, p.palette);
  return out;
}

async function make(specFile: string | undefined) {
  if (!specFile) usage();
  let raw: unknown;
  try {
    raw = JSON.parse(await fs.readFile(specFile, 'utf8'));
  } catch (err) {
    fail(`Can’t read ${specFile}: ${(err as Error).message}`);
  }
  const spec = readSpec(raw);
  const dir = roundDir(spec.name);
  if (await fs.stat(dir).then(() => true, () => false)) fail(`A round called ${spec.name} is already there: ${tilde(dir)}`);

  const palettes = await boardPalettes();
  const missingBoards = spec.boards.filter((b) => !palettes.has(b));
  if (missingBoards.length) fail(`No such board with colours: ${missingBoards.join(', ')}`);
  const sources = await Promise.all(spec.photos.map((id) => findSource({ id })));
  const missingPhotos = spec.photos.filter((_, i) => !sources[i]);
  if (missingPhotos.length) fail(`No such photo in the archive: ${missingPhotos.join(', ')}`);

  // Only the versions some pair uses are rendered.
  const used = [...new Set(spec.pairs.flat())];
  const made = new Date().toISOString();
  await fs.mkdir(dir, { recursive: true });
  const pairs: Pair[] = [];
  let pictures = 0;
  try {
    for (let pi = 0; pi < spec.photos.length; pi++) {
      const photo = spec.photos[pi];
      const file = sources[pi]!.file;
      // The grade is made for the photo from a small sample of it, as the sheet makes it.
      const sample = await samplePhoto(file, 4096);
      const encoded = Float32Array.from(sample.linear, (v) => srgbEncode(v));
      const { data, info } = await sharp(file)
        .rotate()
        .resize(LONG_EDGE, LONG_EDGE, { fit: 'inside', withoutEnlargement: true })
        .toColourspace('srgb')
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const out = Buffer.alloc(data.length);
      const px = new Float64Array(3);
      for (const board of spec.boards) {
        const files: Record<string, string> = {};
        for (const version of used) {
          const table = bakeTable(makeGrade(palettes.get(board)!, spec.versions[version], encoded), 1);
          for (let i = 0; i < data.length; i += 3) {
            lookup(table, data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, px);
            out[i] = Math.round(Math.min(1, Math.max(0, px[0])) * 255);
            out[i + 1] = Math.round(Math.min(1, Math.max(0, px[1])) * 255);
            out[i + 2] = Math.round(Math.min(1, Math.max(0, px[2])) * 255);
          }
          // Named by a hash, so a picture's address doesn't say which version it is.
          files[version] = `${hash(made, photo, board, version).slice(0, 16)}.jpg`;
          await sharp(out, { raw: { width: info.width, height: info.height, channels: 3 } })
            .jpeg({ quality: QUALITY })
            .toFile(path.join(dir, files[version]));
          pictures++;
        }
        for (const [a, b] of spec.pairs) {
          pairs.push({ id: hash(photo, board, a, b).slice(0, 12), photo, board, a, b, files: { [a]: files[a], [b]: files[b] } });
        }
        process.stdout.write(`\r${pictures} of ${spec.photos.length * spec.boards.length * used.length} pictures`);
      }
    }
    const round: Round = { name: spec.name, made, versions: Object.fromEntries(used.map((v) => [v, spec.versions[v]])), pairs };
    await fs.writeFile(path.join(dir, ROUND_FILE), `${JSON.stringify(round, null, 2)}\n`);
  } catch (err) {
    await fs.rm(dir, { recursive: true, force: true });
    throw err;
  }
  process.stdout.write('\n');
  console.log(`Round ${spec.name}: ${pairs.length} pairs, ${pictures} pictures`);
  console.log(`Wrote ${tilde(dir)}`);
}

async function showScores(name: string | undefined) {
  const round = name ? await readRound(name) : (await listRounds())[0];
  if (!round) fail(name ? `No round called ${name} in ${tilde(COMPARE_DIR)}` : `No rounds in ${tilde(COMPARE_DIR)}`);
  const picks = await readPicks(round.name);
  const counts = pickCounts(picks);
  const picked = new Set(picks.map((p) => p.pair)).size;
  console.log(`Round ${round.name} (${tilde(path.join(roundDir(round.name), CHOICES_FILE))})`);
  console.log(`${picked} of ${round.pairs.length} pairs picked: Left ${counts.left}, Right ${counts.right}, Same ${counts.same}`);
  const versions = Object.keys(round.versions);
  const rows = scores(asChoices(picks), versions, { seed: round.name }).sort((x, y) => y.strength - x.strength);
  const width = Math.max(7, ...versions.map((v) => v.length));
  console.log(`\n${'Version'.padEnd(width)}  Strength  95% interval`);
  for (const r of rows) console.log(`${r.version.padEnd(width)}  ${r.strength.toFixed(2).padStart(8)}  ${r.low.toFixed(2)}–${r.high.toFixed(2)}`);
  console.log('\nBradley–Terry, geometric mean 1; "Same" counts half to each. Intervals: 1000 bootstrap resamples of the picks.');
}

const [command, arg] = process.argv.slice(2);
if (command === 'make') await make(arg);
else if (command === 'scores') await showScores(arg);
else usage();
