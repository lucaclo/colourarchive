import { test } from 'node:test';
import assert from 'node:assert/strict';
import { provenance, siteOf } from './provenance';

test('the site is the host without www', () => assert.equal(siteOf('https://www.flickr.com/photos/x/1'), 'flickr.com'));
test('a source that is not a link names no site', () => assert.equal(siteOf('Saul Leiter, Early Color'), ''));
test('site, saved and shot, in that order', () =>
  assert.equal(provenance({ source: 'https://m.flickr.com/p/1', addedAt: '2026-07-27T06:31:01Z', exif: { capturedAt: '2019-05-02T10:00:00Z' } }), 'flickr.com · Saved Jul 2026 · Shot 2019'));
test('only what is known', () => assert.equal(provenance({ addedAt: '2026-11-24T00:00:00Z', exif: {} }), 'Saved Nov 2026'));
test('nothing known, nothing said', () => assert.equal(provenance({}), ''));
test('a film scan says no shot year: its date is the scanner\u2019s', () =>
  assert.equal(provenance({ medium: 'film', exif: { capturedAt: '2024-01-01T00:00:00Z' } }), ''));
