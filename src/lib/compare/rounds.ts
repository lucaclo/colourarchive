import fs from 'node:fs/promises';
import path from 'node:path';
import { COMPARE_DIR } from '../paths';
import type { GradeParams } from '../recolour/grade';
import { seeded, shuffled, type Choice } from './scores';

// Compare grades (#231, 0.4): a round is a set of pairs, two versions of the
// grade on one photo under one board, made by `npm run compare -- make` and
// judged blind on /compare. It lives in the data folder, never in git:
//
//   .archive/compare/<round>/round.json    the versions and the pairs
//   .archive/compare/<round>/choices.jsonl one line per pick
//   .archive/compare/<round>/<file>.jpg    each version's render
//
// The pairs come in an order shuffled once per round (seeded by its name, so
// a reload keeps it); each pair's sides are drawn when it is served, and the
// pick records them.

export type Side = 'left' | 'right';
export type Pick = Side | 'same';

export interface Pair {
  id: string;
  /** The archive photo's id. */
  photo: string;
  /** The inspiration board's id. */
  board: string;
  a: string;
  b: string;
  /** Each of the two versions' render, a file in the round's folder. */
  files: Record<string, string>;
}

export interface Round {
  name: string;
  /** ISO time it was made. */
  made: string;
  versions: Record<string, Partial<GradeParams>>;
  pairs: Pair[];
}

/** A line of choices.jsonl. */
export interface PickLine {
  pair: string;
  left: string;
  right: string;
  pick: Pick;
  at: string;
}

/** What the page shows next: a pair, or none when every pair is picked. */
export interface Served {
  round: string;
  /** Pairs picked so far, and in all. */
  done: number;
  total: number;
  pair?: string;
  /** The two pictures' addresses. */
  left?: string;
  right?: string;
  /** Which version is on which side, sent back with the pick. */
  sides?: { left: string; right: string };
  /** The pair after this one's two pictures, to load ahead. */
  preload?: string[];
}

/** A round's name: a folder name with no dots in front and no slashes. */
const ROUND_NAME = /^[A-Za-z0-9][\w.-]{0,79}$/;
/** A render's name in the round's folder. */
const FILE_NAME = /^[A-Za-z0-9][\w-]{0,79}\.jpg$/;

export const isRoundName = (name: unknown): name is string => typeof name === 'string' && ROUND_NAME.test(name);
export const isFileName = (name: unknown): name is string => typeof name === 'string' && FILE_NAME.test(name);

export const ROUND_FILE = 'round.json';
export const CHOICES_FILE = 'choices.jsonl';

export function roundDir(name: string, root = COMPARE_DIR): string {
  if (!isRoundName(name)) throw new Error(`Not a round name: ${name}`);
  return path.join(root, name);
}

const isText = (v: unknown, most = 200): v is string => typeof v === 'string' && v.length > 0 && v.length <= most;

function asPair(v: unknown): Pair | null {
  const p = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const files = (p.files && typeof p.files === 'object' ? p.files : {}) as Record<string, unknown>;
  if (!isText(p.id) || !isText(p.photo) || !isText(p.board) || !isText(p.a) || !isText(p.b) || p.a === p.b) return null;
  if (!isFileName(files[p.a]) || !isFileName(files[p.b])) return null;
  return { id: p.id, photo: p.photo, board: p.board, a: p.a, b: p.b, files: { [p.a]: files[p.a] as string, [p.b]: files[p.b] as string } };
}

/** A round as its folder holds it, named by its folder; null when there's none or it can't be read. */
export async function readRound(name: string, root = COMPARE_DIR): Promise<Round | null> {
  if (!isRoundName(name)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(await fs.readFile(path.join(root, name, ROUND_FILE), 'utf8'));
  } catch {
    return null;
  }
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (!r.versions || typeof r.versions !== 'object' || !Array.isArray(r.pairs)) return null;
  const pairs = r.pairs.map(asPair);
  if (pairs.some((p) => !p) || new Set(pairs.map((p) => p!.id)).size !== pairs.length) return null;
  return {
    name,
    made: typeof r.made === 'string' ? r.made : '',
    versions: r.versions as Round['versions'],
    pairs: pairs as Pair[],
  };
}

