/**
 * Round 17, the photo in your hand (replica/round-17/plan.md): nothing covers
 * the photo, the next one follows the finger, zoom with edges and true pixels,
 * the background, and Inspiration's view. With real touch and wheel events.
 *
 *   E2E_ORIGIN=http://localhost:4417 E2E_DATA=<throwaway data dir> \
 *     node --import tsx --test tests/round17.e2e.ts
 */
import test, { after, afterEach, before } from 'node:test';
import assert from 'node:assert/strict';
import type { Browser, CDPSession, Page } from 'playwright';
import { launch, open, ORIGIN, type Opened } from './r13';

let browser: Browser;
let o: Opened | null = null;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });
afterEach(async () => { await o?.ctx.close(); o = null; });

type Size = 'desk' | 'ipad' | 'phone';
/** The Archive with its nth photo open and at rest. Nothing is ever written. */
async function photo(size: Size, n = 4, context = {}): Promise<Page> {
  o = await open(browser, size, '/', { context });
  await o.ctx.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.fallback() : r.fulfill({ status: 204, body: '' })));
  await o.page.evaluate((i) => {
    const f = document.querySelectorAll<HTMLElement>('.archive .frame')[i];
    f.scrollIntoView({ block: 'center' });
    f.click();
  }, n);
  await o.page.waitForFunction(() => document.getElementById('lightbox')!.classList.contains('show'));
  await o.page.waitForTimeout(900);
  return o.page;
}
const at = (p: Page) => p.evaluate(() => {
  const img = document.getElementById('lb-img') as HTMLImageElement, r = img.getBoundingClientRect();
  return {
    left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height,
    zoomed: img.classList.contains('zoomed'), src: img.currentSrc,
    count: document.getElementById('lb-count')!.textContent!, pct: document.getElementById('lb-zoom')!.textContent!,
    open: !document.getElementById('lightbox')!.hidden, bare: document.getElementById('lightbox')!.classList.contains('bare'),
  };
});
const rest = (p: Page) => p.waitForTimeout(900);

type Dot = { x: number; y: number };
const touch = (c: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Dot[]) =>
  c.send('Input.dispatchTouchEvent', { type, touchPoints });
async function drag(p: Page, from: Dot, by: Dot, ms: number, lift = true): Promise<CDPSession> {
  const c = await p.context().newCDPSession(p);
  await touch(c, 'touchStart', [from]);
  const n = Math.max(3, Math.round(ms / 17));                           // a move a frame, as a finger sends them
  for (let i = 1; i <= n; i++) {
    await p.waitForTimeout(ms / n);
    await touch(c, 'touchMove', [{ x: from.x + (by.x * i) / n, y: from.y + (by.y * i) / n }]);
  }
  if (lift) await touch(c, 'touchEnd', []);
  return c;
}
/** Wheel events as a Mac trackpad sends them. */
const pad = (p: Page, events: { dx?: number; dy?: number; pinch?: boolean }[], gap = 12) =>
  p.evaluate(async ([list, ms]) => {
    for (const e of list as { dx?: number; dy?: number; pinch?: boolean }[]) {
      const dy = e.dy ?? 0;
      document.getElementById('lb-img')!.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true, cancelable: true, deltaX: e.dx ?? 0, deltaY: dy, ctrlKey: Boolean(e.pinch), wheelDeltaY: -3 * dy,
        clientX: innerWidth / 2, clientY: innerHeight / 2,
      } as WheelEventInit));
      await new Promise((r) => setTimeout(r, ms as number));
    }
  }, [events, gap] as const);

for (const size of ['desk', 'ipad', 'phone'] as const) {
  test(`nothing stands over the photo (${size}), Details open or shut`, async () => {
    const p = await photo(size, 0);
    const over = () => p.evaluate(() => {
      const im = document.getElementById('lb-img')!.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>('.lb-tools, .lb-where, .lb-nav, .lb-close, .lightbox.details .lb-caption')].filter((el) => {
        const t = el.getBoundingClientRect();
        return t.width && Math.min(im.right, t.right) - Math.max(im.left, t.left) > 1 && Math.min(im.bottom, t.bottom) - Math.max(im.top, t.top) > 1;
      }).map((el) => el.className);
    });
    for (let i = 0; i < 14; i++) {
      assert.deepEqual(await over(), [], `photo ${i + 1}`);
      await p.keyboard.press('ArrowRight');
      await p.waitForTimeout(50);
    }
    await p.keyboard.press('i');
    await rest(p);
    assert.deepEqual(await over(), [], 'with Details open');
    assert.deepEqual(o!.problems, []);
  });
}

