import { ffprobe } from './ffmpeg';

// What a clip is, read from ffprobe's JSON. parseProbe is pure, so the odd
// cases (an iPhone's rotation, a GIF with no tags) are tested from fixtures.

export type Hdr = 'hlg' | 'pq' | null;

export interface Probe {
  /** Seconds. */
  duration: number;
  /** Display size: after the rotate tag or display matrix, as a player shows it. */
  width: number;
  height: number;
  fps: number;
  hdr: Hdr;
  /** True UTC, ISO. */
  capturedAt: string | null;
  /** The camera's own offset ("+08:00") when the clip names one. */
  offset: string | null;
  make: string | null;
  model: string | null;
  location: { lat: number; lon: number } | null;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {});
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

function num(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** "30000/1001" → 29.97; "0/0" → undefined. */
export function rate(v: unknown): number | undefined {
  const s = str(v);
  if (!s) return undefined;
  const [a, b = '1'] = s.split('/');
  const n = Number(a) / Number(b);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Degrees a player turns the picture by: the rotate tag, or the display matrix. */
function rotation(stream: Json): number {
  const tagged = num(obj(stream.tags).rotate);
  const sides = Array.isArray(stream.side_data_list) ? stream.side_data_list.map(obj) : [];
  const matrix = sides.map((s) => num(s.rotation)).find((r) => r !== undefined);
  const deg = tagged ?? matrix ?? 0;
  return ((Math.round(deg) % 360) + 360) % 360;
}

/**
 * "2024-05-12T14:23:11+0800" (Apple) or "2026-11-30T15:00:00.000000Z"
 * (creation_time, always UTC). No zone is read as UTC. A zero date (1904 or
 * 1970, what some apps write when they don't know) counts as none.
 */
export function parseClipDate(raw: unknown): { at: string; offset: string | null } | null {
  const s = str(raw);
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?$/i);
  if (!m) return null;
  const [, y, mo, d, h, mi, sec, zone] = m;
  const offset = !zone || zone.toUpperCase() === 'Z' ? null : `${zone.slice(0, 3)}:${zone.slice(-2)}`;
  const ms = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${sec}${offset ?? 'Z'}`);
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return { at: new Date(ms).toISOString(), offset };
}

/** ISO 6709 in decimal degrees, as phones write it: "+22.2786+114.1600+010.000/". */
export function parseIso6709(raw: unknown): { lat: number; lon: number } | null {
  const m = str(raw)?.match(/^([+-]\d{1,2}(?:\.\d+)?)([+-]\d{1,3}(?:\.\d+)?)/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

function hdrOf(transfer: unknown): Hdr {
  if (transfer === 'arib-std-b67') return 'hlg';
  if (transfer === 'smpte2084') return 'pq';
  return null;
}

/** The clip, or null when it has no video stream (so not a clip we can read). */
export function parseProbe(json: unknown): Probe | null {
  const root = obj(json);
  const streams = Array.isArray(root.streams) ? root.streams.map(obj) : [];
  // A cover picture in an audio file is a "video" stream too.
  const video = streams.find((s) => s.codec_type === 'video' && !obj(s.disposition).attached_pic);
  if (!video) return null;
  const format = obj(root.format);
  const tags = { ...obj(format.tags), ...obj(video.tags) };
  const formatTags = obj(format.tags);

  const coded = { w: num(video.width) ?? 0, h: num(video.height) ?? 0 };
  const turned = rotation(video) % 180 === 90;
  const date = parseClipDate(formatTags['com.apple.quicktime.creationdate'])
    ?? parseClipDate(formatTags.creation_time)
    ?? parseClipDate(obj(video.tags).creation_time);

  return {
    duration: num(video.duration) ?? num(format.duration) ?? 0,
    width: turned ? coded.h : coded.w,
    height: turned ? coded.w : coded.h,
    fps: rate(video.avg_frame_rate) ?? rate(video.r_frame_rate) ?? 0,
    hdr: hdrOf(video.color_transfer),
    capturedAt: date?.at ?? null,
    offset: date?.offset ?? null,
    make: str(tags['com.apple.quicktime.make']) ?? null,
    model: str(tags['com.apple.quicktime.model']) ?? null,
    location: parseIso6709(tags['com.apple.quicktime.location.ISO6709']),
  };
}

/** Probe a file on disk; null when ffprobe can't read it or finds no video. */
export async function probeClip(file: string): Promise<Probe | null> {
  try {
    return parseProbe(JSON.parse(await ffprobe(['-print_format', 'json', '-show_format', '-show_streams', file])));
  } catch (err) {
    console.warn('[motion] probe failed', err instanceof Error ? err.message : err);
    return null;
  }
}
