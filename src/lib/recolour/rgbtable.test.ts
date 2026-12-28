import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { describe, it } from 'node:test';
import { deflateSync, inflateSync } from 'node:zlib';
import { BASE85, base85, envelope, readRgbTable, RGB_TABLE_POINTS, rgbTable, tableBlob, unbase85 } from './rgbtable';
import { identityTable, type Table } from './table';

// The test's own reading of Lightroom's RGB table, written from the format's
// description and not from rgbtable.ts's helpers, so a mistake made the same
// way on both sides can't pass: its own base85 digits and arithmetic, its own
// layout (r outer, b inner, each channel a delta from the ramp on its axis).

const DIGITS = '0123456789' + 'abcdefghijklmnopqrstuvwxyz' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' + '.-:+=^!/*?' + '`' + "'|()[]{}@%$#";

function ownUnbase85(text: string): Uint8Array {
  assert.equal(text.length % 5, 0, 'whole 5-digit words');
  const out = new Uint8Array((text.length / 5) * 4);
  const view = new DataView(out.buffer);
  for (let w = 0; w < text.length / 5; w++) {
    let v = 0;
    let scale = 1;
    for (let k = 0; k < 5; k++) {
      const d = DIGITS.indexOf(text[w * 5 + k]);
      assert.ok(d >= 0, `not a digit: ${text[w * 5 + k]}`);
      v += d * scale;
      scale *= 85;
    }
    view.setUint32(w * 4, v, true);
  }
  return out;
}

function ownBase85(bytes: Uint8Array): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let s = '';
  for (let i = 0; i < bytes.length; i += 4) {
    const v = view.getUint32(i, true);
    for (let k = 0; k < 5; k++) s += DIGITS[Math.floor(v / 85 ** k) % 85];
  }
  return s;
}

/** A table's text read back the way Lightroom's format says: its header, samples by (ri, gi, bi), trailer and MD5. */
function ownRead(text: string) {
  const env = ownUnbase85(text);
  const envView = new DataView(env.buffer, env.byteOffset, env.byteLength);
  const blob = new Uint8Array(inflateSync(env.subarray(4)));
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const head = [0, 1, 2, 3].map((k) => view.getUint32(k * 4, true));
  const n = head[3];
  const nop = (i: number) => Math.floor((i * 65535 + Math.floor(n / 2)) / (n - 1));
  const at = (ri: number, gi: number, bi: number): number[] => {
    const o = 16 + ((ri * n + gi) * n + bi) * 6;
    return [ri, gi, bi].map((axis, c) => ((view.getUint16(o + c * 2, true) + nop(axis)) % 65536) / 65535);
  };
  const t = 16 + n * n * n * 6;
  return {
    envelopeLength: env.length,
    length: envView.getUint32(0, true),
    blobLength: blob.length,
    head,
    n,
    at,
    tail: [view.getUint32(t, true), view.getUint32(t + 4, true), view.getUint32(t + 8, true), view.getFloat64(t + 12, true), view.getFloat64(t + 20, true)],
    end: t + 28,
    md5: createHash('md5').update(blob).digest('hex').toUpperCase(),
  };
}

/** A table in our order (red fastest) from f(r, g, b), 0–1. */
function tableOf(n: number, f: (r: number, g: number, b: number) => number[]): Table {
  const data = new Float32Array(n * n * n * 3);
  let i = 0;
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
    for (const v of f(r / (n - 1), g / (n - 1), b / (n - 1))) data[i++] = v;
  }
  return { size: n, data };
}

/** Not symmetric in r, g and b: each output leans on a different input, so a swapped axis shows. */
const lopsided = (r: number, g: number, b: number) => [0.05 + 0.9 * r * (1 - 0.3 * g), 0.2 + 0.6 * g * g + 0.1 * b, 0.95 - 0.8 * b + 0.05 * r];

