// "Album…" on Add & remove (#195): in the selection bar, for everything selected,
// and on a new arrival's row. Choosing an album adds the photos to it and never
// takes them out of another; "New album" turns into the name field in place.
//
// Each is a <select data-album-select>: the bar's is drawn by the server with every
// album in it, and the page's inline script copies it for each arrival, with
// data-album-for naming the photo.

import type { AlbumView } from '../albums';
import { albumFailed, postAlbums } from './album-api';

const NEW = '+';

const photosFor = (sel: HTMLSelectElement) => (sel.dataset.albumFor
  ? [sel.dataset.albumFor]
  : [...document.querySelectorAll<HTMLElement>('#grid .cell.selected')].flatMap((c) => c.dataset.id ?? []));

export function startAlbumSelect() {
  // Every list on the page gains the new album, at the top, as the server draws them.
  function list(a: AlbumView) {
    for (const sel of document.querySelectorAll<HTMLSelectElement>('[data-album-select]')) {
      const o = new Option(a.name, a.slug);
      o.dataset.created = a.created;
      sel.add(o, 1);
    }
  }

  async function add(sel: HTMLSelectElement) {
    const o = sel.selectedOptions[0];
    const ids = photosFor(sel);
    if (!o || !ids.length) return;
    sel.disabled = true;
    try {
      await postAlbums({ op: 'add', slug: o.value, created: o.dataset.created, ids });
    } catch (err) {
      console.warn('[albums] not added', err);
      albumFailed(err);
    }
    sel.disabled = false;
    sel.value = '';
  }

  function name(sel: HTMLSelectElement) {
    const field = document.createElement('input');
    field.type = 'text';
    field.className = 'field album-new';
    field.maxLength = 60;
    field.placeholder = 'Album name';
    field.setAttribute('aria-label', 'Album name');
    field.autocomplete = 'off';
    field.spellcheck = false;
    field.enterKeyHint = 'done';
    const shut = (focus: boolean) => {
      if (!field.isConnected) return;
      sel.value = '';
      sel.hidden = false;
      if (focus) sel.focus();
      field.remove();
    };
    field.addEventListener('blur', () => { if (!field.value.trim()) shut(false); });
    field.addEventListener('keydown', async (e) => {
      e.stopPropagation(); // Escape clears the selection, on the page
      if (e.key === 'Escape') { e.preventDefault(); shut(true); return; }
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      const ids = photosFor(sel);
      const called = field.value.trim();
      if (!called || !ids.length || field.readOnly) return;
      field.readOnly = true;
      try {
        const { album } = await postAlbums({ op: 'create', name: called, photos: ids });
        if (album) list(album);
        shut(true);
      } catch (err) {
        console.warn('[albums] not created', err);
        field.readOnly = false;
        albumFailed(err);
      }
    });
    sel.hidden = true;
    sel.after(field);
    field.focus();
  }

  document.addEventListener('change', (e) => {
    const sel = e.target as HTMLSelectElement;
    if (!sel.matches?.('select[data-album-select]')) return;
    if (sel.value === NEW) name(sel);
    else void add(sel);
  });
}