/** Every round, newest first. */
export async function listRounds(root = COMPARE_DIR): Promise<Round[]> {
  let names: string[];
  try {
    names = (await fs.readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory() && isRoundName(d.name)).map((d) => d.name);
  } catch {
    return [];
  }
  const rounds = (await Promise.all(names.map((n) => readRound(n, root)))).filter((r): r is Round => r !== null);
  return rounds.sort((x, y) => (x.made < y.made ? 1 : x.made > y.made ? -1 : x.name < y.name ? 1 : -1));
}

/** A round's picks, in the order made; a line that can't be read is left out. */
export async function readPicks(name: string, root = COMPARE_DIR): Promise<PickLine[]> {
  let text: string;
  try {
    text = await fs.readFile(path.join(roundDir(name, root), CHOICES_FILE), 'utf8');
  } catch {
    return [];
  }
  const out: PickLine[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const v = JSON.parse(line) as Record<string, unknown>;
      if (isText(v.pair) && isText(v.left) && isText(v.right) && (v.pick === 'left' || v.pick === 'right' || v.pick === 'same')) {
        out.push({ pair: v.pair, left: v.left, right: v.right, pick: v.pick, at: typeof v.at === 'string' ? v.at : '' });
      }
    } catch {
      /* a torn line */
    }
  }
  return out;
}

/** The pairs in the round's own order, the same every time for its name. */
export function pairOrder(round: Round): Pair[] {
  return shuffled(round.pairs, seeded(`compare:${round.name}`));
}

/** The pairs picked, counted once each, and only those the round still has. */
function pickedIds(round: Round, picks: readonly PickLine[]): Set<string> {
  const ids = new Set(round.pairs.map((p) => p.id));
  return new Set(picks.map((p) => p.pair).filter((id) => ids.has(id)));
}

/** The next pair not yet picked (null when none is left), the one after it, and the counts. */
export function nextPair(round: Round, picks: readonly PickLine[]): { pair: Pair | null; after: Pair | null; done: number; total: number } {
  const picked = pickedIds(round, picks);
  const left = pairOrder(round).filter((p) => !picked.has(p.id));
  return { pair: left[0] ?? null, after: left[1] ?? null, done: picked.size, total: round.pairs.length };
}

/** Which version goes on which side, at random. */
export function sidesOf(pair: Pair, random: () => number = Math.random): { left: string; right: string } {
  return random() < 0.5 ? { left: pair.a, right: pair.b } : { left: pair.b, right: pair.a };
}

/** A render's address; `made` in it so a round made again under the same name isn't read from a cache. */
export const imageUrl = (round: Round, file: string): string =>
  `/api/compare/image?round=${encodeURIComponent(round.name)}&file=${encodeURIComponent(file)}&made=${encodeURIComponent(round.made)}`;

/** What the page shows next for this round. */
export function serveRound(round: Round, picks: readonly PickLine[], random: () => number = Math.random): Served {
  const { pair, after, done, total } = nextPair(round, picks);
  if (!pair) return { round: round.name, done, total };
  const sides = sidesOf(pair, random);
  return {
    round: round.name,
    done,
    total,
    pair: pair.id,
    left: imageUrl(round, pair.files[sides.left]),
    right: imageUrl(round, pair.files[sides.right]),
    sides,
    preload: after ? [after.a, after.b].map((v) => imageUrl(round, after.files[v])) : [],
  };
}

/** The newest round's next pair; null when there is no round. */
export async function serve(root = COMPARE_DIR, random: () => number = Math.random): Promise<Served | null> {
  const [round] = await listRounds(root);
  return round ? serveRound(round, await readPicks(round.name, root), random) : null;
}

