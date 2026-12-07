// Status notes read aloud (round 18, Q6). The app's quiet corner notes are
// live regions that sit hidden until they have something to say, and a region
// that appears already holding its words is often not read at all: VoiceOver
// only speaks changes to a region it was already watching. So one region is
// always on the page, and when a status note appears, or arrives on the page,
// its words are said again there. Changes to a note that is already showing
// are read by the note itself and left alone, so nothing is said twice.

const LIVE = '[role="status"], [role="alert"]';

export function startAnnounce() {
  const say = document.createElement('div');
  say.className = 'visually-hidden';
  say.setAttribute('aria-live', 'polite');
  say.id = 'ca-announce';
  document.body.append(say);
  let last = '';
  const repeat = (el: Element) => {
    if (el === say || (el as HTMLElement).hidden || el.closest('[hidden], [inert]')) return;
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!text || text === last) return;
    last = text;
    say.textContent = '';
    requestAnimationFrame(() => { say.textContent = text; });
    setTimeout(() => { if (last === text) last = ''; }, 4000);
  };
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes') {
        const el = r.target as Element;
        if (el.matches(LIVE) && r.oldValue !== null) repeat(el); // was hidden, now shown
      } else {
        for (const n of r.addedNodes) {
          if (!(n instanceof Element)) continue;
          if (n.matches(LIVE)) repeat(n);
          else n.querySelectorAll(LIVE).forEach(repeat);
        }
      }
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'], attributeOldValue: true });
}
