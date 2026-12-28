import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import sharp from 'sharp';
import { identityAdjustments } from '../match/adjustments';
import { lrTables } from '../match/lr-tables-node';
import { centresFor, makeGrade, srgbDecode, srgbEncode, type PaletteSwatch } from './grade';
import { fitPreset, presetAnswer, presetXmp, profileXmp, requestGrade, samplePhoto, type RecolourSample } from './preset';
import { BASE85, readRgbTable, RGB_TABLE_POINTS } from './rgbtable';
import { readRequest, type RecolourRequest } from './source';
import { bakeTable, identityTable, type Table } from './table';

const TEAL_ORANGE: PaletteSwatch[] = [
  { L: 0.55, C: 0.09, H: 200, share: 0.35 },
  { L: 0.7, C: 0.13, H: 55, share: 0.25 },
  { L: 0.3, C: 0.01, H: 0, share: 0.25 },
  { L: 0.5, C: 0.18, H: 25, share: 0.05 },
  { L: 0.9, C: 0.03, H: 85, share: 0.1 },
];

/** A made-up photo: a sky-to-ground scene of blues, greens, warm skin-like tones and greys. */
function scene(n = 4096): RecolourSample {
  let s = 3;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const base = [[0.35, 0.55, 0.8], [0.3, 0.5, 0.25], [0.85, 0.62, 0.5], [0.5, 0.5, 0.5], [0.7, 0.3, 0.25], [0.15, 0.15, 0.18]];
  const linear = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const b = base[i % base.length];
    const k = 0.6 + 0.6 * rnd();
    for (let c = 0; c < 3; c++) linear[i * 3 + c] = srgbDecode(Math.min(1, b[c] * k + (rnd() - 0.5) * 0.06));
  }
  return { n, linear };
}

