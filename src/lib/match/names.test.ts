import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoName, matchTitle, recolourTitle } from './names.ts';

test('photoName strips the extension and the content hash', () => {
  assert.equal(photoName('DSC06160.b4490759aa4afe19.jpg'), 'DSC06160');
  assert.equal(photoName('DSC01234.ARW'), 'DSC01234');
  assert.equal(photoName('/Users/me/Pictures/Rome evening.HEIC'), 'Rome evening');
});

test('photoName returns empty for a name that is only a hash', () => {
  assert.equal(photoName('008f7d3eff93aa1f-1280.avif'), '');
  assert.equal(photoName('b4490759aa4afe19.jpg'), '');
});

test('photoName keeps ordinary words and short numbers', () => {
  assert.equal(photoName('pantheon-2.jpg'), 'pantheon-2');
  assert.equal(photoName('cafe.webp'), 'cafe');
});

test('matchTitle uses titles, not frame numbers, and falls back to plain words', () => {
  assert.equal(matchTitle('DSC06549.jpg', ['DSC00424-2.4b9770dd43935280.jpg']), 'Your photo in this look');
  assert.equal(matchTitle('008f7d3eff93aa1f-1280.avif', ['DSC06160.b4490759aa4afe19.jpg']), 'Your photo in this look');
  assert.equal(matchTitle('IMG_2863.ARW', ['a.jpg', 'b.jpg']), 'Your photo in the look of 2 references');
  assert.equal(matchTitle('DSC1.ARW', ['0123456789abcdef.jpg']), 'DSC1 in this look');
  assert.equal(matchTitle('DSCF0012.jpg', ['approaching-shadow-hong-kong-by-fan-ho.9c8bbaf0eab03262.webp']), 'Your photo in the look of Approaching shadow hong kong by Fan Ho');
  assert.equal(matchTitle('harbour at dusk.jpg', ['pantheon-2.jpg']), 'harbour at dusk in the look of pantheon-2');
});

test('recolourTitle: yours in the colours of the picture, by matchTitle\'s rules', () => {
  const board = 'approaching-shadow-hong-kong-by-fan-ho.9c8bbaf0eab03262.webp';
  assert.equal(recolourTitle('harbour at dusk.jpg', board), 'harbour at dusk in the colours of Approaching shadow hong kong by Fan Ho');
  // A frame number or a bare hash is no title: the plain words stand in.
  assert.equal(recolourTitle('DSC06549.ARW', board), 'Your photo in the colours of Approaching shadow hong kong by Fan Ho');
  assert.equal(recolourTitle('', board), 'Your photo in the colours of Approaching shadow hong kong by Fan Ho');
  assert.equal(recolourTitle('harbour at dusk.jpg', 'DSC00424-2.jpg'), 'harbour at dusk in these colours');
  assert.equal(recolourTitle('IMG_2863.HEIC', '0123456789abcdef.jpg'), 'Your photo in these colours');
  assert.equal(recolourTitle('Rome evening.HEIC', ''), 'Rome evening in these colours');
  // A clip goes without its extension too (#228).
  assert.equal(recolourTitle('Harbour pan.mov', ''), 'Harbour pan in these colours');
  assert.equal(recolourTitle('clip.MP4', board), 'clip in the colours of Approaching shadow hong kong by Fan Ho');
});

test('recolourTitle with colours of your own: your colours, whatever the picture', () => {
  assert.equal(recolourTitle(null, '', true), 'Your colours');
  assert.equal(recolourTitle(null, 'pantheon-2.jpg', true), 'Your colours');
  assert.equal(recolourTitle('harbour at dusk.jpg', 'pantheon-2.jpg', true), 'harbour at dusk in your colours');
  assert.equal(recolourTitle('DSC06549.ARW', '', true), 'Your photo in your colours');
});

test('recolourTitle before a photo: the colours of the picture, or nothing', () => {
  assert.equal(recolourTitle(null, 'pantheon-2.jpg'), 'The colours of pantheon-2');
  assert.equal(recolourTitle(null, 'DSC06160.b4490759aa4afe19.jpg'), '');
  assert.equal(recolourTitle(null, ''), '');
});

test('photoName keeps a year, drops only derivative widths', () => {
  assert.equal(photoName('trip-2024.jpg'), 'trip-2024');
  assert.equal(photoName('rome-640.avif'), 'rome');
});

test('photoName drops names a machine gave the file', () => {
  assert.equal(photoName('734846020_18006134951936155_7311644261873608517_n.7150c54bfe25f2e0.jpg'), '');
  assert.equal(photoName('temp_image_D6CA033F-9923-4044-B01C-5C3F65A0C16D.8bf353c70b064fd0.webp'), '');
  assert.equal(photoName('Screenshot-2026-08-13-at-12-16-18.5fb880c287a47b42.png'), 'Screenshot-2026-08-13-at-12-16-18');
  assert.equal(photoName('IMG_20240512_183012.jpg'), 'IMG_20240512_183012');
});

test('photoName turns a web slug back into words, with its credit', () => {
  assert.equal(photoName('approaching-shadow-hong-kong-by-fan-ho.9c8bbaf0eab03262.webp'), 'Approaching shadow hong kong by Fan Ho');
  assert.equal(photoName('illuminated-gas-station-ballyscanlon.7871b3fe5a94c54a.jpeg'), 'Illuminated gas station ballyscanlon');
  assert.equal(photoName('Fan-Ho-1.1adaf557fb6801ff.avif'), 'Fan-Ho-1');
});

// Every RAW extension in the shared list comes off a name (#122).
test('photoName takes any camera RAW extension off', () => {
  for (const f of ['DSC0001.NRW', 'IMG_0001.x3f', 'DSC0001.sr2', 'P1000001.crw', 'L1000001.erf']) {
    assert.equal(photoName(f), f.slice(0, f.lastIndexOf('.')), f);
  }
});
