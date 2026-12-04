// The Archive keeps up with its albums. The brand menu, "Not in an
// album" and ⌘K are drawn on the server; after a change made on this page
// (Select, the lightbox's Album menu, the results tray) the page is asked for
// again and those parts are taken from it, so there is one place that draws them.

import type { AlbumView } from '../albums';
import { CHANGED } from './album-api';
import { openedAlbum, redrawAlbum } from './album-open';

export function startAlbumsLive() {
  let ticket = 0;
  addEventListener(CHANGED, () => {
    const mine = ++ticket;
    void fetch('/', { cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((html) => { if (mine === ticket) take(new DOMParser().parseFromString(html, 'text/html')); })
      .catch((err) => console.warn('[albums] the page wasn’t refreshed', err));
  });

  function take(fresh: Document) {
    const menu = document.getElementById('brand-menu');
    const cover = document.getElementById('to-top');
    if (menu && cover) {
      for (const el of menu.querySelectorAll('.bm-album')) el.remove();
      cover.after(...fresh.querySelectorAll('#brand-menu .bm-album'));
    }

    // The open album, if the photo viewer or Select put photos in it or took one out.
    const open = openedAlbum();
    const item = open && menu?.querySelector<HTMLElement>(`.bm-album[data-slug="${CSS.escape(open.slug)}"]`);
    const album: AlbumView | null = item ? JSON.parse(item.dataset.album!) : null;
    if (album?.created === open?.created && album && album.photos.join() !== open?.photos.join()) redrawAlbum(album);

    const data = document.getElementById('cmdk-data');
    const freshData = fresh.getElementById('cmdk-data');
    if (data && freshData) data.textContent = freshData.textContent;

    const now = fresh.getElementById('bm-loose');
    const loose = document.getElementById('bm-loose');
    if (!now || !loose) return;
    loose.hidden = now.hidden;
    const count = loose.querySelector('.bm-count');
    if (count) count.textContent = now.querySelector('.bm-count')?.textContent ?? '';
    const ids = new Set([...fresh.querySelectorAll<HTMLElement>('.archive .frame[data-loose]')].map((f) => f.dataset.id));
    for (const f of document.querySelectorAll<HTMLElement>('.archive .frame')) f.toggleAttribute('data-loose', ids.has(f.dataset.id));
    // index.astro lays the photos out again when the filter is on.
    dispatchEvent(new Event('albums:loose'));
  }
}
