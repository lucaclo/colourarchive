import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_STRENGTH, readSession, SESSION_KEY, writeSession } from './session';

/** A Storage stand-in. */
function memory(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    raw: () => m.get(SESSION_KEY),
  };
}

describe('recolour: the session kept in this browser', () => {
  it('starts at Strength 75, Light on, no photo', () => {
    assert.deepEqual(readSession(memory()), { strength: DEFAULT_STRENGTH, light: true });
    assert.deepEqual(readSession(null), { strength: 75, light: true });
  });

  it('keeps the photo, Strength and Light written, each on its own', () => {
    const s = memory();
    writeSession(s, { photo: 'abc123' });
    writeSession(s, { strength: 40 });
    writeSession(s, { light: false });
    assert.deepEqual(readSession(s), { photo: 'abc123', strength: 40, light: false });
    assert.deepEqual(JSON.parse(s.raw() ?? ''), { photo: 'abc123', strength: 40, light: false });
  });

  it('forgets the photo after Change, keeping the rest', () => {
    const s = memory();
    writeSession(s, { photo: 'abc123', strength: 20 });
    assert.deepEqual(writeSession(s, { photo: null }), { strength: 20, light: true });
    assert.equal(readSession(s).photo, undefined);
  });

  it('keeps a Masks setting as written (for W8)', () => {
    const s = memory({ [SESSION_KEY]: JSON.stringify({ strength: 60, light: true, masks: true }) });
    assert.deepEqual(readSession(s), { strength: 60, light: true, masks: true });
    writeSession(s, { strength: 10 });
    assert.equal(readSession(s).masks, true);
  });

  it('reads anything malformed as the defaults', () => {
    for (const raw of ['not json', '[1,2]', '"x"', JSON.stringify({ photo: 7, strength: 140, light: 'yes' }), JSON.stringify({ photo: '', strength: -1 })]) {
      assert.deepEqual(readSession(memory({ [SESSION_KEY]: raw })), { strength: 75, light: true }, raw);
    }
    assert.equal(readSession(memory({ [SESSION_KEY]: JSON.stringify({ strength: 33.6 }) })).strength, 34, 'a whole number');
  });

  it('survives storage that throws', () => {
    const broken = { getItem: () => { throw new Error('off'); }, setItem: () => { throw new Error('full'); } };
    assert.deepEqual(readSession(broken), { strength: 75, light: true });
    assert.deepEqual(writeSession(broken, { strength: 30 }), { strength: 30, light: true });
  });
});
