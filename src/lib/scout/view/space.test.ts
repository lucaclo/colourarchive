import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { starsFor, bandDistance, seeded, spaceShows } from './space';

describe('the galaxy round the globe', () => {
  it('is the same sky every time', () => {
    assert.deepEqual(starsFor(800, 600), starsFor(800, 600));
    assert.equal(seeded(3)(), seeded(3)());
  });

  it('crowds its stars towards the Milky Way band', () => {
    const w = 1200;
    const h = 800;
    const stars = starsFor(w, h);
    const near = stars.filter((s) => bandDistance(s.x, s.y, w, h) < 0.5).length;
    const far = stars.filter((s) => bandDistance(s.x, s.y, w, h) > 2 && bandDistance(s.x, s.y, w, h) < 2.5).length;
    assert.ok(near > far * 2, `near ${near}, far ${far}`);
  });

  it('keeps most stars faint, as the real sky does', () => {
    const stars = starsFor(1000, 700);
    const bright = stars.filter((s) => s.r > 1.4).length;
    assert.ok(bright > 0 && bright < stars.length * 0.03);
  });
});

describe('when the space can be seen', () => {
  const disc = (cx: number, cy: number, r: number) => (x: number, y: number) => Math.hypot(x - cx, y - cy) <= r;

  it('shows round a small globe and hides once the globe covers every corner', () => {
    assert.equal(spaceShows(1.5, 1280, 800, disc(640, 400, 300)), true);
    assert.equal(spaceShows(5, 1280, 800, disc(640, 400, 800)), false);
  });

  it('shows when the panel pushes the globe off centre and one side is bare', () => {
    assert.equal(spaceShows(3.6, 1280, 800, disc(840, 400, 800)), true);
  });

  it('never shows up close, where a tilted view ends in sky', () => {
    assert.equal(spaceShows(9, 1280, 800, () => false), false);
  });
});
