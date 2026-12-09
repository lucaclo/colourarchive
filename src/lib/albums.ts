/**
 * Albums (replica/albums/plan.md): photos picked by hand and kept under a name.
 * A photo can be in several albums; the colour chapters are untouched.
 *
 * `albums.json` lives beside the other private files (ALBUMS_PATH) and is
 * git-ignored: album names never reach the public repo. Each album is private
 * until it is switched to public, and only public albums are published.
 *
 * An album holds photo ids, never copies. The id of a photo removed from the
 * archive stays in the file and is only filtered out when the albums are read
 * against the manifest (resolveAlbums), so a restored photo comes back to its
 * albums. Counts are of the photos that exist.
 *
 * Every change runs one at a time behind a lock, reads the file, applies one
 * op and writes it back atomically (a temp file, then a rename), the same way
 * manifest.ts and book.ts write theirs. A file edited by hand into something
 * this module would have to drop or change to write back is refused for
 * writing instead (readForChange), so nothing in it is lost.
 *
 * A change names its album by slug and by when it was made (`created`): a
 * slug comes back when an album is deleted and another made under the same
 * name, and a page left open on the old one must not change the new one.
 *
 * A deleted album is kept in the file a couple of minutes, for Undo (#198), and
 * its slug with it, so one made under the same name meanwhile gets another.
 */
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NAME_MAX } from './album-sets';
import { fieldsOf, isMode, isReveal, titleOf, type TitleFields } from './cover-title';
import { ALBUMS_PATH } from './paths';
import type { Manifest, Photo } from './types';

export interface Album {
  /** Made from the name when the album is created, and fixed after: a link survives a rename. */
  slug: string;
  name: string;
  /** Photo ids in the order set, removed photos' ids included. */
  photos: string[];
  /** The chosen cover; absent means one at random. */
  cover?: string;
  /** A moving cover plays as you scroll (lib/ui/cover-motion.ts); absent, on its own. */
  coverScroll?: true;
  /** How a moving cover treats its title (lib/cover-title.ts); absent, auto and slide. */
  coverMode?: TitleFields['coverMode'];
  coverReveal?: TitleFields['coverReveal'];
  public: boolean;
  created: string;
  updated: string;
}

/** An album deleted a moment ago, whole, so Undo can put it back. */
export interface DeletedAlbum {
  at: string;
  album: Album;
}

export interface AlbumsFile {
  /** Newest first. */
  albums: Album[];
  deleted?: DeletedAlbum[];
}

/** How long a deleted album can be put back. Undo shows for seconds; this leaves room for a slow page. */
export const UNDO_KEPT_MS = 2 * 60_000;

// --- Reading ------------------------------------------------------------------

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const isId = (v: unknown): v is string => typeof v === 'string' && ID.test(v);

/**
 * Validated rather than trusted: the file can be edited by hand. Whatever had
 * to be dropped or changed to read it is listed in `problems`.
 */
function albumsOf(value: unknown, problems: string[] = []): Album[] {
  if (!isRecord(value) || !Array.isArray(value.albums)) {
    problems.push('no "albums" list');
    return [];
  }
  const out: Album[] = [];
  const seen = new Set<string>();
  value.albums.forEach((raw: unknown, i: number) => {
    const at = `album ${i + 1}`;
    if (!isRecord(raw) || typeof raw.slug !== 'string' || !raw.slug || typeof raw.name !== 'string') {
      problems.push(`${at}: not an album (it needs a slug and a name)`);
      return;
    }
    if (seen.has(raw.slug)) {
      problems.push(`${at}: the slug "${raw.slug}" again`);
      return;
    }
    seen.add(raw.slug);
    const list: unknown[] = Array.isArray(raw.photos) ? raw.photos : [];
    if (!Array.isArray(raw.photos)) problems.push(`${at}: photos is not a list`);
    const photos = [...new Set(list.filter(isId))];
    if (photos.length !== list.length) problems.push(`${at}: ${list.length - photos.length} photo id(s) not valid or repeated`);
    if (raw.cover !== undefined && !isId(raw.cover)) problems.push(`${at}: the cover is not a photo id`);
    if (typeof raw.public !== 'boolean') problems.push(`${at}: public is not true or false`);
    if (typeof raw.created !== 'string') problems.push(`${at}: created is not a date`);
    if (typeof raw.updated !== 'string') problems.push(`${at}: updated is not a date`);
    const album: Album = {
      slug: raw.slug,
      name: raw.name,
      photos,
      public: raw.public === true,
      created: typeof raw.created === 'string' ? raw.created : '',
      updated: typeof raw.updated === 'string' ? raw.updated : '',
    };
    if (isId(raw.cover)) album.cover = raw.cover;
    if (raw.coverScroll === true) album.coverScroll = true;
    Object.assign(album, fieldsOf(titleOf(raw)));
    out.push(album);
  });
  return out;
}

