// A moving photo on the cover (cover-photo.ts): its loop plays behind the title.
// With its cover video (lib/motion/cover.ts: the loop at 60 fps, and with a
// subject, the subject's mask stacked underneath), the subject is drawn again in
// front of the title, so the title is hidden behind it and shows where it moves
// away.
//
// The cover video is drawn into canvases: the picture into a 2D canvas inside
// #cover-photo, under its scrim, and the subject into a WebGL canvas above the
// title, which darkens it by the same scrim. Both are drawn from the same frame,
// so the subject never slips off itself. Without a cover video (not made yet, or the published site
// before it was): the plain loop, title in front. Reduce Motion: the still.
// While the subject hides the title, the title can turn into other words (title-swap.ts).
// Plays as you scroll: the cover video stands still, and the first screen of scrolling
// seeks it through (cover-scroll.ts); each frame is drawn as it lands, the same way.

// The subject's canvas moves a little with the scroll or the tilt (cover-depth.ts), by
// CSS alone: what's drawn into it doesn't change.
// A subject that stands still isn't drawn in front at all (`title` other than front,
// lib/cover-title.ts): its outline only flickers there; the title reveals itself
// instead (title-reveal.ts, played by cover-photo.ts).

import { moveDepth, MOVING_SHIFT, unshift } from './cover-depth';
import { scrollScrub } from './cover-scroll';
import { titleSwap, type Box } from './title-swap';

const DPR_CAP = 2;
/** The title's cover by the subject is measured on every this-many-th frame drawn. */
const SWAP_EVERY = 4;

type Loop = { width: number; mp4: string };
const loopsOf = (frame: HTMLElement): Loop[] =>
  (frame.dataset.loops ?? '')
    .split(',')
    .map((part) => ({ width: Number(part.slice(0, part.indexOf(':'))), mp4: part.slice(part.indexOf(':') + 1) }))
    .filter((l) => l.width > 0 && l.mp4)
    .sort((a, b) => a.width - b.width);

/** What `object-fit: cover` shows of a w × h picture in a cw × ch box, in its own pixels. */
export function coverRect(w: number, h: number, cw: number, ch: number) {
  const scale = Math.max(cw / w, ch / h);
  const sw = cw / scale;
  const sh = ch / scale;
  return { sx: (w - sw) / 2, sy: (h - sh) / 2, sw, sh };
}

/** A canvas for a bw × bh box: its device pixels, but never more than the video has to show. */
export function canvasSize(w: number, h: number, bw: number, bh: number, dpr: number) {
  const cw = bw * dpr;
  const ch = bh * dpr;
  const over = Math.max(1, Math.max(cw / w, ch / h));
  return { width: Math.max(1, Math.round(cw / over)), height: Math.max(1, Math.round(ch / over)) };
}

const VERT = `
attribute vec2 p;
varying vec2 uv;
void main() { uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`;

// rect: the shown part of the top half, as fractions of it. The scrim matches
// .cover-photo::after: black at 0.6 to 80% of the height, then into --bg.
const FRAG = `
precision mediump float;
varying vec2 uv;
uniform sampler2D tex;
uniform vec4 rect;
uniform vec3 bg;
void main() {
  vec2 s = rect.xy + uv * rect.zw;
  vec3 c = texture2D(tex, vec2(s.x, s.y * 0.5)).rgb;
  float a = smoothstep(0.08, 0.92, texture2D(tex, vec2(s.x, 0.5 + s.y * 0.5)).r);
  float t = clamp((uv.y - 0.8) / 0.2, 0.0, 1.0);
  vec3 col = c * (1.0 - (0.6 + 0.4 * t)) + bg * t;
  gl_FragColor = vec4(col * a, a);
}`;

/** --bg as 0–1 RGB, whatever colour syntax it's written in. */
function pageBg(): [number, number, number] {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!c) return [0, 0, 0];
  c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#000';
  c.fillRect(0, 0, 1, 1);
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
}

interface Front {
  draw(video: HTMLVideoElement, w: number, h: number): void;
  canvas: HTMLCanvasElement;
}

function frontLayer(): Front | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) return null;
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const rect = gl.getUniformLocation(prog, 'rect');
  gl.uniform3fv(gl.getUniformLocation(prog, 'bg'), pageBg());
  return {
    canvas,
    draw(video, w, h) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      const r = coverRect(w, h, canvas.width, canvas.height);
      gl.uniform4f(rect, r.sx / w, r.sy / h, r.sw / w, r.sh / h);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}

function video(src: string, loop: boolean): HTMLVideoElement {
  const v = document.createElement('video');
  v.muted = true;
  v.setAttribute('muted', '');
  v.playsInline = true;
  v.loop = loop;
  v.preload = 'auto';
  v.disablePictureInPicture = true;
  v.setAttribute('aria-hidden', 'true');
  v.tabIndex = -1;
  v.src = src;
  return v;
}

/** The plain loop over the photo, title in front. */
function playLoop(frame: HTMLElement, box: HTMLElement): () => void {
  const loops = loopsOf(frame);
  if (!loops.length) return () => {};
  const need = Math.max(box.clientWidth, box.clientHeight / (Number(frame.dataset.ratio) || 1)) * Math.min(devicePixelRatio || 1, DPR_CAP);
  const v = video((loops.find((l) => l.width >= need) ?? loops[loops.length - 1]).mp4, true);
  v.className = 'cover-motion';
  v.addEventListener('playing', () => v.classList.add('on'), { once: true });
  box.append(v);
  return watch(box, () => v.play().catch(() => {}), () => v.pause(), () => {
    v.pause();
    v.removeAttribute('src');
    v.load();
    v.remove();
  });
}