describe('recolour: the Lightroom preset', async () => {
  const tables = await lrTables();

  it('moves nothing when the table changes nothing', () => {
    const fit = fitPreset(scene(), identityTable(), tables);
    assert.ok(fit.after < 0.3, `after ${fit.after}`);
    assert.equal(fit.word, 'Same grade');
    assert.equal(fit.adj.pointColors.length, 0);
    assert.ok(Math.abs(fit.adj.saturation) < 3 && Math.abs(fit.adj.vibrance) < 3);
  });

  it('gets most of the way to the recoloured photo, per pixel', () => {
    // The grade made for this photo, as the sheet and the server make it.
    const sc = scene();
    const fit = fitPreset(sc, bakeTable(makeGrade(TEAL_ORANGE, {}, Float32Array.from(sc.linear, srgbEncode)), 1), tables);
    assert.ok(fit.before > 2.5, `the recolour should be visible: ${fit.before}`);
    assert.ok(fit.after < fit.before * 0.4, `before ${fit.before}, after ${fit.after}`);
    assert.ok(fit.adj.pointColors.length <= 8);
    assert.ok(Number.isFinite(fit.distance));
  });

  it('writes a colour-only preset: no Exposure, no curve, in the Colour Archive group', () => {
    const fit = fitPreset(scene(), bakeTable(makeGrade(TEAL_ORANGE), 1), tables);
    const xmp = presetXmp(fit.adj, 'Test photo');
    assert.ok(xmp.startsWith('<?xml') && xmp.includes('<x:xmpmeta'));
    assert.ok(!xmp.includes('Exposure2012'), 'would reset the photo’s own exposure');
    assert.ok(!xmp.includes('ToneCurvePV2012'));
    assert.ok(xmp.includes('>Test photo recoloured<'));
    assert.ok(xmp.includes('>Colour Archive<'));
  });

  it('samples a photo upright, about the asked number of pixels', async () => {
    // 300 × 100, rotated to portrait by its EXIF.
    const jpeg = await sharp({ create: { width: 300, height: 100, channels: 3, background: '#4080c0' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const s = await samplePhoto(jpeg, 3000);
    assert.ok(Math.abs(s.n - 3000) < 200, `${s.n}`);
    assert.equal(s.linear.length, s.n * 3);
    assert.ok(Math.abs(s.linear[2] - srgbDecode(0xc0 / 255)) < 0.02);
  });
});

describe('recolour: the grade a request means', () => {
  it('takes the sheet’s bias, light map and group centres as they are, without opening the photo', async () => {
    const enc = Float32Array.from(scene(2048).linear, srgbEncode);
    const own = makeGrade(TEAL_ORANGE, {}, enc);
    const g = await requestGrade({ swatches: TEAL_ORANGE, bias: [...own.bias], light: [...own.light], centres: [...own.centres] }, '/nonexistent/photo.jpg');
    assert.deepEqual([...g.bias], [...own.bias]);
    assert.deepEqual([...g.light], [...own.light]);
    assert.equal(own.centres.length, TEAL_ORANGE.length * 2);
    assert.deepEqual([...g.centres], [...own.centres]);
  });
  it('keeps a sheet’s bias and light map without group centres, and groups the photo by the bias it sent', async () => {
    const s = scene(2048);
    const enc = Float32Array.from(s.linear, srgbEncode);
    const own = makeGrade(TEAL_ORANGE, {}, enc);
    // A bias leaning on the first swatch (a shift of all of them would change nothing).
    const bias = [...own.bias].map((v, j) => (j === 0 ? v + 3 : v));
    const light = [...own.light].map((v, i, a) => (i === 0 || i === a.length - 1 ? v : v * 0.98));
    const g = await requestGrade({ swatches: TEAL_ORANGE, bias, light }, '/nonexistent/photo.jpg', s);
    assert.deepEqual([...g.bias], bias);
    assert.deepEqual([...g.light], light);
    const leaning = makeGrade(TEAL_ORANGE, {}, enc);
    leaning.bias.set(bias);
    assert.deepEqual([...g.centres], [...centresFor(leaning, enc)]);
    assert.ok(g.centres.some((v, i) => Math.abs(v - own.centres[i]) > 1e-4), 'not the centres of its own bias');
  });
  it('keeps no group centres when the sheet sent none', async () => {
    const own = makeGrade(TEAL_ORANGE, {}, Float32Array.from(scene(2048).linear, srgbEncode));
    const g = await requestGrade({ swatches: TEAL_ORANGE, bias: [...own.bias], light: [...own.light], centres: [] }, '/nonexistent/photo.jpg');
    assert.equal(g.centres.length, 0);
  });
  it('keeps an older sheet’s bias without a light map, and makes the light map from the photo', async () => {
    const s = scene(2048);
    const enc = Float32Array.from(s.linear, srgbEncode);
    const own = makeGrade(TEAL_ORANGE, {}, enc);
    const bias = [...own.bias].map((v) => v + 0.25);
    const g = await requestGrade({ swatches: TEAL_ORANGE, bias }, '/nonexistent/photo.jpg', s);
    assert.deepEqual([...g.bias], bias);
    assert.deepEqual([...g.light], [...own.light]);
  });
});

// ─── The Profile (W2) ─────────────────────────────────────────────────────

interface El {
  name: string;
  /** Attribute values as written, entities and all. */
  attrs: Map<string, string>;
  children: El[];
  text: string;
}

/**
 * A strict XML reader, enough for a preset: one root, names, quoted
 * attributes each once, no `<` and only the five entities or character
 * references in values and text, every tag closed by its own name, every
 * prefix declared on the element or above it. Throws on anything else.
 */
function parseXml(src: string): El {
  let i = 0;
  const bad = (why: string): never => {
    throw new Error(`Not XML at ${i}: ${why}`);
  };
  const ws = () => {
    while (i < src.length && /\s/.test(src[i])) i++;
  };
  const name = (): string => {
    const start = i;
    while (i < src.length && /[\w.:-]/.test(src[i])) i++;
    const n = src.slice(start, i);
    if (!/^[A-Za-z_][\w.-]*(:[A-Za-z_][\w.-]*)?$/.test(n)) bad(`a name, not ${JSON.stringify(n)}`);
    return n;
  };
  const refsOk = (s: string) => !/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(s);
  const element = (scope: Set<string>): El => {
    if (src[i] !== '<') bad('<');
    i++;
    const el: El = { name: name(), attrs: new Map(), children: [], text: '' };
    let closed = false;
    for (;;) {
      const before = i;
      ws();
      if (src.startsWith('/>', i)) { i += 2; closed = true; break; }
      if (src[i] === '>') { i++; break; }
      if (i === before) bad('a space before an attribute');
      const a = name();
      ws();
      if (src[i] !== '=') bad('=');
      i++;
      ws();
      const q = src[i];
      if (q !== '"' && q !== "'") bad('a quoted value');
      const end = src.indexOf(q, i + 1);
      if (end < 0) bad('the end of a value');
      const v = src.slice(i + 1, end);
      if (v.includes('<') || !refsOk(v)) bad(`the value of ${a}`);
      if (el.attrs.has(a)) bad(`${a} twice`);
      el.attrs.set(a, v);
      i = end + 1;
    }
    const own = new Set(scope);
    for (const a of el.attrs.keys()) if (a.startsWith('xmlns:')) own.add(a.slice(6));
    for (const n of [el.name, ...el.attrs.keys()]) {
      const prefix = n.includes(':') ? n.slice(0, n.indexOf(':')) : '';
      if (prefix && prefix !== 'xml' && prefix !== 'xmlns' && !own.has(prefix)) bad(`undeclared prefix in ${n}`);
    }
    if (closed) return el;
    for (;;) {
      const lt = src.indexOf('<', i);
      if (lt < 0) bad(`</${el.name}>`);
      const text = src.slice(i, lt);
      if (!refsOk(text)) bad('text');
      el.text += text;
      i = lt;
      if (src.startsWith('</', i)) {
        i += 2;
        const n = name();
        ws();
        if (src[i] !== '>') bad('>');
        i++;
        if (n !== el.name) bad(`</${n}> closing <${el.name}>`);
        return el;
      }
      el.children.push(element(own));
    }
  };
  if (src.startsWith('<?xml')) {
    const end = src.indexOf('?>');
    if (end < 0) bad('the end of the declaration');
    i = end + 2;
  }
  ws();
  const root = element(new Set());
  ws();
  if (i !== src.length) bad('something after the root');
  return root;
}

const everything = (el: El): El[] => [el, ...el.children.flatMap(everything)];
const child = (el: El, name: string): El[] => el.children.filter((c) => c.name === name);
const altText = (el: El, name: string): string[] =>
  child(el, name).flatMap((c) => child(c, 'rdf:Alt')).flatMap((a) => child(a, 'rdf:li')).map((li) => li.text);

/** The one Look of a profile preset, its parameters and its table. */
function lookOf(xmp: string) {
  const root = parseXml(xmp);
  const [top] = child(child(root, 'rdf:RDF')[0], 'rdf:Description');
  const looks = everything(root).filter((e) => e.name === 'crs:Look');
  assert.equal(looks.length, 1, 'one crs:Look');
  const [look] = child(looks[0], 'rdf:Description');
  const [params] = child(child(look, 'crs:Parameters')[0], 'rdf:Description');
  const id = params.attrs.get('crs:RGBTable') ?? '';
  const text = params.attrs.get(`crs:Table_${id}`) ?? '';
  return { root, top, look, params, id, text };
}

/** The Version and ProcessVersion the Sliders preset writes. */
const sliders = presetXmp(identityAdjustments(), 'x');
const VERSION = sliders.match(/crs:Version="([^"]+)"/)?.[1];
const PROCESS = sliders.match(/crs:ProcessVersion="([^"]+)"/)?.[1];

const worstGap = (a: Table, b: Table) => a.data.reduce((w, v, i) => Math.max(w, Math.abs(v - b.data[i])), 0);

describe('recolour: the Lightroom profile', () => {
  const grade = makeGrade(TEAL_ORANGE, {}, Float32Array.from(scene(2048).linear, srgbEncode));
  const table = bakeTable(grade, 0.8, RGB_TABLE_POINTS);

  it('is XML: a Normal preset, named and grouped as the Sliders one, with fresh ids', () => {
    const xmp = profileXmp(table, 'Test photo');
    const { root, top, look } = lookOf(xmp);
    assert.ok(xmp.startsWith('<?xml'));
    assert.equal(root.name, 'x:xmpmeta');
    assert.equal(top.attrs.get('crs:PresetType'), 'Normal');
    for (const [k, v] of [['SupportsAmount', 'True'], ['SupportsColor', 'True'], ['SupportsMonochrome', 'False'], ['HasSettings', 'True']]) {
      assert.equal(top.attrs.get(`crs:${k}`), v, k);
    }
    assert.deepEqual(altText(top, 'crs:Name'), ['Test photo recoloured profile']);
    assert.deepEqual(altText(top, 'crs:Group'), ['Colour Archive']);
    const uuid = top.attrs.get('crs:UUID') ?? '';
    assert.match(uuid, /^[0-9A-F]{32}$/);
    assert.match(look.attrs.get('crs:UUID') ?? '', /^[0-9A-F]{32}$/);
    assert.notEqual(look.attrs.get('crs:UUID'), uuid);
    assert.notEqual(lookOf(profileXmp(table, 'Test photo')).top.attrs.get('crs:UUID'), uuid, 'a new id each time');
    // A name with XML's own characters stays XML.
    assert.deepEqual(altText(lookOf(profileXmp(table, 'Tom & "Jo" <1>')).top, 'crs:Name'), ['Tom &amp; &quot;Jo&quot; &lt;1&gt; recoloured profile']);
  });

  it('carries one full Look holding the table, its id the table’s MD5', () => {
    const { look, params, id, text } = lookOf(profileXmp(table, 'Test photo'));
    assert.equal(look.attrs.get('crs:Name'), 'Test photo recoloured profile');
    assert.equal(look.attrs.get('crs:Amount'), '1');
    assert.equal(look.attrs.get('crs:SupportsAmount'), 'true');
    assert.deepEqual(altText(look, 'crs:Group'), ['Colour Archive']);
    assert.ok(VERSION && PROCESS);
    assert.equal(params.attrs.get('crs:Version'), VERSION);
    assert.equal(params.attrs.get('crs:ProcessVersion'), PROCESS);
    assert.equal(params.attrs.get('crs:ConvertToGrayscale'), 'False');
    assert.equal(params.attrs.get('crs:CameraProfile'), 'Adobe Standard');
    assert.match(id, /^[0-9A-F]{32}$/);
    assert.ok(text.length > 1000, 'the table is there');
    const back = readRgbTable(text);
    assert.equal(back.id, id);
    assert.deepEqual(back.space, [1, 3, 0, 0, 1]);
    assert.equal(back.table.size, 32);
    assert.ok(worstGap(back.table, table) <= 1 / 65535);
  });

  it('keeps the apostrophe in the table text as it is', () => {
    const { text } = lookOf(profileXmp(table, 'Test photo'));
    assert.ok(!text.includes('&apos;') && !text.includes('&#39;') && !text.includes('&#x27;'));
    assert.ok(text.includes("'"), 'this table has an apostrophe to keep');
    assert.ok([...text].every((c) => BASE85.includes(c)), 'nothing but base85 digits');
  });

  it('sets no sliders: no Exposure, nothing but the Look', () => {
    const xmp = profileXmp(table, 'Test photo');
    const { root, id } = lookOf(xmp);
    const allowed = new Set([
      // The preset's own description, as the Sliders preset has it.
      'PresetType', 'Cluster', 'UUID', 'SupportsAmount', 'SupportsColor', 'SupportsMonochrome', 'SupportsHighDynamicRange',
      'SupportsNormalDynamicRange', 'SupportsSceneReferred', 'SupportsOutputReferred', 'CameraModelRestriction', 'Copyright',
      'ContactInfo', 'Version', 'ProcessVersion', 'HasSettings', 'ShowInPresets', 'ShortName', 'SortName', 'Group',
      // The Look.
      'Look', 'Name', 'Amount', 'Parameters', 'ConvertToGrayscale', 'CameraProfile', 'RGBTable', `Table_${id}`,
    ]);
    const used = everything(root).flatMap((e) => [e.name, ...e.attrs.keys()]).filter((n) => n.startsWith('crs:')).map((n) => n.slice(4));
    assert.deepEqual(used.filter((n) => !allowed.has(n)), []);
    assert.equal(used.filter((n) => n.startsWith('Table_')).length, 1);
    for (const slider of ['Exposure2012', 'ToneCurvePV2012', 'Saturation', 'Vibrance', 'HueAdjustmentRed', 'ColorGradeGlobalHue', 'PointColors']) {
      assert.ok(!used.includes(slider), slider);
    }
  });
});

describe('recolour: what the Preset route answers', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'recolour-preset-'));
  after(() => fs.rm(dir, { recursive: true, force: true }));
  // A small photo of the scene's colours, 48 × 32.
  const sc = scene(48 * 32);
  const file = path.join(dir, 'photo.jpg');
  await sharp(Buffer.from(Array.from(sc.linear, (v) => Math.round(srgbEncode(v) * 255))), { raw: { width: 48, height: 32, channels: 3 } })
    .jpeg({ quality: 95 })
    .toFile(file);
  const source = { file, name: 'Test photo' };
  const body = { id: 'x', swatches: '#1f6f8b:0.4,#e0a060:0.3,#808080:0.3', strength: 0.8 };
  const request = (extra: Record<string, unknown> = {}): RecolourRequest => {
    const r = readRequest({ ...body, ...extra });
    assert.ok(!('error' in r), JSON.stringify(r));
    return r;
  };

  it('answers Sliders byte for byte as before when no kind is asked, and the same for “sliders”', async () => {
    // The route before W2, as it was written.
    const req = request();
    const sample = await samplePhoto(file);
    const fit = fitPreset(sample, bakeTable(await requestGrade(req, file, sample), req.strength), await lrTables());
    const before = JSON.stringify({ ok: true, filename: 'Test photo recoloured.xmp', xmp: presetXmp(fit.adj, 'Test photo'), distance: fit.distance, word: fit.word });
    assert.equal(JSON.stringify(await presetAnswer(req, source)), before);
    assert.equal(JSON.stringify(await presetAnswer(request({ kind: 'sliders' }), source)), before);
    assert.equal(JSON.stringify(await presetAnswer(request({ dry: false }), source)), before);
  });

  it('answers the word alone when dry, the word the file would carry', async () => {
    const full = await presetAnswer(request(), source);
    const dry = await presetAnswer(request({ dry: true }), source);
    assert.deepEqual(dry, { ok: true, word: full.word });
    assert.ok(dry.word === 'Same grade' || dry.word === 'Near it', String(dry.word));
    assert.deepEqual(await presetAnswer(request({ kind: 'sliders', dry: true }), source), dry);
  });

  it('answers no word and no file for a dry Profile, without opening the photo', async () => {
    const answer = await presetAnswer(request({ kind: 'profile', dry: true }), { file: '/nonexistent/photo.jpg', name: 'Test photo' });
    assert.deepEqual(answer, { ok: true, word: '' });
  });

  it('answers a Profile: the grade at the request’s strength, 32 points a side', async () => {
    const req = request({ kind: 'profile' });
    const answer = await presetAnswer(req, source);
    assert.deepEqual(Object.keys(answer), ['ok', 'xmp', 'filename', 'word']);
    assert.deepEqual([answer.ok, answer.filename, answer.word], [true, 'Test photo recoloured profile.xmp', '']);
    const { text } = lookOf(String(answer.xmp));
    const sent = readRgbTable(text).table;
    const grade = await requestGrade(req, file);
    assert.ok(worstGap(sent, bakeTable(grade, 0.8, 32)) <= 1 / 65535);
    assert.ok(worstGap(sent, bakeTable(grade, 1, 32)) > 0.01, 'not the full-strength table');
  });
});

