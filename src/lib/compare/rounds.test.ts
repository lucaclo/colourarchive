import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  addPick, asChoices, checkPick, imagePath, listRounds, nextPair, pairOrder, pickCounts, readPicks, readRound,
  serve, serveRound, sidesOf, versionPairs, type Pair, type PickLine, type Round,
} from './rounds';
import { seeded } from './scores';

let root = '';
before(async () => { root = await fs.mkdtemp(path.join(os.tmpdir(), 'compare-rounds-')); });
after(async () => { await fs.rm(root, { recursive: true, force: true }); });

/** A round of `n` pairs between versions x and y, written with an empty picture for each file. */
async function makeRound(name: string, n: number, made: string): Promise<Round> {
  const pairs: Pair[] = Array.from({ length: n }, (_, i) => ({
    id: `p${i}`, photo: `photo${i}`, board: 'board', a: 'x', b: 'y', files: { x: `f${i}x.jpg`, y: `f${i}y.jpg` },
  }));
  const round: Round = { name, made, versions: { x: {}, y: { zoneMix: 0 } }, pairs };
  const dir = path.join(root, name);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'round.json'), JSON.stringify(round));
  for (const p of pairs) for (const f of Object.values(p.files)) await fs.writeFile(path.join(dir, f), 'jpg');
  return round;
}
const pickOf = (pair: string, pick: PickLine['pick'] = 'left'): PickLine => ({ pair, left: 'x', right: 'y', pick, at: '' });

test('rounds are read by folder name, newest first, and a broken one is left out', async () => {
  await makeRound('older', 2, '2026-12-01T10:00:00.000Z');
  await makeRound('newer', 3, '2026-12-20T10:00:00.000Z');
  await fs.mkdir(path.join(root, 'broken'));
  await fs.writeFile(path.join(root, 'broken', 'round.json'), '{"versions":{},"pairs":[{"id":"1"}]}');
  await fs.mkdir(path.join(root, '.hidden'));
  const rounds = await listRounds(root);
  assert.deepEqual(rounds.map((r) => r.name), ['newer', 'older']);
  assert.equal(rounds[0].pairs.length, 3);
  assert.equal(await readRound('broken', root), null);
  assert.equal(await readRound('../older', root), null, 'a name that leaves the folder');
  assert.equal(await readRound('nothing', root), null);
  assert.deepEqual(await listRounds(path.join(root, 'none')), [], 'no folder: no rounds');
});

test('the order of pairs is shuffled once per round, by its name', async () => {
  const round = await makeRound('order', 12, '2026-12-02T00:00:00.000Z');
  const a = pairOrder(round).map((p) => p.id);
  assert.deepEqual(pairOrder((await readRound('order', root))!).map((p) => p.id), a, 'a reload keeps it');
  assert.notDeepEqual(a, round.pairs.map((p) => p.id), 'shuffled');
  assert.deepEqual([...a].sort(), round.pairs.map((p) => p.id).sort(), 'every pair once');
  assert.notDeepEqual(pairOrder({ ...round, name: 'order-2' }).map((p) => p.id), a, 'another round, another order');
});

test('the next pair is the first in order not yet picked; done counts each pair once', async () => {
  const round = await makeRound('next', 4, '2026-12-03T00:00:00.000Z');
  const order = pairOrder(round);
  let n = nextPair(round, []);
  assert.deepEqual([n.pair?.id, n.after?.id, n.done, n.total], [order[0].id, order[1].id, 0, 4]);
  n = nextPair(round, [pickOf(order[0].id), pickOf(order[0].id, 'same'), pickOf('gone')]);
  assert.deepEqual([n.pair?.id, n.done], [order[1].id, 1]);
  n = nextPair(round, order.map((p) => pickOf(p.id)));
  assert.deepEqual([n.pair, n.after, n.done, n.total], [null, null, 4, 4]);
});

test('sides are drawn per pair, and the pictures follow them', async () => {
  const round = await makeRound('sides', 3, '2026-12-04T00:00:00.000Z');
  const pair = round.pairs[0];
  assert.deepEqual(sidesOf(pair, () => 0.1), { left: 'x', right: 'y' });
  assert.deepEqual(sidesOf(pair, () => 0.9), { left: 'y', right: 'x' });
  const random = seeded(5);
  const seen = new Set(Array.from({ length: 40 }, () => sidesOf(pair, random).left));
  assert.deepEqual([...seen].sort(), ['x', 'y'], 'both ways round');
  const s = serveRound(round, [], () => 0.9);
  const first = pairOrder(round)[0], second = pairOrder(round)[1];
  assert.equal(s.pair, first.id);
  assert.deepEqual(s.sides, { left: 'y', right: 'x' });
  assert.ok(s.left!.includes(`file=${first.files.y}`) && s.right!.includes(`file=${first.files.x}`), `${s.left} ${s.right}`);
  assert.ok(s.left!.startsWith('/api/compare/image?round=sides&'));
  assert.deepEqual(s.preload!.map((u) => new URL(u, 'https://x').searchParams.get('file')).sort(), Object.values(second.files).sort());
  assert.deepEqual([s.done, s.total], [0, 3]);
  const end = serveRound(round, round.pairs.map((p) => pickOf(p.id)));
  assert.deepEqual(end, { round: 'sides', done: 3, total: 3 });
});

