// Select on the Archive (#191): a tap picks a photo instead of opening it,
// Shift-click picks a run, and a bar in the tab bar's place puts them all in an
// album through the lightbox's own Album menu, or saves them (#192). Mac only.
//
// The page's script opens a photo from a click or a key on `.archive`; these
// listeners sit on the same element in the capture phase, so with Select off
// nothing about opening, swiping or pinching changes.

import { albumFailed } from './album-api';
import { startAlbumMenu } from './album-menu';
import { startSave } from './save-photos';

export function startSelect() {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
  const archive = document.querySelector<HTMLElement>('.archive');
  const btn = $<HTMLButtonElement>('select-btn');
  const bar = $('select-bar');
  const count = $('select-count');
  const add = $<HTMLButtonElement>('select-add');
  const saveBtn = $<HTMLButtonElement>('select-save');
  const cancel = $<HTMLButtonElement>('select-cancel');
  const box = $('sel-albums');
  const tabbar = $('tabbar');
  if (!archive || !btn || !bar || !count || !add || !saveBtn || !cancel || !box) return;

  const frames = [...archive.querySelectorAll<HTMLElement>('.frame')].sort((a, b) => Number(a.dataset.rank) - Number(b.dataset.rank));
  const picked = new Set<HTMLElement>();
  let anchor: HTMLElement | null = null;
  let on = false;

  function paint() {
    save.reset();
    count!.textContent = `${picked.size} selected`;
    for (const b of bar!.querySelectorAll<HTMLButtonElement>('button')) if (b !== cancel) b.disabled = picked.size === 0;
  }
  function set(f: HTMLElement, yes: boolean) {
    if (yes) picked.add(f);
    else picked.delete(f);
    f.setAttribute('aria-checked', String(yes));
  }
  function pick(f: HTMLElement, range: boolean) {
    if (range && anchor) {
      // Everything on screen between the last one picked and this one.
      const shown = [...archive!.querySelectorAll<HTMLElement>('.frame')].filter((x) => x.offsetParent !== null || x === anchor);
      const [a, b] = [shown.indexOf(anchor), shown.indexOf(f)].sort((x, y) => x - y);
      for (const x of shown.slice(a, b + 1)) set(x, true);
    } else {
      set(f, !picked.has(f));
      anchor = f;
    }
    paint();
  }

  function start() {
    on = true;
    document.documentElement.classList.add('selecting');
    btn!.setAttribute('aria-pressed', 'true');
    for (const f of frames) {
      f.setAttribute('role', 'checkbox');
      f.setAttribute('aria-checked', 'false');
      const mark = document.createElement('span');
      mark.className = 'select-mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = '✓';
      f.append(mark);
    }
    if (tabbar) tabbar.inert = true;
    paint();
    bar!.hidden = false;
  }
  function stop() {
    if (!on) return;
    on = false;
    const inside = bar!.contains(document.activeElement) || document.activeElement === document.body || archive!.contains(document.activeElement);
    picked.clear();
    anchor = null;
    document.documentElement.classList.remove('selecting');
    btn!.setAttribute('aria-pressed', 'false');
    for (const f of frames) {
      f.setAttribute('role', 'button');
      f.removeAttribute('aria-checked');
      f.querySelector('.select-mark')?.remove();
    }
    if (tabbar) tabbar.inert = false;
    bar!.hidden = true;
    // Back to Select, or on a phone to the "…" it is folded behind.
    if (inside) (btn!.checkVisibility() ? btn : $('tb-more'))?.focus({ preventScroll: true });
  }

  const ids = () => frames.filter((f) => picked.has(f)).map((f) => f.dataset.id ?? '');
  const save = startSave({ btn: saveBtn, photos: ids, done: stop });
  const menu = startAlbumMenu({
    box,
    prefix: 'sel',
    btn: add,
    addOnly: true,
    photos: ids,
    failed: albumFailed,
    closed(saved) { if (saved) stop(); },
  });

  btn.addEventListener('click', () => (on ? stop() : start()));
  cancel.addEventListener('click', stop);
  archive.addEventListener('click', (e) => {
    const f = on && (e.target as Element).closest<HTMLElement>('.frame');
    if (!f) return;
    e.stopPropagation();
    pick(f, e.shiftKey);
  }, true);
  archive.addEventListener('keydown', (e) => {
    const f = e.target as HTMLElement;
    if (!on || (e.key !== 'Enter' && e.key !== ' ') || !f.matches('.frame')) return;
    e.preventDefault();
    e.stopPropagation();
    pick(f, e.shiftKey);
  }, true);
  // Escape leaves, unless something over the page has it first.
  addEventListener('keydown', (e) => {
    if (!on || e.key !== 'Escape' || e.defaultPrevented || menu?.isOpen) return;
    if (document.querySelector('[data-modal]:not([hidden]), #topbar [aria-expanded="true"]') || document.body.classList.contains('modal-open')) return;
    e.preventDefault();
    e.stopPropagation();
    stop();
  }, true);
}
