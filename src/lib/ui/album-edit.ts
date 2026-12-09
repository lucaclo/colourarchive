// An open album's controls, on the Mac only: Public, Add, Cover and Save under its
// name, and Edit, where the name is a field, each photo has Remove and can be dragged
// (or moved with Alt+arrows), and a bar in the tab bar's place holds Sort (#197),
// Delete album (#198) and Done.
//
// Every change is saved at once through /api/albums, and the page then shows the album
// as the server has it. One that fails leaves the album as it was and says so.

import type { AlbumView } from '../albums';
import { sortAlbum } from '../album-sets';
import { albumFailed, Conflict, postAlbums, showSaveNote } from './album-api';
import { openAlbum, openedAlbum, redrawAlbum } from './album-open';
import { openPicker } from './album-picker';
import { startSortMenu } from './album-sort';
import { offerUndelete } from './album-undelete';
import { titleOf, type CoverTitle } from '../cover-title';
import { openBrush } from './brush-subject';
import { homeCover, homeScroll, homeTitle, replayReveal, showCover } from './cover-photo';
import type { TitleChoice } from './album-picker';
import { startSave } from './save-photos';
import { hideUndoBar, showUndoBar } from './undo-bar';

type Body = { op: string } & Record<string, unknown>;

export function startAlbumEdit() {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const collage = document.getElementById('album-collage');
  if (!collage) return;
  const title = $('cover-title');
  const nameInput = $<HTMLInputElement>('album-name');
  const publicBox = $<HTMLInputElement>('album-public');
  const editBtn = $<HTMLButtonElement>('album-edit');
  const bar = $('album-bar');
  const tabbar = document.getElementById('tabbar');

  /** The album's photos on the page, in order, leaving out any a filter hides. */
  const frames = () => [...collage.querySelectorAll<HTMLElement>('.mcol > .frame')];
  const idOf = (f: HTMLElement) => f.dataset.id ?? '';
  const save = startSave({
    btn: $<HTMLButtonElement>('album-save'),
    photos: () => openedAlbum()?.photos ?? [],
    name: () => openedAlbum()?.name ?? '',
  });

  // ── Saving ──────────────────────────────────────────────────────────────
  // One change at a time, in the order made, each worked out from the album the one
  // before it left. Once the album under this address turns out to be another one
  // (409), nothing more is sent, and the note offers Reload.
  let chain: Promise<unknown> = Promise.resolve();
  let conflict = '';
  function change(make: (a: AlbumView) => Body): Promise<boolean> {
    const asked = openedAlbum();
    const run = chain.then(async () => {
      const now = openedAlbum();
      const a = now?.created === asked?.created ? now : asked;
      if (!a) return false;
      const here = () => openedAlbum()?.created === a.created;
      try {
        if (conflict === a.created) throw new Conflict();
        const { album } = await postAlbums({ ...make(a), slug: a.slug, created: a.created });
        if (album && here()) redrawAlbum(album);
        return true;
      } catch (err) {
        console.warn('[album] not saved', err);
        if (err instanceof Conflict) conflict = a.created;
        if (here()) redrawAlbum(a);
        albumFailed(err);
        return false;
      }
    });
    chain = run;
    return run;
  }
  const order = (ids: string[]) => {
    // "Sorted · Undo" holds the order from before: another change makes that the wrong one.
    hideUndoBar();
    return change(() => ({ op: 'order', ids }));
  };

  // ── What follows the album ──────────────────────────────────────────────
  let editing = '';
  function sync() {
    const a = openedAlbum();
    if (editing && editing !== a?.created) setEditing(false);
    for (const f of document.querySelectorAll('.archive .album-tool')) if (!a?.photos.includes(idOf(f.closest<HTMLElement>('.frame')!))) untool(f);
    $('bm-cover').hidden = Boolean(a); // the home page's; an album has its own
    if (!a) return;
    publicBox.checked = a.public;
    for (const id of ['album-cover', 'album-save', 'album-edit']) $(id).hidden = !a.count && id !== 'album-edit';
    $('album-sort').hidden = a.count < 2;
    if (document.activeElement !== nameInput) nameInput.value = a.name;
    save.reset();
    if (editing) for (const id of a.photos) tool(id);
  }
  addEventListener('album', sync);

  // ── Edit ────────────────────────────────────────────────────────────────
  function tool(id: string) {
    const f = document.querySelector<HTMLElement>(`.archive .frame[data-id="${CSS.escape(id)}"]`);
    if (!f || f.querySelector('.album-tool')) return;
    // A group with a button in it now, not a button itself.
    f.setAttribute('role', 'group');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'album-tool';
    b.textContent = 'Remove';
    f.append(b);
  }
  function untool(b: Element) {
    b.closest('.frame')!.setAttribute('role', 'button');
    b.remove();
  }
  function setEditing(on: boolean) {
    const was = editing;
    editing = on ? openedAlbum()?.created ?? '' : '';
    document.documentElement.classList.toggle('editing-album', on);
    title.classList.toggle('visually-hidden', on);
    nameInput.hidden = !on;
    bar.hidden = !on;
    if (tabbar) tabbar.inert = on;
    if (!on) document.querySelectorAll('.archive .album-tool').forEach(untool);
    sync();
    if (on) $('album-done').focus({ preventScroll: true });
    else if (was) editBtn.focus({ preventScroll: true });
  }
  editBtn.addEventListener('click', () => setEditing(true));
  $('album-done').addEventListener('click', () => setEditing(false));

  // While editing, a press on a photo is Remove or a drag, never the viewer.
  collage.addEventListener('click', (e) => {
    if (!editing) return;
    e.stopPropagation();
    const f = (e.target as Element).closest('.album-tool')?.closest<HTMLElement>('.frame');
    if (!f) return;
    hideUndoBar();
    const list = frames();
    const at = list.indexOf(f);
    void change(() => ({ op: 'remove', ids: [idOf(f)] })).then(() => (list[at + 1] ?? list[at - 1] ?? $('album-done')).focus({ preventScroll: true }));
  });

  collage.addEventListener('keydown', (e) => {
    const f = e.target as HTMLElement;
    if (!editing || !f.matches('.frame')) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); }
    if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    const by = e.key === 'ArrowLeft' ? -1 : 1;
    hideUndoBar();
    void change((a) => {
      const ids = [...a.photos];
      const at = ids.indexOf(idOf(f));
      if (ids[at + by]) [ids[at], ids[at + by]] = [ids[at + by], ids[at]];
      return { op: 'order', ids };
    });
  });

  startSortMenu((by) => {
    const a = openedAlbum();
    if (!a) return;
    const before = a.photos;
    const sorted = sortAlbum(before.map((id) => {
      const d = document.querySelector<HTMLElement>(`.archive .frame[data-id="${CSS.escape(id)}"]`)!.dataset;
      return { id, rank: Number(d.rank), medium: d.medium, captured: d.captured };
    }), by).map((p) => p.id);
    if (sorted.join() === before.join()) return;
    void order(sorted).then((saved) => { if (saved) showUndoBar({ text: 'Sorted', undo: () => void order(before) }); });
  });

  // ── Drag ────────────────────────────────────────────────────────────────
  // With pointer events, so a finger works too. A mouse lifts a photo once it moves;
  // a finger holds still for a moment first, so a swipe still scrolls the page.
  type Drag = {
    f: HTMLElement; id: number; x0: number; y0: number; x: number; y: number; touch: boolean; started: boolean; timer: number; raf: number;
    /** The photo it last moved past, and where the pointer was then (page coordinates). */
    passed: Element | null; at: { x: number; y: number } | null;
  };
  let drag: Drag | null = null;
  collage.addEventListener('pointerdown', (e) => {
    if (!editing || e.button !== 0 || (e.target as Element).closest('button')) return;
    const f = (e.target as Element).closest<HTMLElement>('.frame');
    if (!f) return;
    drag = { f, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', started: false, timer: 0, raf: 0, passed: null, at: null };
    if (drag.touch) drag.timer = window.setTimeout(begin, 280);
  });
  function begin() {
    if (!drag || drag.started) return;
    drag.started = true;
    drag.f.classList.add('is-dragging');
    const edge = () => {
      if (!drag?.started) return;
      const zone = 72;
      const dy = drag.y < zone ? drag.y - zone : drag.y > innerHeight - zone ? drag.y - (innerHeight - zone) : 0;
      if (dy) {
        scrollBy(0, dy / 4);
        overAt(drag.x, drag.y);
      }
      drag.raf = requestAnimationFrame(edge);
    };
    drag.raf = requestAnimationFrame(edge);
  }
  // Each move reflows the columns, so the photo under a pointer that hasn't moved can
  // change, and moving again would flip back and forth. So after a move it waits: for
  // the pointer (or the page, when it scrolls at the edge) to travel a few px, and for
  // the pointer to leave the photo it just moved past by a few px more.
  const SETTLE = 8;
  const MARGIN = 6;
  function overAt(x: number, y: number) {
    if (!drag) return;
    const py = y + scrollY;
    if (drag.at && Math.hypot(x - drag.at.x, py - drag.at.y) < SETTLE) return;
    if (drag.passed) {
      const r = drag.passed.getBoundingClientRect();
      if (x > r.left - MARGIN && x < r.right + MARGIN && y > r.top - MARGIN && y < r.bottom + MARGIN) return;
      drag.passed = null;
    }
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('.frame');
    if (!el || el === drag.f || !collage!.contains(el)) return;
    const list = frames();
    const past = list.indexOf(drag.f) < list.indexOf(el);
    el.parentNode!.insertBefore(drag.f, past ? el.nextSibling : el);
    drag.passed = el;
    drag.at = { x, y: py };
  }
  function finish() {
    if (!drag) return;
    const d = drag;
    drag = null;
    clearTimeout(d.timer);
    if (!d.started) return;
    cancelAnimationFrame(d.raf);
    d.f.classList.remove('is-dragging');
    void order(frames().map(idOf));
  }
  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.started) {
      const moved = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0);
      if (drag.touch) { if (moved > 10) { clearTimeout(drag.timer); drag = null; } }
      else if (moved > 5) begin();
      return;
    }
    e.preventDefault();
    overAt(e.clientX, e.clientY);
  });
  document.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.id) finish(); });
  document.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) finish(); });
  // Once a finger has lifted a photo, its moves drag rather than scroll.
  document.addEventListener('touchmove', (e) => { if (drag?.started && e.cancelable) e.preventDefault(); }, { passive: false });
  // Nor may the browser drag the picture itself, which would cancel ours.
  for (const type of ['contextmenu', 'dragstart']) collage.addEventListener(type, (e) => { if (editing) e.preventDefault(); });

  // ── Its name, Public, Add, Cover and Delete ─────────────────────────────
  nameInput.addEventListener('keydown', (e) => {
    e.stopPropagation(); // the page's own keys
    if (e.key === 'Escape') nameInput.value = openedAlbum()?.name ?? '';
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    nameInput.blur();
  });
  nameInput.addEventListener('blur', () => {
    const name = nameInput.value.trim();
    const old = openedAlbum()?.name ?? '';
    if (!name || name === old) nameInput.value = old;
    else void change(() => ({ op: 'rename', name }));
  });
  publicBox.addEventListener('change', () => {
    const value = publicBox.checked;
    void change(() => ({ op: 'public', value }));
  });
  $('album-add').addEventListener('click', () => {
    const a = openedAlbum();
    if (a) openPicker({ has: a.photos, add: (ids) => change(() => ({ op: 'add', ids })) });
  });
  $('album-cover').addEventListener('click', () => {
    const a = openedAlbum();
    if (a) {
      openPicker({
        from: a.photos, cover: a.cover, pick: (id) => change(() => ({ op: 'cover', id })),
        scroll: scrollFor(a.cover, Boolean(a.coverScroll), (on) => change(() => ({ op: 'coverScroll', value: on }))),
        title: titleFor(a.cover, titleOf(a), (t) => change(() => ({ op: 'coverTitle', ...t }))),
      });
    }
  });
  $('album-delete').addEventListener('click', async () => {
    const a = openedAlbum();
    if (!a) return;
    try {
      await chain;
      await postAlbums({ op: 'delete', slug: a.slug, created: a.created });
      openAlbum(null);
      offerUndelete(a);
    } catch (err) {
      console.warn('[album] not deleted', err);
      albumFailed(err);
    }
  });

  // ── The home page's Cover, in the brand menu ────────────────────────────
  $('bm-cover').addEventListener('click', () => {
    $('brand').focus({ preventScroll: true }); // where closing the picker comes back to: the menu has gone
    openPicker({
      from: everyPhoto(), cover: homeCover(), pick: setHomeCover, clear: () => setHomeCover(null),
      scroll: scrollFor(homeCover(), homeScroll(), setHomeScroll),
      title: titleFor(homeCover(), homeTitle(), setHomeTitle),
    });
  });
  /** A moving cover's title choice: offered only for a moving cover, and not under Reduce Motion. */
  function titleFor(id: string | null, now: CoverTitle, set: (t: Partial<CoverTitle>) => Promise<boolean>): TitleChoice | undefined {
    const frame = id === null ? null : document.querySelector<HTMLElement>(`.archive .frame[data-id="${CSS.escape(id)}"]`);
    if (!frame?.hasAttribute('data-loops') || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    return { now, set, brush: () => openBrush(frame, replayReveal) };
  }
  async function setHomeTitle(t: Partial<CoverTitle>): Promise<boolean> {
    try {
      const res = await fetch('/api/cover', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(t) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { title } = (await res.json()) as { title: CoverTitle };
      const box = $('cover-photo');
      if (title.mode === 'auto') delete box.dataset.homeMode;
      else box.dataset.homeMode = title.mode;
      if (title.reveal === 'slide') delete box.dataset.homeReveal;
      else box.dataset.homeReveal = title.reveal;
      if (!openedAlbum()) showCover(homeCover(), homeScroll(), homeTitle());
      return true;
    } catch (err) {
      console.warn('[cover] not saved', err);
      showSaveNote('');
      return false;
    }
  }
  /** Plays as you scroll: offered only for a moving cover, and not under Reduce Motion. */
  function scrollFor(id: string | null, on: boolean, set: (on: boolean) => Promise<boolean>) {
    const moving = id !== null && document.querySelector(`.archive .frame[data-id="${CSS.escape(id)}"]`)?.hasAttribute('data-loops');
    return moving && !matchMedia('(prefers-reduced-motion: reduce)').matches ? { on, set } : undefined;
  }
  async function setHomeScroll(on: boolean): Promise<boolean> {
    try {
      const res = await fetch('/api/cover', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ scroll: on }) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const box = $('cover-photo');
      if (on) box.dataset.homeScroll = '';
      else delete box.dataset.homeScroll;
      if (!openedAlbum()) showCover(homeCover(), on, homeTitle());
      return true;
    } catch (err) {
      console.warn('[cover] not saved', err);
      showSaveNote('');
      return false;
    }
  }
  const everyPhoto = () => [...document.querySelectorAll<HTMLElement>('.archive .frame')]
    .sort((x, y) => Number(x.dataset.rank) - Number(y.dataset.rank)).map(idOf);
  async function setHomeCover(id: string | null) {
    try {
      const res = await fetch('/api/cover', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      $('cover-photo').dataset.home = id ?? '';
      if (!openedAlbum()) showCover(id, homeScroll(), homeTitle());
    } catch (err) {
      console.warn('[cover] not saved', err);
      showSaveNote('');
    }
  }

  sync();
}
