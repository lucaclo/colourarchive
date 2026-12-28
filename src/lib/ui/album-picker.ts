// The sheet photos are picked from: Add ticks any of the Archive's for an album, by
// chapter; Cover takes one, of the album's own or for the home page, with one press. Built from the photos
// already on the page, or from `items` where the page has none (Recolour on Inspiration).
// `data-modal` (modal.ts) keeps the focus inside.

import { setBusy } from './busy';
import type { CoverTitle, RevealStyle, TitleMode } from '../cover-title';
import { tiltSwitch } from './cover-depth';

/** One photo the picker can show: what it reads from an Archive `.frame`. */
export interface PickerItem {
  id: string;
  /** The smallest thumbnail. */
  thumb: string;
  /** `--frame-bg`, shown while the thumbnail loads. */
  bg: string;
  /** What a screen reader says for it. */
  label: string;
  chapter?: string;
  /** Its file name, for a title (Recolour's). */
  file?: string;
  /** Its width over its height, for a print at its own shape (Recolour's contact sheet). */
  ar?: number;
}

type Picker =
  | { /** Already in the album. */ has: string[]; add(ids: string[]): Promise<boolean> }
  | {
      from: string[]; cover: string | null; pick(id: string): Promise<unknown>; /** With None, which takes the cover away. */ clear?(): Promise<unknown>;
      /** Plays as you scroll, in the foot: given only for a moving cover. `set` says whether it saved. */
      scroll?: { on: boolean; set(on: boolean): Promise<boolean> };
      /** How a moving cover treats its title, in the foot: given only for a moving cover. */
      title?: TitleChoice;
      /** The photos to show, where the page has no `.archive .frame` of its own. */
      items?: PickerItem[];
      /** Under chapter headings, as Add shows them. */
      byChapter?: boolean;
      /** The sheet's name for a screen reader, for a pick that isn't a cover (then no cover switches in the foot); Cover without one. */
      label?: string;
    };

/** The cover's title choice; `set` says whether it saved; `brush` marks its subject by hand. */
export interface TitleChoice { now: CoverTitle; set(t: Partial<CoverTitle>): Promise<boolean>; brush?(): void }

const MODE_WORDS: [TitleMode, string][] = [['auto', 'Auto'], ['front', 'In front'], ['reveal', 'Reveal']];
const REVEAL_WORDS: [RevealStyle, string][] = [['slide', 'Slide out'], ['rise', 'Rise'], ['focus', 'Focus']];

/** One choice of several, as a segmented row; `pick` says whether it saved. */
function segRow<T extends string>(label: string, words: [T, string][], now: T, pick: (v: T) => Promise<boolean>): HTMLElement {
  const row = document.createElement('div');
  row.className = 'pk-seg';
  row.dataset.seg = '';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', label);
  let on = now;
  const sync = () => { for (const b of row.querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.v === on)); };
  for (const [v, text] of words) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.v = v;
    b.textContent = text;
    b.addEventListener('click', async () => {
      if (v === on) return;
      const was = on;
      on = v;
      sync();
      if (!(await pick(v))) {
        on = was;
        sync();
      }
    });
    row.append(b);
  }
  sync();
  return row;
}

