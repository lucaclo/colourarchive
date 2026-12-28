/**
 * Recolour audit (#231 W1): the checks that guard every change to the grade
 * (src/lib/recolour/grade.ts), on the archive's own photos and boards and on
 * Huedini's pairs. Known-issues › Recolour says what each one caught.
 *
 *   npm run recolour:audit -- <check> [board] [options]
 *
 *   steps            8-bit neighbours: the grade at c and c + 1/255 on one channel,
 *                    40,000 random pairs per board × photo (--n). Limit: worst ≤ 2.5 ΔE.
 *   smooth           the 33³ table against the grade, 3,000 random colours per board ×
 *                    (no photo, each photo). --only <board>. Limit: worst ≤ 2.5 ΔE.
 *   skin             a grid of skin colours through every grade's table: hue drift,
 *                    chroma kept, skin pushed out of skin hues.
 *   skin-steps [10,11]  every 8-bit neighbour in or by skin, on a stride (--stride 3).
 *   yellow-steps [10]   every 8-bit step among the brightest yellows, relight off and on.
 *   halo [4]         mean chroma by band of light of the sun photo's bright colours;
 *                    each band should match the shipped grade's.
 *   lime [11]        the sun photo's pixels turned lime, and from what. --lmin <L>.
 *   mono             a sepia and a one-teal board on made-up colours: hue kept off the board.
 *   sep              the photo's own colour groups merged by each board (k-means 8).
 *   alloc            Huedini's pairs: spread, merging, swatches, chroma, Huedini against
 *                    ours. --quiet for the means alone.
 *   bench            Huedini's pairs: mean colour, light and whole gap from Huedini's result.
 *   all              steps and smooth, the two with a limit.
 *   keep-bench       copy Huedini's pairs into the data folder, once (--from <folder>,
 *                    else node_modules/.cache/recolour/hd). With --photos <ids> [--sun <id>]
 *                    it keeps the photo list there too.
 *
 * Options:
 *   --params '<json>'  grade params over the defaults ({"zoneSlope": 3}); keys from
 *                      DEFAULT_PARAMS in grade.ts.
 *   --looks '<json>'   halo, bench: several grades, {"<name>": <params>, …} (or
 *                      {"<name>": {"engine": <params>}}, as the old scripts took).
 *   --photos <id,…>    the photos to grade, in order. Else the first three (six for
 *                      skin and sep) of the kept list, else the archive's most colourful.
 *   --photo <id>       halo, lime: the sun photo. Else the kept list's "sun", else the
 *                      photo with the most bright coloured pixels.
 *   --grade <file>     measure another copy of grade.ts (a baseline) in place of the repo's.
 *
 * Photos come from the archive COLOUR_ARCHIVE_DATA names (else the Mac app's),
 * boards from its inspiration board by index, Huedini's pairs and the kept list
 * from `<data>/.archive/recolour-bench/` (`hd/`, `photos.json`: { photos, sun }).
 * Nothing here names a photo: the repo is public. Exits 1 when a limit is broken.
 */
// The real archive (the Mac app's folder) unless COLOUR_ARCHIVE_DATA says otherwise.
import '../use-real-archive.ts';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import * as Grade from '../../src/lib/recolour/grade.ts';
import type { GradeParams } from '../../src/lib/recolour/grade.ts';
import { type Ctx, fail, type GradeModule, idList, keepBench, OLD_PAIRS_DIR } from './data.ts';

/** A check prints its numbers and returns the limits it broke. */
type Check = (c: Ctx) => string[] | Promise<string[]>;
// Loaded when run: skin and sep read photos as the Mac does (preset.ts), which
// brings in Match; the rest needn't wait for it.
const CHECKS: Record<string, () => Promise<Check>> = {
  steps: async () => (await import('./steps.ts')).steps,
  smooth: async () => (await import('./smooth.ts')).smooth,
  skin: async () => (await import('./skin.ts')).skin,
  'skin-steps': async () => (await import('./steps.ts')).skinSteps,
  'yellow-steps': async () => (await import('./steps.ts')).yellowSteps,
  halo: async () => (await import('./sun.ts')).halo,
  lime: async () => (await import('./sun.ts')).lime,
  mono: async () => (await import('./mono.ts')).mono,
  sep: async () => (await import('./sep.ts')).sep,
  alloc: async () => (await import('./huedini.ts')).alloc,
  bench: async () => (await import('./huedini.ts')).bench,
  all: async () => {
    const [{ steps }, { smooth }] = await Promise.all([import('./steps.ts'), import('./smooth.ts')]);
    return async (c) => {
      console.log('steps');
      const a = await steps(c);
      console.log('\nsmooth');
      return [...a, ...(await smooth(c))];
    };
  },
};

