// The brand menu (replica/albums/plan.md): the top-left "Colour Archive"
// opens a menu of All photos, each album, and on the Mac Cover (album-edit.ts) and
// "New album", which turns
// into a name field in place; Enter makes the album and opens it (album-open.ts).
// index.astro renders the list. All photos is #to-top, so the page's own script
// still scrolls it back to the top; this module only opens, closes and steers
// the menu. Without the menu (the published copy with no public albums) the
// brand is a plain #to-top button again and none of this runs.

import { postAlbums, reasonOf, showSaveNote } from './album-api';
import { openAlbum } from './album-open';
import { blinkThen } from './menu-blink';

export function startBrandMenu() {
  const btn = document.getElementById('brand') as HTMLButtonElement | null;
  const pop = document.getElementById('brand-pop');
  const menu = document.getElementById('brand-menu');
  const wrap = btn?.closest<HTMLElement>('.brand-wrap');
  if (!btn || !pop || !menu || !wrap) return;
  const newItem = document.getElementById('bm-new') as HTMLButtonElement | null;
  const field = document.getElementById('bm-field') as HTMLInputElement | null;

  const items = () => [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter((el) => !el.hidden);
  let openNow = false;
  let hideTimer = 0;

  function open(at: 'first' | 'last') {
    if (openNow) return;
    openNow = true;
    clearTimeout(hideTimer);
    pop!.hidden = false;
    btn!.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => pop!.classList.add('show'));
    const list = items();
    (at === 'first' ? list[0] : list[list.length - 1])?.focus({ preventScroll: true });
  }
  function close(returnFocus: boolean) {
    if (!openNow) return;
    openNow = false;
    revertField(false);
    pop!.classList.remove('show');
    btn!.setAttribute('aria-expanded', 'false');
    hideTimer = window.setTimeout(() => { pop!.hidden = true; }, 160);
    if (returnFocus) btn!.focus({ preventScroll: true });
  }

  // "New album" becomes the name field where it stood, and back.
  function startNew() {
    if (!field || !newItem) return;
    field.value = '';
    field.readOnly = false;
    field.hidden = false;
    field.focus();
    newItem.hidden = true;
  }
  function revertField(focusItem: boolean) {
    if (!field || !newItem || field.hidden) return;
    newItem.hidden = false;
    if (focusItem) newItem.focus();
    field.hidden = true;
    field.value = '';
    field.readOnly = false;
  }
  field?.addEventListener('keydown', async (e) => {
    // Typing is the field's own: the page's shortcuts (i, f, arrows…) never see it.
    e.stopPropagation();
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const name = field.value.trim();
    if (!name || field.readOnly) return;
    field.readOnly = true;
    try {
      const { album } = await postAlbums({ op: 'create', name });
      if (!album) throw new Error('no album in the reply');
      close(true);
      openAlbum(album);
    } catch (err) {
      console.warn('[albums] not created', err);
      field.readOnly = false;
      showSaveNote(reasonOf(err));
    }
  });

  btn.addEventListener('click', () => (openNow ? close(false) : open('first')));
  btn.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    // The page's own arrows step through the chapters; here they open the menu.
    e.preventDefault();
    e.stopPropagation();
    open(e.key === 'ArrowUp' ? 'last' : 'first');
  });
  menu.addEventListener('click', (e) => {
    const item = (e.target as Element).closest<HTMLElement>('[role="menuitem"]');
    if (!item) return;
    if (item === newItem) { startNew(); return; }
    // All photos scrolls to the top (index.astro's #to-top); an album opens in place.
    // The row blinks, then the menu goes; focus comes back to the brand unless
    // the row sent it somewhere (Cover's picker).
    blinkThen(item, () => close(pop.contains(document.activeElement)));
  });
  document.addEventListener('click', (e) => {
    if (openNow && !wrap.contains(e.target as Node)) close(false);
  });
  // Focus that leaves for somewhere else on the page (Tab) closes it. A null
  // target is not a leave: Safari moves focus nowhere when a button is clicked.
  wrap.addEventListener('focusout', (e) => {
    const to = e.relatedTarget as Node | null;
    if (openNow && to && !wrap.contains(to)) close(false);
  });
  // Scrolling down slides the top bar away; the menu goes with it.
  const bar = document.getElementById('topbar');
  // "New album" from ⌘K (#201), on this page or another: /#new-album.
  function newFromLink() {
    if (location.hash !== '#new-album') return;
    history.replaceState(history.state, '', location.pathname + location.search);
    if (!newItem) return;
    bar?.classList.remove('hidden');
    open('last');
    startNew();
  }
  addEventListener('hashchange', newFromLink);
  newFromLink();
  if (bar) new MutationObserver(() => { if (bar.classList.contains('hidden')) close(false); }).observe(bar, { attributes: true, attributeFilter: ['class'] });

  // Ahead of the page's own keys, which would step the chapters on an arrow.
  addEventListener('keydown', (e) => {
    if (!openNow) return;
    const active = document.activeElement;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (field && active === field) revertField(true);
      else close(true);
      return;
    }
    if (!(active instanceof HTMLElement) || !menu.contains(active)) return;
    if (e.key === 'Tab') { close(false); return; }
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
}