/** Play while the cover is on screen and the page is showing; the returned function stops for good. */
function watch(box: HTMLElement, play: () => void, pause: () => void, end: () => void): () => void {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let onScreen = true;
  const sync = () => (onScreen && !document.hidden ? play() : pause());
  const seen = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync(); });
  seen.observe(box);
  document.addEventListener('visibilitychange', sync);
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    seen.disconnect();
    document.removeEventListener('visibilitychange', sync);
    reduce.removeEventListener('change', onReduce);
    end();
  };
  const onReduce = () => { if (reduce.matches) stop(); };
  reduce.addEventListener('change', onReduce);
  sync();
  return stop;
}

/**
 * Play this frame's loop on the cover; with `scroll`, as the page scrolls. `title`:
 * front draws the subject in front of the title; anything else, the picture alone. The
 * returned function takes it all down again. Nothing (a no-op) under Reduce Motion or
 * with no loop.
 */
export function playCover(frame: HTMLElement, scroll = false, title: 'front' | 'reveal' | 'plain' = 'front'): () => void {
  const box = document.getElementById('cover-photo');
  const cover = box?.parentElement;
  if (!box || !cover || matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const src = frame.dataset.cover;
  if (!src) return playLoop(frame, box);

  const stacked = frame.dataset.coverSubject !== undefined;
  const front = stacked && title === 'front' ? frontLayer() : null;
  const backCanvas = document.createElement('canvas');
  const back = backCanvas.getContext('2d', { alpha: false });
  if (!back) return playLoop(frame, box);
  backCanvas.className = 'cover-motion';
  backCanvas.setAttribute('aria-hidden', 'true');
  box.append(backCanvas);
  const layers: HTMLElement[] = [backCanvas];
  if (front) {
    front.canvas.className = 'cover-depth';
    front.canvas.setAttribute('aria-hidden', 'true');
    cover.append(front.canvas);
    layers.push(front.canvas);
    cover.classList.add('has-depth');
  }

  // One copy, in the page (unseen) so it decodes, looping on its own; or sought to the scroll.
  const v = video(src, !scroll);
  const scrub = scroll ? scrollScrub(v, Number(frame.dataset.coverFps) || 0, () => draw()) : null;
  v.className = 'cover-src';
  box.append(v);
  let shown = false;
  const dpr = Math.min(devicePixelRatio || 1, DPR_CAP);
  const swap = front ? titleSwap(cover) : null;
  const depth = front ? moveDepth(front.canvas, cover, MOVING_SHIFT) : null;
  // The title's box where the subject under it was drawn, before it moved.
  const unmoved = (b: Box) => (depth ? unshift(b, depth.now()) : b);
  let swapFrom = Infinity; // once the subject has faded in
  let drawn = 0;

  function draw() {
    const w = v.videoWidth;
    const h = stacked ? v.videoHeight / 2 : v.videoHeight;
    if (!w || !h || v.readyState < 2) return;
    const size = canvasSize(w, h, box!.clientWidth, box!.clientHeight, dpr);
    for (const c of [backCanvas, front?.canvas]) {
      if (c && (c.width !== size.width || c.height !== size.height)) {
        c.width = size.width;
        c.height = size.height;
      }
    }
    const r = coverRect(w, h, size.width, size.height);
    back!.drawImage(v, r.sx, r.sy, r.sw, r.sh, 0, 0, size.width, size.height);
    front?.draw(v, w, h);
    if (!shown) {
      shown = true;
      for (const l of layers) l.classList.add('on');
      swapFrom = performance.now() + (parseFloat(getComputedStyle(front?.canvas ?? backCanvas).transitionDuration) || 0) * 1000;
    }
    // Scrolled: also the frame it comes to rest on.
    if (swap && (++drawn % SWAP_EVERY === 0 || scrub?.resting) && performance.now() >= swapFrom) {
      const bw = cover!.clientWidth;
      const bh = cover!.clientHeight;
      const share = swap.check(v, w, h, coverRect(w, h, bw, bh), bw, bh, unmoved);
      if (share !== null) front!.canvas.dataset.share = share.toFixed(3);
    }
  }
  // Each new frame as it's shown; without frame callbacks, once a display frame.
  // Scrolled: each frame as a seek lands (the scrub calls draw).
  let frameCb = 0;
  let raf = 0;
  const hasCallback = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  const tick = () => {
    draw();
    if (hasCallback) frameCb = v.requestVideoFrameCallback(tick);
    else raf = requestAnimationFrame(tick);
  };
  if (!scrub) tick();
  const resized = new ResizeObserver(() => { if (v.paused) draw(); });
  resized.observe(box);

  // A cover video that won't load: the plain loop instead.
  let fallback: (() => void) | null = null;
  v.addEventListener('error', () => {
    stop();
    frame.dataset.cover = ''; // not asked for again on this page
    fallback = playLoop(frame, box);
  }, { once: true });

  const play = scrub ? () => scrub.start() : () => void v.play().catch(() => {});
  const pause = scrub ? () => scrub.stop() : () => v.pause();
  const stop = watch(box, play, pause, () => {
    scrub?.stop();
    if (frameCb) v.cancelVideoFrameCallback(frameCb);
    cancelAnimationFrame(raf);
    resized.disconnect();
    v.pause();
    v.removeAttribute('src');
    v.load();
    v.remove();
    for (const l of layers) l.remove();
    cover.classList.remove('has-depth');
    depth?.stop();
    swap?.stop();
  });
  return () => {
    stop();
    fallback?.();
  };
}
