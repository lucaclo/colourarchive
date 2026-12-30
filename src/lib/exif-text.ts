// EXIF set as a printer would (Round 20, D9): ƒ for the aperture, a narrow
// no-break space before a unit (1/250 s, 35 mm), × between dimensions and a
// real minus (U+2212) for a negative EV. The one place an EXIF value is
// written for reading: the viewer's caption and Details, and Scout's photo
// cards. The values themselves are stored as the camera's ingest wrote them
// ("f/2.8", "1/250s", "35mm"), which search reads; only what is shown changes.

/** U+202F, between a number and its unit. */
export const UNIT_SPACE = ' ';
const MINUS = '−';

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').trim());
  return Number.isFinite(n) ? n : null;
};

/** "f/2.8", "F2.8" or 2.8 → "ƒ/2.8". */
export function apertureText(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  const n = num(s.replace(/^[fƒ]\s*\/?\s*/i, ''));
  return n == null ? s : `ƒ/${Number(n.toFixed(1))}`;
}

/** "1/250s", "1/250", "2s" or 0.004 → "1/250 s", "2 s", "1/250 s". */
export function shutterText(v: unknown): string {
  if (typeof v === 'number') {
    if (!(v > 0)) return '';
    return v >= 1 ? `${Number.isInteger(v) ? v : Number(v.toFixed(1))}${UNIT_SPACE}s` : `1/${Math.round(1 / v)}${UNIT_SPACE}s`;
  }
  const s = String(v ?? '').trim();
  if (!s) return '';
  const m = s.match(/^(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)\s*(?:s|sec)?$/i);
  return m ? `${m[1]}${UNIT_SPACE}s` : s;
}

/** "35mm", "35 mm" or 35 → "35 mm"; `eq` marks a 35 mm equivalent. */
export function focalText(v: unknown, eq = false): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  const n = num(s.replace(/\s*mm$/i, ''));
  if (n == null) return s;
  return `${Number(n.toFixed(1))}${UNIT_SPACE}mm${eq ? ' eq.' : ''}`;
}

export function isoText(v: unknown): string {
  const s = String(v ?? '').trim().replace(/^ISO\s*/i, '');
  return s ? `ISO ${s}` : '';
}

/** 6000, 4000 → "6000 × 4000". */
export function dimensionsText(w: number, h: number): string {
  return `${w}${UNIT_SPACE}×${UNIT_SPACE}${h}`;
}

/** −0.3 → "−0.3 EV", 0.7 → "+0.7 EV". */
export function evText(ev: number): string {
  const r = Number(ev.toFixed(1));
  const sign = r < 0 ? MINUS : r > 0 ? '+' : '';
  return `${sign}${Math.abs(r)}${UNIT_SPACE}EV`;
}

export type ExifKey = 'aperture' | 'shutter' | 'focal' | 'iso';

/** One stored value, as it is shown. Anything it doesn't know stays as it was. */
export function exifText(key: string, v: unknown): string {
  if (key === 'aperture') return apertureText(v);
  if (key === 'shutter') return shutterText(v);
  if (key === 'focal') return focalText(v);
  if (key === 'iso') return isoText(v);
  return String(v ?? '');
}
