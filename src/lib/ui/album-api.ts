// What the album controls share (replica/albums/plan.md): reading and saving
// through /api/albums, and the quiet corner note that says a save failed.
// Used by an open album (album-edit.ts) and the brand menu (albums-menu.ts).

import type { AlbumView } from '../albums';
import { shutter } from './sound';

/** A change the server turned down, with its plain reason (400 or 404). */
export class Refused extends Error {}
/** 409: the album under this slug is another one now (deleted, and one made under the same name). */
export class Conflict extends Error {}
export const reasonOf = (err: unknown) => (err instanceof Refused ? err.message : '');

type Reply = { ok: true; album?: AlbumView; albums?: AlbumView[] };

/**
 * One change to the albums. Every change but create names its album by slug
 * and `created`. Throws Conflict on a 409, Refused with the server's words on
 * a 400 or 404, or an Error.
 */
export async function postAlbums(body: Record<string, unknown>): Promise<Reply> {
  const res = await fetch('/api/albums', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 409) throw new Conflict(typeof data.error === 'string' ? data.error : 'Changed elsewhere');
  if ((res.status === 400 || res.status === 404) && typeof data.error === 'string') throw new Refused(data.error);
  if (!res.ok || !data.ok) throw new Error(`HTTP ${res.status}`);
  // The Archive's menu and "Not in an album" follow (albums-live.ts).
  window.dispatchEvent(new Event(CHANGED));
  // A new album is kept for good: the shutter, if sounds are on (Round 20, D12).
  if (body.op === 'create') shutter();
  return data;
}

/** Sent on window after any change to the albums has been saved. */
export const CHANGED = 'albums:changed';

/** Every album, newest first, as it stands now. */
export async function getAlbums(): Promise<AlbumView[]> {
  const res = await fetch('/api/albums', { cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok || !Array.isArray(data.albums)) throw new Error(`HTTP ${res.status}`);
  return data.albums;
}

// ── The corner note: title only, the reason one tap away, dismissible ─────
// Or, when the album changed elsewhere, the Book's words for it: "Changed
// elsewhere", with Reload.
type Note = { el: HTMLElement; title: HTMLButtonElement; text: HTMLElement; reload: HTMLButtonElement; why: HTMLElement };
let note: Note | null = null;
function theNote(): Note {
  if (note) return note;
  const el = document.createElement('div');
  el.className = 'album-note';
  el.setAttribute('role', 'status');
  const t = document.createElement('button');
  t.type = 'button';
  t.className = 'album-note-title';
  const text = document.createElement('span');
  text.className = 'album-note-text';
  text.textContent = 'Changed elsewhere';
  const reload = document.createElement('button');
  reload.type = 'button';
  reload.className = 'album-note-do';
  reload.textContent = 'Reload';
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'album-note-x';
  x.setAttribute('aria-label', 'Dismiss');
  x.textContent = '×';
  const why = document.createElement('p');
  why.className = 'album-note-why';
  why.id = 'album-note-why';
  why.hidden = true;
  t.setAttribute('aria-controls', why.id);
  el.append(t, text, reload, x, why);
  document.body.append(el);
  t.addEventListener('click', () => {
    if (!why.textContent) return;
    why.hidden = !why.hidden;
    t.setAttribute('aria-expanded', String(!why.hidden));
  });
  reload.addEventListener('click', () => location.reload());
  x.addEventListener('click', () => { el.hidden = true; });
  note = { el, title: t, text, reload, why };
  return note;
}
export function showSaveNote(reason: string, title = 'Couldn’t save') {
  const n = theNote();
  n.title.textContent = title;
  n.el.classList.remove('is-conflict');
  n.title.hidden = false;
  n.text.hidden = true;
  n.reload.hidden = true;
  n.why.textContent = reason;
  n.why.hidden = true;
  if (reason) n.title.setAttribute('aria-expanded', 'false');
  else n.title.removeAttribute('aria-expanded');
  n.el.hidden = false;
}
/** A change made away from the album itself didn't save. */
export function albumFailed(err: unknown) {
  if (err instanceof Conflict) showConflictNote();
  else showSaveNote(reasonOf(err), 'Couldn’t save album');
}
/** The album under this page's slug is another one now: Reload is the way on. */
export function showConflictNote() {
  const n = theNote();
  n.el.classList.add('is-conflict');
  n.title.hidden = true;
  n.text.hidden = false;
  n.reload.hidden = false;
  n.why.hidden = true;
  n.el.hidden = false;
}
