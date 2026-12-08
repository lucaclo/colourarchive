// A moving photo on the cover (cover-photo.ts): its loop plays behind the title.
// With a cut-out (lib/motion/cutout.ts: the loop over its subject's mask,
// stacked), the subject is drawn again in front of the title, so the title is
// hidden behind it and shows where it moves away.
//
// One <video> drives both layers, drawn from the same frame so the subject
// never slips off itself: the picture into a 2D canvas inside #cover-photo,
// under its scrim, and the subject into a WebGL canvas above the title, which
// darkens it by the same scrim. No WebGL, or no cut-out: the plain loop plays,
// title in front. Reduce Motion: the still, as before.

const DPR_CAP = 2;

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
  size(cw: number, ch: number): void;
  canvas: HTMLCanvasElement;
}

function frontLayer(): Front | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: false });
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
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const rect = gl.getUniformLocation(prog, 'rect');
  gl.uniform3fv(gl.getUniformLocation(prog, 'bg'), pageBg());
  return {
    canvas,
    size(cw, ch) {
      canvas.width = cw;
      canvas.height = ch;
      gl.viewport(0, 0, cw, ch);
    },
    draw(video, w, h) {
      const r = coverRect(w, h, canvas.width, canvas.height);
      gl.uniform4f(rect, r.sx / w, r.sy / h, r.sw / w, r.sh / h);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}

function loopVideo(src: string): HTMLVideoElement {
  const v = document.createElement('video');
  v.muted = true;
  v.setAttribute('muted', '');
  v.playsInline = true;
  v.loop = true;
  v.preload = 'auto';
  v.disablePictureInPicture = true;
  v.setAttribute('aria-hidden', 'true');
  v.tabIndex = -1;
  v.src = src;
  return v;
}

/**
 * Play this frame's loop on the cover. The returned function takes it all
 * down again. Nothing (a no-op) under Reduce Motion or with no loop.
 */
export function playCover(frame: HTMLElement): () => void {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const box = document.getElementById('cover-photo');
  const cover = box?.parentElement;
  const loops = loopsOf(frame);
  if (!box || !cover || !loops.length || reduce.matches) return () => {};

  const front = frame.dataset.cutout ? frontLayer() : null;
  const dpr = Math.min(devicePixelRatio || 1, DPR_CAP);
  let video: HTMLVideoElement;
  const layers: HTMLElement[] = [];
  let back: CanvasRenderingContext2D | null = null;
  let frameCb = 0;
  let raf = 0;

  if (front && frame.dataset.cutout) {
    video = loopVideo(frame.dataset.cutout);
    const backCanvas = document.createElement('canvas');
    back = backCanvas.getContext('2d', { alpha: false });
    backCanvas.className = 'cover-motion';
    front.canvas.className = 'cover-depth';
    for (const c of [backCanvas, front.canvas]) c.setAttribute('aria-hidden', 'true');
    box.append(backCanvas);
    cover.append(front.canvas);
    layers.push(backCanvas, front.canvas);
    cover.classList.add('has-depth');
  } else {
    const need = Math.max(box.clientWidth, box.clientHeight / (Number(frame.dataset.ratio) || 1)) * dpr;
    video = loopVideo((loops.find((l) => l.width >= need) ?? loops[loops.length - 1]).mp4);
    video.className = 'cover-motion';
    box.append(video);
    layers.push(video);
  }

  const size = () => {
    const cw = Math.round(box.clientWidth * dpr);
    const ch = Math.round(box.clientHeight * dpr);
    if (back && (back.canvas.width !== cw || back.canvas.height !== ch)) {
      back.canvas.width = cw;
      back.canvas.height = ch;
      front?.size(cw, ch);
    }
  };

  let shown = false;
  const draw = () => {
    if (!back || !front || video.readyState < 2) return;
    const w = video.videoWidth;
    const h = video.videoHeight / 2;
    if (!w || !h) return;
    size();
    const r = coverRect(w, h, back.canvas.width, back.canvas.height);
    back.drawImage(video, r.sx, r.sy, r.sw, r.sh, 0, 0, back.canvas.width, back.canvas.height);
    front.draw(video, w, h);
    if (!shown) {
      shown = true;
      for (const l of layers) l.classList.add('on');
    }
  };
  const tick = () => {
    draw();
    if ('requestVideoFrameCallback' in video) frameCb = video.requestVideoFrameCallback(tick);
    else raf = requestAnimationFrame(tick);
  };
  if (back) tick();
  else video.addEventListener('playing', () => video.classList.add('on'), { once: true });

  // Plays only while the cover is on screen and the page is showing.
  let onScreen = true;
  const want = () => onScreen && !document.hidden;
  const sync = () => {
    if (want()) video.play().catch(() => {});
    else video.pause();
  };
  const seen = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync(); });
  seen.observe(cover);
  document.addEventListener('visibilitychange', sync);
  const resized = new ResizeObserver(() => { size(); if (video.paused) draw(); });
  resized.observe(box);
  // A cut-out that won't load: the plain loop instead.
  let fallback: (() => void) | null = null;
  video.addEventListener('error', () => {
    if (!back) return;
    stop();
    frame.dataset.cutout = '';
    fallback = playCover(frame);
  }, { once: true });

  let stopped = false;
  const onReduce = () => { if (reduce.matches) stop(); };
  reduce.addEventListener('change', onReduce);
  function stop() {
    if (stopped) return;
    stopped = true;
    if (frameCb && 'cancelVideoFrameCallback' in video) video.cancelVideoFrameCallback(frameCb);
    cancelAnimationFrame(raf);
    seen.disconnect();
    resized.disconnect();
    document.removeEventListener('visibilitychange', sync);
    reduce.removeEventListener('change', onReduce);
    video.pause();
    video.removeAttribute('src');
    video.load();
    for (const l of layers) l.remove();
    cover?.classList.remove('has-depth');
  }
  sync();
  return () => {
    stop();
    fallback?.();
  };
}