describe('recolour: Lightroom’s RGB table', () => {
  it('has Adobe’s 85 base85 digits, each once, in value order', () => {
    assert.equal(DIGITS.length, 85);
    assert.equal(BASE85.length, 85);
    assert.equal(new Set(BASE85).size, 85);
    assert.equal(BASE85, DIGITS);
    assert.ok(!/[&<>"]/.test(BASE85), 'no digit needs escaping in XML but the apostrophe');
  });

  it('writes base85 least significant digit first, and reads it back, on random bytes', () => {
    // One word each: 1, 86 (1 + 1 × 85) and 0xFFFFFFFF.
    assert.equal(base85(Uint8Array.of(1, 0, 0, 0)), '10000');
    assert.equal(base85(Uint8Array.of(86, 0, 0, 0)), '11000');
    assert.equal(base85(Uint8Array.of(0xff, 0xff, 0xff, 0xff)), '0cSn%');
    for (const length of [0, 4, 8, 400, 4096, 65536]) {
      const bytes = new Uint8Array(randomBytes(length));
      const text = base85(bytes);
      assert.equal(text.length, (length / 4) * 5);
      assert.deepEqual(new Uint8Array(unbase85(text)), bytes);
      assert.deepEqual(ownUnbase85(text), bytes, 'as the format reads it');
      assert.deepEqual(new Uint8Array(unbase85(ownBase85(bytes))), bytes, 'reads text written as the format says');
    }
    assert.throws(() => base85(new Uint8Array(5)), /whole 4-byte words/);
    assert.throws(() => unbase85('0000~'), /Not base85/);
  });

  it('decodes back within 1/65535 of the table, each sample in its own place', () => {
    const t = tableOf(RGB_TABLE_POINTS, lopsided);
    const { text } = rgbTable(t);
    const read = ownRead(text);
    assert.deepEqual(read.head, [1, 1, 3, 32]);
    assert.deepEqual(read.tail, [1, 3, 0, 0, 1], 'the display family: sRGB primaries and gamma, amount 0–1');
    assert.equal(read.end, read.blobLength, 'nothing after the trailer');
    // Lattice points (ri, gi, bi), none with two indices alike, and the corners.
    for (const [ri, gi, bi] of [[0, 0, 0], [31, 31, 31], [1, 5, 30], [30, 2, 9], [7, 19, 0], [31, 0, 13], [12, 27, 4]]) {
      const want = lopsided(ri / 31, gi / 31, bi / 31);
      const got = read.at(ri, gi, bi);
      for (let c = 0; c < 3; c++) {
        assert.ok(Math.abs(got[c] - want[c]) <= 1 / 65535, `(${ri}, ${gi}, ${bi}) channel ${c}: ${got[c]} for ${want[c]}`);
      }
    }
    // The decoder for checks gives the whole table back in our order.
    const back = readRgbTable(text);
    assert.equal(back.table.size, 32);
    assert.deepEqual(back.space, [1, 3, 0, 0, 1]);
    let worst = 0;
    for (let i = 0; i < t.data.length; i++) worst = Math.max(worst, Math.abs(back.table.data[i] - t.data[i]));
    assert.ok(worst <= 1 / 65535, `worst ${worst * 65535} counts`);
  });

  it('stores each sample as its delta from the identity ramp: the ramp itself is all zeros', () => {
    // floor((i × 65535 + (n >> 1)) / (n − 1)), written out here: 31711 at i = 15 of 32, not round(15/31 × 65535) = 31710.
    const n = RGB_TABLE_POINTS;
    const nop = (i: number) => Math.floor((i * 65535 + Math.floor(n / 2)) / (n - 1));
    assert.equal(nop(15), 31711);
    const blob = tableBlob(tableOf(n, (r, g, b) => [r, g, b].map((v) => nop(Math.round(v * (n - 1))) / 65535)));
    const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
    const nonZero: number[] = [];
    for (let k = 0; k < n * n * n * 3; k++) if (view.getUint16(16 + k * 2, true) !== 0) nonZero.push(k);
    assert.deepEqual(nonZero.slice(0, 5), [], `${nonZero.length} samples off the ramp`);
  });

  it('clamps a table outside 0–1 to 0–1', () => {
    const read = ownRead(rgbTable(tableOf(4, (r, g, b) => [r * 2 - 0.5, -g, b + 1])).text);
    assert.deepEqual(read.at(3, 3, 3), [1, 0, 1]);
    assert.deepEqual(read.at(0, 0, 0), [0, 0, 1]);
  });

  it('pads the envelope with zeros to whole 4-byte words, after its length and zlib (level 9)', () => {
    // Tables whose zlib ends at every remainder mod 4, so the padding is exercised.
    const remainders = new Set<number>();
    for (let k = 0; k < 24; k++) {
      const t = k === 0 ? identityTable(RGB_TABLE_POINTS) : tableOf(8 + (k % 5), (r, g, b) => [r ** (1 + k / 10), g * (1 - k / 50), (b + r * k / 30) / 2]);
      const blob = tableBlob(t);
      const z = deflateSync(blob, { level: 9 });
      remainders.add((4 + z.length) % 4);
      const env = envelope(blob);
      assert.equal(env.length % 4, 0, `envelope of ${env.length} bytes`);
      const padded = new Uint8Array(Math.ceil((4 + z.length) / 4) * 4);
      new DataView(padded.buffer).setUint32(0, blob.length, true);
      padded.set(z, 4);
      assert.deepEqual(new Uint8Array(env), padded);
      const read = ownRead(base85(env));
      assert.equal(read.envelopeLength % 4, 0);
      assert.equal(read.length, read.blobLength);
    }
    assert.deepEqual([...remainders].sort(), [0, 1, 2, 3], 'some tables needed 1, 2 and 3 bytes of padding');
  });

  it('is named by the upper-case hex MD5 of the uncompressed table', () => {
    const t = tableOf(RGB_TABLE_POINTS, lopsided);
    const { id, text } = rgbTable(t);
    assert.match(id, /^[0-9A-F]{32}$/);
    assert.equal(id, ownRead(text).md5);
    assert.equal(id, createHash('md5').update(tableBlob(t)).digest('hex').toUpperCase());
    assert.equal(readRgbTable(text).id, id);
    assert.notEqual(rgbTable(identityTable(RGB_TABLE_POINTS)).id, id);
  });
});
