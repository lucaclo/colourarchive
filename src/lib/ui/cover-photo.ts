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
// A moving cover whose subject stands still draws nothing in front of its title:
// the title reveals itself instead, once each time the cover appears (title-reveal.ts),
// as the cover's title choice says (lib/cover-title.ts). The Mac measures a cover made
// before that the first time it's shown again.

import { DEFAULT_TITLE, decideTitle, styleFor, titleOf, type CoverTitle } from '../cover-title';
import { playCover } from './cover-motion';
import { breathe, showStillDepth, wantsMask } from './cover-still';
import { holdTitle, playReveal, releaseTitle } from './title-reveal';

const frames = () => [...document.querySelectorAll<HTMLElement>('.archive .frame')];
let shown: HTMLElement | undefined;
let shownScroll = false;
let shownTitle: CoverTitle = DEFAULT_TITLE;
let stopMotion = () => {};
let stopReveal = () => {};
/** The frame and title last revealed: the same again doesn't replay. */
let revealed = '';
/** Resolves once the shown photo is showing. */
let photoReady: Promise<unknown> = Promise.resolve();
/** Covers asked to be measured, once per page. */
const measuring = new WeakSet<HTMLElement>();

/** What this moving frame's cover does with its title, by the choice; null for a still. */
export function decisionFor(frame: HTMLElement, title: CoverTitle): 'front' | 'reveal' | 'plain' | null {
  const d = frame.dataset;
  if (!d.loops) return null;
  const facts = d.cover ? { subject: d.coverSubject !== undefined, still: d.coverStill === '1' ? true : d.coverStill === '0' ? false : undefined } : null;
  return decideTitle(facts, title.mode);
}

const coverEl = () => document.getElementById('cover-photo')?.parentElement ?? null;

/** Reveal the title for this frame, unless it was just revealed (`again` replays it). */
function syncReveal(frame: HTMLElement | undefined, again = false) {
  const cover = coverEl();
  if (!cover) return;
  const h1 = cover.querySelector('h1');
  if (!frame || decisionFor(frame, shownTitle) !== 'reveal') {
    stopReveal();
    stopReveal = () => {};
    releaseTitle(cover);
    revealed = '';
    return;
  }
  const key = `${frame.dataset.id}|${h1?.textContent ?? ''}`;
  if (key === revealed && !again) return;
  // Chosen in the Cover picker, which covers the page: played once it closes.
  if (again && pickerOpen()) {
    pending = true;
    return;
  }
  revealed = key;
  stopReveal();
  const behind = frame.dataset.coverBrush || frame.dataset.coverSolid || null;
  stopReveal = playReveal(cover, { style: styleFor(shownTitle.reveal, behind), behind, frame, ready: photoReady });
}

const pickerOpen = () => document.getElementById('album-picker')?.hidden === false;
let pending = false;

/** Play the shown cover's reveal again (a new choice, a newly brushed subject). */
export function replayReveal() {
  if (shown) syncReveal(shown, true);
}

let breath = { stop: () => {}, aim: () => {} };

let shownDecision: ReturnType<typeof decisionFor> = null;

