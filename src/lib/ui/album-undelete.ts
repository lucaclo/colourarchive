// "Album deleted · Undo" (#198). Delete album takes one press and goes back to the
// Archive, where Undo puts the album back whole: the server keeps it a couple of
// minutes (lib/albums.ts).

import { albumFailed, postAlbums } from './album-api';
import { showUndoBar } from './undo-bar';

const KEY = 'album-deleted';

/** The album just deleted, for the Archive to offer back. */
export function rememberDeleted(slug: string, created: string) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ slug, created })); } catch { /* no Undo, then */ }
}

export function offerUndelete() {
  let gone: { slug: string; created: string };
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return;
    sessionStorage.removeItem(KEY);
    gone = JSON.parse(raw);
  } catch {
    return;
  }
  const undo = showUndoBar({
    text: 'Album deleted',
    undo() {
      // The brand menu and the cover's row follow by themselves (albums-live.ts).
      postAlbums({ op: 'restore', ...gone }).catch((err) => {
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
