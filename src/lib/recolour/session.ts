// Recolour's session (the overhaul's W5), kept in this browser: your last
// photo from the archive, Strength and Light, so the sheet opens where you
// left it. Imports and clips never come back (D1: the Mac lets them go when
// the sheet closes). Room for Masks (W8) when it comes. Pure, so it is tested
// here (session.test.ts); recolour-sheet.ts reads and writes it.

export const SESSION_KEY = 'recolour.session';

export interface RecolourSession {
  /** Your last archive photo's id; none after Change, or before a photo was chosen. */
  photo?: string;
  /** Strength as its slider has it, 0–100. */
  strength: number;
  /** The Light switch: on, the board's light; off, the photo's own. */
  light: boolean;
  /** Masks (W8), kept as it was written; unused for now. */
  masks?: boolean;
}

export const DEFAULT_STRENGTH = 75;
const DEFAULTS: RecolourSession = { strength: DEFAULT_STRENGTH, light: true };

const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200;

/** The session kept in this browser, or the defaults (Strength 75, Light on, no photo). */
export function readSession(store: Pick<Storage, 'getItem'> | null): RecolourSession {
  let saved: Record<string, unknown> = {};
  try {
    const v: unknown = JSON.parse(store?.getItem(SESSION_KEY) ?? 'null');
    if (v && typeof v === 'object' && !Array.isArray(v)) saved = v as Record<string, unknown>;
  } catch {
    // Private browsing, storage off, or not ours: the defaults.
  }
  const s = saved.strength;
  return {
    ...(isId(saved.photo) ? { photo: saved.photo } : {}),
    strength: typeof s === 'number' && Number.isFinite(s) && s >= 0 && s <= 100 ? Math.round(s) : DEFAULTS.strength,
    light: typeof saved.light === 'boolean' ? saved.light : DEFAULTS.light,
    ...(typeof saved.masks === 'boolean' ? { masks: saved.masks } : {}),
  };
}

/**
 * The session with `change` written over it, kept; `photo: null` forgets the
 * photo. What it now holds comes back.
 */
export function writeSession(
  store: Pick<Storage, 'getItem' | 'setItem'> | null,
  change: Partial<Omit<RecolourSession, 'photo'>> & { photo?: string | null },
): RecolourSession {
  const { photo, ...rest } = change;
  const next: RecolourSession = { ...readSession(store), ...rest };
  if (photo === null) delete next.photo;
  else if (isId(photo)) next.photo = photo;
  const clean = readSession({ getItem: () => JSON.stringify(next) });
  try {
    store?.setItem(SESSION_KEY, JSON.stringify(clean));
  } catch {
    // Full, or off: it is only a convenience.
  }
  return clean;
}