/** Every album, newest first. A missing file means none; so does an unreadable one, so a page still renders. */
export async function readAlbums(file = ALBUMS_PATH): Promise<AlbumsFile> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error('[albums] could not read', err);
    return { albums: [] };
  }
  try {
    return { albums: albumsOf(JSON.parse(text)) };
  } catch (err) {
    console.error('[albums] unreadable', err);
    return { albums: [] };
  }
}

/**
 * For a change: only a missing file is empty. One that doesn't parse, or that
 * would lose or change anything on the way back to disk (a bad type, a slug
 * twice, a bad id), fails the change instead of being written over.
 */
async function readForChange(file: string, now: Date): Promise<Required<AlbumsFile>> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { albums: [], deleted: [] };
    throw err;
  }
  const problems: string[] = [];
  const value: unknown = JSON.parse(text);
  const albums = albumsOf(value, problems);
  if (problems.length) throw new Error(`${file} was edited into something it can't keep, so nothing is written: ${problems.join('; ')}`);
  return { albums, deleted: deletedOf(value, now) };
}

/** The albums deleted recently enough to put back; anything else there is dropped. */
function deletedOf(value: unknown, now: Date): DeletedAlbum[] {
  const list = isRecord(value) && Array.isArray(value.deleted) ? value.deleted : [];
  return list.flatMap((raw: unknown) => {
    if (!isRecord(raw) || typeof raw.at !== 'string' || !(now.getTime() - Date.parse(raw.at) < UNDO_KEPT_MS)) return [];
    const [album] = albumsOf({ albums: [raw.album] });
    return album ? [{ at: raw.at, album }] : [];
  });
}

// --- Names and slugs ----------------------------------------------------------

/** A name is 1 to 60 characters once trimmed. */
export function cleanName(raw: unknown): { ok: true; name: string } | { ok: false; error: string } {
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (!name) return { ok: false, error: 'The name is empty' };
  if ([...name].length > NAME_MAX) return { ok: false, error: `The name is longer than ${NAME_MAX} characters` };
  return { ok: true, name };
}

// Letters that Unicode doesn't decompose into a base letter and an accent.
const SPECIAL: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', ł: 'l', þ: 'th', ı: 'i', ħ: 'h', ŧ: 't' };
const SPECIAL_RE = new RegExp(`[${Object.keys(SPECIAL).join('')}]`, 'g');

/** The name as a slug: accents folded, lowercase, hyphens. '' when it has no Latin letters. */
export function slugBase(name: string): string {
  const folded = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(SPECIAL_RE, (c) => SPECIAL[c]);
  if (!/[a-z]/.test(folded)) return '';
  return folded.replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, NAME_MAX).replace(/-+$/, '');
}

const randomHex = (): string => randomBytes(3).toString('hex');

/** A slug no other album has: the name's, then -2, -3…; `album-<6 hex>` for a name with no Latin letters. */
export function makeSlug(name: string, taken: Iterable<string>, random: () => string = randomHex): string {
  const used = new Set(taken);
  const base = slugBase(name);
  if (!base) {
    for (let i = 0; i < 64; i++) {
      const slug = `album-${random()}`;
      if (!used.has(slug)) return slug;
    }
  }
  const root = base || 'album';
  if (!used.has(root)) return root;
  for (let n = 2; ; n++) if (!used.has(`${root}-${n}`)) return `${root}-${n}`;
}

// --- Changes --------------------------------------------------------------------

export type AlbumOp = 'create' | 'rename' | 'add' | 'remove' | 'order' | 'cover' | 'coverScroll' | 'coverTitle' | 'public' | 'delete' | 'restore';

export type AlbumResult =
  | { status: 200; album: Album }
  | { status: 200; albums: Album[] }
  | { status: 400 | 404 | 409; error: string };

const NOT_FOUND = { status: 404 as const, error: 'Album not found' };
/** The album under this slug isn't the one the page had: deleted, and another made under the same name. */
const CHANGED = { status: 409 as const, error: 'Changed elsewhere' };
const bad = (error: string) => ({ status: 400 as const, error });

/** The most photo ids one change may carry. */
export const IDS_MAX = 2000;
const TOO_MANY = 'Too many photos';

/** A list of photo ids, deduplicated in order; null when it isn't one, 'too many' past IDS_MAX. */
function idList(v: unknown): string[] | null | 'too many' {
  if (!Array.isArray(v)) return null;
  if (v.length > IDS_MAX) return 'too many';
  if (!v.every(isId)) return null;
  return [...new Set(v as string[])];
}

