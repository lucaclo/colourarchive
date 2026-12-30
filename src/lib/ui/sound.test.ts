import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setSound, SOUND_KEY, soundOn } from './sound';

function memory(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

test('sounds are off on a device that never chose', () => {
  assert.equal(soundOn(memory()), false);
});
test('only "on" turns them on', () => {
  assert.equal(soundOn(memory({ [SOUND_KEY]: 'on' })), true);
  for (const v of ['true', '1', 'yes', 'ON', '']) assert.equal(soundOn(memory({ [SOUND_KEY]: v })), false, v);
});
test('no storage means off', () => {
  assert.equal(soundOn(null), false);
});
test('turned on and off, the device keeps it', () => {
  const s = memory();
  setSound(true, s);
  assert.equal(soundOn(s), true);
  setSound(false, s);
  assert.equal(soundOn(s), false);
});
