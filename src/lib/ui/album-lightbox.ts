// The lightbox's Album tool (replica/albums/plan.md), on the Mac only: the Album
// menu (album-menu.ts) for the open photo.
//
// index.astro's script marks the open photo on #lb-img (data-id). This module
// only watches the viewer, so the menu closes when it steps or shuts, as
// Chapter's does. Absent on the published copy, which renders no Album tool.

import { Conflict, reasonOf } from './album-api';
import { startAlbumMenu } from './album-menu';

export function startLightboxAlbums() {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
  const lb = $('lightbox');
  const img = $<HTMLImageElement>('lb-img');
  const btn = $<HTMLButtonElement>('lb-album');
  const box = $('lb-albums');
  if (!lb || !img || !btn || !box) return;

  // The lightbox's own quiet note (#lb-note), as Share uses it.
  const note = $('lb-note');
  const noteText = $('lb-note-text');
  const noteDo = $('lb-note-do');
  let noteTimer = 0;
  function say(text: string) {
    if (!note || !noteText) return;
    noteText.textContent = text;
    if (noteDo) noteDo.hidden = true;
    note.hidden = false;
    clearTimeout(noteTimer);
    noteTimer = window.setTimeout(() => { note.hidden = true; }, 5000);
  }

  const menu = startAlbumMenu({
    box,
    prefix: 'lba',
    btn,
    photos: () => (img.dataset.id ? [img.dataset.id] : []),
    failed(err, what) {
      const why = reasonOf(err);
      say(what === 'read' ? 'Couldn’t read the albums' : err instanceof Conflict ? 'Changed elsewhere' : why ? `Couldn’t save: ${why}` : 'Couldn’t save');
    },
    opening() {
      // A running slideshow would step on and take the menu with it.
      const play = $('lb-play');
      if (play?.getAttribute('aria-pressed') === 'true') play.click();
    },
  });
  if (!menu) return;

  // Stepping to another photo, or closing the viewer, closes it.
  new MutationObserver(() => { if (menu.isOpen) menu.close(box.contains(document.activeElement)); })
    .observe(img, { attributes: true, attributeFilter: ['data-id'] });
  new MutationObserver(() => { if (menu.isOpen && (lb.hidden || !lb.classList.contains('show'))) menu.close(false); })
    .observe(lb, { attributes: true, attributeFilter: ['class', 'hidden'] });
}