test('a flick turns the page, the next photo following the finger', async () => {
  const p = await photo('ipad');
  assert.equal((await at(p)).count.split(' ')[0], '5');
  const c = await drag(p, { x: 800, y: 400 }, { x: -300, y: 0 }, 200, false);
  const mid = await p.evaluate(() => {
    const r = document.querySelectorAll('.lb-side')[1].querySelector('img')!.getBoundingClientRect();
    return { visible: getComputedStyle(document.querySelectorAll('.lb-side')[1]).visibility, left: r.left, width: innerWidth };
  });
  assert.ok(mid.visible === 'visible' && mid.left < mid.width, `the next photo is coming in: ${JSON.stringify(mid)}`);
  await touch(c, 'touchEnd', []);
  assert.equal((await at(p)).count.split(' ')[0], '6', 'it is the open photo as soon as the finger lifts');
  await drag(p, { x: 600, y: 400 }, { x: -48, y: 0 }, 60);             // short and quick
  await rest(p);
  assert.equal((await at(p)).count.split(' ')[0], '7');
  await drag(p, { x: 600, y: 400 }, { x: -60, y: 0 }, 700);            // short and slow: back it goes
  await rest(p);
  const end = await at(p);
  assert.equal(end.count.split(' ')[0], '7');
  assert.ok(Math.abs((end.left + end.right) / 2 - 590) < 1.5, 'settled in the middle');
  await drag(p, { x: 600, y: 400 }, { x: 70, y: 0 }, 70);              // a swipe, then straight to a button
  await p.locator('#lb-info').tap();
  assert.equal(await p.locator('#lightbox').evaluate((l) => l.classList.contains('details')), true);
  assert.deepEqual(o!.problems, []);
});

test('two fingers sideways on a trackpad turn one page, and its tail doesn’t turn another', async () => {
  const p = await photo('desk');
  const swipe = [4, 12, 26, 40, 44, 40, 34, 28, 22, 18, 14, 11, 8, 6, 4, 3, 2, 1, 1].map((dx) => ({ dx, dy: 0.5 }));
  await pad(p, swipe);
  await rest(p);
  assert.equal((await at(p)).count.split(' ')[0], '6');
  await pad(p, swipe.map((e) => ({ dx: -e.dx, dy: 0 })));
  await rest(p);
  assert.equal((await at(p)).count.split(' ')[0], '5');
  await pad(p, swipe.slice(0, 12));                                    // a second push while the first still slides
  await pad(p, swipe);
  await rest(p);
  assert.equal((await at(p)).count.split(' ')[0], '7');
  await pad(p, Array.from({ length: 20 }, () => ({ dy: 30 })));        // up and down does nothing
  assert.equal((await at(p)).zoomed, false);
});

test('a pinch zooms as far as it is pinched, and the photo has edges', async () => {
  const p = await photo('desk', 2);
  const fit = await at(p);
  await pad(p, Array.from({ length: 12 }, () => ({ dy: -1.5, pinch: true })));
  await rest(p);
  const gentle = (await at(p)).w / fit.w;
  assert.ok(gentle > 1.1 && gentle < 1.35, `a gentle pinch is a gentle zoom: ${gentle}`);
  await pad(p, Array.from({ length: 30 }, () => ({ dy: -4, pinch: true })));
  for (let i = 0; i < 3; i++) {
    await p.mouse.move(400, 300); await p.mouse.down(); await p.mouse.move(1400, 880, { steps: 5 }); await p.mouse.up();
  }
  await rest(p);
  const end = await at(p);
  assert.ok(end.open && end.zoomed && Math.abs(end.left) < 1 && Math.abs(end.top) < 1, `its corner stops at the window’s: ${JSON.stringify(end)}`);
});

