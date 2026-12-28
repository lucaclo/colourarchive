// A colour taken from the picture (the overhaul's W5): a tap on the picture
// in Recolour's panel sets the picked colour to the picture's own there, the
// mean of 5 × 5 of its full-size pixels under the tap. The picture is drawn
// `object-fit: contain`, so a point on it is found through the scale and the
// bars that fit leaves. Pure, so it is tested here (pick.test.ts);
// recolour-sheet.ts reads the pixels.

export interface Size { width: number; height: number }

/** How many pixels a side the colour is the mean of. */
export const PICK_BLOCK = 5;

/**
 * The picture's own pixel under a point (x, y) of the box it is drawn in,
 * `object-fit: contain`; null in the bars beside or above it, or with no picture.
 */
export function containedPixel(box: Size, picture: Size, x: number, y: number): { x: number; y: number } | null {
  if (!(box.width > 0 && box.height > 0 && picture.width > 0 && picture.height > 0)) return null;
  const k = Math.min(box.width / picture.width, box.height / picture.height);
  const u = (x - (box.width - picture.width * k) / 2) / k;
  const v = (y - (box.height - picture.height * k) / 2) / k;
  if (!(u >= 0 && v >= 0 && u <= picture.width && v <= picture.height)) return null;
  return { x: Math.min(picture.width - 1, Math.floor(u)), y: Math.min(picture.height - 1, Math.floor(v)) };
}

/**
 * The n × n block of pixels centred on (x, y), moved to lie inside a picture
 * of `width` × `height` (smaller only when the picture is).
 */
export function blockAround(x: number, y: number, width: number, height: number, n = PICK_BLOCK): { x: number; y: number; w: number; h: number } {
  const w = Math.max(1, Math.min(n, width));
  const h = Math.max(1, Math.min(n, height));
  const half = Math.floor(n / 2);
  return {
    x: Math.max(0, Math.min(width - w, Math.round(x) - half)),
    y: Math.max(0, Math.min(height - h, Math.round(y) - half)),
    w,
    h,
  };
}

const hex2 = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');

/** The mean colour of RGBA pixels (as getImageData gives them), as #rrggbb; mid grey for none. */
export function meanHex(rgba: ArrayLike<number>): string {
  const n = Math.floor(rgba.length / 4);
  if (!n) return '#808080';
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < n * 4; i += 4) {
    r += rgba[i];
    g += rgba[i + 1];
    b += rgba[i + 2];
  }
  return `#${hex2(r / n)}${hex2(g / n)}${hex2(b / n)}`;
}

/** The mean colour of the n × n pixels round (x, y) of an RGBA picture, as #rrggbb. */
export function colourAround(picture: Size & { data: ArrayLike<number> }, x: number, y: number, n = PICK_BLOCK): string {
  const b = blockAround(x, y, picture.width, picture.height, n);
  const out: number[] = [];
  for (let j = b.y; j < b.y + b.h; j++) {
    for (let i = b.x; i < b.x + b.w; i++) {
      const k = (j * picture.width + i) * 4;
      out.push(picture.data[k], picture.data[k + 1], picture.data[k + 2], picture.data[k + 3]);
    }
  }
  return meanHex(out);
}