/**
 * One change to the albums, without touching the disk: the albums after it,
 * and the answer. `albums` is not modified. Every change but create names its
 * album by `slug` and `created`. `known`, the photo ids in the archive now,
 * limits what create and add put in; ids already in an album are kept as they
 * are, removed photos' included. `deleted` are the albums Undo can still bring back.
 */
export function applyAlbumOp(
  albums: Album[],
  body: unknown,
  now: Date = new Date(),
  random: () => string = randomHex,
  known?: ReadonlySet<string>,
  deleted: DeletedAlbum[] = [],
): { albums: Album[]; deleted: DeletedAlbum[]; result: AlbumResult } {
  const same = (result: AlbumResult) => ({ albums, deleted, result });
  if (!isRecord(body)) return same(bad('Expected a JSON object.'));
  const stamp = now.toISOString();
  const inArchive = (ids: string[]) => (known ? ids.filter((id) => known.has(id)) : ids);

  if (body.op === 'create') {
    const name = cleanName(body.name);
    if (!name.ok) return same(bad(name.error));
    const list = body.photos === undefined ? [] : idList(body.photos);
    if (list === 'too many') return same(bad(TOO_MANY));
    if (!list) return same(bad('Expected a list of photo ids'));
    const photos = inArchive(list);
    const album: Album = {
      slug: makeSlug(name.name, [...albums, ...deleted.map((d) => d.album)].map((a) => a.slug), random),
      name: name.name,
      photos,
      public: false,
      created: stamp,
      updated: stamp,
    };
    return { albums: [album, ...albums], deleted, result: { status: 200, album } };
  }

  if (body.op === 'restore') {
    const back = deleted.find((d) => d.album.slug === body.slug && d.album.created === body.created);
    if (!back || albums.some((a) => a.slug === back.album.slug)) return same(NOT_FOUND);
    // Newest first, so it goes back to the place it had.
    const at = albums.findIndex((a) => a.created < back.album.created);
    const next = albums.toSpliced(at < 0 ? albums.length : at, 0, back.album);
    return { albums: next, deleted: deleted.filter((d) => d !== back), result: { status: 200, album: back.album } };
  }

  const ops: AlbumOp[] = ['rename', 'add', 'remove', 'order', 'cover', 'coverScroll', 'coverTitle', 'public', 'delete'];
  if (!ops.includes(body.op as AlbumOp)) return same(bad('Unknown change'));
  const at = albums.findIndex((a) => a.slug === body.slug);
  if (typeof body.slug !== 'string' || at < 0) return same(NOT_FOUND);
  const album = albums[at];
  if (body.created !== album.created) return same(CHANGED);

  if (body.op === 'delete') {
    const rest = albums.filter((_, i) => i !== at);
    return { albums: rest, deleted: [...deleted, { at: stamp, album }], result: { status: 200, albums: rest } };
  }

  let next: Album;
  switch (body.op) {
    case 'rename': {
      const name = cleanName(body.name);
      if (!name.ok) return same(bad(name.error));
      next = { ...album, name: name.name };
      break;
    }
    case 'add': {
      const ids = idList(body.ids);
      if (ids === 'too many') return same(bad(TOO_MANY));
      if (!ids) return same(bad('Expected a list of photo ids'));
      const have = new Set(album.photos);
      next = { ...album, photos: [...album.photos, ...inArchive(ids).filter((id) => !have.has(id))] };
      break;
    }
    case 'remove': {
      const ids = idList(body.ids);
      if (ids === 'too many') return same(bad(TOO_MANY));
      if (!ids) return same(bad('Expected a list of photo ids'));
      const gone = new Set(ids);
      next = { ...album, photos: album.photos.filter((id) => !gone.has(id)) };
      if (next.cover && gone.has(next.cover)) delete next.cover;
      break;
    }
    case 'order': {
      // The ids the page shows, in their new order, go into the places those
      // ids held. Any it didn't send (a removed photo's, which it never sees)
      // stay where they are.
      const ids = idList(body.ids);
      if (ids === 'too many') return same(bad(TOO_MANY));
      if (!ids) return same(bad('Expected a list of photo ids'));
      const have = new Set(album.photos);
      const sent = ids.filter((id) => have.has(id));
      const shown = new Set(sent);
      let k = 0;
      next = { ...album, photos: album.photos.map((id) => (shown.has(id) ? sent[k++] : id)) };
      break;
    }
    case 'cover': {
      if (!isId(body.id)) return same(bad('Expected a photo id'));
      if (!album.photos.includes(body.id)) return same(bad('That photo isn’t in the album'));
      next = { ...album, cover: body.id };
      break;
    }
    case 'coverScroll': {
      if (typeof body.value !== 'boolean') return same(bad('Expected true or false'));
      next = { ...album };
      if (body.value) next.coverScroll = true;
      else delete next.coverScroll;
      break;
    }
    case 'coverTitle': {
      // Either or both: { mode: auto | front | reveal, reveal: slide | rise | focus }.
      if (body.mode === undefined && body.reveal === undefined) return same(bad('Expected a mode or a reveal'));
      if (body.mode !== undefined && !isMode(body.mode)) return same(bad('Expected auto, front or reveal'));
      if (body.reveal !== undefined && !isReveal(body.reveal)) return same(bad('Expected slide, rise or focus'));
      const now = titleOf(album);
      const { coverMode: _m, coverReveal: _r, ...rest } = album;
      next = { ...rest, ...fieldsOf({ mode: isMode(body.mode) ? body.mode : now.mode, reveal: isReveal(body.reveal) ? body.reveal : now.reveal }) };
      break;
    }
    default: {
      // public
      if (typeof body.value !== 'boolean') return same(bad('Expected true or false'));
      next = { ...album, public: body.value };
    }
  }
  next.updated = stamp;
  return { albums: albums.map((a, i) => (i === at ? next : a)), deleted, result: { status: 200, album: next } };
}

