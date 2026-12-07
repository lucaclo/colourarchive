import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { inflateSync } from 'node:zlib';
import { PdfPagesWriter, pdfString, type PdfPageSize, type PdfX } from './pdf-pages';
import { srgbIccV2 } from './icc-srgb';

const INCH = 25.4;

/** Write one page and read back its MediaBox and TrimBox, in points. */
async function boxesFor(size: PdfPageSize): Promise<{ media: number[]; trim: number[] }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdf-pages-'));
  const file = path.join(dir, 'p.pdf');
  const jpeg = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#fff' } }).jpeg().toBuffer();
  const pdf = await PdfPagesWriter.open(file);
  await pdf.addPage(jpeg, 2, 2, size);
  await pdf.close();
  const text = (await fs.readFile(file)).toString('latin1');
  await fs.rm(dir, { recursive: true, force: true });
  const box = (name: string) => text.match(new RegExp(`/${name} \\[([^\\]]+)\\]`))![1].trim().split(/\s+/).map(Number);
  return { media: box('MediaBox'), trim: box('TrimBox') };
}

describe('PDF page boxes (#169)', () => {
  const page = { widthMM: 9.5 * INCH, heightMM: 8 * INCH, bleedMM: INCH / 8 };

  it('bleeds all round when no edges are given', async () => {
    const { media, trim } = await boxesFor(page);
    assert.deepEqual(media, [0, 0, 702, 594]);
    assert.deepEqual(trim, [9, 9, 693, 585]);
  });

  it('bleeds a left page on its top, bottom and left edge only', async () => {
    const b = INCH / 8;
    const { media, trim } = await boxesFor({ ...page, edges: { top: b, bottom: b, left: b, right: 0 } });
    assert.deepEqual(media, [0, 0, 693, 594]);
    assert.deepEqual(trim, [9, 9, 693, 585]);
  });

  it('bleeds a right page on its top, bottom and right edge only', async () => {
    const b = INCH / 8;
    const { media, trim } = await boxesFor({ ...page, edges: { top: b, bottom: b, left: 0, right: b } });
    assert.deepEqual(media, [0, 0, 693, 594]);
    assert.deepEqual(trim, [0, 9, 684, 585]);
  });

  it('is the trimmed page alone without bleed', async () => {
    const { media, trim } = await boxesFor({ ...page, bleedMM: 0 });
    assert.deepEqual(media, [0, 0, 684, 576]);
    assert.deepEqual(trim, [0, 0, 684, 576]);
  });
});

/** A stand-in printer profile: the header fields a CMYK output profile has. */
function fakeCmykProfile(): Buffer {
  const b = Buffer.alloc(200);
  b.writeUInt32BE(b.length, 0);
  b.writeUInt32BE(0x02000000, 8);
  b.write('prtr', 12, 'latin1');
  b.write('CMYK', 16, 'latin1');
  b.write('Lab ', 20, 'latin1');
  b.write('acsp', 36, 'latin1');
  return b;
}

/** Write `pages` pages and return the file's text (latin1, byte for byte). */
async function writePdf(pages: number, pdfx?: PdfX): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdf-x-'));
  const file = path.join(dir, 'x.pdf');
  const jpeg = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#0ff' } }).jpeg().toBuffer();
  const pdf = await PdfPagesWriter.open(file, pdfx);
  for (let i = 0; i < pages; i++) await pdf.addPage(jpeg, 2, 2, { widthMM: 9.5 * INCH, heightMM: 8 * INCH, bleedMM: INCH / 8 });
  await pdf.close();
  const text = (await fs.readFile(file)).toString('latin1');
  await fs.rm(dir, { recursive: true, force: true });
  return text;
}

const objectBody = (text: string, n: number) => text.slice(text.indexOf(`\n${n} 0 obj\n`) + 1).split('endobj')[0];

