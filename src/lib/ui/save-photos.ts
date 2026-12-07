// Save (#192): in the photo viewer, the Select bar and an open album. The Mac
// gives full-size JPEGs with no location in them (api/save). On the Mac they
// download, several as one zip; an iPhone or iPad opens the share sheet with them,
// for Photos, Messages or AirDrop.
//
// The share sheet only opens while the tap that asked for it still counts, a few
// seconds. Photos that took longer wait in the button, which then says Share.

import { isIOS } from '../install';
import { showSaveNote } from './album-api';
import { isBusy, setBusy } from './busy';

interface SaveOptions {
  btn: HTMLButtonElement;
  /** The photos, in the order shown. */
  photos(): string[];
  /** What the zip of several is called; "Photos" without one. */
  name?(): string;
  done?(): void;
}

async function fetched(ids: string[]): Promise<File> {
  const res = await fetch('/api/save', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids }) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const name = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get('content-disposition') ?? '')?.[1];
  const blob = await res.blob();
  return new File([blob], name ? decodeURIComponent(name) : 'Photo.jpg', { type: blob.type });
}

/** Each photo as its own file, a few at a time. */
async function each(ids: string[]): Promise<File[]> {
  const files: File[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (next < ids.length) {
      const i = next++;
      files[i] = await fetched([ids[i]]);
    }
  }));
  return files;
}

function download(file: File, name = file.name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

export function startSave(o: SaveOptions) {
  const { btn } = o;
  btn.dataset.once = '';
  const label = btn.querySelector<HTMLElement>('.btn-label') ?? btn;
  const said = label.textContent ?? '';
  let ready: { key: string; files: File[] } | null = null;

  const ghost = btn.classList.contains('btn-ghost');
  function setReady(now: typeof ready) {
    ready = now;
    label.textContent = now ? 'Share' : said;
    btn.classList.toggle('is-ready', Boolean(now));
    // On a phone an album's actions are icons; the one waiting for a tap says its word.
    if (ghost) {
      btn.classList.toggle('btn-ghost', !now);
      btn.classList.toggle('btn-primary', Boolean(now));
    }
  }
  function reset() {
    setReady(null);
    btn.style.minWidth = '';
  }
  async function share(files: File[]) {
    try {
      await navigator.share({ files });
    } catch (err) {
      // Closed without choosing: nothing to say.
      if ((err as Error).name !== 'AbortError') throw err;
      return reset();
    }
    reset();
    o.done?.();
  }

  btn.addEventListener('click', async () => {
    const ids = o.photos();
    if (!ids.length || isBusy(btn)) return;
    const key = ids.join();
    if (ready && ready.key !== key) reset();
    const sharing = isIOS(navigator.userAgent, navigator.maxTouchPoints) && typeof navigator.canShare === 'function';
    btn.style.minWidth = `${btn.offsetWidth}px`;
    setBusy(btn, true);
    try {
      if (!sharing) {
        const file = await fetched(ids);
        download(file, ids.length > 1 ? `${(o.name?.() ?? 'Photos').replace(/[/:\\]/g, '-')}.zip` : undefined);
        o.done?.();
      } else {
        const files = ready?.files ?? await each(ids);
        if (!navigator.canShare({ files })) throw new Error('these can’t be shared');
        if (navigator.userActivation?.isActive !== false) {
          try {
            await share(files);
            return;
          } catch (err) {
            if ((err as Error).name !== 'NotAllowedError') throw err;
          }
        }
        setReady({ key, files });
      }
    } catch (err) {
      console.warn('[save]', err);
      reset();
      showSaveNote('', 'Couldn’t save');
    } finally {
      setBusy(btn, false);
      if (!ready) btn.style.minWidth = '';
    }
  });
  return { reset: () => { if (ready) reset(); } };
}
