import { test } from 'node:test';
import assert from 'node:assert/strict';

// The machine's own zone, fixed so the spots below are in other zones than it.
process.env.TZ = 'America/New_York';
const { keptOrder, lightSpots, lightWords, nextLit } = await import('./kept-light');
type LightEvent = import('./kept-light').LightEvent;

const H = 3600_000;
// Tue 24 Nov 2026, 20:00 UTC: 15:00 in New York, 20:00 in London, and already
// Wed 25 Nov, 04:00 in Hong Kong.
const NOW = Date.UTC(2026, 10, 24, 20);

test('the order: lit soonest first, then the rest in kept order, stable', () => {
  const at = (when: number) => ({ iso: '2026-11-25', event: 'sunset' as const, when });
  assert.deepEqual(keptOrder([null, at(300), at(100), undefined, at(300), null]), [2, 1, 4, 0, 3, 5]);
  assert.deepEqual(keptOrder([null, null, null]), [0, 1, 2], 'no lights: kept order');
  assert.deepEqual(keptOrder([]), []);
});

test('the next good light is the soonest lit sunrise or sunset still to come', () => {
  const events: LightEvent[] = [
    { iso: '2026-11-24', event: 'sunset', when: NOW - H, verdict: 'lit' }, // gone
    { iso: '2026-11-25', event: 'sunrise', when: NOW + 10 * H, verdict: 'bare' },
    { iso: '2026-11-26', event: 'sunrise', when: NOW + 34 * H, verdict: 'lit' },
    { iso: '2026-11-25', event: 'sunset', when: NOW + 20 * H, verdict: 'lit' },
    { iso: '2026-11-26', event: 'sunset', when: NOW + 44 * H, verdict: 'unknown' },
  ];
  assert.deepEqual(nextLit(events, NOW), { iso: '2026-11-25', event: 'sunset', when: NOW + 20 * H });
  assert.equal(nextLit(events.filter((e) => e.event === 'sunrise' && e.verdict !== 'lit'), NOW), null);
  assert.equal(nextLit([], NOW), null);
});

test('the words, for today, tomorrow and a weekday, in the spot’s own zone', () => {
  const light = (iso: string, event: 'sunrise' | 'sunset') => ({ iso, event, when: NOW + H });
  // Hong Kong is already on the 25th; this machine (New York) is on the 24th.
  assert.equal(lightWords(light('2026-11-25', 'sunset'), 'Asia/Hong_Kong', NOW), 'Today sunset · lit');
  assert.equal(lightWords(light('2026-11-26', 'sunrise'), 'Asia/Hong_Kong', NOW), 'Tomorrow sunrise · lit');
  assert.equal(lightWords(light('2026-11-27', 'sunset'), 'Asia/Hong_Kong', NOW), 'Fri sunset · lit');
  // The same dates in London, still on the 24th.
  assert.equal(lightWords(light('2026-11-24', 'sunset'), 'Europe/London', NOW), 'Today sunset · lit');
  assert.equal(lightWords(light('2026-11-25', 'sunset'), 'Europe/London', NOW), 'Tomorrow sunset · lit');
  assert.equal(lightWords(light('2026-11-26', 'sunrise'), 'Europe/London', NOW), 'Thu sunrise · lit');
});

test('what the page sends: a key per spot, its own zone or the fallback', () => {
  assert.deepEqual(
    lightSpots([
      { name: 'Victoria Peak', lat: 22.27594, lon: 114.14551, timeZone: 'Asia/Hong_Kong' },
      { name: 'Tower Bridge', lat: 51.50546, lon: -0.0754 },
    ], 'Europe/London'),
    [
      { key: '22.276,114.146', name: 'Victoria Peak', lat: 22.27594, lon: 114.14551, timeZone: 'Asia/Hong_Kong' },
      { key: '51.505,-0.075', name: 'Tower Bridge', lat: 51.50546, lon: -0.0754, timeZone: 'Europe/London' },
    ],
  );
});
