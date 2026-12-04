// "New album" in the results tray (#194): the photos a colour or a search found,
// in the tray's order, kept as an album. It is a copy: photos added to the
// archive later don't join it. index.astro says which photos those are, on the
// button itself (data-ids, data-q, data-colours). Mac only.

import { colourAlbumName } from '../album-sets';
import { albumFailed, postAlbums } from './album-api';
import { openAlbum } from './album-open';

export function startTrayAlbum() {
  const btn = document.getElementById('cf-tray-album') as HTMLButtonElement | null;
  const field = document.getElementById('cf-tray-name') as HTMLInputElement | null;
  if (!btn || !field) return;

  const suggest = () => btn.dataset.q || colourAlbumName(
    (btn.dataset.colours ?? '').split(' ').filter(Boolean),
    [...document.querySelectorAll<HTMLElement>('.cf-sug')].map((s) => ({ name: s.title, hex: s.dataset.hex ?? '' })),
  );
  const shut = (focus: boolean) => {
    if (field.hidden) return;
    field.hidden = true;
    field.readOnly = false;
    btn.hidden = !btn.dataset.ids;
    if (focus) btn.focus();
  };

  btn.addEventListener('click', () => {
    field.value = suggest().slice(0, field.maxLength);
    field.hidden = false;
    field.focus();
    field.select();
    btn.hidden = true;
  });
  // Other results, so it isn't these photos being named any more.
  btn.addEventListener('reset', () => shut(false));
  field.addEventListener('keydown', async (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); shut(true); return; }
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const name = field.value.trim();
    if (!name || field.readOnly) return;
    field.readOnly = true;
    try {
      const { album } = await postAlbums({ op: 'create', name, photos: (btn.dataset.ids ?? '').split(' ').filter(Boolean) });
      if (!album) throw new Error('no album in the reply');
      shut(false);
      openAlbum(album);
    } catch (err) {
      console.warn('[albums] not created', err);
      field.readOnly = false;
      albumFailed(err);
    }
  });
}
