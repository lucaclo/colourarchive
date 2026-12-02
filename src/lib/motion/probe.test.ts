import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseProbe, parseClipDate, parseIso6709, rate } from './probe.ts';

// Trimmed ffprobe output (-show_format -show_streams), shaped like the real thing.

const SONY_MP4 = {
  streams: [
    {
      codec_name: 'h264', codec_type: 'video', width: 3840, height: 2160, pix_fmt: 'yuv422p10le',
      color_range: 'tv', color_space: 'bt709', color_transfer: 'bt709', color_primaries: 'bt709',
      r_frame_rate: '24000/1001', avg_frame_rate: '24000/1001', duration: '12.345333',
      disposition: { default: 1, attached_pic: 0 },
      tags: { creation_time: '2026-10-03T08:15:42.000000Z', language: 'und', handler_name: 'Video Media Handler' },
    },
    { codec_name: 'pcm_s16be', codec_type: 'audio', duration: '12.345333', disposition: { default: 1, attached_pic: 0 } },
    { codec_type: 'data', codec_tag_string: 'rtmd', disposition: { default: 0, attached_pic: 0 } },
  ],
  format: {
    format_name: 'mov,mp4,m4a,3gp,3g2,mj2', duration: '12.345333',
    tags: { major_brand: 'XAVC', creation_time: '2026-10-03T08:15:42.000000Z' },
  },
};

const IPHONE_MOV = {
  streams: [
    {
      codec_name: 'hevc', codec_type: 'video', width: 1920, height: 1080, pix_fmt: 'yuv420p10le',
      color_transfer: 'arib-std-b67', color_primaries: 'bt2020', color_space: 'bt2020nc',
      r_frame_rate: '30/1', avg_frame_rate: '1800/61', duration: '2.966667',
      disposition: { default: 1, attached_pic: 0 },
      tags: { creation_time: '2026-11-29T01:30:01.000000Z', handler_name: 'Core Media Video' },
      side_data_list: [{ side_data_type: 'Display Matrix', rotation: -90 }],
    },
    { codec_name: 'aac', codec_type: 'audio', duration: '2.966667', disposition: { default: 1, attached_pic: 0 } },
    { codec_type: 'data', codec_tag_string: 'mebx', disposition: { default: 0, attached_pic: 0 } },
  ],
  format: {
    format_name: 'mov,mp4,m4a,3gp,3g2,mj2', duration: '2.966667',
    tags: {
      major_brand: 'qt  ',
      creation_time: '2026-11-29T01:30:01.000000Z',
      'com.apple.quicktime.location.ISO6709': '+22.2786+114.1600+010.000/',
      'com.apple.quicktime.make': 'Apple',
      'com.apple.quicktime.model': 'iPhone 15 Pro',
      'com.apple.quicktime.software': '18.1',
      'com.apple.quicktime.creationdate': '2026-11-29T09:30:00+0800',
    },
  },
};

const GIF = {
  streams: [{
    codec_name: 'gif', codec_type: 'video', width: 320, height: 240, pix_fmt: 'bgra',
    r_frame_rate: '10/1', avg_frame_rate: '10/1', duration: '2.000000', disposition: { default: 0, attached_pic: 0 },
  }],
  format: { format_name: 'gif', duration: '2.000000' },
};

test('a Sony MP4: 4K landscape, its UTC time, no camera tags', () => {
  assert.deepEqual(parseProbe(SONY_MP4), {
    duration: 12.345333, width: 3840, height: 2160, fps: 24000 / 1001, hdr: null,
    capturedAt: '2026-10-03T08:15:42.000Z', offset: null, make: null, model: null, location: null,
  });
});

test('an iPhone Live Photo MOV: turned to portrait, HLG, Apple’s own date, place and camera', () => {
  assert.deepEqual(parseProbe(IPHONE_MOV), {
    duration: 2.966667, width: 1080, height: 1920, fps: 1800 / 61, hdr: 'hlg',
    capturedAt: '2026-11-29T01:30:00.000Z', offset: '+08:00', make: 'Apple', model: 'iPhone 15 Pro',
    location: { lat: 22.2786, lon: 114.16 },
  });
});

