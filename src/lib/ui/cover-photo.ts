// The photograph behind the cover's title: an open album's cover (album-open.ts), or
// the one picked for the home page (lib/home-cover.ts), if any. A photo's blur is
// already in the page and shows at once; the photo follows. A moving photo's loop
// then plays, at 60 fps and its subject in front of the title once it has a cover
// video (cover-motion.ts); the Mac makes one the first time it's a cover. A still's
// subject goes in front of the title too (cover-still.ts), from a mask the Mac makes
// the first time it's a cover, and the still breathes: a slow push-in toward that
// subject and back (cover-still.ts).
// Plays as you scroll (#214), kept with the cover choice: the moving cover goes by
// the scroll instead (cover-scroll.ts), from a cover video with a keyframe every 4
// frames that the Mac makes the first time.

import { playCover } from './cover-motion';
import { breathe, showStillDepth, wantsMask } from './cover-still';

const frames = () => [...document.querySelectorAll<HTMLElement>('.archive .frame')];
let shown: HTMLElement | undefined;
let shownScroll = false;
let stopMotion = () => {};
let breath = { stop: () => {}, aim: () => {} };

function startMotion(frame: HTMLElement, scroll: boolean) {
  stopMotion();
  stopMotion = playCover(frame, scroll);
  const box = document.getElementById('cover-photo');
  if (!frame.dataset.loops || box?.dataset.makeCover === undefined) return;
  // Not made yet (attribute absent); or made, but without a keyframe every 4 frames.
  const unmade = frame.dataset.cover === undefined;
  const reseek = scroll && Boolean(frame.dataset.cover) && frame.dataset.coverGop === undefined;
  if (!unmade && !reseek) return;
  if (unmade) frame.dataset.cover = ''; // asked once per page
  if (scroll) frame.dataset.coverGop = '';
  fetch('/api/motion/cover', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: frame.dataset.id, seek: scroll }),
  })
    .then((r) => r.json())
    .then((reply: { ok?: boolean; cover?: { mp4: string; fps: number; subject: boolean; gop?: number } }) => {
      if (!reply.ok || !reply.cover?.mp4) return;
      // Re-encoded in place: not the copy this page already has.
      frame.dataset.cover = reseek ? `${reply.cover.mp4}?gop=${reply.cover.gop}` : reply.cover.mp4;
      frame.dataset.coverFps = String(reply.cover.fps);
      if (reply.cover.subject) frame.dataset.coverSubject = '';
      if (reply.cover.gop) frame.dataset.coverGop = String(reply.cover.gop);
      if (frame === shown) {
        stopMotion();
        stopMotion = playCover(frame, shownScroll);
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

/** `scroll`: a moving cover plays as you scroll. */
export function showCover(id: string | null, scroll = false) {
  const box = document.getElementById('cover-photo');
  if (!box) return;
  const frame = frames().find((f) => f.dataset.id === id);
  const blur = frame?.querySelector<HTMLImageElement>('img.ph')?.src;
  if (frame && frame === shown && (scroll === shownScroll || !frame.dataset.loops)) return;
  if (frame && frame === shown) {
    // The same moving cover, played the other way.
    shownScroll = scroll;
    startMotion(frame, scroll);
    return;
  }
  shown = frame;
  shownScroll = scroll;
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
    if (frame.dataset.loops) startMotion(frame, scroll);
    else startStill(frame, photo);
  }));
}

/** The home page's, as the page has it. */
export const homeCover = () => document.getElementById('cover-photo')?.dataset.home || null;
/** The home page's cover plays as you scroll. */
export const homeScroll = () => document.getElementById('cover-photo')?.dataset.homeScroll !== undefined;

export function startCoverPhoto() {
  // The viewer opens from the photo's own place in the archive.
  document.getElementById('cover-photo')?.addEventListener('click', () => {
    if (!document.documentElement.classList.contains('selecting')) shown?.click();
  });
}