describe('recolour: the Lightroom request', () => {
  const body = { id: 'x', swatches: '#1f6f8b:0.4,#e0a060:0.3,#808080:0.3', strength: 1 };
  it('takes kind “sliders” or “profile” and dry true or false, and leaves them out when not sent', () => {
    const plain = readRequest(body);
    assert.ok(!('error' in plain) && !('kind' in plain) && !('dry' in plain));
    for (const kind of ['sliders', 'profile']) {
      const r = readRequest({ ...body, kind });
      assert.ok(!('error' in r) && r.kind === kind);
    }
    const dry = readRequest({ ...body, dry: true });
    assert.ok(!('error' in dry) && dry.dry === true);
    const wet = readRequest({ ...body, dry: false });
    assert.ok(!('error' in wet) && !('dry' in wet));
  });
  it('refuses any other kind, or a dry that isn’t true or false', () => {
    for (const kind of ['Profile', 'lut', '', null, 1, true, ['profile']]) {
      assert.deepEqual(readRequest({ ...body, kind }), { error: 'Kind must be sliders or profile' }, JSON.stringify(kind));
    }
    for (const dry of ['true', 1, 0, null, 'yes']) {
      assert.deepEqual(readRequest({ ...body, dry }), { error: 'Dry must be true or false' }, JSON.stringify(dry));
    }
  });
});
