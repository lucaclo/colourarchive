// Names on hover (Round 20, D10).
//
// An icon with no word beside it (the viewer's tools, Scout's round buttons,
// the tab bar once it has folded to icons, the Book's head on a narrow
// window) gets its name in a small paper label under it, half a second after
// the pointer arrives. Moving on to the next icon within 400 ms shows its
// name at once, without the fade, as the Mac's own tooltips do. The words are
// the control's own title, else its aria-label, else its hidden label: no new
// copy. While this label is up the control's `title` is put aside, so the
// browser's own yellow box doesn't show as well; it comes back on leaving.
//
// In the viewer the label goes below the tool band, never over the photo. In
// a modal <dialog> (the top layer, which this can't draw above) the browser's
// own tooltip stays. Pointer devices that hover only.

const CONTROL = 'button, a[href], [role="button"], [role="tab"], summary';
/** Not icons: photographs, the colour bands (they name themselves), the map. */
const NEVER = '.frame, .book-cell, .cs-seg, .spectrum-seg, .pr-seg, .maplibregl-map *';
const DELAY = 500;
const WARM = 400;
const GAP = 8;
const EDGE = 8;

/** Whether any of its words can be seen. */
function hasVisibleWords(el: Element): boolean {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.textContent?.trim()) continue;
    const p = n.parentElement;
    if (!p) continue;
    if (p.checkVisibility && !p.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true })) continue;
    const r = p.getBoundingClientRect();
    if (r.width > 2 && r.height > 2) return true;
  }
  return false;
}

/** The control an icon tip belongs on, or null. */
function iconOf(t: EventTarget | null): HTMLElement | null {
  const el = t instanceof Element ? t.closest<HTMLElement>(CONTROL) : null;
  if (!el || el.matches(NEVER) || el.querySelector('img, video, canvas')) return null;
  try {
    if (el.closest('dialog:modal')) return null;
  } catch {
    /* no :modal here */
  }
  if (!el.hasAttribute('title') && !el.dataset.tipTitle && !el.getAttribute('aria-label') && !el.textContent?.trim()) return null;
  return hasVisibleWords(el) ? null : el;
}

const wordsOf = (el: HTMLElement) =>
  (el.getAttribute('title') || el.dataset.tipTitle || el.getAttribute('aria-label') || el.textContent || '').trim();

export function startTips() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const tip = document.createElement('div');
  tip.className = 'icon-tip';
  tip.setAttribute('aria-hidden', 'true');
  document.body.append(tip);

  let on: HTMLElement | null = null; // the control under the pointer
  let showT = 0;
  let coolT = 0;
  let warm = false;
  let pressed = false;

  // The browser's own tooltip is put aside while ours is in charge, and if
  // the page changes the title meanwhile (Play becoming Pause), the new one is.
  const watch = new MutationObserver(() => {
    if (!on) return;
    if (on.hasAttribute('title')) take(on);
    if (tip.classList.contains('show')) tip.textContent = wordsOf(on);
  });
  function take(el: HTMLElement) {
    const t = el.getAttribute('title');
    if (t === null) return;
    el.dataset.tipTitle = t;
    // A control named only by its title keeps its name for a screen reader.
    if (!el.hasAttribute('aria-label') && !el.textContent?.trim()) {
      el.setAttribute('aria-label', t);
      el.dataset.tipLabel = '';
    }
    el.removeAttribute('title');
  }
  function giveBack(el: HTMLElement) {
    const t = el.dataset.tipTitle;
    if (t !== undefined && !el.hasAttribute('title')) el.setAttribute('title', t);
    if (el.dataset.tipLabel !== undefined) {
      el.removeAttribute('aria-label');
      delete el.dataset.tipLabel;
    }
    delete el.dataset.tipTitle;
  }

  function put(el: HTMLElement) {
    tip.textContent = wordsOf(el);
    if (!tip.textContent) return false;
    const r = el.getBoundingClientRect();
    // In the viewer, under the whole band of tools rather than the one button.
    const band = el.closest('.lb-tools')?.getBoundingClientRect() ?? r;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const below = band.bottom + GAP;
    const top = below + h <= innerHeight - EDGE ? below : band.top - GAP - h;
    const left = Math.max(EDGE, Math.min(innerWidth - EDGE - w, r.left + r.width / 2 - w / 2));
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
    tip.classList.toggle('above', top < r.top);
    return true;
  }
  function show(el: HTMLElement, now: boolean) {
    if (on !== el || pressed) return;
    tip.classList.toggle('warm', now);
    if (!put(el)) return;
    tip.classList.add('show');
    warm = true;
  }
  function hide() {
    clearTimeout(showT);
    tip.classList.remove('show');
  }
  function leave() {
    if (!on) return;
    watch.disconnect();
    giveBack(on);
    on = null;
    pressed = false;
    const was = tip.classList.contains('show');
    hide();
    clearTimeout(coolT);
    if (was) coolT = window.setTimeout(() => { warm = false; }, WARM);
    else warm = false;
  }

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const el = iconOf(e.target);
    if (el === on) return;
    leave();
    if (!el) return;
    on = el;
    take(el);
    watch.observe(el, { attributes: true, attributeFilter: ['title', 'aria-label'] });
    clearTimeout(coolT);
    if (warm) show(el, true);
    else showT = window.setTimeout(() => show(el, false), DELAY);
  });
  document.addEventListener('pointerout', (e) => {
    if (!on || (e.relatedTarget instanceof Node && on.contains(e.relatedTarget))) return;
    if (e.target instanceof Node && !on.contains(e.target)) return;
    leave();
  });
  // A press, a key or a scroll puts it away until the pointer comes again.
  addEventListener('pointerdown', () => { if (on) { pressed = true; hide(); } }, { capture: true, passive: true });
  addEventListener('keydown', hide, true);
  addEventListener('scroll', () => { if (tip.classList.contains('show')) leave(); }, { capture: true, passive: true });
  document.documentElement.addEventListener('mouseleave', leave);
}
