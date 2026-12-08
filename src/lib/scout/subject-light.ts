/**
 * Where the light was on a placed photo's subject (issue #222).
 *
 * Scout's aim lighting (`lighting.ts`) asks how the sun stands to the way the
 * camera points. A photograph's subject is rarely dead centre, though, so this
 * turns the camera's heading into the bearing from the camera to the subject
 * first: the subject's horizontal position in the frame (the centroid of its
 * #209 cover mask, or the frame's centre when there is none) is an angle off
 * the heading through the lens's horizontal field of view. The sun's direction
 * relative to that bearing then names the light, in four phrases.
 *
 * The bands are `lighting.ts`'s own (±45° back, ±135° front, the middle third
 * side), so a photo's card and a kept spot's aim never disagree about what
 * "behind" means. Low back light, which Scout calls rim, is still "behind them".
 *
 * Pure: no DOM. The page reads the mask's pixels and hands them in.
 */

import { angleDelta, fieldOfView, sensorByKey } from './frame';
import { describeLighting } from './lighting';

export type SubjectLightWords = 'Sun behind them' | 'Side light from the left' | 'Side light from the right' | 'Sun in their face';

/**
 * The horizontal field of view assumed when the file names no lens: about a
 * 40 mm lens on full frame, between the 35 and 50 mm that most of the archive
 * is shot at. A wrong guess moves an off-centre subject's bearing by a few
 * degrees, and only near a band edge can that change the words.
 */
export const ASSUMED_HFOV_DEG = 50;

/** The lens's horizontal field of view for a photo, or the assumption above. */
export function photoHfov(lens: { sensor: string; focalLengthMm: number } | null | undefined, width?: number, height?: number): number {
  const sensor = lens ? sensorByKey(lens.sensor) : undefined;
  if (!lens || !sensor || !(lens.focalLengthMm > 0)) return ASSUMED_HFOV_DEG;
  const portrait = Boolean(width && height && height > width);
  return fieldOfView(sensor, lens.focalLengthMm, portrait ? 'portrait' : 'landscape').horizontalDeg;
}

/**
 * The alpha-weighted mean x of a mask's pixels, as a fraction of its width
 * (0 left edge, 1 right edge). Null when nothing is opaque. `rgba` is
 * `ImageData.data`: four bytes a pixel, alpha last.
 */
export function maskCentroidX(rgba: ArrayLike<number>, width: number, height: number): number | null {
  let sum = 0;
  let weighted = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = rgba[(y * width + x) * 4 + 3];
      if (!a) continue;
      sum += a;
      weighted += a * (x + 0.5);
    }
  }
  return sum > 0 ? weighted / sum / width : null;
}

/**
 * Degrees from the heading to a point at `x` across the frame (0..1),
 * positive to the right. Rectilinear: tan grows linearly across the sensor,
 * the angle does not.
 */
export function offsetInFrame(x: number, hfovDeg: number): number {
  const half = (hfovDeg / 2) * (Math.PI / 180);
  return Math.atan((x - 0.5) * 2 * Math.tan(half)) * (180 / Math.PI);
}

/** The bearing from the camera to the subject, degrees clockwise from north. */
export function subjectBearing(heading: number, x: number | null, hfovDeg: number): number {
  const off = x == null ? 0 : offsetInFrame(x, hfovDeg);
  return (((heading + off) % 360) + 360) % 360;
}

/**
 * The light on the subject, or null with the sun at or below the horizon.
 * `bearing` is the camera-to-subject bearing from `subjectBearing`.
 */
export function subjectLight(sun: { azimuth: number; altitude: number }, bearing: number): SubjectLightWords | null {
  const l = describeLighting({ aimBearing: bearing, sunAzimuth: sun.azimuth, sunAltitude: sun.altitude, lit: true });
  switch (l.direction) {
    case 'back':
    case 'rim':
      return 'Sun behind them';
    case 'front':
      return 'Sun in their face';
    case 'side':
      return angleDelta(bearing, sun.azimuth) < 0 ? 'Side light from the left' : 'Side light from the right';
    default:
      return null;
  }
}
