import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ASSUMED_HFOV_DEG, maskCentroidX, offsetInFrame, photoHfov, subjectBearing, subjectLight } from './subject-light.ts';
import { sameLightAhead } from './relight.ts';
import { sunPosition } from './sun.ts';

const near = (a: number, b: number, tol = 0.05) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b} ±${tol}`);

// A 35 mm lens on full frame (35.9 mm wide), landscape:
//   hfov = 2·atan(35.9 / (2·35)) = 2·atan(0.51286) = 2 × 27.150° = 54.30°.
const HFOV_35 = 54.3;

describe('the subject in the frame', () => {
  it('a 35 mm lens on full frame sees 54.3° across, its portrait 37.8°', () => {
    near(photoHfov({ sensor: 'ff', focalLengthMm: 35 }, 6000, 4000), HFOV_35);
    // Portrait: 2·atan(24.0 / 70) = 2 × 18.93° = 37.85°.
    near(photoHfov({ sensor: 'ff', focalLengthMm: 35 }, 4000, 6000), 37.85);
  });
  it('no lens: the assumed 50°', () => {
    assert.equal(photoHfov(null), ASSUMED_HFOV_DEG);
    assert.equal(photoHfov({ sensor: 'nope', focalLengthMm: 35 }), ASSUMED_HFOV_DEG);
  });
  it('the angle off the heading is rectilinear, not linear', () => {
    // x = 0.9: atan((0.9 − 0.5) · 2 · tan(27.15°)) = atan(0.8 × 0.51286) = atan(0.41029) = 22.31°.
    near(offsetInFrame(0.9, HFOV_35), 22.31);
    near(offsetInFrame(0.1, HFOV_35), -22.31);
    near(offsetInFrame(1, HFOV_35), HFOV_35 / 2);
    assert.equal(offsetInFrame(0.5, HFOV_35), 0);
  });
  it('no mask is the frame’s centre', () => {
    assert.equal(subjectBearing(123, null, HFOV_35), 123);
  });
  it('a mask’s centroid is its alpha-weighted mean x', () => {
    // 4 × 1 mask, alpha only in columns 0 and 1 (centres 0.5 and 1.5):
    // mean x = (255·0.5 + 255·1.5) / 510 = 1.0 px, over 4 px = 0.25.
    const rgba = [255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 0, 255, 255, 255, 0];
    assert.equal(maskCentroidX(rgba, 4, 1), 0.25);
    assert.equal(maskCentroidX([255, 255, 255, 0], 1, 1), null);
  });
});

describe('the light on the subject: six hand-worked cases', () => {
  // `rel` = sun azimuth − camera-to-subject bearing, wrapped to (−180, 180].
  // |rel| ≤ 45 behind them, |rel| ≥ 135 in their face, between: from the side,
  // and the side is the sign (positive: the sun is right of the line of sight,
  // so the light comes from the right of the photo).
  it('1. facing east (90), subject centred, sun at 100°, 20° up: rel +10 → behind them', () => {
    assert.equal(subjectLight({ azimuth: 100, altitude: 20 }, subjectBearing(90, 0.5, HFOV_35)), 'Sun behind them');
  });
  it('2. facing east, sun in the west (270°), 20° up: rel 180 → in their face', () => {
    assert.equal(subjectLight({ azimuth: 270, altitude: 20 }, subjectBearing(90, 0.5, HFOV_35)), 'Sun in their face');
  });
  it('3. facing north (0), sun in the east (90°), 30° up: rel +90 → from the right', () => {
    assert.equal(subjectLight({ azimuth: 90, altitude: 30 }, subjectBearing(0, 0.5, HFOV_35)), 'Side light from the right');
  });
  it('4. facing north, sun in the west (270°): rel −90 → from the left', () => {
    assert.equal(subjectLight({ azimuth: 270, altitude: 30 }, subjectBearing(0, 0.5, HFOV_35)), 'Side light from the left');
  });
  it('5. the subject’s place in the frame changes the words', () => {
    // Facing north, sun at 60°, 15° up. Centred subject: rel +60 → side, right.
    assert.equal(subjectLight({ azimuth: 60, altitude: 15 }, subjectBearing(0, 0.5, HFOV_35)), 'Side light from the right');
    // Subject at x = 0.9: bearing 0 + 22.31 = 22.31; rel = 60 − 22.31 = 37.69 → behind them.
    assert.equal(subjectLight({ azimuth: 60, altitude: 15 }, subjectBearing(0, 0.9, HFOV_35)), 'Sun behind them');
  });
  it('6. across north: facing 350, subject at x = 0.1, sun at 160°, 10° up', () => {
    // Bearing 350 − 22.31 = 327.69; rel = 160 − 327.69 = −167.69 → in their face.
    near(subjectBearing(350, 0.1, HFOV_35), 327.69);
    assert.equal(subjectLight({ azimuth: 160, altitude: 10 }, subjectBearing(350, 0.1, HFOV_35)), 'Sun in their face');
    // Same heading, centred, sun at 20°: rel = 20 − 350 = +30 (wrapped) → behind them (low: rim, still behind).
    assert.equal(subjectLight({ azimuth: 20, altitude: 4 }, subjectBearing(350, 0.5, HFOV_35)), 'Sun behind them');
  });
  it('the band edges: 45° is still behind, 135° is already in their face', () => {
    assert.equal(subjectLight({ azimuth: 45, altitude: 20 }, 0), 'Sun behind them');
    assert.equal(subjectLight({ azimuth: 46, altitude: 20 }, 0), 'Side light from the right');
    assert.equal(subjectLight({ azimuth: 225, altitude: 20 }, 0), 'Sun in their face');
    assert.equal(subjectLight({ azimuth: 226, altitude: 20 }, 0), 'Side light from the left');
  });
  it('the sun at or below the horizon: nothing', () => {
    assert.equal(subjectLight({ azimuth: 90, altitude: 0 }, 90), null);
    assert.equal(subjectLight({ azimuth: 90, altitude: -4 }, 90), null);
    assert.equal(subjectLight({ azimuth: 90, altitude: 0.1 }, 90), 'Sun behind them');
  });
});

describe('Plan again with the light on the subject', () => {
  // A made-up place, at sea: 40° N, 40° W.
  const at = { lat: 40, lon: -40 };
  const taken = new Date('2026-06-01T12:00:00Z'); // morning there, the sun climbing in the east
  const then = sunPosition(at.lat, at.lon, taken);
  // Facing north-north-east: the sun (about 105°) is off to the right.
  const bearing = 20;
  const from = new Date('2026-12-01T00:00:00Z');

  it('finds the same words at the photo’s own altitude, the same side of noon, sooner than the exact sun', () => {
    const words = subjectLight(then, bearing);
    assert.equal(words, 'Side light from the right');
    const r = sameLightAhead(at.lat, at.lon, taken, from, 400, { bearing });
    if (r.kind !== 'light') return assert.fail(`expected a light match, got ${r.kind}`);
    assert.equal(r.words, words);
    assert.ok(r.at.getTime() >= from.getTime());
    // Checked again from scratch at the instant it chose.
    const there = sunPosition(at.lat, at.lon, r.at);
    assert.equal(subjectLight(there, bearing), words);
    near(there.altitude, then.altitude, 0.1);
    assert.ok(sunPosition(at.lat, at.lon, new Date(r.at.getTime() + 300_000)).altitude > there.altitude, 'still climbing: a morning');
    const exact = sameLightAhead(at.lat, at.lon, taken, from);
    assert.ok(exact.kind !== 'dark' && r.at.getTime() < exact.at.getTime(), 'sooner than the sun standing exactly where it did');
  });
  it('without a bearing, the search is the one it was', () => {
    assert.deepEqual(sameLightAhead(at.lat, at.lon, taken, from, 400, undefined), sameLightAhead(at.lat, at.lon, taken, from));
  });
  it('words that never come back fall back to the exact sun', () => {
    // Sun behind a subject due east at a June-morning altitude: by winter the
    // sun at that height is far to the south-east, until the season turns.
    const r = sameLightAhead(at.lat, at.lon, taken, from, 30, { bearing: then.azimuth });
    assert.notEqual(r.kind, 'light');
  });
});
