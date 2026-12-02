import sharp from 'sharp';
import type { Probe } from './probe';

// The still frame as the photo the archive takes in: a JPEG with the clip's
// camera, date and place written into its EXIF, so the normal pipeline reads
// them back like any photo's (ingest.ts parseExif) and moves GPS into the
// private photos.gps.json as it already does.

type Exif = Record<string, Record<string, string>>;

const pad = (n: number) => String(n).padStart(2, '0');

/** Minutes east of UTC for "+08:00". */
const offsetMinutes = (offset: string) => {
  const m = offset.match(/^([+-])(\d{2}):(\d{2})$/);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
};

/** EXIF's "YYYY:MM:DD HH:MM:SS", as the camera's clock read. */
export function exifDate(at: string, offset: string): string {
  const d = new Date(Date.parse(at) + offsetMinutes(offset) * 60_000);
  return `${d.getUTCFullYear()}:${pad(d.getUTCMonth() + 1)}:${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

/** Decimal degrees as EXIF's three rationals: "22/1 16/1 42960/1000". */
export function dms(deg: number): string {
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const m = Math.floor((abs - d) * 60);
  const s = Math.round(((abs - d) * 60 - m) * 60 * 1000);
  return `${d}/1 ${m}/1 ${s}/1000`;
}

/** Software on every still: ingest.ts guessMedium reads it as digital, so a
 *  moving photo stays digital even where the override isn't applied. */
export const STILL_SOFTWARE = 'Colour Archive moving photo';

/**
 * What the clip knows, as sharp's withExif fields. A clip with only a UTC
 * time (creation_time) is written as that time at +00:00, which is true.
 */
export function exifFor(p: Pick<Probe, 'make' | 'model' | 'capturedAt' | 'offset' | 'location'>): Exif {
  const exif: Exif = {};
  const ifd0: Record<string, string> = { Software: STILL_SOFTWARE };
  if (p.make) ifd0.Make = p.make;
  if (p.model) ifd0.Model = p.model;
  exif.IFD0 = ifd0;
  if (p.capturedAt) {
    const offset = p.offset ?? '+00:00';
    exif.IFD2 = { DateTimeOriginal: exifDate(p.capturedAt, offset), OffsetTimeOriginal: offset };
  }
  if (p.location) {
    exif.IFD3 = {
      GPSLatitudeRef: p.location.lat < 0 ? 'S' : 'N',
      GPSLatitude: dms(p.location.lat),
      GPSLongitudeRef: p.location.lon < 0 ? 'W' : 'E',
      GPSLongitude: dms(p.location.lon),
    };
  }
  return exif;
}

/** The still's PNG as a JPEG, quality 95 with full-resolution colour, EXIF written in. */
export async function stillJpeg(png: Buffer, p: Parameters<typeof exifFor>[0]): Promise<Buffer> {
  return sharp(png, { failOn: 'none' }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).withExif(exifFor(p)).toBuffer();
}