test('a click is 100%, pixel for pixel; the arrows keep it; Escape leaves it first', async () => {
  const p = await photo('desk', 2, { deviceScaleFactor: 2 });
  await p.mouse.click(900, 450);
  await p.waitForFunction(() => document.getElementById('lb-zoom')!.textContent === '100%');
  await p.waitForFunction(() => (document.getElementById('lb-img') as HTMLImageElement).currentSrc.includes('/api/original/'));
  await rest(p);
  const near = await at(p);
  const file = await p.evaluate(() => Number(document.querySelector(`.frame[data-id="${document.getElementById('lb-img')!.dataset.id}"] img.photo`)!.getAttribute('width')));
  assert.ok(Math.abs(near.w * 2 - file) < 0.1, `${near.w * 2} screen px for ${file} in the file`);
  await p.keyboard.press('ArrowLeft');
  await rest(p);
  assert.equal((await at(p)).count.split(' ')[0], '2');
  await p.keyboard.press('ArrowRight');
  await rest(p);
  assert.equal((await at(p)).zoomed, true, 'still zoomed on the way back');
  await p.keyboard.press('Escape');
  await rest(p);
  assert.deepEqual([(await at(p)).open, (await at(p)).zoomed], [true, false]);
  await p.keyboard.press('Escape');
  await rest(p);
  assert.equal((await at(p)).open, false);
  assert.deepEqual(o!.problems, []);
});

test('a double click goes as far as a click does, and a drag then holds the photo', async () => {
  const p = await photo('desk', 4);
  const fit = await at(p);
  await p.mouse.click(720, 450);
  await rest(p);
  const one = await at(p);
  await p.mouse.click(720, 450);
  await rest(p);
  assert.ok(Math.abs((await at(p)).w - fit.w) < 1);
  for (const delay of [0, 120]) {
    await p.mouse.click(720, 450);
    await p.waitForTimeout(delay);
    await p.mouse.click(720, 450);
    await rest(p);
    assert.ok(Math.abs((await at(p)).w - one.w) < 1, `${(await at(p)).w} wide, not ${one.w}`);
    await p.mouse.click(720, 450);
    await rest(p);
  }
  await p.mouse.click(720, 450);
  await p.mouse.move(300, 300); await p.mouse.down(); await p.mouse.move(500, 420, { steps: 5 }); await p.mouse.up();
  await rest(p);
  assert.deepEqual([(await at(p)).open, (await at(p)).zoomed], [true, true]);
});

test('a photo opened from its link zooms too', async () => {
  o = await open(browser, 'desk', '/');
  const id = await o.page.evaluate(() => document.querySelectorAll<HTMLElement>('.archive .frame')[60].dataset.id);
  await o.page.goto('about:blank');
  await o.page.goto(`${ORIGIN}/#photo=${id}`, { waitUntil: 'load' });
  await o.page.waitForTimeout(1600);
  const fit = await at(o.page);
  await o.page.keyboard.press('+');
  await rest(o.page);
  assert.ok((await at(o.page)).w > fit.w * 1.3);
});

test('touch: a tap leaves only the photo, another brings the controls, a double tap zooms', async () => {
  const p = await photo('phone');
  const before = await at(p);
  await p.touchscreen.tap(195, 330);
  await rest(p);
  const bare = await at(p);
  assert.ok(bare.bare && bare.w > before.w, 'the photo takes the room');
  assert.equal(await p.locator('.lb-where').evaluate((e) => getComputedStyle(e).opacity), '0');
  await p.touchscreen.tap(195, 330);
  await rest(p);
  assert.equal((await at(p)).bare, false);
  await p.touchscreen.tap(195, 330); await p.touchscreen.tap(195, 330);
  await rest(p);
  assert.equal((await at(p)).zoomed, true);
  await p.touchscreen.tap(195, 330); await p.touchscreen.tap(195, 330);
  await rest(p);
  assert.deepEqual([(await at(p)).zoomed, (await at(p)).bare], [false, false], 'and back, with its controls');
  assert.deepEqual(o!.problems, []);
});