export type Refusal = { error: string; status: number };

/**
 * A pick as the page sends it, `{ round, pair, left, right, pick }`, checked
 * against the round: the pair is the round's and not yet picked, and left
 * and right are its two versions.
 */
export function checkPick(round: Round, picks: readonly PickLine[], body: unknown, at = new Date()): PickLine | Refusal {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const pair = round.pairs.find((p) => p.id === b.pair);
  if (!pair) return { error: 'No such pair', status: 400 };
  if (b.pick !== 'left' && b.pick !== 'right' && b.pick !== 'same') return { error: 'Pick left, right or same', status: 400 };
  const sides = [b.left, b.right];
  if (!((sides[0] === pair.a && sides[1] === pair.b) || (sides[0] === pair.b && sides[1] === pair.a))) {
    return { error: 'Left and right are not this pair’s versions', status: 400 };
  }
  if (picks.some((p) => p.pair === pair.id)) return { error: 'Already picked', status: 409 };
  return { pair: pair.id, left: sides[0] as string, right: sides[1] as string, pick: b.pick, at: at.toISOString() };
}

// One pick at a time per round, so two at once can't both pass the check.
const queue = new Map<string, Promise<unknown>>();
function inTurn<T>(key: string, work: () => Promise<T>): Promise<T> {
  const run = (queue.get(key) ?? Promise.resolve()).then(work, work);
  const settled = run.catch(() => {});
  queue.set(key, settled);
  void settled.then(() => { if (queue.get(key) === settled) queue.delete(key); });
  return run;
}

/** Check a pick and add it to the round's choices.jsonl. */
export function addPick(body: unknown, root = COMPARE_DIR, at = new Date()): Promise<{ ok: true; line: PickLine } | ({ ok: false } & Refusal)> {
  const name = (body && typeof body === 'object' ? (body as Record<string, unknown>).round : undefined);
  if (!isRoundName(name)) return Promise.resolve({ ok: false, error: 'No such round', status: 404 });
  return inTurn(path.join(root, name), async () => {
    const round = await readRound(name, root);
    if (!round) return { ok: false as const, error: 'No such round', status: 404 };
    const line = checkPick(round, await readPicks(name, root), body, at);
    if ('error' in line) return { ok: false as const, ...line };
    await fs.appendFile(path.join(roundDir(name, root), CHOICES_FILE), `${JSON.stringify(line)}\n`);
    return { ok: true as const, line };
  });
}

/** The picks as Bradley–Terry choices: a is the left version, b the right. */
export function asChoices(picks: readonly PickLine[]): Choice[] {
  return picks.map((p) => ({ a: p.left, b: p.right, pick: p.pick === 'left' ? 'a' : p.pick === 'right' ? 'b' : 'same' }));
}

/** How many picks went Left, Right and Same. */
export function pickCounts(picks: readonly PickLine[]): Record<Pick, number> {
  const out: Record<Pick, number> = { left: 0, right: 0, same: 0 };
  for (const p of picks) out[p.pick]++;
  return out;
}

/** Every pair of the versions, each once, in the order given. */
export function versionPairs(versions: readonly string[]): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < versions.length; i++) for (let j = i + 1; j < versions.length; j++) out.push([versions[i], versions[j]]);
  return out;
}

/**
 * The file a render's address names, inside its round's folder and named
 * by one of its pairs; null for anything else (a path that leaves the
 * folder, a link out of it, a file the round doesn't name).
 */
export async function imagePath(name: unknown, file: unknown, root = COMPARE_DIR): Promise<string | null> {
  if (!isRoundName(name) || !isFileName(file)) return null;
  const round = await readRound(name, root);
  if (!round || !round.pairs.some((p) => Object.values(p.files).includes(file))) return null;
  try {
    const dir = await fs.realpath(roundDir(name, root));
    const real = await fs.realpath(path.join(dir, file));
    if (path.dirname(real) !== dir) return null;
    return real;
  } catch {
    return null;
  }
}