function usage(): never {
  console.error(`Usage: npm run recolour:audit -- <${[...Object.keys(CHECKS), 'keep-bench'].join('|')}> [board] [--params '<json>'] [--photos <id,…>]
       (scripts/recolour-audit/index.ts says what each does)`);
  process.exit(1);
}

/** Paths are read from the folder npm was run in (INIT_CWD), not the repo's. */
const here = (p: string) => path.resolve(process.env.INIT_CWD || process.cwd(), p);

const json = (flag: string, text: string): unknown => {
  try { return JSON.parse(text); } catch { return fail(`${flag}: not JSON`); }
};

/** Grade params, checked against the module measured: a misspelt key would do nothing, silently. */
function readParams(G: GradeModule, flag: string, raw: unknown): Partial<GradeParams> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail(`${flag}: an object of grade params`);
  for (const [k, v] of Object.entries(raw)) {
    if (!(k in G.DEFAULT_PARAMS)) fail(`${flag}: ${k} is not a grade param (see DEFAULT_PARAMS in grade.ts)`);
    if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${flag}: ${k} must be a number`);
  }
  return raw as Partial<GradeParams>;
}

function readLooks(G: GradeModule, raw: unknown): [string, Partial<GradeParams>][] {
  const entries = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? Object.entries(raw) : fail('--looks: {"<name>": <params>, …}');
  return entries.map((e: unknown) => {
    if (!Array.isArray(e) || e.length !== 2 || typeof e[0] !== 'string') return fail('--looks: [["<name>", <params>], …]');
    const [name, look] = e as [string, unknown];
    const params = look && typeof look === 'object' && 'engine' in look ? (look as { engine: unknown }).engine : look;
    if (look && typeof look === 'object' && 'baseline' in look) fail(`--looks: ${name} is a baseline; only the engine is carried (the classic baselines stayed in node_modules/.cache/recolour/).`);
    return [name, readParams(G, `--looks.${name}`, params)];
  });
}

const count = (flag: string, v: string | undefined, min = 0): number | undefined => {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min) fail(`${flag}: a whole number of ${min} or more`);
  return n;
};

async function main() {
  let parsed;
  try {
    parsed = parseArgs({
      args: process.argv.slice(2),
      allowPositionals: true,
      options: {
        params: { type: 'string' }, looks: { type: 'string' }, photos: { type: 'string' }, photo: { type: 'string' },
        sun: { type: 'string' }, grade: { type: 'string' }, from: { type: 'string' }, only: { type: 'string' },
        n: { type: 'string' }, stride: { type: 'string' }, lmin: { type: 'string' }, quiet: { type: 'boolean' },
      },
    });
  } catch (e) {
    console.error((e as Error).message);
    usage();
  }
  const { values: o, positionals } = parsed;
  const [name, ...positional] = positionals;
  if (name === 'keep-bench') {
    keepBench(o.from ? here(o.from) : OLD_PAIRS_DIR, o.photos ? idList(o.photos) : undefined, o.sun);
    return;
  }
  const load = name && Object.hasOwn(CHECKS, name) ? CHECKS[name] : undefined;
  if (!load) usage();
  const check = await load();

  const G: GradeModule = o.grade ? await import(pathToFileURL(here(o.grade)).href) : Grade;
  if (o.grade) console.log(`Grade: ${here(o.grade)}`);
  if (o.params && o.looks) fail('--params or --looks, not both');
  const params = o.params ? readParams(G, '--params', json('--params', o.params)) : {};
  const looks = o.looks ? readLooks(G, json('--looks', o.looks)) : [[o.params ? 'Grade' : 'Today', params] as [string, Partial<GradeParams>]];
  const lmin = o.lmin === undefined ? undefined : Number(o.lmin);
  if (lmin !== undefined && !Number.isFinite(lmin)) fail('--lmin: a lightness, 0–1');

  const failed = await check({
    G, params, looks, positional,
    photos: o.photos ? idList(o.photos) : undefined,
    photo: o.photo,
    only: count('--only', o.only),
    n: count('--n', o.n, 1),
    stride: count('--stride', o.stride, 1),
    lmin,
    quiet: !!o.quiet,
  });
  if (failed.length) {
    for (const line of failed) console.error(`Over the limit: ${line}`);
    process.exit(1);
  }
}

await main();
