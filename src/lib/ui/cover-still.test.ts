import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverMaskAttr, cssUrl, maskState, wantsMask } from './cover-still.ts';

test('the page’s data-cover-mask: absent unchecked, empty none, else the PNG', () => {
  assert.equal(coverMaskAttr(undefined), undefined);
  assert.equal(coverMaskAttr(null), '');
  assert.equal(coverMaskAttr({ png: '/img/a-cover-mask.png' }), '/img/a-cover-mask.png');
  for (const mask of [undefined, null, { png: '/img/a-cover-mask.png' }]) {
    const back = maskState(coverMaskAttr(mask));
    assert.equal(back.kind, mask === undefined ? 'unchecked' : mask === null ? 'none' : 'mask');
  }
  assert.deepEqual(maskState('/img/a-cover-mask.png'), { kind: 'mask', png: '/img/a-cover-mask.png' });
});

test('only a still not checked yet, on the Mac, asks for a mask', () => {
  assert.equal(wantsMask({}, true), true);
  assert.equal(wantsMask({}, false), false, 'the published site makes none');
  assert.equal(wantsMask({ coverMask: '' }, true), false, 'checked: nothing worth cutting');
  assert.equal(wantsMask({ coverMask: '/img/a-cover-mask.png' }, true), false, 'has one');
  assert.equal(wantsMask({ loops: '640:/img/a-loop-640.mp4' }, true), false, 'a moving photo has its cover video');
});

test('the mask URL is quoted for CSS', () => {
  assert.equal(cssUrl('/img/a-cover-mask.png'), 'url("/img/a-cover-mask.png")');
  assert.equal(cssUrl('/img/a"b\\c.png'), 'url("/img/a\\"b\\\\c.png")');
});
