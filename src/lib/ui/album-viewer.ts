// The album page's photo viewer (replica/albums/plan.md): a tap or Enter on a
// photo opens it full screen with the Archive lightbox's look (its global
// classes), and arrows, swipe, Escape and the round buttons step through the
// album in its order, and the Archive's play button runs a slideshow of it to the
// last photo (#199). Simpler than the Archive's: no other tools, no zoom.
//
// Built with createElement as the page loads, with the Archive viewer's ids, so
// lib/ui/motion-play.ts plays a moving photo here too. It is a `data-modal` dialog, so
// lib/ui/modal.ts moves focus in, keeps Tab inside, and hands focus back.

const SVG = 'http://www.w3.org/2000/svg';
const ICON = { prev: 'm14.5 6-6 6 6 6', next: 'm9.5 6 6 6-6 6', close: 'M7 7l10 10M17 7 7 17' };

function icon(d: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'lb-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

/** The Archive's play button: a triangle, or two bars while it plays (global.css shows one). */
function playIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  const set = (el: Element, attrs: Record<string, string>) => { for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); };
  set(svg, { viewBox: '0 0 16 16', width: '13', height: '13', 'aria-hidden': 'true' });
  const tri = document.createElementNS(SVG, 'path');
  set(tri, { class: 'tri', d: 'M5 3.2v9.6l8-4.8z', fill: 'currentColor' });
  const pause = document.createElementNS(SVG, 'g');
  set(pause, { class: 'pause', fill: 'currentColor' });
  for (const x of ['4.4', '9']) {
    const bar = document.createElementNS(SVG, 'rect');
    set(bar, { x, y: '3.4', width: '2.6', height: '9.2', rx: '0.6' });
    pause.append(bar);
  }
  svg.append(tri, pause);
  return svg;
}

function roundButton(className: string, label: string, shape: SVGSVGElement): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.setAttribute('aria-label', label);
  b.title = label;
  b.append(shape);
  return b;
}