test('an older rotate tag turns it the same way', () => {
  const tagged = structuredClone(IPHONE_MOV);
  delete (tagged.streams[0] as Record<string, unknown>).side_data_list;
  (tagged.streams[0].tags as Record<string, string>).rotate = '90';
  assert.deepEqual([parseProbe(tagged)!.width, parseProbe(tagged)!.height], [1080, 1920]);
  const upside = structuredClone(IPHONE_MOV);
  upside.streams[0].side_data_list = [{ side_data_type: 'Display Matrix', rotation: 180 }];
  assert.deepEqual([parseProbe(upside)!.width, parseProbe(upside)!.height], [1920, 1080]);
});

test('an animated GIF: its size and rate, nothing else', () => {
  assert.deepEqual(parseProbe(GIF), {
    duration: 2, width: 320, height: 240, fps: 10, hdr: null,
    capturedAt: null, offset: null, make: null, model: null, location: null,
  });
});

test('HDR10 is told apart from HLG', () => {
  const pq = structuredClone(SONY_MP4);
  pq.streams[0].color_transfer = 'smpte2084';
  assert.equal(parseProbe(pq)!.hdr, 'pq');
});

test('no video stream is not a clip: audio alone, or only a cover picture', () => {
  assert.equal(parseProbe({ streams: [SONY_MP4.streams[1]], format: SONY_MP4.format }), null);
  assert.equal(parseProbe({
    streams: [SONY_MP4.streams[1], { codec_name: 'mjpeg', codec_type: 'video', width: 600, height: 600, disposition: { attached_pic: 1 } }],
    format: {},
  }), null);
  for (const junk of [null, undefined, {}, 'x', 42, { streams: 'no' }]) assert.equal(parseProbe(junk), null);
});

test('a stream with no duration of its own takes the container’s', () => {
  const webm = { streams: [{ codec_type: 'video', width: 640, height: 360, avg_frame_rate: '0/0', r_frame_rate: '25/1' }], format: { duration: '7.5' } };
  const p = parseProbe(webm)!;
  assert.deepEqual([p.duration, p.fps], [7.5, 25]);
});

test('dates: Apple’s offset kept, creation_time read as UTC, zero dates dropped', () => {
  assert.deepEqual(parseClipDate('2024-05-12T14:23:11+0800'), { at: '2024-05-12T06:23:11.000Z', offset: '+08:00' });
  assert.deepEqual(parseClipDate('2024-05-12T14:23:11-05:00'), { at: '2024-05-12T19:23:11.000Z', offset: '-05:00' });
  assert.deepEqual(parseClipDate('2026-11-30T15:00:00.000000Z'), { at: '2026-11-30T15:00:00.000Z', offset: null });
  assert.deepEqual(parseClipDate('2026-11-30 15:00:00'), { at: '2026-11-30T15:00:00.000Z', offset: null });
  for (const zero of ['1904-01-01T00:00:00.000000Z', '1970-01-01T00:00:00Z', 'yesterday', '', undefined]) {
    assert.equal(parseClipDate(zero), null, String(zero));
  }
});

test('ISO 6709 places, and ones that can’t be on Earth', () => {
  assert.deepEqual(parseIso6709('+22.2786+114.1600+010.000/'), { lat: 22.2786, lon: 114.16 });
  assert.deepEqual(parseIso6709('-33.8568+151.2153/'), { lat: -33.8568, lon: 151.2153 });
  assert.deepEqual(parseIso6709('+51.5079-000.0877/'), { lat: 51.5079, lon: -0.0877 });
  for (const bad of ['+91.0000+000.0000/', '+10.0000+181.0000/', 'here', '', undefined]) assert.equal(parseIso6709(bad), null, String(bad));
});

test('rates: fractions, whole numbers, and none', () => {
  assert.equal(rate('30000/1001'), 30000 / 1001);
  assert.equal(rate('25'), 25);
  for (const none of ['0/0', '', undefined, 'x/y']) assert.equal(rate(none), undefined);
});