function startMotion(frame: HTMLElement, scroll: boolean) {
  stopMotion();
  shownDecision = decisionFor(frame, shownTitle);
  stopMotion = playCover(frame, scroll, shownDecision ?? 'front');
  const box = document.getElementById('cover-photo');
  if (!frame.dataset.loops || box?.dataset.makeCover === undefined) return;
  // Not made yet (attribute absent); or made, but without a keyframe every 4 frames; or
  // made with a subject before it was measured.
  const unmade = frame.dataset.cover === undefined;
  const reseek = scroll && Boolean(frame.dataset.cover) && frame.dataset.coverGop === undefined;
  const unmeasured = Boolean(frame.dataset.cover) && frame.dataset.coverSubject !== undefined && frame.dataset.coverStill === undefined && !measuring.has(frame);
  if (!unmade && !reseek && !unmeasured) return;
  if (unmade) frame.dataset.cover = ''; // asked once per page
  if (scroll) frame.dataset.coverGop = '';
  measuring.add(frame);
  fetch('/api/motion/cover', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: frame.dataset.id, seek: scroll }),
  })
    .then((r) => r.json())
    .then((reply: { ok?: boolean; cover?: { mp4: string; fps: number; subject: boolean; gop?: number; still?: boolean; solid?: string } }) => {
      if (!reply.ok || !reply.cover?.mp4) return;
      if (reply.cover.still !== undefined) frame.dataset.coverStill = reply.cover.still ? '1' : '0';
      if (reply.cover.solid) frame.dataset.coverSolid = reply.cover.solid;
      else delete frame.dataset.coverSolid;
      // Re-encoded in place: not the copy this page already has.
      frame.dataset.cover = reseek ? `${reply.cover.mp4}?gop=${reply.cover.gop}` : reply.cover.mp4;
      frame.dataset.coverFps = String(reply.cover.fps);
      if (reply.cover.subject) frame.dataset.coverSubject = '';
      if (reply.cover.gop) frame.dataset.coverGop = String(reply.cover.gop);
      if (frame === shown) {
        stopMotion();
        shownDecision = decisionFor(frame, shownTitle);
        stopMotion = playCover(frame, shownScroll, shownDecision ?? 'front');
        syncReveal(frame);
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

/** `scroll`: a moving cover plays as you scroll; `title`: how a moving cover treats its title. */
export function showCover(id: string | null, scroll = false, title: CoverTitle = DEFAULT_TITLE) {
  const box = document.getElementById('cover-photo');
  if (!box) return;
  const frame = frames().find((f) => f.dataset.id === id);
  const blur = frame?.querySelector<HTMLImageElement>('img.ph')?.src;
  const retitled = title.mode !== shownTitle.mode || title.reveal !== shownTitle.reveal;
  shownTitle = title;
  if (frame && frame === shown) {
    // The same cover: played the other way, or its title treated another way; and an
    // album opened on it reveals its own name.
    const moving = Boolean(frame.dataset.loops);
    if (moving && (scroll !== shownScroll || decisionFor(frame, title) !== shownDecision)) {
      shownScroll = scroll;
      startMotion(frame, scroll);
    }
    syncReveal(frame, retitled);
    return;
  }
  shown = frame;
  shownScroll = scroll;
  // Held before anything is drawn, so the title never shows and then goes.
  const cover = box.parentElement;
  if (cover && frame && decisionFor(frame, title) === 'reveal') holdTitle(cover);
  stopMotion();
  stopMotion = () => {};
  breath.stop();
  box.hidden = !frame || !blur;
  if (!frame || !blur) {
    syncReveal(undefined);
    return;
  }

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
    photoReady = photo.decode().then(() => { if (frame === shown) photo.classList.add('on'); }, () => {}); // the blur stays
    if (frame.dataset.loops) startMotion(frame, scroll);
    else startStill(frame, photo);
    syncReveal(frame);
  }));
}

/** The home page's, as the page has it. */
export const homeCover = () => document.getElementById('cover-photo')?.dataset.home || null;
/** How the home page's moving cover treats its title. */
export const homeTitle = (): CoverTitle => {
  const d = document.getElementById('cover-photo')?.dataset ?? {};
  return titleOf({ coverMode: d.homeMode, coverReveal: d.homeReveal });
};
/** The home page's cover plays as you scroll. */
export const homeScroll = () => document.getElementById('cover-photo')?.dataset.homeScroll !== undefined;

export function startCoverPhoto() {
  document.addEventListener('picker-closed', () => {
    if (!pending) return;
    pending = false;
    replayReveal();
  });
  // The viewer opens from the photo's own place in the archive.
  document.getElementById('cover-photo')?.addEventListener('click', () => {
    if (!document.documentElement.classList.contains('selecting')) shown?.click();
  });
}
