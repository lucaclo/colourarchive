// A moving photo's cover cut-out: its widest loop, with the subject's mask for
// every frame stacked underneath (`<id>-cutout.mp4`, twice the loop's height).
// The cover draws the top half behind its title and the subject, through the
// bottom half, in front of it, so the title shows wherever the subject moves
// off it (lib/ui/cover-depth.ts).
//
// The mask comes from Apple Vision's subject lifting
// (VNGenerateForegroundInstanceMaskRequest, macOS 14+), run by a small Swift
// helper compiled once from the source below with the Command Line Tools'
// swiftc and kept in ~/Library/Caches. No Swift, no cut-out: the cover plays
// the plain loop, with its title in front.

import { spawn, execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { accessSync, constants } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { IMG_DIR, imgUrl } from '../paths';
import { readStore, setCutout } from '../manifest';
import type { Motion } from '../types';
import { ffprobe, locate } from './ffmpeg';
import { BT709_TAGS, NO_EXTRAS } from './render';
import { oneAtATime, renderQueue } from './store';

const run = promisify(execFile);

export const cutoutName = (id: string): string => `${id}-cutout.mp4`;

export interface MaskStats {
  frames: number;
  /** Frames where Vision found a subject. */
  subject: number;
  /** Mean share of the frame the subject covers, 0–1. */
  coverage: number;
}

/**
 * Worth a cut-out only when there's a subject most of the time, and it isn't
 * the whole picture: a facade that fills the frame would hide the title for
 * good, and that's no cover.
 */
export const worthCutting = (s: MaskStats): boolean =>
  s.frames > 0 && s.subject / s.frames >= 0.5 && s.coverage >= 0.01 && s.coverage <= 0.5;

/** The helper's last stderr line: `{"frames":…,"subject":…,"coverage":…}`. */
export function parseStats(stderr: string): MaskStats | null {
  const line = stderr.trim().split('\n').pop() ?? '';
  try {
    const s = JSON.parse(line) as Partial<MaskStats>;
    if ([s.frames, s.subject, s.coverage].every((v) => typeof v === 'number' && Number.isFinite(v))) return s as MaskStats;
  } catch {}
  return null;
}

/** The ffmpeg that stacks the loop over its mask, read raw from stdin. */
export function stackArgs(loop: string, size: { width: number; height: number }, fps: string, out: string): string[] {
  return [
    '-hide_banner', '-nostdin', '-v', 'error', '-y',
    '-i', loop,
    '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${size.width}x${size.height}`, '-framerate', fps, '-i', 'pipe:0',
    '-filter_complex',
    // A median over five frames takes out a frame Vision missed, so the subject
    // doesn't blink in front of the title and back. gray is full range; the
    // stack is tv range like the loop, so the mask's black and white come back
    // as 0 and 255 when the browser decodes it.
    `[1:v]tmedian=radius=2,scale=out_range=tv,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709[m];` +
      `[0:v]format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709[c];` +
      `[c][m]vstack=inputs=2:shortest=1[v]`,
    '-map', '[v]',
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p',
    ...BT709_TAGS, ...NO_EXTRAS, '-movflags', '+faststart', '-f', 'mp4', out,
  ];
}

// --- The Swift helper -------------------------------------------------------------

/** Reads a video, writes one gray8 mask per frame (width × height) to stdout. */
export const SWIFT_SOURCE = String.raw`
import AVFoundation
import CoreImage
import Foundation
import Vision

func fail(_ s: String, _ code: Int32) -> Never {
  FileHandle.standardError.write((s + "\n").data(using: .utf8)!)
  exit(code)
}
let args = CommandLine.arguments
guard args.count == 4, let W = Int(args[2]), let H = Int(args[3]), W > 0, H > 0 else { fail("usage: cutout <video> <width> <height>", 2) }
let asset = AVURLAsset(url: URL(fileURLWithPath: args[1]))
let sem = DispatchSemaphore(value: 0)
nonisolated(unsafe) var found: AVAssetTrack?
Task { found = try? await asset.loadTracks(withMediaType: .video).first; sem.signal() }
sem.wait()
guard let track = found else { fail("no video track", 3) }
guard let reader = try? AVAssetReader(asset: asset) else { fail("unreadable", 3) }
let output = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
reader.add(output)
reader.startReading()
let context = CIContext(options: [.workingColorSpace: NSNull(), .outputColorSpace: NSNull()])
var mask = [UInt8](repeating: 0, count: W * H)
var frames = 0, subject = 0
var covered = 0.0
while let sample = output.copyNextSampleBuffer() {
  autoreleasepool {
    guard let pixels = CMSampleBufferGetImageBuffer(sample) else { return }
    let request = VNGenerateForegroundInstanceMaskRequest()
    let handler = VNImageRequestHandler(cvPixelBuffer: pixels, options: [:])
    var lifted: CIImage? = nil
    if (try? handler.perform([request])) != nil, let o = request.results?.first, !o.allInstances.isEmpty,
       let m = try? o.generateScaledMaskForImage(forInstances: o.allInstances, from: handler) {
      lifted = CIImage(cvPixelBuffer: m)
    }
    if let lifted {
      let scaled = lifted.transformed(by: CGAffineTransform(scaleX: CGFloat(W) / lifted.extent.width, y: CGFloat(H) / lifted.extent.height))
      context.render(scaled, toBitmap: &mask, rowBytes: W, bounds: CGRect(x: 0, y: 0, width: W, height: H), format: .L8, colorSpace: nil)
      var sum = 0
      for v in mask { sum += Int(v) }
      subject += 1
      covered += Double(sum) / Double(255 * W * H)
    } else {
      for i in 0..<mask.count { mask[i] = 0 }
    }
    FileHandle.standardOutput.write(Data(mask))
    frames += 1
  }
}
if reader.status != .completed { fail("read stopped: \(reader.error?.localizedDescription ?? "?")", 4) }
FileHandle.standardError.write("{\"frames\":\(frames),\"subject\":\(subject),\"coverage\":\(frames > 0 ? covered / Double(frames) : 0)}\n".data(using: .utf8)!)
`;

const helperDir = () => path.join(os.homedir(), 'Library', 'Caches', 'Colour Archive');
let helper: Promise<string | null> | null = null;

/** The compiled helper, or null where it can't be: not a Mac, no Command Line Tools. */
export function cutoutHelper(): Promise<string | null> {
  if (process.env.CUTOUT_HELPER) return Promise.resolve(process.env.CUTOUT_HELPER);
  helper ??= (async () => {
    if (process.platform !== 'darwin') return null;
    const hash = createHash('sha256').update(SWIFT_SOURCE).digest('hex').slice(0, 12);
    const bin = path.join(helperDir(), `cutout-${hash}`);
    try {
      accessSync(bin, constants.X_OK);
      return bin;
    } catch {}
    try {
      // /usr/bin/swiftc without the tools asks to install them; ask first instead.
      await run('/usr/bin/xcode-select', ['-p'], { timeout: 10_000 });
      await fs.mkdir(helperDir(), { recursive: true });
      const src = path.join(helperDir(), `cutout-${hash}.swift`);
      const part = `${bin}.${randomUUID().slice(0, 8)}`;
      await fs.writeFile(src, SWIFT_SOURCE);
      await run('/usr/bin/xcrun', ['swiftc', '-O', '-o', part, src], { timeout: 5 * 60_000 });
      await fs.rename(part, bin);
      return bin;
    } catch (err) {
      console.warn('[cutout] no Swift helper:', err instanceof Error ? err.message.split('\n')[0] : err);
      return null;
    }
  })();
  const made = helper;
  // Only a yes is remembered: installing the tools works without a restart.
  void made.then((bin) => { if (!bin && helper === made) helper = null; });
  return made;
}

/** Masks from the helper, piped straight into ffmpeg; the helper's counts. */
function stack(bin: string, loop: string, size: { width: number; height: number }, fps: string, out: string): Promise<MaskStats> {
  return new Promise((resolve, reject) => {
    const masks = spawn(bin, [loop, String(size.width), String(size.height)], { stdio: ['ignore', 'pipe', 'pipe'] });
    const enc = spawn(locate('ffmpeg'), stackArgs(loop, size, fps, out), { stdio: ['pipe', 'ignore', 'pipe'] });
    let maskErr = '';
    let encErr = '';
    masks.stderr.on('data', (d) => { maskErr += d; });
    enc.stderr.on('data', (d) => { encErr += d; });
    masks.stdout.pipe(enc.stdin);
    enc.stdin.on('error', () => {}); // ffmpeg gone first: its own exit says why
    const timer = setTimeout(() => { masks.kill(); enc.kill(); }, 15 * 60_000);
    let left = 2;
    let maskCode: number | null = null;
    let encCode: number | null = null;
    const done = () => {
      if (--left) return;
      clearTimeout(timer);
      const stats = parseStats(maskErr);
      if (maskCode !== 0 || !stats) return reject(new Error(`cutout helper: ${maskErr.trim() || maskCode}`));
      if (encCode !== 0) return reject(new Error(`ffmpeg: ${encErr.trim() || encCode}`));
      resolve(stats);
    };
    masks.on('error', reject);
    enc.on('error', reject);
    masks.on('close', (code) => { maskCode = code; done(); });
    enc.on('close', (code) => { encCode = code; done(); });
  });
}

export type CutoutOutcome =
  | { status: 'ok'; cutout: Motion['cutout'] }
  | { status: 'missing' }
  | { status: 'unavailable' };

/**
 * The cover cut-out of a moving photo, made if it hasn't been. `cutout` is
 * null when there's no subject worth lifting (remembered, so it isn't tried
 * again until the loops change).
 */
export function makeCutout(id: string): Promise<CutoutOutcome> {
  return oneAtATime(`cutout:${id}`, async (): Promise<CutoutOutcome> => {
    const photo = (await readStore()).find((p) => p.id === id);
    const loops = photo?.motion?.loops;
    if (!photo?.motion || !loops?.length) return { status: 'missing' };
    if (photo.motion.cutout !== undefined) return { status: 'ok', cutout: photo.motion.cutout };
    const widest = loops[loops.length - 1];
    const loop = path.join(IMG_DIR, path.basename(widest.mp4));
    const bin = await cutoutHelper();
    if (!bin) return { status: 'unavailable' };

    const [w, h, rate] = (await ffprobe(['-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'csv=p=0', loop]))
      .trim().split(',');
    const size = { width: Number(w), height: Number(h) };
    if (!size.width || !size.height || !rate) return { status: 'missing' };

    const name = cutoutName(id);
    const part = path.join(IMG_DIR, `.${name}.${randomUUID().slice(0, 8)}.part`);
    try {
      const stats = await renderQueue(() => stack(bin, loop, size, rate, part));
      const keep = worthCutting(stats);
      const cutout: Motion['cutout'] = keep ? { ...size, mp4: imgUrl(name) } : null;
      if (keep) await fs.rename(part, path.join(IMG_DIR, name));
      if (!(await setCutout(id, loops, cutout))) {
        if (keep) await fs.rm(path.join(IMG_DIR, name), { force: true });
        return { status: 'missing' };
      }
      console.log(`[cutout] ${id}: ${keep ? 'made' : 'no subject'} (${stats.subject}/${stats.frames} frames, ${(stats.coverage * 100).toFixed(1)}% covered)`);
      return { status: 'ok', cutout };
    } finally {
      await fs.rm(part, { force: true });
    }
  });
}
