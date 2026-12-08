// Moving photos in the Archive: their loops play over the still in the
// colour chapters and in the viewer (lib/motion/ makes them).
//
// A frame with loops carries `data-loops="960:/img/…-loop-960.mp4,…"`. Its
// loop plays while it is at least half on screen, at least MIN_WIDTH wide (so
// the pinch-out overview levels stay still), the page is showing and the
// viewer is shut, MAX_PLAYING at a time. Reduce Motion shows the still.
//
// The viewer is driven by index.astro's inline script, which can't import.
// Rather than calls threaded through it, this watches #lb-img (which photo,
// its transform, its zoom) and #lightbox (open or not) and lays one <video>
// over the photo to match.

export type Loop = { width: number; mp4: string };

const MAX_PLAYING = 6;
const MIN_WIDTH = 160;
const UNLOAD_AFTER = 15_000;
const FADE = 500;

const reduce = matchMedia('(prefers-reduced-motion: reduce)');

function loopsOf(el: HTMLElement | null): Loop[] {
  const raw = el?.dataset.loops;
  if (!raw) return [];
  return raw
    .split(',')
    .map((part) => {
      const at = part.indexOf(':');
      return { width: Number(part.slice(0, at)), mp4: part.slice(at + 1) };
    })
    .filter((l) => l.width > 0 && l.mp4)
    .sort((a, b) => a.width - b.width);
}

/** The narrowest loop at least `need` px wide, else the widest. */
const atLeast = (loops: Loop[], need: number) => loops.find((l) => l.width >= need) ?? loops[loops.length - 1];

function loopVideo(): HTMLVideoElement {
  const v = document.createElement('video');
  v.muted = true;
  v.setAttribute('muted', '');
  v.playsInline = true;
  v.loop = true;
  v.preload = 'auto';
  v.disablePictureInPicture = true;
  v.setAttribute('aria-hidden', 'true');
  v.tabIndex = -1;
  return v;
}

/** Loops made under 50 fps (`data-smooth`, only from the Mac): the Mac makes them
 *  again at 60 the first time they play (lib/motion/smooth.ts). Once per page. */
function smoothLater(frame: HTMLElement) {
  if (frame.dataset.smooth === undefined || !frame.dataset.id) return;
  delete frame.dataset.smooth;
  fetch('/api/motion/loops', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: frame.dataset.id }),
  }).catch(() => {}); // they play at their own rate
}

function unload(v: HTMLVideoElement) {
  v.pause();
  v.removeAttribute('src');
  v.load();
  v.remove();
}

const lightbox = document.getElementById('lightbox');
const lbImg = document.getElementById('lb-img') as HTMLImageElement | null;
const viewerOpen = () => Boolean(lightbox && !lightbox.hidden);

// --- The grid -------------------------------------------------------------------

type FrameState = { onScreen: boolean; video: HTMLVideoElement | null; unloadAt: number };
const tracked = new Map<HTMLElement, FrameState>();

let queued = 0;
const schedule = () => {
  if (!queued) queued = requestAnimationFrame(reconcile);
};

function reconcile() {
  queued = 0;
  const allowed = !reduce.matches && !document.hidden && !viewerOpen();
  let playing = 0;
  for (const [frame, s] of tracked) {
    const want = allowed && s.onScreen && frame.clientWidth >= MIN_WIDTH && frame.offsetParent !== null;
    if (want && playing < MAX_PLAYING) {
      playing++;
      play(frame, s);
    } else if (s.video) {
      s.video.pause();
      if (reduce.matches) s.video.classList.remove('on');
    }
  }
}

function play(frame: HTMLElement, s: FrameState) {
  if (!s.video) {
    const loops = loopsOf(frame);
    if (!loops.length) return;
    const v = loopVideo();
    v.className = 'loop';
    v.addEventListener('playing', () => v.classList.add('on'));
    v.src = atLeast(loops, frame.clientWidth * devicePixelRatio).mp4;
    frame.append(v);
    s.video = v;
    smoothLater(frame);
  }
  if (s.video.paused) s.video.play().catch(() => {}); // the still stays
}

// Off screen for UNLOAD_AFTER: the video goes, and comes back on the next play.
setInterval(() => {
  const now = Date.now();
  for (const s of tracked.values()) {
    if (s.video && !s.onScreen && s.unloadAt && now >= s.unloadAt) {
      unload(s.video);
      s.video = null;
      s.unloadAt = 0;
    }
  }
}, 5_000);