test('a pick is checked: the pair is the round’s, left and right its two versions, not picked before', async () => {
  const round = await makeRound('check', 2, '2026-12-05T00:00:00.000Z');
  const at = new Date('2026-12-24T09:00:00.000Z');
  const ok = checkPick(round, [], { pair: 'p0', left: 'y', right: 'x', pick: 'same' }, at);
  assert.deepEqual(ok, { pair: 'p0', left: 'y', right: 'x', pick: 'same', at: '2026-12-24T09:00:00.000Z' });
  assert.equal((checkPick(round, [], { pair: 'p9', left: 'x', right: 'y', pick: 'left' }) as { status: number }).status, 400);
  assert.equal((checkPick(round, [], { pair: 'p0', left: 'x', right: 'x', pick: 'left' }) as { status: number }).status, 400);
  assert.equal((checkPick(round, [], { pair: 'p0', left: 'x', right: 'z', pick: 'left' }) as { status: number }).status, 400);
  assert.equal((checkPick(round, [], { pair: 'p0', left: 'x', right: 'y', pick: 'up' }) as { status: number }).status, 400);
  assert.equal((checkPick(round, [], null) as { status: number }).status, 400);
  assert.equal((checkPick(round, [pickOf('p0')], { pair: 'p0', left: 'x', right: 'y', pick: 'left' }) as { status: number }).status, 409);
});

test('picks are added to choices.jsonl one line each, and two at once count once', async () => {
  await makeRound('picks', 3, '2026-12-06T00:00:00.000Z');
  const r1 = await addPick({ round: 'picks', pair: 'p1', left: 'x', right: 'y', pick: 'right' }, root);
  assert.equal(r1.ok, true);
  const [a, b] = await Promise.all([
    addPick({ round: 'picks', pair: 'p2', left: 'y', right: 'x', pick: 'left' }, root),
    addPick({ round: 'picks', pair: 'p2', left: 'y', right: 'x', pick: 'same' }, root),
  ]);
  assert.deepEqual([a.ok, b.ok].sort(), [false, true]);
  const refused = a.ok ? b : a;
  assert.equal(!refused.ok && refused.status, 409);
  assert.deepEqual(await addPick({ round: 'gone', pair: 'p1', left: 'x', right: 'y', pick: 'left' }, root), { ok: false, error: 'No such round', status: 404 });
  assert.equal((await addPick({ round: '../picks', pair: 'p1', left: 'x', right: 'y', pick: 'left' }, root)).ok, false);
  const file = path.join(root, 'picks', 'choices.jsonl');
  await fs.appendFile(file, '{"pair":"p0","left":"x"\n');
  const lines = (await fs.readFile(file, 'utf8')).trim().split('\n');
  assert.equal(lines.length, 3, 'two picks and a torn line');
  const picks = await readPicks('picks', root);
  assert.deepEqual(picks.map((p) => [p.pair, p.left, p.right, p.pick]), [['p1', 'x', 'y', 'right'], ['p2', 'y', 'x', a.ok ? 'left' : 'same']]);
  assert.ok(picks.every((p) => !Number.isNaN(Date.parse(p.at))));
  assert.deepEqual(await readPicks('nothing', root), []);
});

test('the newest round is served, or nothing when there is no round', async () => {
  const empty = await fs.mkdtemp(path.join(os.tmpdir(), 'compare-empty-'));
  try {
    assert.equal(await serve(empty), null);
    assert.equal(await serve(path.join(empty, 'none')), null);
  } finally {
    await fs.rm(empty, { recursive: true, force: true });
  }
  await makeRound('zz-newest', 2, '2026-12-30T00:00:00.000Z');
  assert.equal((await serve(root))?.round, 'zz-newest');
});

test('picks as choices, counted Left, Right and Same; every pair of versions', () => {
  const picks: PickLine[] = [pickOf('a', 'left'), { ...pickOf('b', 'right'), left: 'y', right: 'x' }, pickOf('c', 'same')];
  assert.deepEqual(asChoices(picks), [{ a: 'x', b: 'y', pick: 'a' }, { a: 'y', b: 'x', pick: 'b' }, { a: 'x', b: 'y', pick: 'same' }]);
  assert.deepEqual(pickCounts(picks), { left: 1, right: 1, same: 1 });
  assert.deepEqual(versionPairs(['a', 'b', 'c']), [['a', 'b'], ['a', 'c'], ['b', 'c']]);
  assert.deepEqual(versionPairs(['a']), []);
});

test('a picture is served only from inside its round’s folder, and only one the round names', async () => {
  const round = await makeRound('files', 1, '2026-12-07T00:00:00.000Z');
  const file = round.pairs[0].files.x;
  assert.equal(await imagePath('files', file, root), await fs.realpath(path.join(root, 'files', file)));
  assert.equal(await imagePath('files', '../older/f0x.jpg', root), null);
  assert.equal(await imagePath('files', '/etc/hosts', root), null);
  assert.equal(await imagePath('files', 'round.json', root), null);
  assert.equal(await imagePath('../files', file, root), null);
  assert.equal(await imagePath('files', 'other.jpg', root), null, 'a file the round does not name');
  await fs.writeFile(path.join(root, 'files', 'other.jpg'), 'jpg');
  assert.equal(await imagePath('files', 'other.jpg', root), null, 'there, but not named');
  // A link out of the folder under a name the round gives.
  const outside = path.join(root, 'outside.jpg');
  await fs.writeFile(outside, 'secret');
  await fs.rm(path.join(root, 'files', file));
  await fs.symlink(outside, path.join(root, 'files', file));
  assert.equal(await imagePath('files', file, root), null);
  assert.equal(await imagePath('files', round.pairs[0].files.y, root) !== null, true);
});
