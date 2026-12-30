// A quiet shutter for the few things kept for good (Round 20, D12): photos
// added, a book or zine PDF saved, a moving photo made, an album made. Never on
// taps or navigation. Made here with Web Audio, no files: two band-passed
// bursts of noise, 3.2 kHz then 1.8 kHz 55 ms later.
//
// Off unless turned on, from ⌘K ("Sounds on" / "Sounds off") or the Mac app's
// View menu, and kept per device in this browser's storage.

export const SOUND_KEY = 'ca.sound';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const store = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

/** Whether sounds are on here. Off by default, and off for anything but 'on'. */
export function soundOn(s: Store | null = store()): boolean {
  try {
    return s?.getItem(SOUND_KEY) === 'on';
  } catch {
    return false;
  }
}

export function setSound(on: boolean, s: Store | null = store()) {
  try {
    if (on) s?.setItem(SOUND_KEY, 'on');
    else s?.removeItem(SOUND_KEY);
  } catch {
    /* not kept; nothing plays */
  }
  if (typeof dispatchEvent === 'function') dispatchEvent(new CustomEvent('ca:sound', { detail: on }));
}

let ctx: AudioContext | null = null;

export function shutter() {
  if (!soundOn()) return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    const c = ctx;
    if (c.state === 'suspended') void c.resume();
    const now = c.currentTime;
    const burst = (at: number, dur: number, freq: number, gain: number) => {
      const len = Math.floor(c.sampleRate * dur);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
      const src = c.createBufferSource();
      src.buffer = buf;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq;
      bp.Q.value = 1.2;
      const g = c.createGain();
      g.gain.value = gain;
      src.connect(bp).connect(g).connect(c.destination);
      src.start(now + at);
    };
    burst(0, 0.018, 3200, 0.5);
    burst(0.055, 0.03, 1800, 0.35);
  } catch {
    /* no audio here */
  }
}