test('touch: pinch in, pull down, and the arrows for anyone who would rather press', async () => {
  const p = await photo('phone');
  await p.locator('#lb-next').tap();
  await rest(p);
  assert.equal((await at(p)).count.split(' ')[0], '6');
  const c = await p.context().newCDPSession(p);
  await touch(c, 'touchStart', [{ x: 150, y: 300 }]);
  await touch(c, 'touchStart', [{ x: 150, y: 300 }, { x: 250, y: 300 }]);
  for (let i = 1; i <= 6; i++) { await p.waitForTimeout(16); await touch(c, 'touchMove', [{ x: 150 - 12 * i, y: 300 }, { x: 250 + 12 * i, y: 300 }]); }
  await touch(c, 'touchEnd', []);
  await rest(p);
  assert.equal((await at(p)).zoomed, true);
  await p.touchscreen.tap(195, 330); await p.touchscreen.tap(195, 330);
  await rest(p);
  assert.deepEqual([(await at(p)).zoomed, (await at(p)).bare], [false, false]);
  await drag(p, { x: 195, y: 250 }, { x: 0, y: 80 }, 80);              // a short quick flick down
  await rest(p);
  assert.equal((await at(p)).open, false);
  assert.deepEqual(o!.problems, []);
});

test('touch: with the controls away, two taps a moment apart do one thing each', async () => {
  const p = await photo('phone');
  await p.touchscreen.tap(195, 330);
  await rest(p);
  for (const gap of [450, 650]) {
    await p.touchscreen.tap(195, 330);                                  // they come back…
    await p.waitForTimeout(gap);
    await p.touchscreen.tap(195, 330);                                  // …and go again
    await rest(p);
    assert.deepEqual([(await at(p)).bare, (await at(p)).zoomed], [true, false], `taps ${gap}ms apart`);
  }
});

test('a phone on its side: More and Details take turns, and every button is its own', async () => {
  const p = await photo('phone', 4, { viewport: { width: 874, height: 402 } });
  await p.locator('#lb-info').tap();
  await p.locator('#lb-more').tap();
  await rest(p);
  assert.equal(await p.locator('#lightbox').evaluate((l) => l.classList.contains('details')), false);
  const covered = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.lb-tools .lb-tool')].filter((b) => {
    const r = b.getBoundingClientRect();
    if (!r.width || getComputedStyle(b).display === 'none') return false;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !hit || !b.contains(hit);
  }).map((b) => b.id || b.className));
  assert.deepEqual(covered, []);
  await p.locator('#lb-info').tap();
  assert.equal(await p.locator('#lb-more').getAttribute('aria-expanded'), 'false');
  // Same roll too, on a photo that has one: one at a time, and the photo keeps a size.
  const roll = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.archive .frame')].findIndex((f) => f.dataset.roll));
  if (roll < 0) return;
  await p.locator('#lb-close').tap();
  await p.waitForFunction(() => document.getElementById('lightbox')!.hidden);
  await rest(p);
  await p.evaluate((i) => document.querySelectorAll<HTMLElement>('.archive .frame')[i].click(), roll);
  await rest(p);
  await p.locator('#lb-more').tap();
  await p.locator('#lb-roll').tap();
  await rest(p);
  assert.equal(await p.locator('#lb-more').getAttribute('aria-expanded'), 'false');
  await p.locator('#lb-info').tap();
  await rest(p);
  assert.equal(await p.locator('#lb-rollstrip').isHidden(), true);
  assert.ok((await at(p)).h > 100, `the photo is ${(await at(p)).h}px tall`);
});

test('a pinch straight after a sideways scroll stays where it was pinched to', async () => {
  const p = await photo('desk', 2);
  await pad(p, [{ dx: 6, dy: 0 }, { dx: 4, dy: 0 }]);
  await pad(p, Array.from({ length: 25 }, () => ({ dy: -4, pinch: true })));
  await rest(p);
  assert.equal((await at(p)).zoomed, true);
});

test('with the Chapter menu open, a click beside the photo only closes the menu', async () => {
  const p = await photo('desk', 4);
  const chapter = p.locator('#lb-chapter');
  if (!(await chapter.isVisible())) return;                             // the published site has no Chapter
  await chapter.click();
  await p.waitForTimeout(300);
  const spot = await p.evaluate(() => {
    for (let y = 70; y < innerHeight; y += 6) for (const x of [76, innerWidth / 2, innerWidth - 76]) {
      if (document.elementFromPoint(x, y)?.id === 'lightbox') return { x, y };
    }
    return null;
  });
  assert.ok(spot, 'somewhere beside the photo');
  await p.mouse.click(spot!.x, spot!.y);
  await p.waitForTimeout(300);
  assert.deepEqual([(await at(p)).open, await p.locator('#lb-chapters').isHidden()], [true, true]);
});

