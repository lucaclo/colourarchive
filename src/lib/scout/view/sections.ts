/**
 * The sheet's five sections (Day, Night, Plan, Camera, Yours) as one row of
 * tabs, one section open at a time.
 *
 * Each section is still the `<details class="group">` it always was, with its
 * summary hidden, and they share a `name` so the browser keeps them exclusive.
 * So the page's code that opens a group or a fold by id, checks `.open` or
 * listens for `toggle` keeps working: a fold opened from elsewhere (the Milky
 * Way core, ⌘K, a gap link) opens its group, and this row follows. Nothing
 * is built for a closed section, exactly as nothing was for a closed group.
 *
 * A section that is only folds (Plan, Yours) opens its first the first time
 * it is shown, so a tab never lands on a page of closed rows.
 */

import { $ } from './dom';

const KEY = 'scout.section';

export interface Sections {
  /** Open a section by its group's id, as a tap on its tab would. */
  select(groupId: string): void;
}

export interface SectionPorts {
  /** Bring the tab row into sight: a tap from ⌘K may come while the sheet is folded. */
  reveal(): void;
}

export function initSections(ports: SectionPorts): Sections {
  const tabs = [...$('sections').querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const groups = tabs.map((tab) => $<HTMLDetailsElement>(tab.dataset.group!));
  const tools = document.getElementById('fold-tools') as HTMLDetailsElement | null;
  const camera = document.getElementById('group-camera') as HTMLDetailsElement | null;

  const filled = new Set<string>();

  /** The first visible fold of a section made only of folds, opened once a visit. */
  function fill(group: HTMLDetailsElement) {
    if (filled.has(group.id)) return;
    filled.add(group.id);
    const parts = [...group.children].filter((el) => el.tagName !== 'SUMMARY' && !(el as HTMLElement).hidden);
    const folds = parts.filter((el): el is HTMLDetailsElement => el instanceof HTMLDetailsElement && el.classList.contains('fold'));
    if (!folds.length || folds.length !== parts.length || folds.some((f) => f.open)) return;
    folds[0].open = true;
  }

  let current = readSaved() ?? groups.find((g) => g.open)?.id ?? groups[0].id;
  if (!groups.some((g) => g.id === current)) current = groups[0].id;

  function sync() {
    for (const tab of tabs) {
      const on = tab.dataset.group === current;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    }
  }

  function remember() {
    try {
      localStorage.setItem(KEY, current);
    } catch {
      /* a private window: the choice lasts this visit */
    }
  }

  function select(id: string) {
    current = id;
    // Open first, then close the rest: with no `name` support (older Safari)
    // the others still close, and there is never a frame with none open.
    const target = groups.find((g) => g.id === id);
    if (target && !target.open) target.open = true;
    for (const g of groups) if (g !== target && g.open) g.open = false;
    sync();
    remember();
  }

  for (const group of groups) {
    group.addEventListener('toggle', () => {
      if (group.open) {
        fill(group);
        // Opened from elsewhere: it becomes the section.
        if (current !== group.id) {
          current = group.id;
          sync();
          remember();
        }
        for (const g of groups) if (g !== group && g.open) g.open = false;
      } else if (!groups.some((g) => g.open)) {
        // Something shut the open section with nothing in its place. A tab row
        // always shows one, so the one it shows comes back.
        const back = groups.find((g) => g.id === current) ?? groups[0];
        requestAnimationFrame(() => {
          if (!groups.some((g) => g.open)) back.open = true;
        });
      }
    });
  }

  // The camera's tools have no fold of their own any more: they are open
  // whenever the Camera section is, and shut (costing nothing) when it isn't.
  if (tools && camera) {
    const follow = () => {
      if (tools.open !== camera.open) tools.open = camera.open;
    };
    camera.addEventListener('toggle', follow);
    follow();
  }

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => {
      // A tab out of sight was pressed from elsewhere (⌘K): show where it went.
      const unseen = outOfSight(tab);
      select(tab.dataset.group!);
      if (unseen) ports.reveal();
    });
    // Arrow keys move along the row, as a tab list does, and choose as they go.
    tab.addEventListener('keydown', (event) => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      const jump = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
      if (!step && jump < 0) return;
      event.preventDefault();
      // Scout's own arrow keys step the time; this row keeps them while focused.
      event.stopImmediatePropagation();
      const next = tabs[jump >= 0 ? jump : (i + step + tabs.length) % tabs.length];
      next.focus();
      select(next.dataset.group!);
    });
  });

  select(current);
  return { select };
}

/** Hidden (the sheet at peek or min hides its body), below the sheet's edge, or off screen. */
function outOfSight(el: HTMLElement): boolean {
  if (el.checkVisibility?.({ visibilityProperty: true }) === false) return true;
  const r = el.getBoundingClientRect();
  const dock = document.getElementById('dock')?.getBoundingClientRect();
  if (dock && (r.top < dock.top || r.bottom > dock.bottom)) return true;
  return r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth;
}

function readSaved(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
