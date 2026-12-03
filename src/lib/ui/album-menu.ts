// The Album menu (components/AlbumMenu.astro): a checkbox per album for one
// photo or several, and "New album", which turns into a name field holding a
// name made from the photos (#196) and makes an album with them in it. Each
// toggle saves at once; one that fails flips back and says so. The list is read
// afresh every time the menu opens.
//
// The lightbox's Album tool (album-lightbox.ts) and Select (select-photos.ts)
// each open one. Absent on the published copy.

import type { AlbumView } from '../albums';
import { suggestAlbumName } from '../album-sets';
import { getAlbums, postAlbums } from './album-api';

export interface AlbumMenuOptions {
  /** The element `<AlbumMenu>` rendered, and the prefix its ids carry. */
  box: HTMLElement;
  prefix: string;
  btn: HTMLElement;
  /** The photos the menu is for, in the order they go in. */
  photos(): string[];
  /** Adds only: an album that had them all stays ticked, and a second tap takes
   *  back what this opening put in. Otherwise a tap adds or removes the photos. */
  addOnly?: boolean;
  /** A save, or reading the list, failed. */
  failed(err: unknown, what: 'save' | 'read'): void;
  opening?(): void;
  /** Closed; `saved` when anything was put in an album while it was open. */
  closed?(saved: boolean): void;
}

export interface AlbumMenu {
  close(returnFocus: boolean): void;
  readonly isOpen: boolean;
}

const frameOf = (id: string) => document.querySelector<HTMLElement>(`.archive .frame[data-id="${CSS.escape(id)}"]`);

/** A name for a new album of these photos, from what they share (#196). */
export function nameFor(ids: string[]): string {
  return suggestAlbumName(ids.flatMap((id) => {
    const d = frameOf(id)?.dataset;
    return d ? [{ genre: d.genre, chapter: d.chapter, medium: d.medium, captured: d.captured }] : [];
  }));
}

