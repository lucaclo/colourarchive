// The photograph behind the cover's title: an open album's cover (album-open.ts), or
// the one picked for the home page (lib/home-cover.ts), if any. A photo's blur is
// already in the page and shows at once; the photo follows. A moving photo's loop
// then plays, at 60 fps and its subject in front of the title once it has a cover
// video (cover-motion.ts); the Mac makes one the first time it's a cover.

import { playCover } from './cover-motion';

const frames = () => [...document.querySelectorAll<HTMLElement>('.archive .frame')];
let shown: HTMLElement | undefined;
let stopMotion = () => {};

function startMotion(frame: HTMLElement) {
  stopMotion();
  stopMotion = playCover(frame);
  const box = document.getElementById('cover-photo');
  // Not made yet (attribute absent).
  if (frame.dataset.cover !== undefined || !frame.dataset.loops || box?.dataset.makeCover === undefined) return;
  frame.dataset.cover = ''; // asked once per page
  fetch('/api/motion/cover', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: frame.dataset.id }),
  })
    .then((r) => r.json())
    .then((reply: { ok?: boolean; cover?: { mp4: string; fps: number; subject: boolean } }) => {
      if (!reply.ok || !reply.cover?.mp4) return;
      frame.dataset.cover = reply.cover.mp4;
      frame.dataset.coverFps = String(reply.cover.fps);
      if (reply.cover.subject) frame.dataset.coverSubject = '';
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
