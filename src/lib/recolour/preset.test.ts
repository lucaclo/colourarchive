import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { lrTables } from '../match/lr-tables-node';
import { makeGrade, srgbDecode, srgbEncode, type PaletteSwatch } from './grade';
import { fitPreset, presetXmp, requestGrade, samplePhoto, type RecolourSample } from './preset';
import { bakeTable, identityTable } from './table';

const TEAL_ORANGE: PaletteSwatch[] = [
  { L: 0.55, C: 0.09, H: 200, share: 0.35 },
  { L: 0.7, C: 0.13, H: 55, share: 0.25 },
  { L: 0.3, C: 0.01, H: 0, share: 0.25 },
  { L: 0.5, C: 0.18, H: 25, share: 0.05 },
  { L: 0.9, C: 0.03, H: 85, share: 0.1 },
];

/** A made-up photo: a sky-to-ground scene of blues, greens, warm skin-like tones and greys. */
function scene(n = 4096): RecolourSample {
  let s = 3;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const base = [[0.35, 0.55, 0.8], [0.3, 0.5, 0.25], [0.85, 0.62, 0.5], [0.5, 0.5, 0.5], [0.7, 0.3, 0.25], [0.15, 0.15, 0.18]];
  const linear = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const b = base[i % base.length];
    const k = 0.6 + 0.6 * rnd();
    for (let c = 0; c < 3; c++) linear[i * 3 + c] = srgbDecode(Math.min(1, b[c] * k + (rnd() - 0.5) * 0.06));
  }
  return { n, linear };
}

describe('recolour: the Lightroom preset', async () => {
  const tables = await lrTables();

  it('moves nothing when the table changes nothing', () => {
    const fit = fitPreset(scene(), identityTable(), tables);
    assert.ok(fit.after < 0.3, `after ${fit.after}`);
    assert.equal(fit.word, 'Same grade');
    assert.equal(fit.adj.pointColors.length, 0);
    assert.ok(Math.abs(fit.adj.saturation) < 3 && Math.abs(fit.adj.vibrance) < 3);
  });

  it('gets most of the way to the recoloured photo, per pixel', () => {
    // The grade made for this photo, as the sheet and the server make it.
    const sc = scene();
    const fit = fitPreset(sc, bakeTable(makeGrade(TEAL_ORANGE, {}, Float32Array.from(sc.linear, srgbEncode)), 1), tables);
    assert.ok(fit.before > 2.5, `the recolour should be visible: ${fit.before}`);
    assert.ok(fit.after < fit.before * 0.4, `before ${fit.before}, after ${fit.after}`);
    assert.ok(fit.adj.pointColors.length <= 8);
    assert.ok(Number.isFinite(fit.distance));
  });

  it('writes a colour-only preset: no Exposure, no curve, in the Colour Archive group', () => {
    const fit = fitPreset(scene(), bakeTable(makeGrade(TEAL_ORANGE), 1), tables);
    const xmp = presetXmp(fit.adj, 'DSC06225');
    assert.ok(xmp.startsWith('<?xml') && xmp.includes('<x:xmpmeta'));
    assert.ok(!xmp.includes('Exposure2012'), 'would reset the photo’s own exposure');
    assert.ok(!xmp.includes('ToneCurvePV2012'));
    assert.ok(xmp.includes('>DSC06225 recoloured<'));
    assert.ok(xmp.includes('>Colour Archive<'));
  });

  it('samples a photo upright, about the asked number of pixels', async () => {
    // 300 × 100, rotated to portrait by its EXIF.
    const jpeg = await sharp({ create: { width: 300, height: 100, channels: 3, background: '#4080c0' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const s = await samplePhoto(jpeg, 3000);
    assert.ok(Math.abs(s.n - 3000) < 200, `${s.n}`);
    assert.equal(s.linear.length, s.n * 3);
    assert.ok(Math.abs(s.linear[2] - srgbDecode(0xc0 / 255)) < 0.02);
  });
});

describe('recolour: the grade a request means', () => {
  it('takes the sheet’s bias and light map as they are, without opening the photo', async () => {
    const enc = Float32Array.from(scene(2048).linear, srgbEncode);
    const own = makeGrade(TEAL_ORANGE, {}, enc);
    const g = await requestGrade({ swatches: TEAL_ORANGE, bias: [...own.bias], light: [...own.light] }, '/nonexistent/photo.jpg');
    assert.deepEqual([...g.bias], [...own.bias]);
    assert.deepEqual([...g.light], [...own.light]);
  });
  it('keeps an older sheet’s bias without a light map, and makes the light map from the photo', async () => {
    const s = scene(2048);
    const enc = Float32Array.from(s.linear, srgbEncode);
    const own = makeGrade(TEAL_ORANGE, {}, enc);
    const bias = [...own.bias].map((v) => v + 0.25);
    const g = await requestGrade({ swatches: TEAL_ORANGE, bias }, '/nonexistent/photo.jpg', s);
    assert.deepEqual([...g.bias], bias);
    assert.deepEqual([...g.light], [...own.light]);
  });
});
