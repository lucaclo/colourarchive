import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { scoutDay, zonedNoon } from './daylight.ts';
import { buildSkyline, lightWindows } from './skyline.ts';
import { sunHereLabel, sunHereSpans, sunTickGradient, sunTicks } from './sun-here.ts';

// A London summer day: solar midnight 2026-08-07 at 00:00 UTC is 01:00 BST,
// so minute 0 prints as 01:00 and minute 360 as 07:00.
const DAY_START = new Date('2026-08-07T00:00:00Z');
const TZ = 'Europe/London';

const w = (startMinute: number, endMinute: number, lit: boolean, belowHorizon = false) => ({
  startMinute,
  endMinute,
  lit,
  belowHorizon,
});

describe('sunHereSpans', () => {
  it('keeps the lit, above-horizon windows', () => {
    const spans = sunHereSpans([w(0, 300, false, true), w(300, 600, true), w(600, 1080, false), w(1080, 1440, false, true)]);
    assert.deepEqual(spans, [{ start: 300, end: 600 }]);
  });

  it('keeps a gap where a building blocks the sun', () => {
    const spans = sunHereSpans([
      w(0, 365, false, true),
      w(365, 620, true),
      w(620, 760, false),
      w(760, 1061, true),
      w(1061, 1440, false, true),
    ]);
    assert.deepEqual(spans, [
      { start: 365, end: 620 },
      { start: 760, end: 1061 },
    ]);
  });

  it('merges lit windows that touch', () => {
    assert.deepEqual(sunHereSpans([w(300, 400, true), w(400, 500, true)]), [{ start: 300, end: 500 }]);
  });

  it('is empty for a pin in shade all day', () => {
    assert.deepEqual(sunHereSpans([w(0, 300, false, true), w(300, 1100, false), w(1100, 1440, false, true)]), []);
  });
});

describe('sunHereLabel', () => {
  it('says one span', () => {
    assert.equal(sunHereLabel([{ start: 365, end: 1061 }], DAY_START, TZ), 'Sun here 07:05–18:41');
  });

  it('says the gaps', () => {
    assert.equal(
      sunHereLabel(
        [
          { start: 365, end: 620 },
          { start: 760, end: 1061 },
        ],
        DAY_START,
        TZ,
      ),
      'Sun here 07:05–11:20, 13:40–18:41',
    );
  });

  it('lists three spans at most', () => {
    const spans = [
      { start: 360, end: 400 },
      { start: 420, end: 480 },
      { start: 500, end: 540 },
      { start: 600, end: 660 },
    ];
    assert.equal(sunHereLabel(spans, DAY_START, TZ), 'Sun here 07:00–07:40, 08:00–09:00, 09:20–10:00, …');
  });

  it('says a pin in shade all day', () => {
    assert.equal(sunHereLabel([], DAY_START, TZ), 'No direct sun today');
  });

  it('says a midnight sun with nothing in the way as all day', () => {
    const date = zonedNoon('2026-06-21', 'Europe/Oslo');
    const day = scoutDay(69.65, 18.96, date); // Tromsø
    const spans = sunHereSpans(lightWindows(buildSkyline({ lat: 69.65, lon: 18.96 }, []), day.samples.slice(0, 1440)));
    assert.deepEqual(spans, [{ start: 0, end: 1440 }]);
    assert.equal(sunHereLabel(spans, day.dayStart, 'Europe/Oslo'), 'Sun here all day');
    assert.deepEqual(sunTicks(spans), { first: null, last: null });
  });

  it('says a midnight sun with a ridge to the north in day order', () => {
    // Lit across solar midnight, lost behind the ridge for an hour either side.
    const spans = sunHereSpans([w(0, 60, true), w(60, 1380, true), w(1380, 1440, false)]);
    assert.deepEqual(spans, [{ start: 0, end: 1380 }]);
    assert.equal(sunHereLabel(spans, DAY_START, TZ), 'Sun here 01:00–00:00');
    assert.deepEqual(sunTicks(spans), { first: null, last: 1380 });
  });
});

describe('sunTicks', () => {
  it('marks the first and last direct-sun minutes', () => {
    assert.deepEqual(
      sunTicks([
        { start: 365, end: 620 },
        { start: 760, end: 1061 },
      ]),
      { first: 365, last: 1061 },
    );
  });

  it('marks nothing without sun', () => {
    assert.deepEqual(sunTicks([]), { first: null, last: null });
    assert.equal(sunTickGradient({ first: null, last: null }), 'none');
  });

  it('draws the ticks on the shade mask’s percentage scale', () => {
    const gradient = sunTickGradient({ first: 360, last: 1080 });
    assert.match(gradient, /^linear-gradient\(to right, /);
    assert.match(gradient, /calc\(25\.000% - 0\.5px\)/);
    assert.match(gradient, /calc\(75\.000% \+ 0\.5px\)/);
  });
});
