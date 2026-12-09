import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chooseSpot, lowContrastIn, pixelLuminance, spotRect, subjectIn, SPOTS, type Block, type LumGrid, type MaskGrid, type Rect } from './caption-spot';

/** A w × h mask with the subject filling [x0, x1) × [y0, y1), in cells. */
function mask(w: number, h: number, x0: number, x1: number, y0: number, y1: number): MaskGrid {
  const alpha = new Uint8Array(w * h);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) alpha[y * w + x] = 255;
  return { w, h, alpha };
}

// A page 100 × 140, the photo filling it, text kept 8 in from its edges.
const page: Rect = { x: 0, y: 0, w: 100, h: 140 };
const area: Rect = { x: 8, y: 8, w: 84, h: 124 };
const caption: Block = { textW: 30, textH: 10, pad: 0, band: null };
const bottomCentre = { align: 'center', valign: 'bottom' } as const;

describe('spotRect', () => {
  it('places the block as the drawing does', () => {
    assert.deepEqual(spotRect(area, caption, { align: 'left', valign: 'top' }), { x: 8, y: 8, w: 30, h: 10 });
    assert.deepEqual(spotRect(area, caption, { align: 'right', valign: 'bottom' }), { x: 62, y: 122, w: 30, h: 10 });
    assert.deepEqual(spotRect(area, caption, { align: 'center', valign: 'middle' }), { x: 35, y: 65, w: 30, h: 10 });
  });
  it('takes in a plate, and a band runs the width whatever the align', () => {
    assert.deepEqual(spotRect(area, { ...caption, pad: 5 }, { align: 'left', valign: 'top' }), { x: 3, y: 4, w: 40, h: 18 });
    const band = { ...caption, pad: 5, band: { x: 0, w: 100 } };
    assert.deepEqual(spotRect(area, band, { align: 'left', valign: 'bottom' }), spotRect(area, band, { align: 'right', valign: 'bottom' }));
    assert.equal(spotRect(area, band, bottomCentre).w, 100);
  });
});

describe('subjectIn', () => {
  it('weighs the mask by area, inside the clip only', () => {
    const m = mask(10, 14, 0, 5, 0, 14); // the left half
    assert.equal(subjectIn(m, page, page, page), 50 * 140);
    assert.equal(subjectIn(m, page, page, { x: 40, y: 0, w: 20, h: 10 }), 10 * 10);
    assert.equal(subjectIn(m, page, { x: 50, y: 0, w: 50, h: 140 }, page), 0);
  });
});

describe('chooseSpot', () => {
  it('a figure on the left sends the caption right', () => {
    const m = mask(10, 14, 1, 4, 3, 14);
    const s = chooseSpot(m, page, page, area, caption, { align: 'left', valign: 'bottom' });
    assert.deepEqual(s, { align: 'right', valign: 'bottom' });
  });

  it('a figure on the right sends it left', () => {
    const m = mask(10, 14, 6, 9, 3, 14);
    assert.deepEqual(chooseSpot(m, page, page, area, caption, { align: 'right', valign: 'bottom' }), { align: 'left', valign: 'bottom' });
  });

  it('a figure standing in the middle: the nearest clear place to the default', () => {
    const m = mask(10, 14, 4, 6, 2, 14);
    assert.deepEqual(chooseSpot(m, page, page, area, caption, bottomCentre), { align: 'left', valign: 'bottom' });
  });

  it('a figure filling the bottom sends it up, as little as it can', () => {
    const m = mask(10, 14, 0, 10, 8, 14);
    assert.deepEqual(chooseSpot(m, page, page, area, caption, bottomCentre), { align: 'center', valign: 'middle' });
    const tall = mask(10, 14, 0, 10, 5, 14);
    assert.deepEqual(chooseSpot(tall, page, page, area, caption, bottomCentre), { align: 'center', valign: 'top' });
  });

  it('a band can only go up or down', () => {
    const m = mask(10, 14, 0, 3, 9, 14);
    const band: Block = { ...caption, pad: 3, band: { x: 0, w: 100 } };
    assert.equal(chooseSpot(m, page, page, area, band, bottomCentre).valign !== 'bottom', true);
  });

  it('ties keep the default', () => {
    const empty = mask(10, 14, 0, 0, 0, 0);
    assert.deepEqual(chooseSpot(empty, page, page, area, caption, bottomCentre), bottomCentre);
    // A subject clear of every spot but one: the default is among the clear ones.
    const top = mask(10, 14, 0, 3, 0, 2);
    assert.deepEqual(chooseSpot(top, page, page, area, caption, bottomCentre), bottomCentre);
  });

  it('the crop changes the answer', () => {
    // A landscape photo, filling a portrait page: only its middle third shows.
    // The figure stands at 40–50% across the photo: left of the page centre once cropped.
    const m = mask(30, 10, 12, 15, 2, 10);
    const frame: Rect = { x: -110, y: 0, w: 320, h: 140 }; // panned to the centre
    const s = chooseSpot(m, frame, page, area, caption, bottomCentre);
    assert.deepEqual(s, { align: 'right', valign: 'bottom' });
    // Panned further left: the figure now stands across the centre and the right.
    const shifted: Rect = { ...frame, x: -90 };
    assert.deepEqual(chooseSpot(m, shifted, page, area, caption, bottomCentre), { align: 'left', valign: 'bottom' });
  });

  it('a subject cropped off the page leaves the default', () => {
    const m = mask(30, 10, 0, 3, 0, 10);
    const frame: Rect = { x: -110, y: 0, w: 320, h: 140 };
    assert.deepEqual(chooseSpot(m, frame, page, area, caption, bottomCentre), bottomCentre);
  });

  it('offers all nine places', () => {
    assert.equal(SPOTS.length, 9);
    assert.equal(new Set(SPOTS.map((s) => `${s.align}/${s.valign}`)).size, 9);
  });
});

