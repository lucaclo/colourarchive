// "Album deleted · Undo" (#198). Delete album takes one press and goes back to the
// whole Archive, where Undo puts the album back as it was: the server keeps it a couple
// of minutes (lib/albums.ts).

import { albumFailed, postAlbums } from './album-api';
import { showUndoBar } from './undo-bar';

export function offerUndelete({ slug, created }: { slug: string; created: string }) {
  const undo = showUndoBar({
    text: 'Album deleted',
    undo() {
      // The brand menu and the cover's row follow by themselves (albums-live.ts).
      postAlbums({ op: 'restore', slug, created }).catch((err) => {
        console.warn('[albums] not put back', err);
        albumFailed(err);
      });
    },
    // Focus was on Undo, which is about to go: to the Archive's title. Anywhere
    // else, it's where the person put it.
    gone() { if (document.activeElement === undo) document.getElementById('brand')?.focus({ preventScroll: true }); },
  });
  undo.focus({ preventScroll: true });
}
