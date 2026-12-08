// The photograph behind the cover's title: an open album's cover (album-open.ts), or
// the one picked for the home page (lib/home-cover.ts), if any. A photo's blur is
// already in the page and shows at once; the photo follows. A moving photo's loop
// then plays, its subject in front of the title once it has a cut-out
// (cover-motion.ts); the Mac makes one the first time it's a cover.

import { playCover } from './cover-motion';

const frames = () => [...document.querySelectorAll<HTMLElement>('.archive .frame')];
let shown: HTMLElement | undefined;
let stopMotion = () => {};

function startMotion(frame: HTMLElement) {
  stopMotion();
  stopMotion = playCover(frame);
  const box = document.getElementById('cover-photo');
  // Not made yet (attribute absent; empty means there's no subject).
  if (frame.dataset.cutout !== undefined || !frame.dataset.loops || box?.dataset.makeCutout === undefined) return;
  frame.dataset.cutout = ''; // asked once per page
  fetch('/api/motion/cutout', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: frame.dataset.id }),
  })
    .then((r) => r.json())
    .then((reply: { ok?: boolean; cutout?: { mp4: string } | null }) => {
      if (!reply.ok || !reply.cutout?.mp4) return;
      frame.dataset.cutout = reply.cutout.mp4;
      if (frame === shown) {
        stopMotion();
        stopMotion = playCover(frame);
      }
    })
    .catch(() => {}); // the plain loop goes on
}

export function showCover(id: string | null) {
  const box = document.getElementById('cover-photo');
  if (!box) return;
  const frame = frames().find((f) => f.dataset.id === id);
  const blur = frame?.querySelector<HTMLImageElement>('img.ph')?.src;
  if (frame && frame === shown) return;
  shown = frame;
  stopMotion();
  stopMotion = () => {};
  box.hidden = !frame || !blur;
  if (!frame || !blur) return;

  const [ph, photo] = box.querySelectorAll('img');
  ph.src = blur;
  photo.classList.remove('on');
  box.setAttribute('aria-label', frame.getAttribute('aria-label') ?? '');
  requestAnimationFrame(() => setTimeout(() => {
    if (frame !== shown) return;
    // It fills the cover, so a wide photo on a tall screen is drawn wider than the screen.
    const ratio = Number(frame.dataset.ratio) || 1;
    photo.sizes = `${Math.ceil(Math.max(box.clientWidth, box.clientHeight / ratio))}px`;
    photo.srcset = frame.dataset.set ?? '';
    photo.src = frame.dataset.full ?? '';
    photo.decode().then(() => { if (frame === shown) photo.classList.add('on'); }, () => {}); // the blur stays
    startMotion(frame);
  }));
}

/** The home page's, as the page has it. */
export const homeCover = () => document.getElementById('cover-photo')?.dataset.home || null;

export function startCoverPhoto() {
  // The viewer opens from the photo's own place in the archive.
  document.getElementById('cover-photo')?.addEventListener('click', () => {
    if (!document.documentElement.classList.contains('selecting')) shown?.click();
  });
}
