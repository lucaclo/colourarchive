import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createHistory, HISTORY_LIMIT, type ColoursState } from './history';

const state = (hex: string, extra: Partial<ColoursState> = {}): ColoursState => ({
  colours: [{ hex, share: 1 }],
  picked: 0,
  pictures: '',
  own: true,
  picture: { src: '', name: '', ar: 1, chips: true },
  ...extra,
});

describe('recolour: undo and redo', () => {
  it('undoes a step back to the state before it, and redoes it', () => {
    const h = createHistory<ColoursState>();
    assert.equal(h.canUndo, false);
    const a = state('#111111');
    const b = state('#222222');
    h.record(a);
    assert.equal(h.canUndo, true);
    assert.equal(h.canRedo, false);
    assert.deepEqual(h.undo(b), a);
    assert.equal(h.canUndo, false);
    assert.equal(h.canRedo, true);
    assert.deepEqual(h.redo(a), b);
    assert.equal(h.canRedo, false);
    assert.deepEqual(h.undo(b), a, 'and undoes it again');
  });

  it('puts the picture back with the colours', () => {
    const h = createHistory<ColoursState>();
    const before = state('#111111', { own: false, pictures: '#111111:1', picture: { src: '/img/a-640.avif', name: 'a.jpg', ar: 1.5, chips: false } });
    h.record(before);
    const back = h.undo(state('#333333', { picture: { src: '/img/b-800.avif', name: 'b.jpg', ar: 0.8, chips: false } }));
    assert.deepEqual(back?.picture, { src: '/img/a-640.avif', name: 'a.jpg', ar: 1.5, chips: false });
    assert.equal(back?.pictures, '#111111:1');
  });

  it('keeps a drag as one step: the state before its first input, kept at its change', () => {
    const h = createHistory<ColoursState>();
    const start = state('#101010');
    h.begin(start);
    // Every later input of the same drag changes nothing.
    h.begin(state('#121212'));
    h.begin(state('#141414'));
    assert.equal(h.canUndo, true, 'something to undo while it is dragged');
    h.end(state('#181818'));
    assert.deepEqual(h.undo(state('#181818')), start);
    assert.equal(h.canUndo, false, 'one step, not four');
  });

  it('drops a drag that came back where it started', () => {
    const h = createHistory<ColoursState>();
    h.begin(state('#101010'));
    h.end(state('#101010'));
    assert.equal(h.canUndo, false);
  });

  it('ends a drag under way before a step or an undo', () => {
    const h = createHistory<ColoursState>();
    h.begin(state('#101010'));
    // The well's panel still open, Add pressed.
    h.record(state('#202020'));
    assert.deepEqual(h.undo(state('#303030')), state('#202020'));
    assert.deepEqual(h.undo(state('#202020')), state('#101010'));
    const g = createHistory<ColoursState>();
    g.begin(state('#101010'));
    assert.deepEqual(g.undo(state('#151515')), state('#101010'), 'the drag so far, undone');
  });

  it('forgets what was undone once there is a new step', () => {
    const h = createHistory<ColoursState>();
    h.record(state('#111111'));
    h.undo(state('#222222'));
    assert.equal(h.canRedo, true);
    h.record(state('#111111'));
    assert.equal(h.canRedo, false);
    h.undo(state('#444444'));
    h.begin(state('#111111'));
    assert.equal(h.canRedo, false, 'a drag is a new step too');
  });

  it('keeps the last 50 steps', () => {
    const h = createHistory<ColoursState>();
    for (let i = 0; i < HISTORY_LIMIT + 10; i++) h.record(state(`#${i.toString(16).padStart(6, '0')}`));
    let now = state('#ffffff');
    let n = 0;
    for (let back = h.undo(now); back; back = h.undo(now)) {
      now = back;
      n++;
    }
    assert.equal(n, HISTORY_LIMIT);
    assert.deepEqual(now, state(`#${(10).toString(16).padStart(6, '0')}`), 'the oldest ten gone');
  });

  it('skips a step that changed nothing', () => {
    const h = createHistory<ColoursState>();
    h.record(state('#111111'));
    h.record(state('#222222'));
    assert.deepEqual(h.undo(state('#222222')), state('#111111'));
  });

  it('is empty again once cleared', () => {
    const h = createHistory<ColoursState>();
    h.record(state('#111111'));
    h.undo(state('#222222'));
    h.begin(state('#333333'));
    h.clear();
    assert.equal(h.canUndo, false);
    assert.equal(h.canRedo, false);
    assert.equal(h.undo(state('#444444')), null);
  });
});
