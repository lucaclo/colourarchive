import { createHash } from 'node:crypto';
import { deflateSync, inflateSync } from 'node:zlib';
import type { Table } from './table';

// The grade's own table as Lightroom reads one (W2): a Look's `crs:RGBTable`,
// so Lightroom applies the exact colours instead of a slider fit. Adobe
// doesn't publish the format; this follows the public reverse-engineering of
// Adobe's own profiles (film-sim-delivery, references/rgb-table-format.md),
// written from its description. Unverified in Lightroom until one is imported.
//
// The table, all little-endian:
//   u32 1, u32 1, u32 3 (dimensions), u32 N (divisions);
//   N³ samples of u16 R, G, B, r outer, g middle, b inner (blue fastest: the
//   opposite of our tables), each a delta from the identity ramp on its own
//   axis (R against r, G against g, B against b);
//   u32 primaries 1, u32 gamma 3, u32 gamut 0, f64 min 0, f64 max 1: the
//   "display" family, sRGB-encoded in and out, over Adobe Standard.
// In the file: u32 length, zlib (level 9) of the table, zeros to a whole
// number of 4-byte words (unpadded ones are reported to hang Camera Raw),
// written in Adobe's base85. Its id is the upper-case hex MD5 of the table.

/** Lattice points per side, as Adobe's own profiles. */
export const RGB_TABLE_POINTS = 32;

/** Adobe's base85 digits, in value order. */
export const BASE85 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?`\'|()[]{}@%$#';

const DIGIT = new Int8Array(128).fill(-1);
for (let i = 0; i < BASE85.length; i++) DIGIT[BASE85.charCodeAt(i)] = i;

/** The "display" family: sRGB primaries and gamma, full gamut, amount 0–1. */
const PRIMARIES = 1, GAMMA = 3, GAMUT = 0, MIN_AMOUNT = 0, MAX_AMOUNT = 1;

/** The identity ramp the samples are deltas from. */
export function ramp(n: number): number[] {
  return Array.from({ length: n }, (_, i) => Math.floor((i * 65535 + (n >> 1)) / (n - 1)));
}

const blobLength = (n: number) => 16 + n * n * n * 6 + 12 + 16;

/** The uncompressed table, from one of ours (encoded sRGB, red fastest). */
export function tableBlob(t: Table): Buffer {
  const n = t.size;
  if (!(n >= 2)) throw new Error('An RGB table needs at least 2 points a side');
  const nop = ramp(n);
  const buf = Buffer.alloc(blobLength(n));
  let o = 0;
  for (const v of [1, 1, 3, n]) { buf.writeUInt32LE(v, o); o += 4; }
  const d = t.data;
  const q = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 65535);
  for (let r = 0; r < n; r++) {
    for (let g = 0; g < n; g++) {
      for (let b = 0; b < n; b++, o += 6) {
        const at = ((b * n + g) * n + r) * 3;
        buf.writeUInt16LE((q(d[at]) - nop[r]) & 0xffff, o);
        buf.writeUInt16LE((q(d[at + 1]) - nop[g]) & 0xffff, o + 2);
        buf.writeUInt16LE((q(d[at + 2]) - nop[b]) & 0xffff, o + 4);
      }
    }
  }
  for (const v of [PRIMARIES, GAMMA, GAMUT]) { buf.writeUInt32LE(v, o); o += 4; }
  buf.writeDoubleLE(MIN_AMOUNT, o);
  buf.writeDoubleLE(MAX_AMOUNT, o + 8);
  return buf;
}

/** u32 length + zlib (level 9) of the table, padded with zeros to whole 4-byte words. */
export function envelope(blob: Uint8Array): Buffer {
  const z = deflateSync(blob, { level: 9 });
  const used = 4 + z.length;
  const out = Buffer.alloc(used + ((4 - (used % 4)) % 4));
  out.writeUInt32LE(blob.length, 0);
  out.set(z, 4);
  return out;
}

/** Adobe's base85: each 4 bytes, as a little-endian u32, five digits, least significant first. */
export function base85(bytes: Uint8Array): string {
  if (bytes.length % 4) throw new Error('base85 takes whole 4-byte words');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: string[] = [];
  for (let i = 0; i < bytes.length; i += 4) {
    let v = view.getUint32(i, true);
    for (let k = 0; k < 5; k++) {
      out.push(BASE85[v % 85]);
      v = Math.floor(v / 85);
    }
  }
  return out.join('');
}

/** base85 back to bytes. */
export function unbase85(text: string): Buffer {
  if (text.length % 5) throw new Error('Not base85: not whole 5-digit words');
  const out = Buffer.alloc((text.length / 5) * 4);
  for (let i = 0, o = 0; i < text.length; i += 5, o += 4) {
    let v = 0;
    for (let k = 4; k >= 0; k--) {
      const c = text.charCodeAt(i + k);
      const d = c < 128 ? DIGIT[c] : -1;
      if (d < 0) throw new Error(`Not base85: ${JSON.stringify(text[i + k])}`);
      v = v * 85 + d;
    }
    if (v > 0xffffffff) throw new Error('Not base85: a word past 32 bits');
    out.writeUInt32LE(v, o);
  }
  return out;
}

const md5 = (b: Uint8Array) => createHash('md5').update(b).digest('hex').toUpperCase();

export interface RgbTable {
  /** Upper-case hex MD5 of the uncompressed table: `crs:RGBTable`, and the `crs:Table_<id>` it names. */
  id: string;
  /** The table as `crs:Table_<id>` holds it. */
  text: string;
}

/** One of our tables as Lightroom's RGB table. */
export function rgbTable(t: Table): RgbTable {
  const blob = tableBlob(t);
  return { id: md5(blob), text: base85(envelope(blob)) };
}

export interface ReadRgbTable {
  id: string;
  /** Back in our order (red fastest), 0–1. */
  table: Table;
  /** primaries, gamma, gamut, min amount, max amount. */
  space: [number, number, number, number, number];
}

/** An RGB table's text back to one of ours, for the tests and anything that checks a file. */
export function readRgbTable(text: string): ReadRgbTable {
  const env = unbase85(text);
  if (env.length < 4) throw new Error('RGB table: empty');
  const blob = inflateSync(env.subarray(4));
  if (blob.length !== env.readUInt32LE(0)) throw new Error('RGB table: length');
  const head = [0, 4, 8, 12].map((o) => blob.readUInt32LE(o));
  if (head[0] !== 1 || head[1] !== 1 || head[2] !== 3) throw new Error('RGB table: not a 3D table');
  const n = head[3];
  if (n < 2 || blob.length !== blobLength(n)) throw new Error('RGB table: size');
  const nop = ramp(n);
  const data = new Float32Array(n * n * n * 3);
  let o = 16;
  for (let r = 0; r < n; r++) {
    for (let g = 0; g < n; g++) {
      for (let b = 0; b < n; b++, o += 6) {
        const at = ((b * n + g) * n + r) * 3;
        data[at] = ((blob.readUInt16LE(o) + nop[r]) & 0xffff) / 65535;
        data[at + 1] = ((blob.readUInt16LE(o + 2) + nop[g]) & 0xffff) / 65535;
        data[at + 2] = ((blob.readUInt16LE(o + 4) + nop[b]) & 0xffff) / 65535;
      }
    }
  }
  const space: ReadRgbTable['space'] = [
    blob.readUInt32LE(o), blob.readUInt32LE(o + 4), blob.readUInt32LE(o + 8),
    blob.readDoubleLE(o + 12), blob.readDoubleLE(o + 20),
  ];
  return { id: md5(blob), table: { size: n, data }, space };
}
