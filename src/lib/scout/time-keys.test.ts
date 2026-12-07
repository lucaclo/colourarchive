import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { clockMinute, scoutDay, zonedNoon } from './daylight.ts';
import { keyMoments, stepTime } from './time-keys.ts';

const walk = (from: number, to: number, options: Parameters<typeof stepTime>[2]) => {
  const dir = to > from ? 1 : -1;
  const seen = [from];
  let m = from;
  while (dir > 0 ? m < to : m > to) {
    m = stepTime(m, dir, options);
    seen.push(m);
  }
  return seen;
};

describe('stepTime', () => {
  const options = { stops: [325, 400], fineAround: [325], coarse: 5 };

  it('steps coarse away from sunrise and sunset', () => {
    assert.equal(stepTime(200, 1, options), 205);
    assert.equal(stepTime(200, -1, options), 195);
  });

  it('steps one minute within twenty of sunrise, and lands on it once', () => {
    const seen = walk(290, 360, options);
    const fine = seen.filter((m) => m >= 305 && m <= 345);
    for (let i = 1; i < fine.length; i++) assert.equal(fine[i] - fine[i - 1], 1);
    assert.equal(seen.filter((m) => m === 325).length, 1);
    // Out of the zone again, coarse.
    assert.equal(stepTime(345, 1, options), 350);
  });

  it('stops on a key moment it would pass, then carries on', () => {
    assert.equal(stepTime(398, 1, options), 400);
    assert.equal(stepTime(400, 1, options), 405);
    assert.equal(stepTime(402, -1, options), 400);
  });

  it('does the same going back', () => {
    const seen = walk(360, 290, options);
    assert.equal(seen.filter((m) => m === 325).length, 1);
  });

  it('keeps to the day', () => {
    assert.equal(stepTime(1438, 1, options), 1440);
    assert.equal(stepTime(2, -1, options), 0);
  });

  it('is a plain step when the coarse step is a minute', () => {
    assert.equal(stepTime(324, 1, { ...options, coarse: 1 }), 325);
    assert.equal(stepTime(325, 1, { ...options, coarse: 1 }), 326);
  });
});

describe('keyMoments', () => {
  const day = scoutDay(51.5079, -0.0877, zonedNoon('2026-08-07', 'Europe/London'));

  it('holds sunrise, sunset, golden and blue edges and the pin’s sun, on the printed minute', () => {
    const { stops, fineAround } = keyMoments(day.times, [
      { start: 400, end: 700 },
      { start: 760, end: 1100 },
    ]);
    const sunrise = clockMinute(day.dayStart, day.times.sunrise)!;
    const sunset = clockMinute(day.dayStart, day.times.sunset)!;
    assert.deepEqual(fineAround, [sunrise, sunset]);
    for (const m of [sunrise, sunset, 400, 1100]) assert.ok(stops.includes(m), `missing ${m}`);
    for (const w of [...day.times.goldenHour, ...day.times.blueHour]) {
      assert.ok(stops.includes(clockMinute(day.dayStart, w.start)!));
      assert.ok(stops.includes(clockMinute(day.dayStart, w.end)!));
    }
    // A gap inside the day is not a first or last.
    assert.ok(!stops.includes(700));
    assert.deepEqual(stops, [...stops].sort((a, b) => a - b));
  });
});