export function startAlbumMenu(o: AlbumMenuOptions): AlbumMenu | null {
  const part = <T extends HTMLElement>(name: string) => document.getElementById(`${o.prefix}-${name}`) as T | null;
  const menu = part('menu');
  const sep = part('sep');
  const newItem = part<HTMLButtonElement>('new');
  const field = part<HTMLInputElement>('field');
  const tpl = part<HTMLTemplateElement>('item');
  if (!menu || !sep || !newItem || !field || !tpl) return null;
  const { box, btn } = o;

  const items = () => [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')].filter((el) => !el.hidden);
  let openNow = false;
  let saved = false;
  let ticket = 0; // the latest opening; an answer for an earlier one is dropped
  let photos: string[] = [];
  /** Per album, the photos it held when this opening first saw it. */
  const had = new Map<string, Set<string>>();

  // One request at a time, in the order made.
  let chain: Promise<unknown> = Promise.resolve();
  function send<T>(job: () => Promise<T>): Promise<T> {
    const run = chain.then(job);
    chain = run.catch(() => {});
    return run;
  }

  // A failed save says so, and the list is read again, so its ticks are the
  // server's (a toggle queued behind the failed one was made on top of it).
  function failed(err: unknown) {
    console.warn('[albums] not saved', err);
    o.failed(err, 'save');
    void refresh();
  }
  async function refresh() {
    if (!openNow) return;
    const mine = ticket;
    try {
      const albums = await send(() => getAlbums());
      if (mine === ticket) render(albums);
    } catch (err) {
      console.warn('[albums] list not read', err);
    }
  }

  // An album's swatch is its cover's colour and blur, as the archive shows it.
  function item(a: AlbumView): HTMLElement {
    const el = tpl!.content.firstElementChild!.cloneNode(true) as HTMLElement;
    const inside = new Set(a.photos);
    if (!had.has(a.slug)) had.set(a.slug, new Set(photos.filter((id) => inside.has(id))));
    el.dataset.slug = a.slug;
    el.dataset.created = a.created;
    el.setAttribute('aria-checked', String(photos.every((id) => inside.has(id))));
    // Nothing to add, and nothing of this opening's to take back.
    if (o.addOnly && had.get(a.slug)!.size === photos.length) el.setAttribute('aria-disabled', 'true');
    el.querySelector('.lbc-name')!.textContent = a.name;
    const sw = el.querySelector<HTMLElement>('.lbc-sw');
    const frame = a.cover ? frameOf(a.cover) : null;
    if (sw && frame) {
      sw.style.backgroundColor = frame.style.getPropertyValue('--frame-bg');
      const ph = frame.querySelector<HTMLImageElement>('img.ph')?.getAttribute('src');
      if (ph) sw.style.backgroundImage = `url("${ph}")`;
    }
    return el;
  }
  function render(albums: AlbumView[]) {
    const focused = (document.activeElement as HTMLElement | null)?.dataset.slug;
    for (const el of menu!.querySelectorAll('[data-slug]')) el.remove();
    for (const a of albums) menu!.insertBefore(item(a), sep);
    sep!.hidden = albums.length === 0;
    if (focused) menu!.querySelector<HTMLElement>(`[data-slug="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  async function open() {
    if (openNow) return;
    photos = o.photos();
    if (!photos.length) return;
    o.opening?.();
    openNow = true;
    saved = false;
    had.clear();
    const mine = ++ticket;
    revertField(false);
    render([]);
    box.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    menu!.setAttribute('aria-busy', 'true');
    menu!.focus({ preventScroll: true });
    try {
      const albums = await getAlbums();
      if (mine !== ticket) return;
      render(albums);
    } catch (err) {
      console.warn('[albums] list not read', err);
      if (mine === ticket) o.failed(err, 'read');
    }
    if (mine !== ticket) return;
    menu!.removeAttribute('aria-busy');
    if (document.activeElement === menu) items()[0]?.focus({ preventScroll: true });
  }
  function close(returnFocus: boolean) {
    if (!openNow) return;
    openNow = false;
    ticket++;
    revertField(false);
    box.hidden = true;
    menu!.removeAttribute('aria-busy');
    btn.setAttribute('aria-expanded', 'false');
    if (returnFocus) btn.focus({ preventScroll: true });
    o.closed?.(saved);
  }

  async function toggle(el: HTMLElement) {
    const slug = el.dataset.slug;
    if (!slug || el.getAttribute('aria-disabled') === 'true') return;
    const on = el.getAttribute('aria-checked') !== 'true';
    const ids = on || !o.addOnly ? photos : photos.filter((id) => !had.get(slug)?.has(id));
    el.setAttribute('aria-checked', String(on));
    try {
      await send(() => postAlbums({ op: on ? 'add' : 'remove', slug, created: el.dataset.created, ids }));
      saved = true;
    } catch (err) {
      el.setAttribute('aria-checked', String(!on));
      failed(err);
    }
  }

  // "New album" becomes the name field where it stood, and back. The name
  // offered is selected: Return keeps it, typing replaces it.
  function startNew() {
    field!.value = nameFor(photos);
    field!.readOnly = false;
    field!.hidden = false;
    field!.focus();
    field!.select();
    newItem!.hidden = true;
  }
  function revertField(focusItem: boolean) {
    if (field!.hidden) return;
    newItem!.hidden = false;
    if (focusItem) newItem!.focus();
    field!.hidden = true;
    field!.value = '';
    field!.readOnly = false;
  }
  field.addEventListener('keydown', async (e) => {
    // Typing is the field's own: the page's shortcuts (i, f, p…) never see it.
    e.stopPropagation();
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const name = field.value.trim();
    if (!name || field.readOnly) return;
    field.readOnly = true;
    const mine = ticket;
    try {
      const { album } = await send(() => postAlbums({ op: 'create', name, photos }));
      if (!album) throw new Error('no album in the reply');
      if (mine !== ticket) return;
      saved = true;
      had.set(album.slug, new Set()); // this opening put them all there
      // Newest first: the new album heads the list, ticked.
      const el = item(album);
      menu.insertBefore(el, menu.querySelector('[data-slug]') ?? sep);
      sep.hidden = false;
      revertField(false);
      el.focus();
    } catch (err) {
      field.readOnly = false;
      failed(err);
    }
  });

  btn.addEventListener('click', () => (openNow ? close(false) : void open()));
  menu.addEventListener('click', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('[role^="menuitem"]');
    if (!el) return;
    if (el === newItem) startNew();
    else void toggle(el);
  });
  // A tap anywhere else closes it, as Chapter's menu does.
  document.addEventListener('click', (e) => {
    const at = e.target as Node;
    if (openNow && !box.contains(at) && !btn.contains(at)) close(false);
  }, true);

  // Ahead of the page's own keys: Escape closes the menu (or the field) before
  // anything under it, and up and down move through it.
  addEventListener('keydown', (e) => {
    if (!openNow) return;
    const active = document.activeElement;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (active === field) revertField(true);
      else close(true);
      return;
    }
    if (!(active instanceof HTMLElement) || !menu.contains(active)) return;
    const list = items();
    const n = list.length;
    const i = list.indexOf(active);
    const to = e.key === 'ArrowDown' ? (i + 1) % n
      : e.key === 'ArrowUp' ? (i <= 0 ? n - 1 : i - 1)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? n - 1
      : -1;
    if (to < 0 || !n) return;
    e.preventDefault();
    e.stopPropagation();
    list[to].focus();
  }, true);

  return { close, get isOpen() { return openNow; } };
}