/** A 10 × 14 photo whose cell luminance is `at(x, y)`. */
function photo(at: (x: number, y: number) => number): LumGrid {
  const lum = new Float32Array(10 * 14);
  for (let y = 0; y < 14; y++) for (let x = 0; x < 10; x++) lum[y * 10 + x] = at(x, y);
  return { w: 10, h: 14, lum };
}
/** Mask cells: several blocks of subject, [x0, x1) × [y0, y1) each. */
function masks(...blocks: [number, number, number, number][]): MaskGrid {
  const alpha = new Uint8Array(10 * 14);
  for (const [x0, x1, y0, y1] of blocks) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) alpha[y * 10 + x] = 255;
  return { w: 10, h: 14, alpha };
}
const WHITE = 1;
const BLACK = pixelLuminance(0x14, 0x13, 0x12); // the zine's black ink
const centreMiddle = { align: 'center', valign: 'middle' } as const;

describe('readability', () => {
  it('measures the share of the box under 3:1 with the text', () => {
    const p = photo((_x, y) => (y < 2 ? 0.9 : 0.02));
    assert.equal(lowContrastIn(p, WHITE, page, page, { x: 0, y: 0, w: 100, h: 20 }), 1);
    assert.equal(lowContrastIn(p, WHITE, page, page, { x: 0, y: 30, w: 100, h: 20 }), 0);
    assert.equal(lowContrastIn(p, WHITE, page, page, { x: 0, y: 10, w: 100, h: 20 }), 0.5);
    assert.equal(lowContrastIn(p, BLACK, page, page, { x: 0, y: 30, w: 100, h: 20 }), 1);
  });

  // A figure across the middle: the top and bottom rows are both clear of it.
  const across = masks([3, 7, 4, 10]);

  it('white text keeps off a bright band', () => {
    const bright = { photo: photo((_x, y) => (y < 2 ? 0.9 : 0.02)), text: WHITE };
    assert.deepEqual(chooseSpot(across, page, page, area, caption, centreMiddle), { align: 'center', valign: 'top' }, 'by the subject alone, the top');
    assert.deepEqual(chooseSpot(across, page, page, area, caption, centreMiddle, bright), { align: 'center', valign: 'bottom' });
  });

  it('black text keeps off a dark band', () => {
    const darkTop = { photo: photo((_x, y) => (y < 2 ? 0.01 : 0.6)), text: BLACK };
    const darkFoot = { photo: photo((_x, y) => (y >= 12 ? 0.01 : 0.6)), text: BLACK };
    assert.deepEqual(chooseSpot(across, page, page, area, caption, centreMiddle, darkTop), { align: 'center', valign: 'bottom' });
    assert.deepEqual(chooseSpot(across, page, page, area, caption, centreMiddle, darkFoot), { align: 'center', valign: 'top' });
  });

  it('getting off a person still comes first when the default covers them', () => {
    // Readable only on the person; everywhere else is as bright as the white text.
    const m = masks([4, 6, 9, 14]);
    const read = { photo: photo((x, y) => (x >= 3 && x < 7 && y >= 12 ? 0.02 : 0.9)), text: WHITE };
    assert.deepEqual(chooseSpot(m, page, page, area, caption, bottomCentre, read), { align: 'left', valign: 'bottom' });
  });

  it('never moves somewhere harder to read when the default barely covers the subject', () => {
    // A figure down the right, and a sliver of it (3%) under the default caption.
    const m = masks([7, 10, 0, 14], [5, 7, 12, 14]);
    const read = { photo: photo((x, y) => (x >= 3 && x < 7 && y >= 12 ? 0.02 : 0.9)), text: WHITE };
    assert.deepEqual(chooseSpot(m, page, page, area, caption, bottomCentre), { align: 'left', valign: 'bottom' }, 'by the subject alone, it moves');
    assert.deepEqual(chooseSpot(m, page, page, area, caption, bottomCentre, read), bottomCentre);
  });

  it('moves off a patch it can’t be read on when that keeps it clear of the subject', () => {
    const m = masks([0, 2, 0, 2]);
    const read = { photo: photo((_x, y) => (y >= 12 ? 0.9 : 0.02)), text: WHITE };
    assert.deepEqual(chooseSpot(m, page, page, area, caption, bottomCentre), bottomCentre, 'by the subject alone, it stays');
    assert.deepEqual(chooseSpot(m, page, page, area, caption, bottomCentre, read), centreMiddle);
  });

  it('a plated block (no reading) is placed by the subject alone', () => {
    assert.deepEqual(chooseSpot(across, page, page, area, caption, centreMiddle, null), { align: 'center', valign: 'top' });
  });
});
