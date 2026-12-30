// Nothing springs while the window is being resized (Round 20, D13): for
// 150 ms after the last resize, `html.resizing` turns transitions off
// (global.css), so bars, menus and segment thumbs keep up with the edge
// instead of chasing it. The Mac only: on a phone a resize is the toolbar
// folding as you scroll, which should not stop anything.

const QUIET_MS = 150;

export function startResizing() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const root = document.documentElement;
  let t = 0;
  addEventListener('resize', () => {
    root.classList.add('resizing');
    clearTimeout(t);
    t = window.setTimeout(() => root.classList.remove('resizing'), QUIET_MS);
  }, { passive: true });
}