const seen = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      const s = tracked.get(e.target as HTMLElement);
      if (!s) continue;
      // Half of the frame, or half the screen for a frame taller than it.
      const tall = Math.min(e.boundingClientRect.height, e.rootBounds?.height ?? innerHeight);
      s.onScreen = e.isIntersecting && e.intersectionRect.height >= 0.5 * tall - 1;
      s.unloadAt = e.isIntersecting ? 0 : s.unloadAt || Date.now() + UNLOAD_AFTER;
    }
    schedule();
  },
  { threshold: [0, 0.25, 0.5, 0.75, 1] },
);
const sized = new ResizeObserver(schedule);

for (const frame of document.querySelectorAll<HTMLElement>('.frame[data-loops]')) {
  tracked.set(frame, { onScreen: false, video: null, unloadAt: 0 });
  seen.observe(frame);
  sized.observe(frame);
}

document.addEventListener('visibilitychange', schedule);
reduce.addEventListener('change', () => {
  schedule();
  syncViewer();
});

// --- The viewer -----------------------------------------------------------------

let lbVideo: HTMLVideoElement | null = null;
let lbId = '';
let lbPlaying = false;

function dropViewerVideo() {
  if (lbVideo) unload(lbVideo);
  lbVideo = null;
  lbId = '';
  lbPlaying = false;
}

/** How wide the viewer will show this photo: fitted in its stage, known before
 *  the new photo has loaded. */
function viewerWidth(frame: HTMLElement, img: HTMLImageElement): number {
  const ratio = Number(frame.dataset.ratio); // height / width
  const stage = img.parentElement;
  return ratio > 0 && stage?.clientWidth ? Math.min(stage.clientWidth, stage.clientHeight / ratio) : img.offsetWidth || innerWidth;
}

/** Over the photo's own layout box, with its transform, so a swipe moves both. */
function place(v: HTMLVideoElement, img: HTMLImageElement) {
  v.style.left = `${img.offsetLeft}px`;
  v.style.top = `${img.offsetTop}px`;
  v.style.width = `${img.offsetWidth}px`;
  v.style.height = `${img.offsetHeight}px`;
  v.style.transform = img.style.transform;
}

function showViewerVideo() {
  if (!lbVideo || !lightbox || !lbImg) return;
  const zoomed = lbImg.classList.contains('zoomed');
  // Zoomed in, the full-size still; in flight, the stand-in.
  lbVideo.hidden = zoomed;
  if (zoomed) lbVideo.pause();
  else if (lbVideo.paused) lbVideo.play().catch(() => {});
  const on = lbPlaying && !zoomed && lightbox.classList.contains('show') && !lbImg.classList.contains('lb-hold');
  if (on === lbVideo.classList.contains('on')) return;
  lbVideo.classList.toggle('on', on);
  if (on && !reduce.matches) lbVideo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE, easing: 'ease-out' });
}

function syncViewer() {
  if (!lightbox || !lbImg) return;
  const id = lbImg.dataset.id ?? '';
  const frame = viewerOpen() && id ? document.querySelector<HTMLElement>(`.frame[data-id="${CSS.escape(id)}"]`) : null;
  const loops = loopsOf(frame);
  if (!loops.length || reduce.matches) {
    dropViewerVideo();
    return;
  }
  if (id !== lbId || !lbVideo) {
    dropViewerVideo();
    const v = loopVideo();
    v.id = 'lb-loop';
    v.addEventListener('playing', () => {
      if (v !== lbVideo) return;
      lbPlaying = true;
      showViewerVideo();
    });
    v.src = atLeast(loops, viewerWidth(frame!, lbImg) * devicePixelRatio).mp4;
    lbImg.after(v);
    lbVideo = v;
    lbId = id;
    smoothLater(frame!);
  }
  place(lbVideo, lbImg);
  showViewerVideo();
}

if (lightbox && lbImg) {
  new MutationObserver(syncViewer).observe(lbImg, { attributes: true, attributeFilter: ['src', 'style', 'class', 'data-id'] });
  new MutationObserver(() => {
    syncViewer();
    schedule();
  }).observe(lightbox, { attributes: true, attributeFilter: ['hidden', 'class'] });
  // The photo's box is known once it has loaded, and changes with the window.
  lbImg.addEventListener('load', syncViewer);
  addEventListener('resize', syncViewer);
}
