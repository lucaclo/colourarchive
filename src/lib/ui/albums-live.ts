// The Archive keeps up with its albums. The brand menu, the cover row, "Not in
// an album" and ⌘K are drawn on the server; after a change made on this page
// (Select, the lightbox's Album menu, the results tray) the page is asked for
// again and those parts are taken from it, so there is one place that draws them.

import { CHANGED } from './album-api';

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

    const row = fresh.querySelector('.cover-albums');
    const old = document.querySelector('.cover-albums');
    if (row && old) old.replaceChildren(...row.childNodes);
    else if (row) document.getElementById('cover-spectrum')?.after(row);
    else old?.remove();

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
