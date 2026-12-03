// Sort, in an album's Edit mode (#197): Colour or Date, done once and saved as the
// album's order (album-edit.ts does that). This is the button and its menu.

export type SortBy = 'colour' | 'date';

export function startSortMenu(pick: (by: SortBy) => void) {
  const btn = document.getElementById('album-sort');
  const menu = document.getElementById('album-sort-menu');
  if (!btn || !menu) return;
  const items = [...menu.querySelectorAll<HTMLElement>('[data-sort]')];

  function open(at = 0) {
    menu!.hidden = false;
    btn!.setAttribute('aria-expanded', 'true');
    items.at(at)?.focus({ preventScroll: true });
  }
  function close(returnFocus: boolean) {
    if (menu!.hidden) return;
    menu!.hidden = true;
    btn!.setAttribute('aria-expanded', 'false');
    if (returnFocus) btn!.focus({ preventScroll: true });
  }

  btn.addEventListener('click', () => (menu.hidden ? open() : close(false)));
  btn.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    open(e.key === 'ArrowUp' ? -1 : 0);
  });
  menu.addEventListener('click', (e) => {
    const by = (e.target as Element).closest<HTMLElement>('[data-sort]')?.dataset.sort;
    if (by !== 'colour' && by !== 'date') return;
    close(true);
    pick(by);
  });
  document.addEventListener('click', (e) => {
    const at = e.target as Node;
    if (!menu.contains(at) && !btn.contains(at)) close(false);
  }, true);
  addEventListener('keydown', (e) => {
    if (menu.hidden) return;
    if (e.key === 'Tab') { close(false); return; }
    const i = items.indexOf(document.activeElement as HTMLElement);
    const n = items.length;
    const to = e.key === 'ArrowDown' ? (i + 1) % n
      : e.key === 'ArrowUp' ? (i <= 0 ? n : i) - 1
      : e.key === 'Home' ? 0
      : e.key === 'End' ? n - 1
      : -1;
    if (to < 0 && e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') close(true);
    else items[to].focus();
  }, true);
}