/** The foot's Title and Reveal rows, and Subject… for slide. */
function titleControls(t: TitleChoice): HTMLElement {
  const box = document.createElement('div');
  box.className = 'pk-title';
  const label = (text: string) => {
    const l = document.createElement('span');
    l.className = 'pk-title-label';
    l.textContent = text;
    l.setAttribute('aria-hidden', 'true');
    return l;
  };
  let mode = t.now.mode;
  const reveal = segRow('Reveal', REVEAL_WORDS, t.now.reveal, (v) => t.set({ reveal: v }));
  const syncReveal = () => { for (const b of reveal.querySelectorAll('button')) b.disabled = mode === 'front'; };
  box.append(
    label('Title'),
    segRow('Title', MODE_WORDS, mode, async (v) => {
      const ok = await t.set({ mode: v });
      if (ok) {
        mode = v;
        syncReveal();
      }
      return ok;
    }),
    reveal,
  );
  if (t.brush) {
    const brush = document.createElement('button');
    brush.type = 'button';
    brush.className = 'btn btn-ghost btn-sm pk-brush-btn';
    brush.textContent = 'Subject…';
    brush.title = 'Brush what the title slides out from behind';
    brush.addEventListener('click', () => t.brush?.());
    box.append(brush);
  }
  syncReveal();
  return box;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const picked = new Set<string>();
let now: Picker | null = null;
/** Open over another modal dialog (Recolour's, over a viewer): its keys stay here. */
let over = false;

/** An Archive `.frame` as the picker shows it. */
export const fromFrame = (f: HTMLElement): PickerItem => ({
  id: f.dataset.id ?? '',
  thumb: (f.dataset.set ?? '').split(' ')[0],
  bg: f.style.getPropertyValue('--frame-bg'),
  label: f.getAttribute('aria-label') ?? '',
  chapter: f.dataset.chapter,
  // data-ratio is its height over its width.
  ...(Number(f.dataset.ratio) > 0 ? { ar: 1 / Number(f.dataset.ratio) } : {}),
});

function item(f: PickerItem, role: 'checkbox' | 'radio', on: boolean): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'pk-item';
  b.setAttribute('role', role);
  b.setAttribute('aria-checked', String(on));
  b.setAttribute('aria-label', f.label);
  b.dataset.id = f.id;
  b.style.setProperty('--frame-bg', f.bg);
  const img = document.createElement('img');
  img.loading = 'lazy';
  img.decoding = 'async';
  img.draggable = false;
  img.alt = '';
  img.src = f.thumb;
  b.append(img);
  return b;
}
/** A chapter's heading and its photos. */
function chapterSection(name: string, grid: HTMLElement): HTMLElement {
  const section = document.createElement('section');
  const head = document.createElement('h2');
  head.className = 'pk-head';
  head.textContent = name;
  section.className = 'pk-chapter';
  section.append(head, grid);
  return section;
}
function grid(items: HTMLElement[]): HTMLElement {
  const el = document.createElement('div');
  el.className = 'pk-grid';
  el.append(...items);
  return el;
}

function syncAdd() {
  const add = $<HTMLButtonElement>('pk-add');
  add.disabled = !picked.size;
  add.textContent = picked.size ? `Add ${picked.size}` : 'Add';
}
function close() {
  if (!now) return;
  now = null;
  over = false;
  $('album-picker').hidden = true;
  document.documentElement.style.overflow = '';
  document.dispatchEvent(new Event('picker-closed'));
}
/** Close it without a pick, as × does (Recolour, when its sheet closes under it). */
export const closePicker = () => close();

let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  $('pk-close').addEventListener('click', close);
  addEventListener('keydown', (e) => {
    // Not while the subject brush is open over it (brush-subject.ts): that closes first.
    if (!now || e.key !== 'Escape' || document.querySelector('.brush-sheet:not([hidden])')) return;
    e.preventDefault();
    e.stopPropagation();
    close();
  }, true);
  // Over a viewer, the viewer's own keys (next photo, slideshow, fullscreen,
  // zoom) mustn't move the photo under it. Tab is modal.ts's; Enter and Space
  // on a button are its own, and press.ts's.
  $('album-picker').addEventListener('keydown', (e) => {
    if (!over || e.key === 'Tab') return;
    if ((e.key === ' ' || e.key === 'Enter') && (e.target as Element).closest('button, input, [role="button"]')) return;
    e.stopPropagation();
  });
  $('pk-body').addEventListener('click', async (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.pk-item');
    const id = b?.dataset.id;
    if (!b || !now) return;
    if ('pick' in now) {
      const { pick, clear } = now;
      close();
      await (id ? pick(id) : clear?.());
      return;
    }
    if (!id) return;
    if (!picked.delete(id)) picked.add(id);
    b.setAttribute('aria-checked', String(picked.has(id)));
    syncAdd();
  });
  $<HTMLInputElement>('pk-scroll').addEventListener('change', async (e) => {
    const box = e.currentTarget as HTMLInputElement;
    const on = box.checked;
    if (now && 'pick' in now && now.scroll && !(await now.scroll.set(on))) box.checked = !on;
  });
  $('pk-add').addEventListener('click', async () => {
    if (!now || 'pick' in now) return;
    // In the Archive's order, after the photos already there.
    const ids = [...$('pk-body').querySelectorAll<HTMLElement>('.pk-item')].map((b) => b.dataset.id!).filter((id) => picked.has(id));
    const add = $<HTMLButtonElement>('pk-add');
    setBusy(add, true);
    try {
      if (await now.add(ids)) close();
      else syncAdd();
    } finally {
      setBusy(add, false);
    }
  });
}

