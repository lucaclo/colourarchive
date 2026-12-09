// Subject…, in the Cover picker's foot: brush what a moving cover's title slides
// out from behind, over the cover's photo. It starts from the subject brushed before,
// else the steady one Vision found (`data-cover-solid`), so often it only needs
// touching up; Vision misses a dark pagoda in snow altogether. Saved as a PNG whose
// alpha is what's brushed, the whole frame (POST /api/cover/brush). Clear and Save
// takes it away again, back to Vision's.
//
// A sheet over the picker, opened by un-hiding (modal.ts keeps the focus inside).

const SIZES = { min: 0.01, max: 0.2, start: 0.05 }; // brush diameter, share of the short side
const MAX_W = 1600;
const TINT = 'rgb(255 96 72)';

let sheet: HTMLElement | null = null;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

async function loadInto(c: CanvasRenderingContext2D, png: string) {
  const img = new Image();
  img.src = png;
  await img.decode();
  const { width, height } = c.canvas;
  c.save();
  c.drawImage(img, 0, 0, width, height);
  // White to the tint, keeping its alpha.
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = TINT;
  c.fillRect(0, 0, width, height);
  c.restore();
}

/** Open the brush for this moving frame's cover; `saved` runs after a change is kept. */
export function openBrush(frame: HTMLElement, saved: () => void) {
  sheet?.remove();
  const s = el('div', 'brush-sheet');
  sheet = s;
  s.setAttribute('role', 'dialog');
  s.setAttribute('aria-modal', 'true');
  s.setAttribute('aria-label', 'Subject');
  s.dataset.modal = '';
  s.hidden = true;

  const bar = el('div', 'bs-bar');
  const cancel = el('button', 'btn btn-ghost', 'Cancel');
  const title = el('p', 'bs-title', 'Brush what the title slides out from behind');
  const save = el('button', 'btn btn-primary', 'Save');
  for (const b of [cancel, save]) b.type = 'button';
  bar.append(cancel, title, save);

  const stage = el('div', 'bs-stage');
  const photo = el('img', 'bs-photo');
  photo.alt = '';
  photo.src = frame.dataset.full ?? '';
  const canvas = el('canvas', 'bs-mask');
  canvas.setAttribute('aria-label', 'Subject, brushed');
  const framed = el('div', 'bs-frame');
  framed.append(photo, canvas);
  stage.append(framed);

  const tools = el('div', 'bs-tools');
  const seg = el('div', 'pk-seg');
  seg.dataset.seg = '';
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', 'Tool');
  const brushBtn = el('button', '', 'Brush');
  const eraseBtn = el('button', '', 'Erase');
  for (const b of [brushBtn, eraseBtn]) {
    b.type = 'button';
    seg.append(b);
  }
  const sizeLabel = el('label', 'bs-size');
  const size = el('input');
  size.type = 'range';
  size.min = String(SIZES.min);
  size.max = String(SIZES.max);
  size.step = '0.005';
  size.value = String(SIZES.start);
  sizeLabel.append(el('span', '', 'Size'), size);
  const clear = el('button', 'btn btn-ghost btn-sm', 'Clear');
  clear.type = 'button';
  tools.append(seg, sizeLabel, clear);
  const note = el('p', 'bs-note');
  note.setAttribute('aria-live', 'polite');
  s.append(bar, stage, tools, note);
  document.body.append(s);

  let erase = false;
  const setTool = (e: boolean) => {
    erase = e;
    brushBtn.setAttribute('aria-pressed', String(!e));
    eraseBtn.setAttribute('aria-pressed', String(e));
  };
  setTool(false);
  brushBtn.addEventListener('click', () => setTool(false));
  eraseBtn.addEventListener('click', () => setTool(true));

  const c = canvas.getContext('2d')!;
  let changed = false;
  const had = frame.dataset.coverBrush || null;

  // Escape closes the sheet first: at the window, before the page's own keys and the picker's.
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    close();
  };
  const close = () => {
    removeEventListener('keydown', onKey, true);
    s.hidden = true;
    s.remove();
    if (sheet === s) sheet = null;
  };
  cancel.addEventListener('click', close);
  addEventListener('keydown', onKey, true);

  photo.decode().then(async () => {
    const k = Math.min(1, MAX_W / photo.naturalWidth);
    canvas.width = Math.max(1, Math.round(photo.naturalWidth * k));
    canvas.height = Math.max(1, Math.round(photo.naturalHeight * k));
    const start = had || frame.dataset.coverSolid;
    if (start) await loadInto(c, start).catch(() => {});
    note.textContent = had ? '' : start ? 'Started from the subject the Mac found.' : '';
  }, () => { note.textContent = 'The photo didn’t load.'; });

  // Brushing: round strokes, the tint where brushed; Erase takes it away.
  let last: { x: number; y: number } | null = null;
  const at = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * canvas.width, y: ((e.clientY - r.top) / r.height) * canvas.height };
  };
  const stroke = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    c.save();
    c.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
    c.strokeStyle = TINT;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.lineWidth = Number(size.value) * Math.min(canvas.width, canvas.height);
    c.beginPath();
    c.moveTo(from.x, from.y);
    c.lineTo(to.x + 0.01, to.y);
    c.stroke();
    c.restore();
    changed = true;
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    last = at(e);
    stroke(last, last);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!last) return;
    const p = at(e);
    stroke(last, p);
    last = p;
  });
  for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, () => { last = null; });
  canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  clear.addEventListener('click', () => {
    c.clearRect(0, 0, canvas.width, canvas.height);
    changed = true;
    note.textContent = had ? 'Save to go back to the subject the Mac found.' : '';
  });

  save.addEventListener('click', async () => {
    if (!changed) return close();
    const empty = !c.getImageData(0, 0, canvas.width, canvas.height).data.some((v, i) => i % 4 === 3 && v > 127);
    if (empty && !had) return close();
    save.disabled = true;
    try {
      const res = await fetch('/api/cover/brush', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: frame.dataset.id, png: empty ? null : canvas.toDataURL('image/png') }),
      });
      const reply = (await res.json()) as { ok?: boolean; brush?: { png: string } | null; error?: string };
      if (!res.ok || !reply.ok) throw new Error(reply.error || `HTTP ${res.status}`);
      if (reply.brush) frame.dataset.coverBrush = reply.brush.png;
      else delete frame.dataset.coverBrush;
      close();
      saved();
    } catch (err) {
      console.warn('[cover] brush not saved', err);
      note.textContent = 'Couldn’t save.';
      save.disabled = false;
    }
  });

  s.hidden = false;
}
