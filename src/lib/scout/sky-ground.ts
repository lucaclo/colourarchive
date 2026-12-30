/**
 * The sheet's ground, taken from the sky at the minute being looked at.
 *
 * Scout's content is the light, so the light is what tints the chrome around it
 * (the design language's "the content's colour, kept dark, becomes the ground").
 * The hue is the day bar's own colour at that sun altitude (`altitudeColour`),
 * so the sheet and the bar can never disagree; the lightness and chroma are held
 * low, as every tinted ground in the app is (`photo-tint.ts`'s ranges), so white
 * text keeps at least 12:1 and the ground reads as leather or slate at golden
 * hour and blue hour, never as a wash. Daylight and night carry almost no chroma
 * of their own, so the sheet stays the app's near-black then.
 */
import { srgb255ToOklch } from '../color';
import { oklchHex } from '../ui/photo-tint';
import { altitudeColour } from './daylight';

/** Night's lightness, the most a twilight can add, and the chroma ceiling. */
export const SKY_GROUND = { lMin: 0.155, lLift: 0.035, cMax: 0.04, cShare: 0.4 } as const;

export interface SkyGround {
  hex: string;
  L: number;
  C: number;
  H: number;
}

/** The ground for a sun altitude in degrees. */
export function skyGround(altitude: number): SkyGround {
  const sky = altitudeColour(altitude);
  const n = parseInt(sky.slice(1), 16);
  const o = srgb255ToOklch((n >> 16) & 255, (n >> 8) & 255, n & 255);
  const C = Math.min(SKY_GROUND.cMax, o.C * SKY_GROUND.cShare);
  // The more colourful the sky, the more light the ground keeps: night and
  // noon sit at the floor, golden hour and blue hour a little above it.
  const L = SKY_GROUND.lMin + SKY_GROUND.lLift * Math.min(1, o.C / 0.11);
  const H = Number.isFinite(o.H) ? o.H : 0;
  return { hex: oklchHex(L, C, H), L, C, H };
}

/**
 * The same ground, rounded so a scrub only restyles the sheet when the colour
 * has visibly moved (a few times across a whole day), not on every minute.
 */
export function skyGroundKey(g: SkyGround): string {
  return `${g.L.toFixed(3)}/${g.C.toFixed(3)}/${Math.round(g.H / 6) * 6}`;
}
