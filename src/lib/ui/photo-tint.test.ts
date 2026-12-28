import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { VIEWER_TINT, TOOL_TINT, contrast, oklchHex, parseSwatchAttr, pickTintColour, tintFrom } from './photo-tint';

const HEX = /^#[0-9a-f]{6}$/;

describe('photo tint', () => {
  it('reads the frames’ data-swatches, dropping what isn’t a colour', () => {
    const sw = parseSwatchAttr('#ff0000:0.5, nonsense,#00ff00:0,#0000ff:0.25');
    assert.equal(sw.length, 2);
    assert.ok(sw[0].H > 20 && sw[0].H < 35, `red hue ${sw[0].H}`);
    assert.equal(parseSwatchAttr(null).length, 0);
  });

  it('picks the most colourful colour, not the biggest', () => {
    // A frame that is mostly near-black and dull beige, with a smaller vivid red.
    const sw = parseSwatchAttr('#0b0c0e:0.5,#b8ab95:0.38,#c8241c:0.12');
    const pick = pickTintColour(sw)!;
    assert.ok(pick.H > 15 && pick.H < 40, `took hue ${pick.H}, wanted the red`);
  });

  it('lets no fleck tint the ground: a colour under 8% of the picture is passed over', () => {
    // White and grey with a thin red stripe: the ground stays neutral.
    assert.equal(tintFrom(parseSwatchAttr('#0b0c0e:0.4,#c9c5be:0.57,#c8241c:0.03')), null);
  });

  it('gives no tint for a photo without colour', () => {
    assert.equal(tintFrom(parseSwatchAttr('#111111:0.4,#808080:0.3,#f2f2f2:0.3')), null);
  });

  it('keeps white text at 12:1 or better and the tinted secondary at 7:1, on every hue', () => {
    for (let H = 0; H < 360; H += 15) {
      for (const range of [VIEWER_TINT, TOOL_TINT]) {
        const t = tintFrom([{ L: 0.6, C: 0.2, H, share: 1 }], range)!;
        for (const v of [t.base, t.highlight, t.press, t.tinted, t.subdued]) assert.match(v, HEX);
        assert.ok(contrast('#ffffff', t.base) >= 12, `white on ${t.base} (H ${H}) ${contrast('#ffffff', t.base).toFixed(1)}`);
        assert.ok(contrast(t.subdued, t.base) >= 7, `subdued on ${t.base} (H ${H}) ${contrast(t.subdued, t.base).toFixed(1)}`);
      }
    }
  });

  it('keeps the hue and holds the viewer darker and quieter than a tool', () => {
    const sw = [{ L: 0.55, C: 0.16, H: 250, share: 0.4 }];
    const v = tintFrom(sw, VIEWER_TINT)!, t = tintFrom(sw, TOOL_TINT)!;
    assert.equal(v.H, 250);
    assert.ok(v.L < t.L && v.C < t.C);
    assert.ok(v.L <= VIEWER_TINT.lMax && t.L <= TOOL_TINT.lMax);
  });

  it('steps the set by lightness: press under highlight under base under tinted', () => {
    const t = tintFrom([{ L: 0.5, C: 0.12, H: 140, share: 1 }])!;
    const lum = (h: string) => contrast(h, '#000000');
    assert.ok(lum(t.press) < lum(t.highlight) && lum(t.highlight) < lum(t.base) && lum(t.base) < lum(t.tinted));
  });

  it('fits sRGB by lowering chroma, keeping lightness', () => {
    assert.match(oklchHex(0.22, 0.3, 100), HEX);   // a yellow that dark and that strong can't exist
    assert.equal(oklchHex(0, 0, 0), '#000000');
    assert.equal(oklchHex(1, 0, 0), '#ffffff');
  });
});
