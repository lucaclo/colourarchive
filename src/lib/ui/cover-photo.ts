// The cover's photograph, a different one each day (#202, lib/photo-of-day.ts). The
// day is read here, in the browser, so the published site changes by itself. Its
// blur is already in the page and shows at once; the photo follows after the title.

import { photoOfDay } from '../photo-of-day';

export function startCoverPhoto() {
  const box = document.getElementById('cover-photo');
  if (!box) return;
  const frames = new Map([...document.querySelectorAll<HTMLElement>('.archive .frame')].map((f) => [f.dataset.id ?? '', f]));
  const id = photoOfDay([...frames].map(([id, f]) => ({ id, added: new Date(f.dataset.added || 0) })), new Date());
  const frame = id === null ? undefined : frames.get(id);
  const blur = frame?.querySelector<HTMLImageElement>('img.ph')?.src;
  if (!frame || !blur) return;

  const [ph, photo] = box.querySelectorAll('img');
  ph.src = blur;
  box.setAttribute('aria-label', frame.getAttribute('aria-label') ?? '');
  box.hidden = false;
  // The viewer opens from the photo's own place in the archive.
  box.addEventListener('click', () => {
    if (!document.documentElement.classList.contains('selecting')) frame.click();
  });

  requestAnimationFrame(() => setTimeout(() => {
    // It fills the cover, so a wide photo on a tall screen is drawn wider than the screen.
    const ratio = Number(frame.dataset.ratio) || 1;
    photo.sizes = `${Math.ceil(Math.max(box.clientWidth, box.clientHeight / ratio))}px`;
    photo.srcset = frame.dataset.set ?? '';
    photo.src = frame.dataset.full ?? '';
    photo.decode().then(() => photo.classList.add('on'), () => {}); // the blur stays
  }));
}