export function openPicker(p: Picker) {
  wire();
  now = p;
  over = Boolean(document.querySelector('[role="dialog"][aria-modal="true"]:not([hidden]):not(#album-picker)'));
  picked.clear();
  const frames = [...document.querySelectorAll<HTMLElement>('.archive .frame')].sort((a, b) => Number(a.dataset.rank) - Number(b.dataset.rank));
  const all = ('pick' in p && p.items) || frames.map(fromFrame);
  const body = $('pk-body');
  // The foot outlives each opening: last time's tilt switch goes first.
  $('pk-foot').querySelector('.pk-tilt')?.remove();
  $('pk-foot').querySelector('.pk-title')?.remove();
  let tilt: HTMLLabelElement | null = null;
  let titleBox: HTMLElement | null = null;
  if ('pick' in p && p.byChapter) {
    // One choice in all, a group of them under each chapter's name.
    const byId = new Map(all.map((f) => [f.id, f]));
    const chosen = p.from.map((id) => byId.get(id)!);
    const names = [...new Set(chosen.map((f) => f.chapter ?? ''))];
    body.replaceChildren(...names.map((name) => {
      const one = grid(chosen.filter((f) => (f.chapter ?? '') === name).map((f) => item(f, 'radio', f.id === p.cover)));
      one.setAttribute('role', 'radiogroup');
      one.setAttribute('aria-label', name);
      return chapterSection(name, one);
    }));
  } else if ('pick' in p) {
    const byId = new Map(all.map((f) => [f.id, f]));
    const one = grid(p.from.map((id) => item(byId.get(id)!, 'radio', id === p.cover)));
    if (p.clear) {
      const none = document.createElement('button');
      none.type = 'button';
      none.className = 'pk-item pk-none';
      none.setAttribute('role', 'radio');
      none.setAttribute('aria-checked', String(!p.cover));
      none.textContent = 'None';
      one.prepend(none);
    }
    one.setAttribute('role', 'radiogroup');
    one.setAttribute('aria-label', p.label ?? 'Cover');
    body.replaceChildren(one);
  }
  if ('pick' in p && !p.label) {
    // "Move with tilt", last in the foot (phones only), for any cover.
    tilt = tiltSwitch();
    if (tilt) $('pk-foot').append(tilt);
    if (p.title) {
      titleBox = titleControls(p.title);
      $('pk-foot').prepend(titleBox);
    }
  } else if (!('pick' in p)) {
    const has = new Set(p.has);
    body.replaceChildren(...[...new Set(frames.map((f) => f.dataset.chapter))].map((name) =>
      chapterSection(name ?? '', grid(frames.filter((f) => f.dataset.chapter === name).map((f) => {
        const b = item(fromFrame(f), 'checkbox', has.has(f.dataset.id!));
        b.disabled = has.has(f.dataset.id!);
        return b;
      })))));
  }
  const sheet = $('album-picker');
  sheet.setAttribute('aria-label', 'pick' in p ? p.label ?? 'Cover' : 'Add');
  $('pk-add').hidden = 'pick' in p;
  const scroll = 'pick' in p ? p.scroll : undefined;
  // "Plays as you scroll" only for a moving cover; the foot shows when either switch does.
  $('pk-scroll').closest('label')!.hidden = !scroll;
  $('pk-foot').hidden = !scroll && !tilt && !titleBox;
  $<HTMLInputElement>('pk-scroll').checked = Boolean(scroll?.on);
  syncAdd();
  sheet.hidden = false;
  sheet.scrollTop = 0;
  document.documentElement.style.overflow = 'hidden';
}
