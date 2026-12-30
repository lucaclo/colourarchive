import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupShoots, sheetHead, shootDate, SHOOT_GAP_MS, type ShootInput } from './shoots';

const digital = (id: string, capturedAt?: string): ShootInput => ({ id, filename: `DSC0${id}.x.jpg`, medium: 'digital', capturedAt });
const EZ = { camera: 'NORITSU KOKI EZ Controller', software: 'Adobe Photoshop CS3 Windows' };
const film = (id: string, n: number, capturedAt?: string): ShootInput => ({ id, filename: `IMG_${n}.x.jpg`, medium: 'film', capturedAt, ...EZ });

test('a gap of 2 h 59 m stays one shoot; 3 h 00 m starts a new one', () => {
  assert.equal(SHOOT_GAP_MS, 3 * 3600_000);
  const sheets = groupShoots([
    digital('a', '2026-03-12T09:00:00.000Z'),
    digital('b', '2026-03-12T11:59:00.000Z'), // 2 h 59 m after a
    digital('c', '2026-03-12T14:59:00.000Z'), // 3 h 00 m after b
  ]);
  assert.deepEqual(sheets.map((s) => s.ids), [['c'], ['a', 'b']]);
  assert.deepEqual(sheets[1].frames, { a: '1', b: '2' });
});

test('a shoot is in capture order, numbered 1, 2, 3, whatever order the photos came in', () => {
  const [sheet] = groupShoots([
    digital('late', '2026-03-12T10:30:00.000Z'),
    digital('early', '2026-03-12T10:00:00.000Z'),
    digital('mid', '2026-03-12T10:10:00.000Z'),
  ]);
  assert.deepEqual(sheet.ids, ['early', 'mid', 'late']);
  assert.deepEqual(sheet.frames, { early: '1', mid: '2', late: '3' });
});

test('film goes by roll, never into a digital shoot at the same hour', () => {
  const sheets = groupShoots([
    digital('d', '2025-03-31T22:00:00.000Z'),
    film('f1', 3207, '2025-03-31T22:15:00.000Z'),
    film('f2', 3209, '2025-03-31T22:15:10.000Z'),
    film('g1', 4800, '2025-07-16T22:17:50.000Z'), // a jump in file number: another roll
  ]);
  assert.deepEqual(sheets.map((s) => [s.kind, s.ids]), [
    ['film', ['g1']],
    ['film', ['f1', 'f2']],
    ['digital', ['d']],
  ]);
  const roll = sheets[1];
  assert.equal(roll.kind, 'film');
  assert.deepEqual(roll.frames, { f1: '1', f2: '3' });
  assert.deepEqual(sheetHead(roll), { name: 'Roll 1', scanned: 'scanned Mar 2025' });
});

test('undated digital photos are left out; undated film still has its roll', () => {
  const sheets = groupShoots([
    digital('none'),
    digital('bad', 'not a date'),
    digital('ok', '2026-01-02T10:00:00.000Z'),
    film('f', 3000),
  ]);
  assert.deepEqual(sheets.map((s) => s.ids), [['ok'], ['f']]);
  assert.deepEqual(sheetHead(sheets[1]), { name: 'Roll 1', scanned: '' });
});

test('newest first, film by its scan date among the shoots', () => {
  const sheets = groupShoots([
    digital('old', '2019-08-20T07:17:19.000Z'),
    digital('new', '2026-12-27T08:46:07.000Z'),
    film('f', 3207, '2025-03-31T22:15:00.000Z'),
    digital('mid', '2023-02-17T21:05:18.000Z'),
  ]);
  assert.deepEqual(sheets.map((s) => s.ids[0]), ['new', 'f', 'mid', 'old']);
});

test('a shoot is dated by its days, past midnight too', () => {
  assert.equal(shootDate('2026-03-12T10:00:00.000Z', '2026-03-12T18:00:00.000Z'), '12 March 2026');
  assert.equal(shootDate('2026-03-12T22:00:00.000Z', '2026-03-13T01:00:00.000Z'), '12–13 March 2026');
  assert.equal(shootDate('2026-03-31T22:00:00.000Z', '2026-04-01T01:00:00.000Z'), '31 March – 1 April 2026');
  assert.equal(shootDate('2025-12-31T22:00:00.000Z', '2026-01-01T01:00:00.000Z'), '31 December 2025 – 1 January 2026');
  const [sheet] = groupShoots([digital('a', '2026-03-12T23:30:00.000Z'), digital('b', '2026-03-13T00:40:00.000Z')]);
  assert.deepEqual(sheetHead(sheet), { name: '12–13 March 2026', scanned: '' });
});
