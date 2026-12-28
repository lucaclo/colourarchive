// The Archive's photo viewer: the gestures (photo-view.ts) on its own markup,
// how far in you are, the controls that leave at a tap, and the background.
//
// index.astro's inline script runs the viewer and can't import, so each side
// leaves the other what it needs on #lightbox: `viewerHost` there, `photoView`
// here.

import { startPhotoView, type Beside, type PhotoView } from './photo-view';
import { applyTint, VIEWER_TINT } from './photo-tint';

type Host = {
  frame: () => HTMLElement | null;
  beside: (dir: 1 | -1) => HTMLElement | null;
  step: (dir: 1 | -1) => void;
  dismiss: () => boolean;
  lift: () => void;
};
type Lightbox = HTMLElement & { viewerHost?: Host; photoView?: PhotoView };

/** What the photo stands against. Colour is a dark ground in the photo's
 *  own hue (photo-tint.ts); black is the app's own; grey is the middle one a
 *  print is judged on; white is the page it's printed on. */
const ROOMS = ['colour', 'black', 'grey', 'white'] as const;

const photoOf = (f: HTMLElement) => f.querySelector<HTMLImageElement>('img.photo');

function besideOf(f: HTMLElement | null): Beside | null {
  if (!f) return null;
  const thumb = photoOf(f);
  return {
    src: f.dataset.full ?? '',
    srcset: f.dataset.set ?? '',
    // From its own pixels: data-ratio is rounded, which is enough to blur it.
    shape: Number(thumb?.getAttribute('width')) / Number(thumb?.getAttribute('height')) || 1.5,
    soft: thumb?.naturalWidth ? thumb.currentSrc : f.querySelector<HTMLImageElement>('img.ph')?.src ?? '',
  };
}

export function startViewer() {
  const lb = document.getElementById('lightbox') as Lightbox | null;
  const host = lb?.viewerHost;
  const img = document.getElementById('lb-img') as HTMLImageElement | null;
  const stage = document.getElementById('lb-stage');
  if (!lb || !host || !img || !stage) return;

  const zoom = document.getElementById('lb-zoom');
  const bare = (on: boolean) => lb.classList.toggle('bare', on);
  const copies = (f: HTMLElement) => Math.max(0, ...[...(f.dataset.set ?? '').matchAll(/ (\d+)w/g)].map((m) => Number(m[1])));

  lb.photoView = startPhotoView({
    root: lb, img, stage,
    room: document.getElementById('lb-room'),
    skip: 'button, a, input, #lb-notes, .lb-tools, .lb-where, .lb-caption, .lb-roll, .lb-chapters, .lb-note',
    dismiss: host.dismiss,
    lift() { bare(false); host.lift(); },
    beside: (dir) => besideOf(host.beside(dir)),
    step: host.step,
    // Notes is read against the photo, so a tap there leaves everything be.
    tap: () => { if (!lb.querySelector('#lb-notes:not([hidden])')) bare(!lb.classList.contains('bare')); },
    busy: () => Boolean(lb.querySelector('.lb-chapters:not([hidden])')),
    original() {
      const f = host.frame();
      const copy = f ? copies(f) : 0;
      // The published site has no full-size files: its largest copy is all there is.
      const url = f?.dataset.orig ?? '';
      return { url, copy, width: url ? Number(f && photoOf(f)?.getAttribute('width')) || copy : copy };
    },
    zoomed(share) {
      if (!zoom) return;
      const text = share && host.frame()?.dataset.orig ? `${Math.round(share * 100)}%` : '';
      zoom.hidden = !text;
      if (zoom.textContent !== text) zoom.textContent = text;
    },
  });
  // A keyboard reaching a control that's away brings them all back.
  lb.addEventListener('focusin', (e) => {
    if (e.target !== lb && (e.target as Element).matches(':focus-visible')) bare(false);
  });

  const mat = document.getElementById('lb-mat');
  const paint = (room: (typeof ROOMS)[number]) => {
    lb.dataset.room = room;
    mat?.setAttribute('aria-label', `Background: ${room}`);
  };
  mat?.addEventListener('click', () => {
    const now = ROOMS.indexOf((lb.dataset.room ?? 'colour') as (typeof ROOMS)[number]);
    paint(ROOMS[(now + 1) % ROOMS.length]);
  });
  // Every viewing starts on the photo's own colour, with its controls.
  new MutationObserver(() => {
    if (!lb.hidden) return;
    paint('colour');
    bare(false);
  }).observe(lb, { attributeFilter: ['hidden'] });
  paint('colour');
  // The ground follows the photo: the inline script sets data-id as each one shows.
  const tint = () => applyTint(lb, host.frame()?.dataset.swatches ?? '', VIEWER_TINT);
  new MutationObserver(tint).observe(img, { attributeFilter: ['data-id'] });
  tint();
}
