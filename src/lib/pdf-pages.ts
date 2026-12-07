/**
 * A many-page PDF where every page is one JPEG, written straight to disk.
 *
 * The book can run to a hundred pages at 300 dpi, so nothing is held in
 * memory past the page being written: each page's image, content stream and
 * page object go out as soon as they're added, and the page tree and xref
 * table are written at the end, when the offsets are known. Same hand-written
 * approach as the zine's one-page writer (zine/pdf.ts), plus TrimBox and
 * BleedBox so a print service knows where to cut.
 *
 * Colour: JPEG bytes pass through as DCTDecode, rendered in sRGB. A plain file
 * calls them DeviceRGB, which readers treat as sRGB. A PDF/X-3:2002 file (#170)
 * tags them with an embedded sRGB profile and names the printer's profile as
 * its output intent, which is what Blurb's PDF to Book asks for: PDF 1.3, an
 * Info dictionary with the PDF/X version, Trapped, a title and dates, and a
 * trailer ID.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { srgbIccV2 } from './icc-srgb';

const enc = new TextEncoder();
const pt = (mm: number) => (mm * 72) / 25.4;
const n2 = (v: number) => v.toFixed(2);

export interface PdfPageSize {
  /** Trimmed page, millimetres. */
  widthMM: number;
  heightMM: number;
  /** Bleed on every edge, millimetres; the image covers trim + 2 × bleed. */
  bleedMM: number;
  /** Bleed per edge instead, when the edges differ (a Blurb page bleeds on the
   *  outside edge but not at the gutter, #169). */
  edges?: { top: number; bottom: number; left: number; right: number };
}

/** What a PDF/X-3:2002 file needs beyond the pages. */
export interface PdfX {
  title: string;
  /** The printer's ICC profile, embedded as the output intent's destination. */
  outputProfile: Uint8Array;
  /** The output intent's names: its identifier, the condition in words, and
   *  where it comes from. */
  identifier: string;
  condition: string;
  info: string;
  /** For the dates; now by default. */
  now?: Date;
}

/** A PDF string: literal when plain ASCII, else UTF-16BE hex. */
export function pdfString(text: string): string {
  if (/^[\x20-\x7e]*$/.test(text)) return `(${text.replace(/[\\()]/g, (c) => `\\${c}`)})`;
  const be = Buffer.from(text, 'utf16le').swap16();
  return `<FEFF${be.toString('hex').toUpperCase()}>`;
}

/** D:YYYYMMDDHHmmSS+00'00', in UTC. */
export function pdfDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}+00'00'`;
}

export class PdfPagesWriter {
  private offset = 0;
  private offsets: number[] = [];
  private kids: number[] = [];
  // 1 = catalog, 2 = page tree (written last); for PDF/X 3 = the sRGB
  // profile, 4 = the printer's profile, 5 = the Info dictionary.
  private next: number;
  private id: string;

  private constructor(private file: fs.FileHandle, private pdfx: PdfX | null, seed: string) {
    this.next = pdfx ? 6 : 3;
    this.id = createHash('md5').update(seed).digest('hex').toUpperCase();
  }

  static async open(path: string, pdfx?: PdfX): Promise<PdfPagesWriter> {
    const now = pdfx?.now ?? new Date();
    const w = new PdfPagesWriter(await fs.open(path, 'w'), pdfx ?? null, `${path}|${now.toISOString()}|${pdfx?.title ?? ''}`);
    if (!pdfx) {
      await w.push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
      await w.object(1, '<< /Type /Catalog /Pages 2 0 R >>');
      return w;
    }
    // PDF/X-3:2002 is PDF 1.3.
    await w.push('%PDF-1.3\n%\xE2\xE3\xCF\xD3\n');
    const intent =
      `<< /Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier ${pdfString(pdfx.identifier)} ` +
      `/OutputCondition ${pdfString(pdfx.condition)} /Info ${pdfString(pdfx.info)} /RegistryName (http://www.color.org) ` +
      `/DestOutputProfile 4 0 R >>`;
    await w.object(1, `<< /Type /Catalog /Pages 2 0 R /OutputIntents [${intent}] >>`);
    const srgb = deflateSync(srgbIccV2());
    await w.object(3, `<< /N 3 /Alternate /DeviceRGB /Filter /FlateDecode /Length ${srgb.length} >>`, srgb);
    const dest = deflateSync(pdfx.outputProfile);
    await w.object(4, `<< /N 4 /Alternate /DeviceCMYK /Filter /FlateDecode /Length ${dest.length} >>`, dest);
    const date = pdfString(pdfDate(now));
    await w.object(
      5,
      `<< /Title ${pdfString(pdfx.title)} /Creator (Colour Archive) /Producer (Colour Archive) ` +
        `/CreationDate ${date} /ModDate ${date} /Trapped /False /GTS_PDFXVersion (PDF/X-3:2002) >>`,
    );
    return w;
  }

  private async push(chunk: string | Uint8Array) {
    const bytes = typeof chunk === 'string' ? enc.encode(chunk) : chunk;
    await this.file.write(bytes);
    this.offset += bytes.length;
  }

  private async object(n: number, body: string, stream?: Uint8Array) {
    this.offsets[n] = this.offset;
    await this.push(`${n} 0 obj\n${body}`);
    if (stream) {
      await this.push('\nstream\n');
      await this.push(stream);
      await this.push('\nendstream');
    }
    await this.push('\nendobj\n');
  }

  async addPage(jpeg: Uint8Array, pxW: number, pxH: number, size: PdfPageSize) {
    const e = size.edges ?? { top: size.bleedMM, bottom: size.bleedMM, left: size.bleedMM, right: size.bleedMM };
    const [bt, bb, bl, br] = [pt(e.top), pt(e.bottom), pt(e.left), pt(e.right)];
    const W = pt(size.widthMM) + bl + br;
    const H = pt(size.heightMM) + bt + bb;
    const img = this.next++, content = this.next++, page = this.next++;
    await this.object(
      img,
      `<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace ${this.pdfx ? '[/ICCBased 3 0 R]' : '/DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`,
      jpeg,
    );
    const ops = enc.encode(`q ${n2(W)} 0 0 ${n2(H)} 0 0 cm /Im0 Do Q\n`);
    await this.object(content, `<< /Length ${ops.length} >>`, ops);
    // PDF space runs up from the bottom-left corner.
    const trim = `[${n2(bl)} ${n2(bb)} ${n2(W - br)} ${n2(H - bt)}]`;
    await this.object(
      page,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n2(W)} ${n2(H)}] /BleedBox [0 0 ${n2(W)} ${n2(H)}] /TrimBox ${trim} ` +
        `/Resources << /XObject << /Im0 ${img} 0 R >> >> /Contents ${content} 0 R >>`,
    );
    this.kids.push(page);
  }

  async close() {
    await this.object(2, `<< /Type /Pages /Kids [${this.kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${this.kids.length} >>`);
    const xref = this.offset;
    let table = `xref\n0 ${this.next}\n0000000000 65535 f \n`;
    for (let i = 1; i < this.next; i++) table += `${String(this.offsets[i]).padStart(10, '0')} 00000 n \n`;
    await this.push(table);
    const extra = this.pdfx ? ` /Info 5 0 R /ID [<${this.id}> <${this.id}>]` : '';
    await this.push(`trailer\n<< /Size ${this.next} /Root 1 0 R${extra} >>\nstartxref\n${xref}\n%%EOF\n`);
    await this.file.close();
  }

  /** Give up: close the handle without finishing the file. */
  async abort() {
    await this.file.close().catch(() => {});
  }
}
