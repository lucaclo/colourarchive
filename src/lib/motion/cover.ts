// A moving photo's cover video (`<id>-cover.mp4`): its widest loop at 60 fps, the
// frames in between made by macOS (VideoToolbox frame rate conversion, the last
// frame joined to the first so it still loops seamlessly). With a subject, the
// subject's mask for every frame is stacked underneath (twice the height), and
// the cover draws the top half behind its title and the subject, through the
// bottom half, in front of it, so the title shows wherever the subject moves
// off it (lib/ui/cover-motion.ts).
//
// The mask comes from Apple Vision's subject lifting
// (VNGenerateForegroundInstanceMaskRequest, macOS 14+). Both run in a small
// Swift helper compiled once from the source below with the Command Line Tools'
// swiftc and kept in ~/Library/Caches. No Swift: the cover plays the plain loop,
// title in front. A Mac older than 15.4: the loop's own rate.

import { spawn, execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { accessSync, constants } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { IMG_DIR, imgUrl } from '../paths';
import { readStore, setCover } from '../manifest';
import type { Motion } from '../types';
import { ffmpeg, ffprobe, locate } from './ffmpeg';
import { measureCover, solidName } from './measure-cover';
import { BT709_TAGS, NO_EXTRAS } from './render';
import { oneAtATime, renderQueue } from './store';

const run = promisify(execFile);

export const coverName = (id: string): string => `${id}-cover.mp4`;
/** The cover's rate. A loop already this smooth (50 fps and up) is left as it is. */
export const COVER_FPS = 60;
export const needsFrames = (fps: number): boolean => fps < 49.5;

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

/** `30000/1001` or `60` as a number. */
export function rateOf(raw: string): number {
  const [n, d] = raw.split('/').map(Number);
  return d ? n / d : n;
}

const TAGGED = 'setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709';
const X264 = ['-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p'];
const OUT = (out: string) => [...BT709_TAGS, ...NO_EXTRAS, '-movflags', '+faststart', '-f', 'mp4', out];

/** A cover that plays as you scroll seeks all the time: a keyframe every this many frames. */
export const SEEK_GOP = 4;
/** x264 with a keyframe every `gop` frames exactly (none extra at scene cuts); nothing for its own choice. */
export const gopArgs = (gop?: number): string[] => (gop ? ['-g', String(gop), '-keyint_min', String(gop), '-sc_threshold', '0'] : []);

/** The ffmpeg that stacks the picture over its masks, read raw from stdin. */
export function stackArgs(src: string, size: { width: number; height: number }, fps: string, out: string, gop?: number): string[] {
  return [
    '-hide_banner', '-nostdin', '-v', 'error', '-y',
    '-i', src,
    '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${size.width}x${size.height}`, '-framerate', fps, '-i', 'pipe:0',
    '-filter_complex',
    // A median over five frames takes out a frame Vision missed, so the subject
    // doesn't blink in front of the title and back. tmedian gives back 2 frames
    // fewer at each end, so each end is held for 2 first: every frame, in line
    // with the picture. gray is full range; the
    // stack is tv range like the loop, so the mask's black and white come back
    // as 0 and 255 when the browser decodes it.
    `[1:v]tpad=start=2:stop=2:start_mode=clone:stop_mode=clone,tmedian=radius=2,scale=out_range=tv,format=yuv420p,${TAGGED}[m];` +
      `[0:v]format=yuv420p,${TAGGED}[c];` +
      `[c][m]vstack=inputs=2,${TAGGED}[v]`,
    '-map', '[v]', ...X264, ...gopArgs(gop), ...OUT(out),
  ];
}

/**
 * The picture alone, re-encoded (the helper's own file is a large intermediate).
 * Also a cover already made, stacked or not, re-encoded with a keyframe every `gop`.
 */
export const plainArgs = (src: string, out: string, gop?: number): string[] => [
  '-i', src, '-map', '0:v:0', '-vf', `format=yuv420p,${TAGGED}`, ...X264, ...gopArgs(gop), ...OUT(out),
];

// --- The Swift helper -------------------------------------------------------------

/**
 * `frames <in> <out> <fps>`: the video at <fps>, made by VideoToolbox, the last
 * frame joined to the first (exit 5 where macOS can't). `mask <in> <w> <h>`: one
 * gray8 mask per frame (w × h) to stdout, and the counts on stderr.
 */
export const SWIFT_SOURCE = String.raw`
import AVFoundation
import CoreImage
import Foundation
import Vision
import VideoToolbox

func fail(_ s: String, _ code: Int32) -> Never {
  FileHandle.standardError.write((s + "\n").data(using: .utf8)!)
  exit(code)
}
func say(_ s: String) { FileHandle.standardError.write((s + "\n").data(using: .utf8)!) }

let args = CommandLine.arguments
guard args.count == 5 else { fail("usage: cover frames <in> <out> <fps> | cover mask <in> <width> <height>", 2) }
let asset = AVURLAsset(url: URL(fileURLWithPath: args[2]))
let sem = DispatchSemaphore(value: 0)
nonisolated(unsafe) var found: AVAssetTrack?
nonisolated(unsafe) var sourceRate: Float = 0
Task {
  found = try? await asset.loadTracks(withMediaType: .video).first
  sourceRate = (try? await found?.load(.nominalFrameRate)) ?? 0
  sem.signal()
}
sem.wait()
guard let track = found else { fail("no video track", 3) }
guard let reader = try? AVAssetReader(asset: asset) else { fail("unreadable", 3) }

func mask() -> Never {
  guard let W = Int(args[3]), let H = Int(args[4]), W > 0, H > 0 else { fail("bad size", 2) }
  let output = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
  reader.add(output)
  reader.startReading()
  let context = CIContext(options: [.workingColorSpace: NSNull(), .outputColorSpace: NSNull()])
  var buf = [UInt8](repeating: 0, count: W * H)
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
        context.render(scaled, toBitmap: &buf, rowBytes: W, bounds: CGRect(x: 0, y: 0, width: W, height: H), format: .L8, colorSpace: nil)
        var sum = 0
        for v in buf { sum += Int(v) }
        subject += 1
        covered += Double(sum) / Double(255 * W * H)
      } else {
        for i in 0..<buf.count { buf[i] = 0 }
      }
      FileHandle.standardOutput.write(Data(buf))
      frames += 1
    }
  }
  if reader.status != .completed { fail("read stopped: \(reader.error?.localizedDescription ?? "?")", 4) }
  say("{\"frames\":\(frames),\"subject\":\(subject),\"coverage\":\(frames > 0 ? covered / Double(frames) : 0)}")
  exit(0)
}

func frames() -> Never {
  guard let target = Double(args[4]), target > 0, sourceRate > 0 else { fail("bad rate", 2) }
  guard #available(macOS 15.4, *), VTFrameRateConversionConfiguration.isSupported else { fail("no frame rate conversion here", 5) }
  let W = Int(track.naturalSize.width), H = Int(track.naturalSize.height)
  guard let config = VTFrameRateConversionConfiguration(frameWidth: W, frameHeight: H, usePrecomputedFlow: false,
    qualityPrioritization: .quality, revision: VTFrameRateConversionConfiguration.defaultRevision) else { fail("no configuration for \(W)×\(H)", 5) }
  let output = AVAssetReaderTrackOutput(track: track, outputSettings: config.sourcePixelBufferAttributes)
  reader.add(output)
  reader.startReading()
  let processor = VTFrameProcessor()
  do { try processor.startSession(configuration: config) } catch { fail("session: \(error)", 5) }
  var pool: CVPixelBufferPool?
  CVPixelBufferPoolCreate(nil, nil, config.destinationPixelBufferAttributes as CFDictionary, &pool)
  guard let pool else { fail("no buffers", 6) }
  let url = URL(fileURLWithPath: args[3])
  try? FileManager.default.removeItem(at: url)
  guard let writer = try? AVAssetWriter(outputURL: url, fileType: .mp4) else { fail("can't write", 6) }
  let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H,
    AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 60_000_000, AVVideoExpectedSourceFrameRateKey: target],
    AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
      AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2]])
  input.expectsMediaDataInRealTime = false
  let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: nil)
  writer.add(input)
  writer.startWriting()
  writer.startSession(atSourceTime: .zero)
  var written = 0
  func put(_ pb: CVPixelBuffer) {
    while !input.isReadyForMoreMediaData { usleep(1000) }
    if !adaptor.append(pb, withPresentationTime: CMTime(value: CMTimeValue(written), timescale: CMTimeScale(target))) {
      fail("write: \(writer.error?.localizedDescription ?? "?")", 6)
    }
    written += 1
  }
  let srcScale = CMTimeScale(max(1, Int32(sourceRate.rounded())))
  func at(_ pb: CVPixelBuffer, _ i: Int) -> VTFrameProcessorFrame {
    VTFrameProcessorFrame(buffer: pb, presentationTimeStamp: CMTime(value: CMTimeValue(i), timescale: srcScale))!
  }
  // Output frame k sits at k × rate/target in source frames: between frames i and
  // i+1 at a phase. The last pair is the last frame and the first: a loop.
  let ratio = Double(sourceRate) / target
  var k = 0
  func between(_ a: CVPixelBuffer, _ b: CVPixelBuffer, _ i: Int) {
    var phases: [Float] = []
    var onA = false
    while Double(k) * ratio < Double(i + 1) - 1e-6 {
      let phase = Float(Double(k) * ratio - Double(i))
      if phase < 1e-3 { onA = true } else { phases.append(phase) }
      k += 1
    }
    if onA { put(a) }
    if phases.isEmpty { return }
    var outs: [CVPixelBuffer] = []
    var dests: [VTFrameProcessorFrame] = []
    for j in 0..<phases.count {
      var dst: CVPixelBuffer?
      CVPixelBufferPoolCreatePixelBuffer(nil, pool, &dst)
      guard let dst else { fail("no buffer", 6) }
      outs.append(dst)
      dests.append(VTFrameProcessorFrame(buffer: dst, presentationTimeStamp: CMTime(value: CMTimeValue(k - phases.count + j), timescale: CMTimeScale(target)))!)
    }
    guard let p = VTFrameRateConversionParameters(sourceFrame: at(a, i), nextFrame: at(b, i + 1), opticalFlow: nil,
      interpolationPhase: phases, submissionMode: .sequential, destinationFrames: dests) else { fail("no parameters", 6) }
    let done = DispatchSemaphore(value: 0)
    nonisolated(unsafe) var failure: Error?
    processor.process(parameters: p) { _, err in failure = err; done.signal() }
    done.wait()
    if let failure { fail("frames: \(failure)", 6) }
    for o in outs { put(o) }
  }
  var first: CVPixelBuffer?
  var prev: CVPixelBuffer?
  var i = 0
  while let sample = output.copyNextSampleBuffer() {
    guard let pb = CMSampleBufferGetImageBuffer(sample) else { continue }
    if first == nil { first = pb }
    if let prev { between(prev, pb, i - 1) }
    prev = pb
    i += 1
  }
  if reader.status != .completed { fail("read stopped: \(reader.error?.localizedDescription ?? "?")", 4) }
  if let prev, let first { between(prev, first, i - 1) }
  processor.endSession()
  input.markAsFinished()
  let finished = DispatchSemaphore(value: 0)
  writer.finishWriting { finished.signal() }
  finished.wait()
  if writer.status != .completed { fail("write: \(writer.error?.localizedDescription ?? "?")", 6) }
  say("{\"from\":\(i),\"frames\":\(written)}")
  exit(0)
}

switch args[1] {
case "mask": mask()
case "frames": frames()
default: fail("unknown mode \(args[1])", 2)
}
`;

const helperDir = () => path.join(os.homedir(), 'Library', 'Caches', 'Colour Archive');
let helper: Promise<string | null> | null = null;

/** The compiled helper, or null where it can't be: not a Mac, no Command Line Tools. */
export function coverHelper(): Promise<string | null> {
  if (process.env.COVER_HELPER) return Promise.resolve(process.env.COVER_HELPER);
  helper ??= (async () => {
    if (process.platform !== 'darwin') return null;
    const hash = createHash('sha256').update(SWIFT_SOURCE).digest('hex').slice(0, 12);
    const bin = path.join(helperDir(), `cover-${hash}`);
    try {
      accessSync(bin, constants.X_OK);
      return bin;
    } catch {}
    try {
      // /usr/bin/swiftc without the tools asks to install them; ask first instead.
      await run('/usr/bin/xcode-select', ['-p'], { timeout: 10_000 });
      await fs.mkdir(helperDir(), { recursive: true });
      const src = path.join(helperDir(), `cover-${hash}.swift`);
      const part = `${bin}.${randomUUID().slice(0, 8)}`;
      await fs.writeFile(src, SWIFT_SOURCE);
      await run('/usr/bin/xcrun', ['swiftc', '-O', '-o', part, src], { timeout: 5 * 60_000 });
      await fs.rename(part, bin);
      return bin;
    } catch (err) {
      console.warn('[cover] no Swift helper:', err instanceof Error ? err.message.split('\n')[0] : err);
      return null;
    }
  })();
  const made = helper;
  // Only a yes is remembered: installing the tools works without a restart.
  void made.then((bin) => { if (!bin && helper === made) helper = null; });
  return made;
}

/** The loop at COVER_FPS, or null where macOS can't make the frames. */
export async function smoother(bin: string, loop: string, out: string): Promise<boolean> {
  try {
    await run(bin, ['frames', loop, out, String(COVER_FPS)], { timeout: 10 * 60_000 });
    return true;
  } catch (err) {
    const code = (err as { code?: number }).code;
    if (code !== 5) console.warn('[cover] frames failed, keeping the loop’s rate:', (err as Error).message.split('\n')[0]);
    return false;
  }
}

/** Masks from the helper, piped straight into ffmpeg; the helper's counts. */
function stack(bin: string, src: string, size: { width: number; height: number }, fps: string, out: string, gop?: number): Promise<MaskStats> {
  return new Promise((resolve, reject) => {
    const masks = spawn(bin, ['mask', src, String(size.width), String(size.height)], { stdio: ['ignore', 'pipe', 'pipe'] });
    const enc = spawn(locate('ffmpeg'), stackArgs(src, size, fps, out, gop), { stdio: ['pipe', 'ignore', 'pipe'] });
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
      if (maskCode !== 0 || !stats) return reject(new Error(`cover helper: ${maskErr.trim() || maskCode}`));
      if (encCode !== 0) return reject(new Error(`ffmpeg: ${encErr.trim() || encCode}`));
      resolve(stats);
    };
    masks.on('error', reject);
    enc.on('error', reject);
    masks.on('close', (code) => { maskCode = code; done(); });
    enc.on('close', (code) => { encCode = code; done(); });
  });
}