describe('PDF/X-3:2002 (#170)', () => {
  const pdfx: PdfX = {
    title: 'Colour Archive', outputProfile: fakeCmykProfile(), identifier: 'Blurb_ICC_Profile.icc',
    condition: 'Blurb book printing (GRACoL 2006 based)', info: 'https://www.blurb.com/downloads/Blurb_ICC_Profile.icc',
    now: new Date(Date.UTC(2026, 10, 24, 9, 30, 0)),
  };

  it('has the output intent, the version, Trapped, the dates and a trailer ID', async () => {
    const t = await writePdf(3, pdfx);
    assert.ok(t.startsWith('%PDF-1.3\n'), 'PDF 1.3');
    const catalog = objectBody(t, 1);
    assert.match(catalog, /\/OutputIntents \[<< \/Type \/OutputIntent \/S \/GTS_PDFX /);
    assert.match(catalog, /\/OutputConditionIdentifier \(Blurb_ICC_Profile\.icc\)/);
    assert.match(catalog, /\/DestOutputProfile 4 0 R/);
    assert.match(objectBody(t, 4), /\/N 4 \/Alternate \/DeviceCMYK/);
    const info = objectBody(t, 5);
    assert.match(info, /\/GTS_PDFXVersion \(PDF\/X-3:2002\)/);
    assert.match(info, /\/Trapped \/False/);
    assert.match(info, /\/Title \(Colour Archive\)/);
    assert.match(info, /\/CreationDate \(D:20261124093000\+00'00'\) \/ModDate \(D:20261124093000\+00'00'\)/);
    assert.match(t, /trailer\n<< \/Size \d+ \/Root 1 0 R \/Info 5 0 R \/ID \[<([0-9A-F]{32})> <\1>\] >>/);
  });

  it('puts every image on the embedded sRGB profile, and every page has its boxes', async () => {
    const t = await writePdf(3, pdfx);
    const images = t.match(/\/Subtype \/Image [^>]*/g) ?? [];
    assert.equal(images.length, 3);
    for (const im of images) assert.match(im, /\/ColorSpace \[\/ICCBased 3 0 R\]/);
    const srgb = objectBody(t, 3);
    assert.match(srgb, /\/N 3 \/Alternate \/DeviceRGB \/Filter \/FlateDecode/);
    const raw = Buffer.from(srgb.split('stream\n')[1].replace(/\nendstream\n?$/, ''), 'latin1');
    assert.ok(inflateSync(raw).equals(srgbIccV2()), 'the profile inflates to the sRGB v2 profile');
    const pages = t.match(/\/Type \/Page [^\n]*/g) ?? [];
    assert.equal(pages.length, 3);
    for (const p of pages) {
      assert.match(p, /\/TrimBox \[9\.00 9\.00 693\.00 585\.00\]/);
      assert.match(p, /\/BleedBox \[0 0 702\.00 594\.00\]/);
    }
  });

  it('keeps every xref offset on its object', async () => {
    const t = await writePdf(2, pdfx);
    const start = Number(t.match(/startxref\n(\d+)/)![1]);
    const rows = t.slice(start).split('\n').slice(2).filter((l) => / n $/.test(l));
    rows.forEach((row, i) => assert.ok(t.startsWith(`${i + 1} 0 obj`, Number(row.slice(0, 10))), `object ${i + 1}`));
  });

  it('leaves a plain PDF as it was', async () => {
    const t = await writePdf(1);
    assert.ok(t.startsWith('%PDF-1.4\n'));
    assert.doesNotMatch(t, /OutputIntents|ICCBased|GTS_PDFX|\/ID /);
    assert.match(t, /\/ColorSpace \/DeviceRGB/);
  });

  it('writes a title that isn’t plain ASCII as UTF-16', () => {
    assert.equal(pdfString('Colour (Archive)'), '(Colour \\(Archive\\))');
    assert.equal(pdfString('Été'), '<FEFF00C9007400E9>');
  });
});
