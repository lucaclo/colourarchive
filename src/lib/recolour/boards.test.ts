import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { oklchToHex } from '../colour-search';
import type { Manifest } from '../types';
import { boardsOf } from './boards';
import { readSwatches } from './own';

/** A board picture as the manifest has it, only the fields the strip reads. */
const pic = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  filename: `${id}-name.${id}0000000000.jpg`,
  width: 1600,
  height: 1000,
  palette: [{ L: 1, C: 0, H: 0, share: 0.6 }, { L: 0.5, C: 0.12, H: 30, share: 0.4 }],
  derivatives: [{ width: 640, avif: `/img/${id}-640.avif` }, { width: 1280, avif: `/img/${id}-1280.avif` }],
  ...over,
});
const manifest = (...chapters: ReturnType<typeof pic>[][]) =>
  ({ chapters: chapters.map((photos, i) => ({ name: `Chapter ${i}`, photos })) }) as unknown as Pick<Manifest, 'chapters'>;

describe('recolour: the strip’s boards', () => {
  it('lists every picture with colours, in the board’s order, chapter by chapter', () => {
    const list = boardsOf(manifest([pic('a'), pic('b', { palette: [] })], [pic('c'), pic('d', { palette: undefined })]));
    assert.deepEqual(list.map((b) => b.id), ['a', 'c'], 'none without colours');
  });

  it('names each by its file, its colours as the board’s frames carry them', () => {
    const [b] = boardsOf(manifest([pic('a')]));
    assert.equal(b.name, 'a-name.a0000000000.jpg');
    const p = pic('a');
    assert.equal(b.swatches, p.palette.map((s) => `${oklchToHex(s)}:${s.share}`).join(','));
    assert.ok(b.swatches.startsWith('#ffffff:0.6,'), b.swatches);
    // The sheet reads them as the viewer's bar.
    assert.deepEqual(readSwatches(b.swatches).map((s) => s.hex), p.palette.map((s) => oklchToHex(s)));
  });

  it('takes the smallest picture at least 800 px wide, else the largest', () => {
    const [wide] = boardsOf(manifest([pic('a', { derivatives: [{ width: 2000, avif: '/img/a-2000.avif' }, { width: 640, avif: '/img/a-640.avif' }, { width: 1280, avif: '/img/a-1280.avif' }] })]));
    assert.equal(wide.thumb, '/img/a-1280.avif', 'in whatever order they come');
    const [small] = boardsOf(manifest([pic('b', { derivatives: [{ width: 320, avif: '/img/b-320.avif' }, { width: 640, avif: '/img/b-640.avif' }] })]));
    assert.equal(small.thumb, '/img/b-640.avif');
    const [none] = boardsOf(manifest([pic('c', { derivatives: [] })]));
    assert.equal(none.thumb, '');
  });

  it('gives its width over its height', () => {
    const [b, c] = boardsOf(manifest([pic('a', { width: 2000, height: 3000 }), pic('b', { width: 0, height: 0 })]));
    assert.ok(Math.abs(b.ar - 2 / 3) < 1e-12);
    assert.equal(c.ar, 1.5, 'unknown: the frame’s own');
  });
});