async function probe(file: string): Promise<{ width: number; height: number; rate: string } | null> {
  const [w, h, rate] = (await ffprobe(['-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'csv=p=0', file]))
    .trim().split(',');
  const width = Number(w);
  const height = Number(h);
  return width && height && rate ? { width, height, rate } : null;
}

export type CoverOutcome =
  | { status: 'ok'; cover: NonNullable<Motion['cover']> }
  | { status: 'missing' }
  | { status: 'unavailable' };

/**
 * The cover video of a moving photo, made if it hasn't been (some seconds). With
 * `seek` (it plays as you scroll), one that has a keyframe every SEEK_GOP frames:
 * made that way, or the one already made re-encoded so (Vision isn't run again).
 */
export function makeCover(id: string, { seek = false } = {}): Promise<CoverOutcome> {
  return oneAtATime(`cover:${id}`, async (): Promise<CoverOutcome> => {
    const photo = (await readStore()).find((p) => p.id === id);
    const loops = photo?.motion?.loops;
    if (!photo?.motion || !loops?.length) return { status: 'missing' };
    let had = photo.motion.cover;
    // Made before its subject was measured: measured from the file it has.
    if (had?.subject && had.still === undefined) {
      const measured = await measureOld(id, loops, had);
      if (!measured) return { status: 'missing' };
      had = measured;
    }
    if (had && (!seek || had.gop === SEEK_GOP)) return { status: 'ok', cover: had };
    if (had) return reencode(id, loops, had);
    const loop = path.join(IMG_DIR, path.basename(loops[loops.length - 1].mp4));
    const bin = await coverHelper();
    if (!bin) return { status: 'unavailable' };
    const first = await probe(loop);
    if (!first) return { status: 'missing' };

    const name = coverName(id);
    // Ending in .mp4: AVFoundation goes by the extension.
    const tmp = (what: string) => path.join(IMG_DIR, `.${name}.${what}.${randomUUID().slice(0, 8)}.part.mp4`);
    const smooth = tmp('frames');
    const stacked = tmp('stack');
    const plain = tmp('plain');
    try {
      const made = await renderQueue(async () => {
        const src = needsFrames(rateOf(first.rate)) && (await smoother(bin, loop, smooth)) ? smooth : loop;
        const info = src === loop ? first : await probe(src);
        if (!info) throw new Error(`unreadable: ${src}`);
        const gop = seek ? SEEK_GOP : undefined;
        const stats = await stack(bin, src, info, info.rate, stacked, gop);
        const subject = worthCutting(stats);
        if (!subject) await ffmpeg(plainArgs(src, plain, gop));
        console.log(`[cover] ${id}: ${Math.round(rateOf(info.rate))} fps, ${subject ? 'subject' : 'no subject'} (${stats.subject}/${stats.frames} frames, ${(stats.coverage * 100).toFixed(1)}% covered)`);
        return { file: subject ? stacked : plain, subject, width: info.width, height: info.height, fps: Math.round(rateOf(info.rate) * 1000) / 1000 };
      });
      await fs.rename(made.file, path.join(IMG_DIR, name));
      const cover: NonNullable<Motion['cover']> = { width: made.width, height: made.height, mp4: imgUrl(name), fps: made.fps, subject: made.subject };
      if (seek) cover.gop = SEEK_GOP;
      if (made.subject) Object.assign(cover, await stillness(id, cover));
      else await fs.rm(path.join(IMG_DIR, solidName(id)), { force: true });
      if (!(await setCover(id, loops, cover))) {
        await fs.rm(path.join(IMG_DIR, name), { force: true });
        return { status: 'missing' };
      }
      // The first cut-out, made before covers had their own video.
      if (photo.motion.cutout) await fs.rm(path.join(IMG_DIR, path.basename(photo.motion.cutout.mp4)), { force: true });
      return { status: 'ok', cover };
    } finally {
      await Promise.all([smooth, stacked, plain].map((f) => fs.rm(f, { force: true })));
    }
  });
}

/** Whether a stacked cover's subject stands still, and its solid subject: fields for the cover. */
async function stillness(id: string, cover: NonNullable<Motion['cover']>): Promise<Pick<NonNullable<Motion['cover']>, 'still' | 'solid'>> {
  const file = path.join(IMG_DIR, path.basename(cover.mp4.split('?')[0]));
  const m = await renderQueue(() => measureCover(id, file, cover.width, cover.height, cover.fps));
  console.log(`[cover] ${id}: subject ${m.still ? 'still' : 'moves'} (motion ${m.stats.motion.toFixed(1)}, steady ${(m.stats.steady * 100).toFixed(0)}%, ${m.solid ? 'solid' : 'no solid'})`);
  return m.solid ? { still: m.still, solid: m.solid } : { still: m.still };
}

/** A cover made before , measured and kept; null when its loops have changed since. */
async function measureOld(id: string, loops: Motion['loops'], had: NonNullable<Motion['cover']>): Promise<NonNullable<Motion['cover']> | null> {
  const cover = { ...had, ...(await stillness(id, had)) };
  return (await setCover(id, loops, cover)) ? cover : null;
}

/** The cover already made, re-encoded with a keyframe every SEEK_GOP frames, kept in its place. */
async function reencode(id: string, loops: Motion['loops'], had: NonNullable<Motion['cover']>): Promise<CoverOutcome> {
  const name = coverName(id);
  const file = path.join(IMG_DIR, name);
  const part = path.join(IMG_DIR, `.${name}.seek.${randomUUID().slice(0, 8)}.part.mp4`);
  try {
    await renderQueue(() => ffmpeg(plainArgs(file, part, SEEK_GOP)));
    await fs.rename(part, file);
    const cover = { ...had, gop: SEEK_GOP };
    if (!(await setCover(id, loops, cover))) return { status: 'missing' };
    console.log(`[cover] ${id}: a keyframe every ${SEEK_GOP} frames`);
    return { status: 'ok', cover };
  } finally {
    await fs.rm(part, { force: true });
  }
}