// One change at a time: each is a read-modify-write of the whole file, and two
// arriving together would otherwise both read the same albums and the second
// write would drop the first.
let writeChain: Promise<unknown> = Promise.resolve();
function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = writeChain.then(fn, fn);
  writeChain = run.catch(() => {}); // one failure must not wedge the queue
  return run;
}

async function writeAlbums(file: string, { albums, deleted = [] }: AlbumsFile): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify({ albums, ...(deleted.length ? { deleted } : {}) } satisfies AlbumsFile, null, 2));
  await fs.rename(tmp, file);
}

/**
 * One change from the API (`{ op, … }`), applied and saved. `known` gives the
 * photo ids in the archive now; it is only asked for by create and add. Throws
 * when the file can't be read or written, or was edited into something it
 * can't keep (readForChange).
 */
export function changeAlbums(
  body: unknown,
  file = ALBUMS_PATH,
  now: () => Date = () => new Date(),
  known?: () => Promise<ReadonlySet<string>>,
): Promise<AlbumResult> {
  return withLock(async () => {
    const at = now();
    const { albums, deleted } = await readForChange(file, at);
    const op = isRecord(body) ? body.op : undefined;
    const ids = known && (op === 'create' || op === 'add') ? await known() : undefined;
    const next = applyAlbumOp(albums, body, at, randomHex, ids, deleted);
    if (next.result.status === 200) await writeAlbums(file, next);
    return next.result;
  });
}

// --- Read against the archive -------------------------------------------------

export interface ResolvedAlbum extends Omit<Album, 'photos' | 'cover'> {
  /** The album's photos that are in the archive, in the album's order. */
  photos: Photo[];
  count: number;
  /** The chosen cover if it is still in the album and the archive, else one of its photos at random. */
  cover: Photo | null;
}

export function photosById(manifest: Manifest): Map<string, Photo> {
  return new Map(manifest.chapters.flatMap((c) => c.photos.map((p) => [p.id, p] as const)));
}

/** A photo at random, another each day, and the same one everywhere the album's cover shows. */
function randomCover(slug: string, photos: Photo[], now: Date): Photo | null {
  const roll = (p: Photo) => createHash('md5').update(`${now.toDateString()} ${slug} ${p.id}`).digest('hex');
  return photos.length ? photos.reduce((a, b) => (roll(b) < roll(a) ? b : a)) : null;
}

export function resolveAlbum(album: Album, byId: Map<string, Photo>, now = new Date()): ResolvedAlbum {
  const photos = album.photos.map((id) => byId.get(id)).filter((p): p is Photo => Boolean(p));
  const chosen = album.cover ? photos.find((p) => p.id === album.cover) : undefined;
  return {
    slug: album.slug,
    name: album.name,
    public: album.public,
    created: album.created,
    updated: album.updated,
    ...(album.coverScroll ? { coverScroll: true as const } : {}),
    ...fieldsOf(titleOf(album)),
    photos,
    count: photos.length,
    cover: chosen ?? randomCover(album.slug, photos, now),
  };
}

/** Each album's existing photos in order, its count and its cover. */
export function resolveAlbums(albums: Album[], manifest: Manifest): ResolvedAlbum[] {
  const byId = photosById(manifest);
  return albums.map((a) => resolveAlbum(a, byId));
}

/** What the API hands a page: ids rather than whole photos. */
export interface AlbumView extends Omit<Album, 'photos' | 'cover'> {
  photos: string[];
  count: number;
  cover: string | null;
}

export const viewOf = (r: ResolvedAlbum): AlbumView => ({ ...r, photos: r.photos.map((p) => p.id), cover: r.cover?.id ?? null });
export const albumView = (album: Album, byId: Map<string, Photo>): AlbumView => viewOf(resolveAlbum(album, byId));
