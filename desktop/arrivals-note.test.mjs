import { test } from 'node:test';
import assert from 'node:assert/strict';
import arrivalsNote from './arrivals-note.cjs';

const { arrivalNote, createArrivalNotes, ARRIVALS_PAGE } = arrivalsNote;

test('arrivalNote: the count in the body, only with no window in front', () => {
  assert.equal(arrivalNote({ count: 1, front: false }), '1 photo arrived.');
  assert.equal(arrivalNote({ count: 3, front: false }), '3 photos arrived.');
  assert.equal(arrivalNote({ count: 3, front: true }), null, 'a window in front: the strip has them');
  assert.equal(arrivalNote({ count: 0, front: false }), null, 'nothing arrived');
});

/** Stands in for Electron's Notification. */
function fakeNotification() {
  const shown = [];
  class N {
    static isSupported() { return true; }
    constructor(o) { this.options = o; this.handlers = {}; }
    on(e, f) { this.handlers[e] = f; }
    show() { shown.push(this); }
  }
  return { N, shown };
}

test('createArrivalNotes: one share’s requests are said once, and a click opens the strip', async () => {
  const { N, shown } = fakeNotification();
  const opened = [];
  let front = false;
  const notes = createArrivalNotes({ Notification: N, front: () => front, open: (p) => opened.push(p), waitMs: 20 });
  notes.arrived(1);
  notes.arrived(1);
  notes.arrived(1);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(shown.length, 1);
  assert.deepEqual(shown[0].options, { body: '3 photos arrived.' }, 'no title');
  shown[0].handlers.click();
  assert.deepEqual(opened, [ARRIVALS_PAGE]);
  assert.equal(ARRIVALS_PAGE, '/upload#arrived');

  front = true;
  notes.arrived(2);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(shown.length, 1, 'with a window in front, no notification');
});
