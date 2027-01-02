// Edges fade where there's more (round 20, D6). A row that scrolls sideways and
// is marked `data-edges` fades out over 36 px on a side that has more to show, and is
// sharp at either end. Rows that fit are left alone: no mask at all.
//
// This sets --edge-l / --edge-r (and data-edges="on" while the row overflows); the mask
// is in global.css. Where scroll-driven animations work, an `animation-timeline:
// scroll(self inline)` drives the same two values off the main thread and wins over
// these; the numbers here are the fallback and the state at rest.

/** The fade's full width, in CSS px. */
export const EDGE = 36;

/** How much each side fades, given where the row is scrolled to. Both 0 when it fits. */
export function edgeSizes(scrollLeft: number, scrollWidth: number, clientWidth: number, edge = EDGE): { l: number; r: number; over: boolean } {
  const room = scrollWidth - clientWidth;
  if (room <= 1) return { l: 0, r: 0, over: false };
  // Safari's rubber band can take scrollLeft past either end.
  const x = Math.min(Math.max(scrollLeft, 0), room);
  return { l: Math.min(x, edge), r: Math.min(room - x, edge), over: true };
}

const watched = new WeakSet<Element>();

function paint(row: HTMLElement) {
  const { l, r, over } = edgeSizes(row.scrollLeft, row.scrollWidth, row.clientWidth);
  row.style.setProperty('--edge-l', `${l}px`);
  row.style.setProperty('--edge-r', `${r}px`);
  if (row.dataset.edges !== (over ? 'on' : '')) row.dataset.edges = over ? 'on' : '';
}

function watch(row: HTMLElement) {
  if (watched.has(row)) return;
  watched.add(row);
  let queued = 0;
  // Its own size, and what's in it: cards arriving, a strip filled at runtime.
  // A row taken off the page (Match's references, rebuilt each time) lets go.
  const sized = new ResizeObserver(() => soon());
  const filled = new MutationObserver(() => soon());
  const soon = () => {
    if (queued) return;
    queued = requestAnimationFrame(() => {
      queued = 0;
      if (!row.isConnected) { sized.disconnect(); filled.disconnect(); watched.delete(row); return; }
      paint(row);
    });
  };
  row.addEventListener('scroll', soon, { passive: true });
  sized.observe(row);
  filled.observe(row, { childList: true, subtree: true });
  row.addEventListener('load', soon, true);
  paint(row);
}

export function startEdges() {
  const scan = (root: ParentNode) => root.querySelectorAll<HTMLElement>('[data-edges]').forEach(watch);
  scan(document);
  // Rows built after the page (a photographer's strip, Inspiration's cards).
  new MutationObserver((records) => {
    for (const rec of records) for (const n of rec.addedNodes) {
      if (!(n instanceof HTMLElement)) continue;
      if (n.hasAttribute('data-edges')) watch(n);
      if (n.firstElementChild) scan(n);
    }
  }).observe(document.body, { childList: true, subtree: true });
}
