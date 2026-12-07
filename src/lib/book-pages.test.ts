import { describe, it, test } from 'node:test';
import assert from 'node:assert/strict';
import { bleedEdges, captionPlacements, checkPages, coverLayout, estimateSpineMM, sideOf, spineMMFor, padToEven, wrapCaption, paginate, placements, ppiOf, printCheck, printFlagMessage, spreads, TRIMS, type Page, type PageChapter, type PagePhoto } from './book-pages';

const ph = (id: string, w = 3, h = 2) => ({ id, width: w, height: h });
const chapters: PageChapter[] = [
  { key: 'red', name: 'Red', colour: 'red', photos: [ph('a'), ph('b'), ph('c')] },
  { key: 'blue', name: 'Blue', colour: 'blue', photos: [ph('d')] },
];
const kinds = (pages: Page[]) =>
  pages.map((p) => (p.kind === 'photo' ? `${p.treatment}:${p.photos.map((x) => x.id).join('+')}` : p.kind));

test('one opener per chapter, one page per photo by default', () => {
  assert.deepEqual(kinds(paginate(chapters)), ['opener', 'border:a', 'border:b', 'border:c', 'opener', 'border:d']);
});

test('a pair takes the next photo onto the same page', () => {
  assert.deepEqual(kinds(paginate(chapters, { treatment: { a: 'pair' } })), ['opener', 'two-up:a+b', 'border:c', 'opener', 'border:d']);
});

test('a pair on the last photo of a chapter falls back, and says why', () => {
  const pages = paginate(chapters, { treatment: { c: 'pair' } });
  const c = pages[3];
  assert.equal(c.kind === 'photo' && c.treatment, 'border');
  assert.ok(c.kind === 'photo' && c.note);
  assert.equal(kinds(pages)[4], 'opener', 'never pairs across a chapter');
});

test('a paired-away photo does not also get its own page', () => {
  const pages = paginate(chapters, { treatment: { a: 'pair', b: 'bleed' } });
  assert.deepEqual(kinds(pages).slice(1, 3), ['two-up:a+b', 'border:c']);
});

test('blank before a photo inserts a page', () => {
  assert.deepEqual(kinds(paginate(chapters, { blankBefore: ['b'] })).slice(0, 4), ['opener', 'border:a', 'blank', 'border:b']);
});

test('spreads start with a lone right-hand page 1', () => {
  assert.deepEqual(spreads([1, 2, 3, 4]), [[null, 1], [2, 3], [4, null]]);
  assert.deepEqual(spreads([1, 2, 3]), [[null, 1], [2, 3]]);
  assert.deepEqual(spreads([]), []);
});

test('padding makes the count even', () => {
  assert.equal(padToEven(paginate(chapters)).length, 6);
  const odd = paginate(chapters, { treatment: { a: 'pair' } });
  assert.equal(odd.length, 5);
  const padded = padToEven(odd);
  assert.equal(padded.length, 6);
  assert.deepEqual(padded[5], { kind: 'blank', reason: 'even' });
});

test('page checks name the service limit', () => {
  const blurb = TRIMS['blurb-land'];
  assert.equal(checkPages(18, blurb).ok, false);
  assert.match(checkPages(18, blurb).message, /needs at least 20/);
  assert.equal(checkPages(24, blurb).ok, true);
  assert.equal(checkPages(242, blurb).ok, false);
  assert.equal(checkPages(4, TRIMS['a4-port']).ok, true, 'no limits off-service');
});

test('a bordered photo fits inside the margins, centred', () => {
  const t = TRIMS['a4-land'];
  const [p] = placements({ kind: 'photo', chapterKey: 'x', photos: [ph('a', 3, 2)], treatment: 'border' }, t);
  assert.ok(p.box.x >= 0 && p.box.y >= 0 && p.box.x + p.box.w <= t.widthMM && p.box.y + p.box.h <= t.heightMM);
  assert.ok(Math.abs(p.box.w / p.box.h - 1.5) < 1e-9);
  assert.ok(Math.abs(p.box.x + p.box.w / 2 - t.widthMM / 2) < 1e-9);
});

test('full bleed covers the bleed box and crops the long side', () => {
  const t = TRIMS['blurb-sq-s'];
  const [p] = placements({ kind: 'photo', chapterKey: 'x', photos: [ph('a', 3, 2)], treatment: 'bleed' }, t);
  assert.ok(p.clip.x < 0 && p.clip.w > t.widthMM, 'reaches into the bleed');
  assert.ok(p.box.w >= p.clip.w && p.box.h >= p.clip.h - 1e-9, 'covers it');
  assert.ok(p.box.x < p.clip.x, 'a landscape frame is cropped at the sides on a square page');
});

test('two landscape photos stack on a portrait page and sit side by side on a landscape one', () => {
  const page = { kind: 'photo' as const, chapterKey: 'x', photos: [ph('a', 3, 2), ph('b', 3, 2)], treatment: 'two-up' as const };
  const port = placements(page, TRIMS['a4-port']);
  assert.ok(port[1].box.y > port[0].box.y + port[0].box.h - 1e-9, 'stacked');
  const land = placements({ ...page, photos: [ph('a', 2, 3), ph('b', 2, 3)] }, TRIMS['a4-land']);
  assert.ok(land[1].box.x > land[0].box.x + land[0].box.w - 1e-9, 'side by side');
});

