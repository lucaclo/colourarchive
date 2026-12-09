import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { placed, hitPiece, pieceAt, handles, handleAt, sizeByDrag, turnByDrag, moveBy, fitSize, normTurn, clampSize } from './pieces';
import { CUTOUT_SIZE, freshDoc, reviveDoc, isEmpty, allCutouts, type CutoutRef } from './doc';

const box = { x: 0, y: 0, w: 200, h: 300 };
const cut = (o: Partial<CutoutRef> = {}): CutoutRef => ({ key: 'cut-1-a', w: 100, h: 200, x: 0.5, y: 0.5, size: 0.5, turn: 0, ...o });
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

describe('a cut-out on its page', () => {
  it('is placed by its centre and width, its height from its own shape', () => {
    const p = placed(cut(), box);
    assert.deepEqual([p.cx, p.cy, p.w, p.h], [100, 150, 100, 200]);
    const q = placed(cut({ x: 0.25 }), { x: 50, y: 10, w: 200, h: 300 });
    assert.equal(q.cx, 100);
    assert.equal(q.cy, 160);
  });

  it('is hit inside its turned rectangle, not outside it', () => {
    assert.ok(hitPiece(cut(), box, { x: 100, y: 60 }));
    assert.ok(!hitPiece(cut(), box, { x: 160, y: 150 }));
    // Turned a quarter: now wide, not tall.
    const t = cut({ turn: 90 });
    assert.ok(hitPiece(t, box, { x: 190, y: 150 }));
    assert.ok(!hitPiece(t, box, { x: 100, y: 60 }));
  });

  it('the topmost is the last drawn', () => {
    const list = [cut(), cut({ key: 'cut-2-b', x: 0.55 })];
    assert.equal(pieceAt(list, box, { x: 105, y: 150 }), 1);
    assert.equal(pieceAt(list, box, { x: 55, y: 150 }), 0);
    assert.equal(pieceAt(list, box, { x: 5, y: 5 }), -1);
  });

  it('has a corner to size it and a handle above to turn it, which turn with it', () => {
    const h = handles(cut(), box, 20);
    assert.deepEqual(h.size, { x: 150, y: 250 });
    assert.deepEqual(h.turn, { x: 100, y: 30 });
    const t = handles(cut({ turn: 90 }), box, 20);
    near(t.turn.x, 220);
    near(t.turn.y, 150);
    assert.equal(handleAt(cut(), box, { x: 148, y: 247 }, 20, 12), 'size');
    assert.equal(handleAt(cut(), box, { x: 100, y: 34 }, 20, 12), 'turn');
    assert.equal(handleAt(cut(), box, { x: 100, y: 150 }, 20, 12), null);
  });
});

describe('moving, sizing and turning', () => {
  it('sizes with the corner’s distance from the centre, within limits', () => {
    const c = { x: 100, y: 150 };
    near(sizeByDrag(0.5, c, { x: 150, y: 250 }, { x: 200, y: 350 }), 1);
    near(sizeByDrag(0.5, c, { x: 150, y: 250 }, { x: 125, y: 200 }), 0.25);
    assert.equal(sizeByDrag(0.5, c, { x: 150, y: 250 }, { x: 100, y: 150 }), CUTOUT_SIZE.min);
    assert.equal(sizeByDrag(0.5, c, { x: 150, y: 250 }, { x: 2000, y: 3000 }), CUTOUT_SIZE.max);
    assert.equal(clampSize(9), CUTOUT_SIZE.max);
  });

  it('turns round the centre, in whole degrees, kept to -180..180', () => {
    const c = { x: 100, y: 150 };
    assert.equal(turnByDrag(0, c, { x: 100, y: 30 }, { x: 220, y: 150 }), 90);
    assert.equal(turnByDrag(170, c, { x: 100, y: 30 }, { x: 220, y: 150 }), -100);
    assert.equal(normTurn(540), 180 - 360);
    assert.equal(normTurn(-180), -180);
    assert.equal(normTurn(0), 0);
  });

  it('moves by pixels as a share of the box, and stays on it', () => {
    assert.deepEqual(moveBy(cut(), box, 20, -30), { x: 0.6, y: 0.4 });
    assert.deepEqual(moveBy(cut(), box, 1000, -1000), { x: 1, y: 0 });
  });

  it('a new one fits in most of its page, tall or wide', () => {
    near(fitSize(100, 200, 200, 300), 0.45); // tall: its height takes 60% of the page
    near(fitSize(400, 100, 200, 300), 0.6); // wide: its width does
  });
});

describe('cut-outs in the zine', () => {
  it('a fresh zine has none, and a zine saved before them loads with none', () => {
    const d = freshDoc();
    assert.deepEqual(allCutouts(d), []);
    const old = JSON.parse(JSON.stringify(d));
    for (const p of old.pages) delete p.cutouts;
    for (const m of Object.values(old.merged) as { cutouts?: unknown }[]) delete m.cutouts;
    const r = reviveDoc(old);
    assert.ok(r.pages.every((p) => Array.isArray(p.cutouts) && p.cutouts.length === 0));
    assert.ok(Object.values(r.merged).every((m) => Array.isArray(m.cutouts) && m.cutouts.length === 0));
    assert.notEqual(r.pages[0].cutouts, r.pages[1].cutouts, 'each page its own list');
  });

  it('keeps whole ones, drops broken ones, and keeps values in range', () => {
    const d = freshDoc();
    const raw = JSON.parse(JSON.stringify(d));
    raw.pages[6].cutouts = [cut({ size: 9, turn: 400 }), { key: '../x', w: 1, h: 1 }, { key: 'cut-2-b', w: 0, h: 5 }, 'junk'];
    raw.merged.p23.cutouts = [cut({ key: 'cut-3-c', x: 0.2 })];
    const r = reviveDoc(raw);
    assert.equal(r.pages[6].cutouts.length, 1);
    assert.equal(r.pages[6].cutouts[0].size, CUTOUT_SIZE.max);
    assert.equal(r.pages[6].cutouts[0].turn, 180);
    assert.equal(r.merged.p23.cutouts[0].x, 0.2);
    assert.deepEqual(allCutouts(r).map((c) => c.key), ['cut-1-a', 'cut-3-c']);
  });

  it('a zine with only a cut-out isn’t empty', () => {
    const d = freshDoc();
    d.pages[6].cutouts.push(cut());
    assert.ok(!isEmpty(d));
  });
});