/** Wire the viewer to the photos (`.frame`) in `root`'s collage. Ignored while `root` is in edit mode. */
export function startAlbumViewer(root: HTMLElement) {
  const framesNow = () => [...root.querySelectorAll<HTMLElement>('.album-collage .frame')];
  let frames: HTMLElement[] = [];
  let index = 0;
  let hideTimer = 0;
  let opened = false;

  function build() {
    const el = document.createElement('div');
    el.id = 'lightbox';
    el.className = 'lightbox album-viewer';
    el.hidden = true;
    el.tabIndex = -1;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Photograph');
    el.dataset.modal = '';
    const tools = document.createElement('div');
    tools.className = 'lb-tools';
    const play = roundButton('lb-tool', 'Play slideshow', playIcon());
    play.id = 'lb-play';
    play.setAttribute('aria-pressed', 'false');
    const close = roundButton('lb-tool lb-close', 'Close', icon(ICON.close));
    tools.append(play, close);
    const count = document.createElement('span');
    count.className = 'lb-count';
    count.setAttribute('aria-live', 'polite');
    const prev = roundButton('lb-nav lb-prev', 'Previous', icon(ICON.prev));
    const next = roundButton('lb-nav lb-next', 'Next', icon(ICON.next));
    const stage = document.createElement('div');
    stage.className = 'lb-stage';
    const img = document.createElement('img');
    img.id = 'lb-img';
    img.alt = '';
    img.sizes = '100vw';
    img.decoding = 'async';
    img.draggable = false;
    stage.append(img);
    const progress = document.createElement('span');
    progress.className = 'lb-progress';
    progress.setAttribute('aria-hidden', 'true');
    el.append(tools, count, prev, stage, next, progress);
    document.body.append(el);

    play.addEventListener('click', toggle);
    close.addEventListener('click', hide);
    prev.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));

    // Swipe sideways to step; a tap on the dark around the photo closes.
    let start: { x: number; y: number; id: number } | null = null;
    let swiped = false;
    el.addEventListener('pointerdown', (e) => {
      if ((e.target as Element).closest('button')) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId };
      swiped = false;
    });
    el.addEventListener('pointerup', (e) => {
      if (!start || start.id !== e.pointerId) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      start = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        swiped = true;
        step(dx < 0 ? 1 : -1);
      }
    });
    el.addEventListener('pointercancel', () => { start = null; });
    el.addEventListener('click', (e) => {
      if (swiped) { swiped = false; return; }
      if (e.target === el || e.target === stage) hide();
    });
    return { el, img, count, prev, next, play, close };
  }
  const ui = build();

  function show(i: number) {
    if (i < 0 || i >= frames.length) return;
    index = i;
    const f = frames[i];
    ui.img.dataset.id = f.dataset.id ?? '';
    ui.img.srcset = f.dataset.set ?? '';
    ui.img.src = f.dataset.full ?? '';
    ui.img.alt = f.getAttribute('aria-label') ?? '';
    ui.count.textContent = `${i + 1} / ${frames.length}`;
    ui.prev.setAttribute('aria-disabled', String(i === 0));
    ui.next.setAttribute('aria-disabled', String(i === frames.length - 1));
  }

  // By hand, which ends a slideshow.
  const step = (d: number) => { stop(); show(index + d); };
  const isOpen = () => opened;

  // ── Slideshow: the Archive's, stopping at the last photo ────────────────
  const TURN = 4000;
  let timer = 0;
  function playing(on: boolean) {
    const label = on ? 'Pause slideshow' : 'Play slideshow';
    ui.el.classList.toggle('playing', on);
    ui.play.setAttribute('aria-pressed', String(on));
    ui.play.setAttribute('aria-label', label);
    ui.play.title = label;
  }
  function stop() {
    if (!timer) return;
    clearInterval(timer);
    timer = 0;
    playing(false);
  }
  function dissolveTo(i: number) {
    show(i);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      ui.img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    }
    if (i >= frames.length - 1) stop();
    else ahead(i + 1);
  }
  /** The next photo, fetched during this one's turn. */
  function ahead(i: number) {
    const next = new Image();
    next.sizes = ui.img.sizes;
    next.srcset = frames[i]?.dataset.set ?? '';
  }
  function toggle() {
    if (timer) { stop(); return; }
    if (frames.length < 2) return;
    timer = window.setInterval(() => dissolveTo(index + 1), TURN);
    playing(true);
    // Played again from the last photo, it starts over.
    if (index === frames.length - 1) dissolveTo(0);
    else ahead(index + 1);
  }

  function open(frame: HTMLElement) {
    frames = framesNow();
    const i = frames.indexOf(frame);
    if (i < 0) return;
    clearTimeout(hideTimer);
    show(i);
    ui.play.hidden = frames.length < 2;
    opened = true;
    ui.el.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    const { el, img } = ui;
    img.classList.remove('pop-in');
    void img.offsetWidth;
    img.classList.add('pop-in');
    requestAnimationFrame(() => {
      el.classList.add('show');
      ui.close.focus({ preventScroll: true }); // ahead of modal.ts, which would pick Play
    });
  }

  function hide() {
    if (!opened) return;
    opened = false;
    stop();
    const { el } = ui;
    el.classList.remove('show');
    document.documentElement.style.overflow = '';
    const last = frames[index];
    hideTimer = window.setTimeout(() => {
      el.hidden = true;
      // After modal.ts has handed focus back: to the photo last shown, which may
      // be several steps on from the one that opened the viewer.
      setTimeout(() => {
        if (last?.isConnected) {
          last.focus({ preventScroll: true });
          last.scrollIntoView({ block: 'nearest' });
        }
      }, 0);
    }, 200);
  }

  root.addEventListener('click', (e) => {
    if (root.classList.contains('is-editing')) return;
    const f = (e.target as Element).closest<HTMLElement>('.album-collage .frame');
    if (f) open(f);
  });
  root.addEventListener('keydown', (e) => {
    if (root.classList.contains('is-editing') || (e.key !== 'Enter' && e.key !== ' ')) return;
    const f = e.target as HTMLElement;
    if (!f.matches?.('.album-collage .frame')) return;
    e.preventDefault();
    open(f);
  });
  document.addEventListener('keydown', (e) => {
    if (!isOpen()) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === 'p' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); toggle(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (timer) stop(); else hide(); }
  });
}