describe('printCheck (issue #140)', () => {
  const trim = TRIMS['blurb-land'];
  const film = { id: 'film', width: 1400, height: 2048 };
  const big = { id: 'big', width: 6000, height: 4000 };
  const ch = (photos: PagePhoto[]) => [{ key: 'red', name: 'Red', colour: '#c00', photos }];

  it('flags a small film scan full-bleed and offers the treatment that clears it', () => {
    const pages = paginate(ch([film, big]), { treatment: { film: 'bleed', big: 'bleed' } });
    const flags = printCheck(pages, trim);
    assert.equal(flags.length, 1);
    const [f] = flags;
    assert.equal(f.id, 'film');
    assert.equal(f.treatment, 'bleed');
    assert.ok(f.ppi < 240);
    assert.ok(f.fix && f.fix.ppi >= 240);
    assert.match(printFlagMessage(f), /^Prints at \d+ ppi full-bleed; (with a border|as a pair) it’s \d+\.$/);
  });

  it('a 24 MP frame prints sharp full-bleed', () => {
    assert.deepEqual(printCheck(paginate(ch([big]), { treatment: { big: 'bleed' } }), trim), []);
  });

  it('ppiOf takes the tighter side', () => {
    assert.equal(Math.round(ppiOf({ id: 'x', width: 3000, height: 3000 }, { x: 0, y: 0, w: 254, h: 127 })), 300);
  });

  it('says so when no layout clears it', () => {
    const tiny = { id: 'tiny', width: 500, height: 400 };
    const [f] = printCheck(paginate(ch([tiny])), trim);
    assert.equal(f.fix, undefined);
    assert.match(printFlagMessage(f), /may print soft/);
  });
});

describe('notes under the plates (#117)', () => {
  const trim = TRIMS['blurb-land'];
  const photoPage = (photos: PagePhoto[], treatment: 'border' | 'bleed' | 'two-up' = 'border'): Extract<Page, { kind: 'photo' }> =>
    ({ kind: 'photo', chapterKey: 'red', photos, treatment });

  it('wraps a note to the plate\'s width and caps it with an ellipsis', () => {
    const lines = wrapCaption('one two three four five six seven eight nine ten', 20, 4, 2);
    assert.equal(lines.length, 2);
    assert.ok(lines.every((l) => l.length <= Math.floor(20 / (4 * 0.48))), JSON.stringify(lines));
    assert.ok(lines[1].endsWith('…'));
    assert.deepEqual(wrapCaption('short', 100, 3, 3), ['short']);
    assert.deepEqual(wrapCaption('anything', 100, 3, 0), []);
  });

  it('sets a note under its plate, inside the page', () => {
    const page = photoPage([ph('a')]);
    const [cap] = captionPlacements(page, trim, { a: 'Why this one matters.' });
    const [pl] = placements(page, trim);
    assert.ok(cap, 'expected a caption');
    assert.equal(cap.x, pl.box.x);
    assert.ok(cap.y > pl.box.y + pl.box.h, 'below the plate');
    const lastBaseline = cap.y + (cap.lines.length - 1) * cap.lead;
    assert.ok(lastBaseline < trim.heightMM, 'on the page');
    assert.deepEqual(cap.lines, ['Why this one matters.']);
  });

  it('prints nothing for a photo without a note, or on a full-bleed page', () => {
    assert.deepEqual(captionPlacements(photoPage([ph('a')]), trim, {}), []);
    assert.deepEqual(captionPlacements(photoPage([ph('a')]), trim, { a: '   ' }), []);
    assert.deepEqual(captionPlacements(photoPage([ph('a')], 'bleed'), trim, { a: 'A note' }), []);
  });

  it('gives each photo of a side-by-side pair its own note', () => {
    const caps = captionPlacements(photoPage([ph('a', 2, 3), ph('b', 2, 3)], 'two-up'), trim, { a: 'Left', b: 'Right' });
    assert.deepEqual(caps.map((c) => c.lines[0]), ['Left', 'Right']);
    assert.ok(caps[0].x < caps[1].x);
  });

  it('sets the top note of a stacked pair above its photo, clear of both photos', () => {
    // Two landscape photos on Blurb's landscape trim stack one over the other.
    const page = photoPage([ph('a', 3, 2), ph('b', 3, 2)], 'two-up');
    const [upper, lower] = placements(page, trim).sort((x, y) => x.box.y - y.box.y);
    assert.ok(lower.box.y >= upper.box.y + upper.box.h, 'expected a stacked pair');
    const caps = captionPlacements(page, trim, { [upper.id]: 'A long enough note to want more than one line of type, set above', [lower.id]: 'Lower' });
    const top = caps.find((c) => c.id === upper.id);
    const bottom = caps.find((c) => c.id === lower.id);
    assert.ok(top && bottom, 'both photos keep their notes');
    const topLast = top.y + (top.lines.length - 1) * top.lead;
    assert.ok(topLast + top.size * 0.25 < upper.box.y, 'above the upper photo');
    assert.ok(top.y - top.size * 0.8 > 0, 'on the page');
    assert.ok(bottom.y > lower.box.y + lower.box.h, 'below the lower photo');
  });
});

