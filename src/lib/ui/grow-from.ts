// A popover grows from the button that opened it (Round 20, L3): its
// transform-origin is the button's centre, held inside the popover's own box.
// Call it as the popover is shown, when it may already be scaled down for its
// entrance; the scale is taken out, so the point is where the box will settle.
// For popovers placed by script (Scout's Layers and Share), whose side changes
// with the layout; the rest set theirs in CSS.

export function growFrom(pop: HTMLElement, trigger: Element) {
  if (pop.hidden) return;
  const cs = getComputedStyle(pop);
  const m = cs.transform && cs.transform !== 'none' ? new DOMMatrixReadOnly(cs.transform) : null;
  const sx = m?.a || 1;
  const sy = m?.d || 1;
  const [ox = 0, oy = 0] = cs.transformOrigin.split(' ').map(parseFloat);
  const r = pop.getBoundingClientRect();
  const left = r.left - ox * (1 - sx);
  const top = r.top - oy * (1 - sy);
  const t = trigger.getBoundingClientRect();
  const x = Math.min(pop.offsetWidth, Math.max(0, t.left + t.width / 2 - left));
  const y = Math.min(pop.offsetHeight, Math.max(0, t.top + t.height / 2 - top));
  pop.style.transformOrigin = `${Math.round(x)}px ${Math.round(y)}px`;
}
