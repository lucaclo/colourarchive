// The photograph behind the cover's title: an open album's cover (album-open.ts), or
// the one picked for the home page (lib/home-cover.ts), if any. A photo's blur is
// already in the page and shows at once; the photo follows. A moving photo's loop
// then plays, at 60 fps and its subject in front of the title once it has a cover
// video (cover-motion.ts); the Mac makes one the first time it's a cover. A still's
// subject goes in front of the title too (cover-still.ts), from a mask the Mac makes
// the first time it's a cover, and the still breathes: a slow push-in toward that
// subject and back (cover-still.ts).

import { playCover } from './cover-motion';
import { breathe, showStillDepth, wantsMask } from './cover-still';

const frames = () => [...document.querySelectorAll<HTMLElement>('.archive .frame')];
let shown: HTMLElement | undefined;
let stopMotion = () => {};
let breath = { stop: () => {}, aim: () => {} };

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

/** A still: its subject over the title, once it has a mask; the Mac makes one the first time. */
function startStill(frame: HTMLElement, photo: HTMLImageElement) {
  stopMotion();
  breath.stop();
  breath = breathe(frame);
  stopMotion = showStillDepth(frame, photo);
  const box = document.getElementById('cover-photo');
  if (!wantsMask(frame.dataset, box?.dataset.makeCover !== undefined)) return;
  frame.dataset.coverMask = ''; // asked once per page
  fetch('/api/cover/mask', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: frame.dataset.id }),
  })
    .then((r) => r.json())
    .then((reply: { ok?: boolean; mask?: string | null }) => {
      if (!reply.ok || !reply.mask) return;
      frame.dataset.coverMask = reply.mask;
      if (frame === shown) {
        stopMotion();
        stopMotion = showStillDepth(frame, photo);
        breath.aim();
      }
    })
    .catch(() => {}); // the title stays in front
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
  breath.stop();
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
    if (frame.dataset.loops) startMotion(frame);
    else startStill(frame, photo);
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
