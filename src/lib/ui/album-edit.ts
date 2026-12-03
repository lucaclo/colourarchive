// The album page's controls on the Mac (replica/albums/plan.md): Public, Add
// (the picker), and edit mode, where each photo gets Cover and Remove, drag or
// Alt+arrows reorder, Sort sets the order by colour or date (#197), the title is
// renamed in place, and "Delete album" goes back to the Archive, which offers
// Undo (#198). Every change is saved at once through /api/albums; one that fails
// is undone and says so in a corner note.
//
// Never loaded on the published copy, which has none of these elements.

import type { AlbumView } from '../albums';
import { colourShares, sortAlbum } from '../album-sets';
import { Conflict, getAlbums, postAlbums, reasonOf, showConflictNote, showSaveNote } from './album-api';
import { startSortMenu } from './album-sort';
import { rememberDeleted } from './album-undelete';
import { startSave } from './save-photos';
import { hideUndoBar, showUndoBar } from './undo-bar';

type Body = Record<string, unknown>;

export function startAlbumEdit(root: HTMLElement) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
  const slug = root.dataset.slug ?? '';
  const collage = $('album-collage');
  const editBtn = $<HTMLButtonElement>('album-edit');
  const title = $('album-title');
  const nameInput = $<HTMLInputElement>('album-name');
  const count = $('album-count');
  const publicBox = $<HTMLInputElement>('album-public');
  const empty = $('album-empty');
  const coverEl = $('album-cover');
  const strip = $('album-strip');
  const sortBox = $('album-sortbox');
  const saveBtn = $<HTMLButtonElement>('album-save');
  const foot = $('album-foot');
  const del = $<HTMLButtonElement>('album-delete');
  const picker = $('album-picker');
  const pkBody = $('pk-body');
  const pkAdd = $<HTMLButtonElement>('pk-add');
  const pkClose = $<HTMLButtonElement>('pk-close');
  const pkItems = document.getElementById('pk-items') as HTMLTemplateElement | null;
  if (!collage || !editBtn || !title || !nameInput || !count || !empty) return;

  const frames = () => [...collage.querySelectorAll<HTMLElement>('.frame')];
  const ids = () => frames().map((f) => f.dataset.id ?? '');

  const saver = saveBtn && startSave({ btn: saveBtn, photos: ids, name: () => name });

  // ── Saving ──────────────────────────────────────────────────────────────
  // One request at a time, in the order made, so a quick run of moves lands
  // in the order you made them. Each names the album by slug and by when it
  // was made, so a page left open on a deleted album can't change another one
  // made since under the same name: that answers 409, and from then on nothing
  // is sent and the note offers Reload, as the Book does.
  //
  // A change that fails is undone at once; then, once the queue is empty, the
  // page takes the server's word for all of it (resync), since a change
  // queued behind the failed one was made on top of it.
  const created = root.dataset.created ?? '';
  let chain: Promise<unknown> = Promise.resolve();
  let pending = 0;
  let sent = 0;
  let stale = false;
  let conflict = false;
  function send(body: Body): Promise<unknown> {
    // "Sorted · Undo" holds the order from before: another change to it makes that the wrong one.
    if (body.op === 'order' || body.op === 'remove' || body.op === 'add') hideUndoBar();
    pending++;
    sent++;
    const run = chain.then(() => (conflict ? Promise.reject(new Conflict('Changed elsewhere')) : postAlbums({ ...body, slug, created })));
    chain = run
      .then(() => {}, (err) => { if (err instanceof Conflict) conflict = true; else stale = true; })
      .then(() => {
        pending--;
        if (!pending && stale && !conflict) { stale = false; void resync(); }
      });
    return run;
  }
  function failed(err: unknown) {
    if (err instanceof Conflict) showConflictNote();
    else showSaveNote(reasonOf(err));
  }
  async function save(body: Body, undo: () => void): Promise<boolean> {
    try {
      await send(body);
      return true;
    } catch (err) {
      console.warn('[album] not saved', body.op, err);
      undo();
      failed(err);
      return false;
    }
  }

  // Every photo the page drew, so a resync can put back one a failed Remove took away.
  const drawn = new Map(frames().map((f) => [f.dataset.id ?? '', f]));
  async function resync() {
    const mark = sent;
    let view: AlbumView | undefined;
    try {
      view = (await getAlbums()).find((a) => a.slug === slug);
    } catch (err) {
      console.warn('[album] could not check the album', err);
      return; // the undo has already put the page back
    }
    // Changed again meanwhile: check once that has gone through too.
    if (sent !== mark) {
      if (pending) stale = true;
      else void resync();
      return;
    }
    if (!view || view.created !== created) {
      conflict = true;
      showConflictNote();
      return;
    }
    const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.frame');
    const order = view.photos.filter((id) => drawn.has(id));
    const keep = new Set(order);
    for (const f of frames()) if (!keep.has(f.dataset.id ?? '')) f.remove();
    for (const id of order) {
      const f = drawn.get(id)!;
      if (editing) addTools(f);
      else dropTools(f);
      collage!.append(f);
    }
    if (focused?.isConnected) focused.focus({ preventScroll: true });
    chosenCover = view.cover ?? '';
    if (publicBox) publicBox.checked = view.public;
    if (view.name !== name) {
      name = view.name;
      title!.textContent = view.name;
      document.title = `${view.name} — Colour Archive`;
      if (document.activeElement !== nameInput) nameInput!.value = view.name;
    }
    sync();
  }

  // ── Count, colours, empty state and cover follow the photos ─────────────
  let editing = false;
  let chosenCover = root.dataset.cover ?? '';
  function sync() {
    const list = frames();
    if (chosenCover && !list.some((f) => f.dataset.id === chosenCover)) chosenCover = '';
    const shown = list.find((f) => f.dataset.id === chosenCover) ?? list[0];
    for (const f of list) f.querySelector('[data-act="cover"]')?.setAttribute('aria-pressed', String(f === shown));
    count!.textContent = String(list.length);
    empty!.hidden = list.length > 0;
    if (strip) {
      const colours = (strip.dataset.colours ?? '').split(';');
      strip.hidden = !list.length;
      strip.replaceChildren(...colourShares(list.map((f) => Number(f.dataset.ci))).map(({ chapter, count: n }) => {
        const part = document.createElement('span');
        part.style.background = colours[chapter] ?? '';
        part.style.flexGrow = String(n);
        return part;
      }));
    }
    if (saveBtn) saveBtn.hidden = editing || !list.length;
    saver?.reset();
    if (sortBox) sortBox.hidden = !editing || list.length < 2;
    if (!coverEl) return;
    coverEl.hidden = !shown;
    if (!shown || coverEl.dataset.id === shown.dataset.id) return;
    const w = Number(shown.dataset.w) || 1;
    const h = Number(shown.dataset.h) || 1;
    coverEl.dataset.id = shown.dataset.id;
    coverEl.style.setProperty('--frame-bg', shown.style.getPropertyValue('--frame-bg'));
    coverEl.style.aspectRatio = `${w}/${h}`;
    coverEl.style.width = `min(100%, calc(70vh * ${(w / h).toFixed(4)}))`;
    const ph = coverEl.querySelector<HTMLImageElement>('img.ph');
    const from = shown.querySelector<HTMLImageElement>('img.ph');
    if (ph && from) ph.src = from.src;
    const img = coverEl.querySelector<HTMLImageElement>('img.photo');
    if (img) {
      img.classList.remove('loaded');
      img.srcset = shown.dataset.set ?? '';
      img.src = shown.dataset.full ?? '';
      img.width = w;
      img.height = h;
      img.addEventListener('load', () => img.classList.add('loaded'), { once: true });
    }
  }

  // ── Edit mode ───────────────────────────────────────────────────────────
  const label = editBtn.querySelector('.btn-label');
  const EDIT_KEY = `album-editing:${slug}`;

  function tool(act: string, text: string): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'album-tool';
    b.dataset.act = act;
    b.textContent = text;
    return b;
  }
  function addTools(f: HTMLElement) {
    if (f.querySelector('.album-tools')) return;
    // A group of two buttons now, not a button itself: a button can't hold buttons.
    f.setAttribute('role', 'group');
    const bar = document.createElement('div');
    bar.className = 'album-tools';
    const cover = tool('cover', 'Cover');
    cover.setAttribute('aria-pressed', 'false');
    bar.append(cover, tool('remove', 'Remove'));
    f.append(bar);
  }
  function dropTools(f: HTMLElement) {
    f.querySelector('.album-tools')?.remove();
    f.setAttribute('role', 'button');
  }

  function setEditing(on: boolean) {
    editing = on;
    root.classList.toggle('is-editing', on);
    if (label) label.textContent = on ? 'Done' : 'Edit';
    editBtn!.classList.toggle('btn-ghost', !on);
    editBtn!.classList.toggle('btn-primary', on);
    editBtn!.classList.toggle('is-done', on);
    if (foot) foot.hidden = !on;
    title!.classList.toggle('visually-hidden', on);
    nameInput!.hidden = !on;
    nameInput!.value = name;
    for (const f of frames()) (on ? addTools : dropTools)(f);
    sync();
  }
  editBtn.addEventListener('click', () => setEditing(!editing));

  // Cover and Remove.
  collage.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-act]');
    const f = b?.closest<HTMLElement>('.frame');
    if (!b || !f || !editing) return;
    if (b.dataset.act === 'cover') setCover(f);
    else removeFrame(f);
  });

  function setCover(f: HTMLElement) {
    const before = chosenCover;
    chosenCover = f.dataset.id ?? '';
    sync();
    void save({ op: 'cover', id: chosenCover }, () => { chosenCover = before; sync(); });
  }

  function removeFrame(f: HTMLElement) {
    const list = frames();
    const at = list.indexOf(f);
    const after = f.nextElementSibling;
    const next = list[at + 1] ?? list[at - 1];
    f.remove();
    sync();
    if (next) next.focus({ preventScroll: true });
    else document.querySelector<HTMLElement>('#album-empty [data-album-add]')?.focus();
    void save({ op: 'remove', ids: [f.dataset.id] }, () => {
      collage!.insertBefore(f, after && after.parentNode === collage ? after : null);
      sync();
    });
  }

  // Reorder: every change is saved with the whole order.
  function restore(order: string[]) {
    const byId = new Map(frames().map((f) => [f.dataset.id, f]));
    for (const id of order) {
      const f = byId.get(id);
      if (f) collage!.append(f);
    }
    sync();
  }
  function saveOrder(before: string[]) {
    const now = ids();
    if (now.join() === before.join()) return;
    sync();
    void save({ op: 'order', ids: now }, () => restore(before));
  }
  // Sort: the same order change, with the one before it a press away.
  startSortMenu((by) => {
    const before = ids();
    const byId = new Map(frames().map((f) => [f.dataset.id ?? '', f]));
    const sorted = sortAlbum(frames().map((f) => ({
      id: f.dataset.id ?? '', rank: Number(f.dataset.rank), medium: f.dataset.medium, captured: f.dataset.captured,
    })), by).map((p) => p.id);
    if (sorted.join() === before.join()) return;
    slide(() => { for (const id of sorted) collage!.append(byId.get(id)!); });
    saveOrder(before);
    showUndoBar({
      text: 'Sorted',
      undo() {
        slide(() => restore(before));
        saveOrder(sorted);
      },
    });
  });
  /** Photos slide from where they were to where `change` puts them. */
  function slide(change: () => void) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
    const from = new Map(frames().map((f) => [f, f.getBoundingClientRect()]));
    change();
    const near = (r: DOMRect) => r.bottom > -innerHeight && r.top < 2 * innerHeight;
    for (const [f, a] of from) {
      const b = f.getBoundingClientRect();
      const x = a.left - b.left;
      const y = a.top - b.top;
      if ((!x && !y) || (!near(a) && !near(b))) continue;
      f.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    }
  }

  function moveBy(f: HTMLElement, d: number) {
    const list = frames();
    const at = list.indexOf(f);
    const to = list[at + d];
    if (!to) return;
    const before = ids();
    collage!.insertBefore(f, d < 0 ? to : to.nextSibling);
    f.focus({ preventScroll: true });
    f.scrollIntoView({ block: 'nearest' });
    saveOrder(before);
  }
  collage.addEventListener('keydown', (e) => {
    if (!editing || !e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    const f = e.target as HTMLElement;
    if (!f.matches?.('.frame')) return;
    e.preventDefault();
    moveBy(f, e.key === 'ArrowLeft' ? -1 : 1);
  });

  // Drag, with pointer events so a finger works too. A mouse lifts a photo
  // once it moves; a finger holds still for a moment first, so a swipe still
  // scrolls the page.
  type Drag = {
    f: HTMLElement; id: number; x0: number; y0: number; x: number; y: number; touch: boolean; started: boolean; timer: number; before: string[]; raf: number;
    /** The photo it last moved past, and where the pointer was then (page coordinates). */
    passed: Element | null; at: { x: number; y: number } | null;
  };
  let drag: Drag | null = null;
  collage.addEventListener('pointerdown', (e) => {
    if (!editing || e.button !== 0 || (e.target as Element).closest('button')) return;
    const f = (e.target as Element).closest<HTMLElement>('.frame');
    if (!f) return;
    drag = { f, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', started: false, timer: 0, before: ids(), raf: 0, passed: null, at: null };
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
  // Each move reflows the columns, so the photo under a pointer that hasn't
  // moved can change, and moving again would flip back and forth. So after a
  // move it waits: for the pointer (or the page, when it scrolls at the edge)
  // to travel a few px, and for the pointer to leave the photo it just moved
  // past by a few px more.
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
    const el = document.elementFromPoint(x, y)?.closest('.frame') ?? null;
    if (!el || el === drag.f || !collage!.contains(el)) return;
    const list = frames();
    const from = list.indexOf(drag.f);
    const to = list.indexOf(el as HTMLElement);
    collage!.insertBefore(drag.f, from < to ? el.nextSibling : el);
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
    saveOrder(d.before);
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
  collage.addEventListener('contextmenu', (e) => { if (editing) e.preventDefault(); });

  // ── Rename in place ─────────────────────────────────────────────────────
  let name = title.textContent ?? '';
  let reverting = false;
  function setName(next: string) {
    name = next;
    title!.textContent = next;
    nameInput!.value = next;
    document.title = `${next} — Colour Archive`;
  }
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      nameInput.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      reverting = true;
      nameInput.value = name;
      nameInput.blur();
    }
  });
  nameInput.addEventListener('blur', () => {
    if (reverting) { reverting = false; return; }
    const next = nameInput.value.trim();
    if (!next || next === name) { nameInput.value = name; return; }
    const before = name;
    setName(next);
    void save({ op: 'rename', name: next }, () => setName(before));
  });

  // ── Public ──────────────────────────────────────────────────────────────
  publicBox?.addEventListener('change', () => {
    const value = publicBox.checked;
    void save({ op: 'public', value }, () => { publicBox.checked = !value; });
  });

  // ── Delete album: the Archive offers Undo ───────────────────────────────
  del?.addEventListener('click', async () => {
    del.disabled = true;
    try {
      await send({ op: 'delete' });
      rememberDeleted(slug, created);
      location.href = '/';
    } catch (err) {
      console.warn('[album] not deleted', err);
      del.disabled = false;
      failed(err);
    }
  });

  // ── The picker ──────────────────────────────────────────────────────────
  const picked = new Set<string>();
  let filled = false;
  function syncAdd() {
    if (!pkAdd) return;
    pkAdd.disabled = picked.size === 0;
    pkAdd.textContent = picked.size ? `Add ${picked.size}` : 'Add';
  }
  function openPicker() {
    if (!picker || !pkBody) return;
    if (!filled && pkItems) {
      pkBody.append(pkItems.content.cloneNode(true));
      filled = true;
    }
    // What's in the album now, which a Remove since the page loaded may have changed.
    const have = new Set(ids());
    picked.clear();
    for (const b of pkBody.querySelectorAll<HTMLButtonElement>('.pk-item')) {
      const inside = have.has(b.dataset.id ?? '');
      b.disabled = inside;
      b.setAttribute('aria-checked', String(inside));
    }
    syncAdd();
    picker.hidden = false;
    picker.scrollTop = 0;
    document.documentElement.style.overflow = 'hidden';
  }
  function closePicker() {
    if (!picker || picker.hidden) return;
    picker.hidden = true;
    document.documentElement.style.overflow = '';
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-album-add]')) b.addEventListener('click', openPicker);
  pkClose?.addEventListener('click', closePicker);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !picker || picker.hidden) return;
    e.preventDefault();
    closePicker();
  });
  pkBody?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.pk-item');
    if (!b || b.disabled) return;
    const id = b.dataset.id ?? '';
    const on = !picked.has(id);
    if (on) picked.add(id);
    else picked.delete(id);
    b.setAttribute('aria-checked', String(on));
    syncAdd();
  });
  pkAdd?.addEventListener('click', async () => {
    if (!pkBody || !picked.size) return;
    // In the archive's order, after the photos already there.
    const add = [...pkBody.querySelectorAll<HTMLButtonElement>('.pk-item')].map((b) => b.dataset.id ?? '').filter((id) => picked.has(id));
    pkAdd.disabled = true;
    try {
      await send({ op: 'add', ids: add });
    } catch (err) {
      console.warn('[album] not added', err);
      syncAdd();
      failed(err);
      return;
    }
    // The page draws the new photos itself on reload, in edit mode if it was.
    try { if (editing) sessionStorage.setItem(EDIT_KEY, '1'); } catch { /* fine without */ }
    location.reload();
  });

  // Back from an Add made in edit mode: still in edit mode.
  try {
    if (sessionStorage.getItem(EDIT_KEY)) {
      sessionStorage.removeItem(EDIT_KEY);
      setEditing(true);
    }
  } catch { /* storage refused: start out of edit mode */ }
}
