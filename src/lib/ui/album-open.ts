// An album opens in place, on the Archive itself: its name where "Colour Archive"
// stood, its cover behind it, and its photos, in their order, where the chapters
// were. The address is /album/<slug>, which the server draws as the same page, so a
// reload, a link and Back all work.
//
// The albums are read off the brand menu, which index.astro fills. The page's inline
// script lays the photos out; it hears which through the `album` event.

import type { AlbumView } from '../albums';
import { titleOf } from '../cover-title';
import { BY_SHOOT } from '../shoots';
import { homeCover, homeScroll, homeTitle, showCover } from './cover-photo';

const TITLE = 'Colour Archive';

let now: AlbumView | null = null;
export const openedAlbum = () => now;

/** The album at an address, as the brand menu has it. */
function albumAt(path: string): AlbumView | null {
  const slug = path.match(/^\/album\/([^/]+)/)?.[1];
  const item = slug && document.querySelector<HTMLElement>(`.bm-album[data-slug="${CSS.escape(decodeURIComponent(slug))}"]`);
  return item ? JSON.parse(item.dataset.album!) : null;
}

/** The title, the words and the photo behind them. */
function draw() {
  document.documentElement.classList.toggle('in-album', Boolean(now));
  document.documentElement.classList.toggle('empty-album', now?.count === 0);
  document.documentElement.classList.toggle('made-album', Boolean(now?.created.startsWith('made:')));
  // By shoot lays its photos out as contact sheets (index.astro, lib/shoots.ts).
  document.documentElement.classList.toggle('by-shoot', now?.created === `made:${BY_SHOOT}`);
  document.title = now ? `${now.name} — ${TITLE}` : TITLE;
  document.getElementById('cover-title')!.textContent = now?.name ?? TITLE;
  for (const el of document.querySelectorAll<HTMLElement>('[data-count]')) {
    el.textContent = now ? `${now.count} photograph${now.count === 1 ? '' : 's'}` : el.dataset.count!;
  }
  showCover(now ? now.cover : homeCover(), now ? Boolean(now.coverScroll) : homeScroll(), now ? titleOf(now) : homeTitle());
}

const tell = (how: { top?: number }) => dispatchEvent(new CustomEvent('album', {
  detail: { ids: now?.photos ?? null, draw, ...how },
}));

/** Opens an album where the page is, or with null the whole Archive again; from its cover, or `top` px down. */
export function openAlbum(album: AlbumView | null, top = 0) {
  const path = album ? `/album/${encodeURIComponent(album.slug)}` : '/';
  // Back returns to the same place on the page.
  history.replaceState({ ...history.state, top: scrollY }, '');
  history.pushState(null, '', path);
  now = album;
  tell({ top });
}

/** The open album after a change to it. */
export function redrawAlbum(album: AlbumView) {
  now = album;
  tell({});
}

export function startAlbums() {
  now = albumAt(location.pathname);
  draw();

  // Links to an album or to the Archive, from the brand menu, ⌘K or the tab bar.
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.origin !== location.origin || a.hash) return;
    const album = albumAt(a.pathname);
    if (!album && (a.pathname !== '/' || !now)) return;
    e.preventDefault();
    if (album?.slug !== now?.slug) openAlbum(album);
  });
  addEventListener('popstate', (e) => {
    const album = albumAt(location.pathname);
    if (album?.slug === now?.slug) return; // a photo closing
    now = album;
    tell({ top: e.state?.top ?? 0 });
  });
  // "All photos", and "Not in an album", which is about all of them and goes to them.
  document.getElementById('to-top')?.addEventListener('click', () => { if (now) openAlbum(null); }, true);
  document.getElementById('bm-loose')?.addEventListener('click', () => {
    if (now) openAlbum(null, document.querySelector<HTMLElement>('.archive')?.offsetTop);
  }, true);
}
