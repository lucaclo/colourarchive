import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { blockAround, colourAround, containedPixel, meanHex } from './pick';

/** A picture w × h whose red is its x × 10 and green its y × 10, blue 50. */
function ramp(width: number, height: number) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const k = (y * width + x) * 4;
    data.set([x * 10, y * 10, 50, 255], k);
  }
  return { width, height, data };
}

describe('recolour: a colour taken from the picture', () => {
  it('finds the picture’s own pixel under a point, through contain’s scale', () => {
    // 2000 × 1000 drawn in a 400 × 200 box: a fifth the size, no bars.
    assert.deepEqual(containedPixel({ width: 400, height: 200 }, { width: 2000, height: 1000 }, 100, 50), { x: 500, y: 250 });
    assert.deepEqual(containedPixel({ width: 400, height: 200 }, { width: 2000, height: 1000 }, 400, 200), { x: 1999, y: 999 }, 'the far corner, inside');
  });

  it('allows for the bars contain leaves, and is null in them', () => {
    // A square picture in a 300 × 100 box: 100 × 100 in the middle, bars 100 wide either side.
    const box = { width: 300, height: 100 };
    const pic = { width: 1000, height: 1000 };
    assert.equal(containedPixel(box, pic, 50, 50), null, 'the left bar');
    assert.equal(containedPixel(box, pic, 250, 50), null, 'the right bar');
    assert.deepEqual(containedPixel(box, pic, 150, 50), { x: 500, y: 500 });
    assert.deepEqual(containedPixel(box, pic, 100, 0), { x: 0, y: 0 });
    // A tall picture in a wide box: bars at the sides; a wide one in a tall box: above and below.
    assert.deepEqual(containedPixel({ width: 100, height: 300 }, { width: 1000, height: 1000 }, 50, 150), { x: 500, y: 500 });
    assert.equal(containedPixel({ width: 100, height: 300 }, { width: 1000, height: 1000 }, 50, 20), null, 'the bar above');
    assert.equal(containedPixel({ width: 0, height: 0 }, pic, 0, 0), null, 'not laid out');
    assert.equal(containedPixel(box, { width: 0, height: 0 }, 0, 0), null, 'not loaded');
  });

  it('takes the 5 × 5 block centred on the pixel, kept inside the picture', () => {
    assert.deepEqual(blockAround(10, 10, 100, 100), { x: 8, y: 8, w: 5, h: 5 });
    assert.deepEqual(blockAround(0, 0, 100, 100), { x: 0, y: 0, w: 5, h: 5 }, 'the corner: moved in');
    assert.deepEqual(blockAround(99, 99, 100, 100), { x: 95, y: 95, w: 5, h: 5 }, 'the far corner');
    assert.deepEqual(blockAround(1, 1, 3, 2), { x: 0, y: 0, w: 3, h: 2 }, 'a picture smaller than the block');
  });

  it('gives the mean of the block’s pixels as a hex', () => {
    const pic = ramp(20, 20);
    // x 8–12, y 3–7: red mean 100, green mean 50.
    assert.equal(colourAround(pic, 10, 5), '#643232');
    // At the corner the block moves in: x 0–4, y 0–4, mean 20 and 20.
    assert.equal(colourAround(pic, 0, 0), '#141432');
    assert.equal(meanHex([255, 0, 0, 255, 0, 0, 255, 255]), '#800080', 'rounded');
    assert.equal(meanHex([]), '#808080', 'none: mid grey');
  });
});