describe('outside-edge bleed (#169)', () => {
  const blurbish = { label: 't', widthMM: 200, heightMM: 150, bleedMM: 3, bleedEdges: 'outside' as const };
  const allRound = { label: 't', widthMM: 200, heightMM: 150, bleedMM: 3 };

  it('counts page 1 as a right-hand page', () => {
    assert.deepEqual([1, 2, 3, 4].map(sideOf), ['right', 'left', 'right', 'left']);
  });

  it('bleeds a left page on the left and a right page on the right, never at the gutter', () => {
    assert.deepEqual(bleedEdges(blurbish, 'left'), { top: 3, bottom: 3, left: 3, right: 0 });
    assert.deepEqual(bleedEdges(blurbish, 'right'), { top: 3, bottom: 3, left: 0, right: 3 });
    assert.deepEqual(bleedEdges(allRound, 'left'), { top: 3, bottom: 3, left: 3, right: 3 });
    assert.deepEqual(bleedEdges(blurbish), { top: 3, bottom: 3, left: 3, right: 3 }, 'no side: all round');
  });

  it('stops a full-bleed photo at the gutter', () => {
    const page = { kind: 'photo' as const, chapterKey: 'x', photos: [ph('a', 3, 2)], treatment: 'bleed' as const };
    const [left] = placements(page, blurbish, 'left');
    const [right] = placements(page, blurbish, 'right');
    assert.deepEqual([left.clip.x, left.clip.x + left.clip.w], [-3, 200], 'left page: out to the left bleed, in to the gutter');
    assert.deepEqual([right.clip.x, right.clip.x + right.clip.w], [0, 203], 'right page: from the gutter out to the right bleed');
    for (const p of [left, right]) {
      assert.ok(p.box.x <= p.clip.x && p.box.x + p.box.w >= p.clip.x + p.clip.w, 'the photo covers its clip');
      assert.ok(p.box.y <= p.clip.y && p.box.y + p.box.h >= p.clip.y + p.clip.h);
    }
  });
});

describe('Blurb spine and cover (#169)', () => {
  const PT = 25.4 / 72;
  const pt = (mm: number) => Math.round(mm / PT * 1000) / 1000;

  it('reads the spine from Blurb’s bands, whatever the trim', () => {
    const cases: [number, number][] = [[20, 33], [72, 33], [74, 41], [146, 41], [148, 54], [220, 54], [222, 66], [240, 66], [300, 79], [440, 89]];
    for (const [pages, want] of cases) {
      assert.equal(pt(spineMMFor(TRIMS['blurb-land'], pages)), want, `${pages} pages`);
      assert.equal(pt(spineMMFor(TRIMS['blurb-sq-s'], pages)), want, `${pages} pages, small square`);
    }
  });

  it('lands each cover on Blurb’s export size, in points', () => {
    // Blurb's calculator, ImageWrap, Standard paper: cover export w × h.
    const cases: [keyof typeof TRIMS, number, number, number][] = [
      ['blurb-sq-s', 20, 1083, 549],
      ['blurb-port', 20, 1265, 791],
      ['blurb-land', 20, 1483, 648],
      ['blurb-land', 100, 1491, 648],
      ['blurb-land', 200, 1504, 648],
      ['blurb-land', 240, 1516, 648],
      ['blurb-sq-l', 20, 1793, 918],
      ['blurb-sq-l', 240, 1826, 918],
    ];
    for (const [trim, pages, w, h] of cases) {
      const c = coverLayout(TRIMS[trim], pages, { bleed: true });
      assert.equal(pt(c.widthMM + 2 * c.bleedMM), w, `${trim} ${pages} width`);
      assert.equal(pt(c.heightMM + 2 * c.bleedMM), h, `${trim} ${pages} height`);
    }
  });

  it('takes a typed spine, but treats the field’s rounded suggestion as exact', () => {
    const t = TRIMS['blurb-land'];
    const rounded = Math.round(spineMMFor(t, 100) * 10) / 10;
    assert.equal(coverLayout(t, 100, { bleed: false, spineMM: rounded }).spineMM, spineMMFor(t, 100));
    assert.equal(coverLayout(t, 100, { bleed: false, spineMM: 20 }).spineMM, 20);
    assert.equal(coverLayout(t, 100, { bleed: false }).bleedMM, 0);
  });

  it('keeps two pages and the page bleed for a trim with no cover table', () => {
    const other = Object.values(TRIMS).find((t) => !t.cover)!;
    const c = coverLayout(other, 100, { bleed: true });
    assert.equal(c.spineMM, estimateSpineMM(100));
    assert.equal(c.widthMM, other.widthMM * 2 + estimateSpineMM(100));
    assert.equal(c.bleedMM, other.bleedMM);
  });
});
