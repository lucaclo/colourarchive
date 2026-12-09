// The sheet photos are picked from: Add ticks any of the Archive's for an album, by
// chapter; Cover takes one, of the album's own or for the home page, with one press. Built from the photos
// already on the page. `data-modal` (modal.ts) keeps the focus inside.

import { setBusy } from './busy';
import { tiltSwitch } from './cover-depth';

type Picker =
  | { /** Already in the album. */ has: string[]; add(ids: string[]): Promise<boolean> }
  | {
      from: string[]; cover: string | null; pick(id: string): Promise<unknown>; /** With None, which takes the cover away. */ clear?(): Promise<unknown>;
      /** Plays as you scroll, in the foot: given only for a moving cover. `set` says whether it saved. */
      scroll?: { on: boolean; set(on: boolean): Promise<boolean> };
    };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const picked = new Set<string>();
let now: Picker | null = null;

function item(f: HTMLElement, role: 'checkbox' | 'radio', on: boolean): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'pk-item';
  b.setAttribute('role', role);
  b.setAttribute('aria-checked', String(on));
  b.setAttribute('aria-label', f.getAttribute('aria-label') ?? '');
  b.dataset.id = f.dataset.id;
  b.style.setProperty('--frame-bg', f.style.getPropertyValue('--frame-bg'));
  const img = document.createElement('img');
  img.loading = 'lazy';
  img.decoding = 'async';
  img.draggable = false;
  img.alt = '';
  img.src = (f.dataset.set ?? '').split(' ')[0];
  b.append(img);
  return b;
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
  $('album-picker').hidden = true;
  document.documentElement.style.overflow = '';
}

let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  $('pk-close').addEventListener('click', close);
  addEventListener('keydown', (e) => {
    if (!now || e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    close();
  }, true);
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
  picked.clear();
  const frames = [...document.querySelectorAll<HTMLElement>('.archive .frame')].sort((a, b) => Number(a.dataset.rank) - Number(b.dataset.rank));
  const body = $('pk-body');
  // The foot outlives each opening: last time's tilt switch goes first.
  $('pk-foot').querySelector('.pk-tilt')?.remove();
  let tilt: HTMLLabelElement | null = null;
  if ('pick' in p) {
    const byId = new Map(frames.map((f) => [f.dataset.id, f]));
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
    one.setAttribute('aria-label', 'Cover');
    body.replaceChildren(one);
    // "Move with tilt", last in the foot (phones only), for any cover.
    tilt = tiltSwitch();
    if (tilt) $('pk-foot').append(tilt);
  } else {
    const has = new Set(p.has);
    body.replaceChildren(...[...new Set(frames.map((f) => f.dataset.chapter))].map((name) => {
      const section = document.createElement('section');
      const head = document.createElement('h2');
      head.className = 'pk-head';
      head.textContent = name ?? '';
      section.className = 'pk-chapter';
      section.append(head, grid(frames.filter((f) => f.dataset.chapter === name).map((f) => {
        const b = item(f, 'checkbox', has.has(f.dataset.id!));
        b.disabled = has.has(f.dataset.id!);
        return b;
      })));
      return section;
    }));
  }
  const sheet = $('album-picker');
  sheet.setAttribute('aria-label', 'pick' in p ? 'Cover' : 'Add');
  $('pk-add').hidden = 'pick' in p;
  const scroll = 'pick' in p ? p.scroll : undefined;
  // "Plays as you scroll" only for a moving cover; the foot shows when either switch does.
  $('pk-scroll').closest('label')!.hidden = !scroll;
  $('pk-foot').hidden = !scroll && !tilt;
  $<HTMLInputElement>('pk-scroll').checked = Boolean(scroll?.on);
  syncAdd();
  sheet.hidden = false;
  sheet.scrollTop = 0;
  document.documentElement.style.overflow = 'hidden';
}