test('Background goes colour, black, grey, white, and starts on colour again', async () => {
  const p = await photo('desk');
  const room = () => p.locator('#lb-room').evaluate((e) => getComputedStyle(e).backgroundColor);
  const lb = p.locator('#lightbox');
  // Colour: the ground is the photo's own tint, not the app's dark.
  assert.equal(await p.locator('#lb-mat').getAttribute('aria-label'), 'Background: colour');
  assert.equal(await lb.getAttribute('data-tinted'), '');
  const tint = await lb.evaluate((e) => getComputedStyle(e).getPropertyValue('--tint-base').trim());
  assert.match(tint, /^#[0-9a-f]{6}$/);
  await p.waitForTimeout(500);
  const colour = await room();
  await p.locator('#lb-mat').click();
  await p.waitForTimeout(400);
  const black = await room();
  assert.notEqual(black, colour);
  assert.equal(await p.locator('#lb-mat').getAttribute('aria-label'), 'Background: black');
  await p.keyboard.press('b');
  await p.waitForTimeout(400);
  assert.equal(await room(), 'rgb(119, 119, 119)');
  await p.keyboard.press('b');
  await p.waitForTimeout(400);
  assert.equal(await room(), 'rgb(255, 255, 255)');
  assert.equal(await p.locator('#lb-mat').getAttribute('aria-label'), 'Background: white');
  await p.keyboard.press('Escape');
  await rest(p);
  await p.evaluate(() => document.querySelectorAll<HTMLElement>('.archive .frame')[4].click());
  await rest(p);
  assert.equal(await lb.getAttribute('data-room'), 'colour');
  assert.equal(await p.locator('#lb-mat').getAttribute('aria-label'), 'Background: colour');
});

test('Reduce Motion: the next photo and the zoom arrive without travelling', async () => {
  const p = await photo('ipad', 4, { reducedMotion: 'reduce' });
  await drag(p, { x: 700, y: 400 }, { x: -200, y: 0 }, 120);
  await p.waitForTimeout(60);
  const now = await at(p);
  assert.equal(now.count.split(' ')[0], '6');
  assert.ok(Math.abs((now.left + now.right) / 2 - 590) < 1.5);
  await p.keyboard.press('z');
  await p.waitForTimeout(60);
  assert.equal((await at(p)).zoomed, true);
});

test('Inspiration: the enlarged picture zooms, and a pull puts it back', async () => {
  o = await open(browser, 'ipad', '/inspiration');
  const p = o.page;
  const frame = p.locator('.insp-frame').first();
  if (!(await frame.count())) return;                                   // a data dir without references
  await frame.scrollIntoViewIfNeeded();
  await frame.tap();
  await frame.tap();
  await p.waitForFunction(() => document.getElementById('lb')!.classList.contains('show'));
  await rest(p);
  const w = () => p.evaluate(() => document.getElementById('lb-img')!.getBoundingClientRect().width);
  const fit = await w();
  await p.keyboard.press('Meta+k');                                     // typing over it types
  const field = p.locator('#cmdk input');
  await field.waitFor();
  await p.keyboard.type('zoom 0-+=');
  assert.equal(await field.inputValue(), 'zoom 0-+=');
  assert.equal(await w(), fit);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(300);
  assert.equal(await p.locator('#lb').isHidden(), false, 'Escape closed only the palette');
  await p.touchscreen.tap(590, 400); await p.touchscreen.tap(590, 400);
  await rest(p);
  assert.ok(await w() > fit * 1.4);
  await p.keyboard.press('Escape');
  await rest(p);
  await drag(p, { x: 590, y: 300 }, { x: 0, y: 200 }, 160);
  await rest(p);
  assert.equal(await p.locator('#lb').isHidden(), true);
  assert.deepEqual(o.problems, []);
});
