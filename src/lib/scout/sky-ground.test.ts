import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skyGround, skyGroundKey, SKY_GROUND } from './sky-ground';
import { contrast } from '../ui/photo-tint';

const TEXT = '#ece9e3';

test('the sheet stays dark enough for white text at every altitude', () => {
  for (let alt = -30; alt <= 90; alt += 1) {
    const g = skyGround(alt);
    assert.ok(contrast(TEXT, g.hex) >= 12, `${alt}°: ${g.hex} is ${contrast(TEXT, g.hex).toFixed(2)}:1`);
    assert.ok(g.C <= SKY_GROUND.cMax + 1e-9, `${alt}°: chroma ${g.C}`);
  }
});

test('golden hour is warm, blue hour is blue, noon and deep night are near neutral', () => {
  const golden = skyGround(1);
  const blue = skyGround(-5);
  assert.ok(golden.H > 40 && golden.H < 90, `golden hue ${golden.H}`);
  assert.ok(blue.H > 230 && blue.H < 280, `blue hue ${blue.H}`);
  assert.ok(golden.C > 0.03 && blue.C > 0.03, 'twilight carries colour');
  assert.ok(skyGround(40).C < 0.012, 'noon is nearly neutral');
  assert.ok(skyGround(-30).C < 0.006, 'night is nearly neutral');
});

test('a scrub through the middle of the day changes nothing', () => {
  const keys = new Set<string>();
  for (let alt = 15; alt <= 60; alt += 0.5) keys.add(skyGroundKey(skyGround(alt)));
  assert.equal(keys.size, 1);
});
