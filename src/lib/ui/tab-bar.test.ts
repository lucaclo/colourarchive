import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tapTab } from './tab-bar';

test('another tab goes to its page', () => {
  assert.equal(tapTab({ current: false, scrolled: true }), 'go');
  assert.equal(tapTab({ current: false, scrolled: false }), 'go');
});
test('the current tab, scrolled, goes to the top and not to the page again', () => {
  assert.equal(tapTab({ current: true, scrolled: true }), 'top');
  assert.equal(tapTab({ current: true, scrolled: true, inAlbum: true }), 'top');
});
test('the current tab at the top does nothing', () => {
  assert.equal(tapTab({ current: true, scrolled: false }), 'stay');
});
test('the Archive with an album open, at the top, goes to All photos', () => {
  assert.equal(tapTab({ current: true, scrolled: false, inAlbum: true }), 'go');
});
