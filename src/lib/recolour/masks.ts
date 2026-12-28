// Recolour's masks (#231 W8): where a picture's sky, people and plants are, as
// soft mattes the region grade blends by. Made on the Mac by Apple's models:
// DETR semantic segmentation (Core ML, Apple's own conversion, Apache-2.0,
// fetched from Hugging Face on first use) and Vision's person segmentation,
// in a Swift helper compiled once from the source below with the Command Line
// Tools' swiftc and kept in ~/Library/Caches (as motion/cover.ts builds its
// own); then fitted to the picture's edges in matte.ts. No Swift, or not a
// Mac: no masks.
//
// The helper runs on the picture the sheet sees (an archive photo's preview
// JPEG, made by previewJpeg; an import's own preview), so the matte lines up
// with it pixel for pixel.
//
//   ~/Library/Caches/Colour Archive/
//     masks-<hash>                        the helper
//     models/detr-7c771f88/
//       DETRResnet50SemanticSegmentationF16.mlpackage   as downloaded, checked
//       DETRResnet50SemanticSegmentationF16.mlmodelc    compiled by the helper, once
//     recolour-masks/<key>.png, <key>.json  each picture's masks and shares
//
// <key>: sha256 of the helper's source and the fitting's version, and the
// file's path, size and modification time.

import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { accessSync, constants, createReadStream, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { whileBusy } from '../busy';
import { MATTE, MATTE_VERSION, packMattes, refineMasks } from './matte';
import { PREVIEW_EDGE, previewJpeg } from './render';

const run = promisify(execFile);

// --- The model ----------------------------------------------------------------------

export interface ModelFile {
  /** Inside the package. */
  path: string;
  sha256: string;
}

/** Apple's DETR (ResNet-50) semantic segmentation, half precision, pinned to one revision. */
export const MODEL = {
  repo: 'apple/coreml-detr-semantic-segmentation',
  revision: '7c771f8867a479d1441ac5fb0a8de31feea76bb6',
  dir: 'detr-7c771f88',
  package: 'DETRResnet50SemanticSegmentationF16.mlpackage',
  files: [
    { path: 'Manifest.json', sha256: '0749549c6b11139e11a40aaab82add4843a9977010337e596cce3dbb35c98512' },
    { path: 'Data/com.apple.CoreML/model.mlmodel', sha256: '61e05678150bcae26deac589b998dffe13c2977a9ba6f802938a9f3a60bfdcce' },
    { path: 'Data/com.apple.CoreML/weights/weight.bin', sha256: '2f4de3dfed1aeced35ad7096d7c8721fcfb59571110a9e9138d73a7e56480408' },
  ] as ModelFile[],
};

export const modelUrl = (file: string): string =>
  `https://huggingface.co/${MODEL.repo}/resolve/${MODEL.revision}/${MODEL.package}/${file}`;

const cacheRoot = () => path.join(os.homedir(), 'Library', 'Caches', 'Colour Archive');
export const MODELS_ROOT = () => path.join(cacheRoot(), 'models');
export const MASKS_DIR = () => path.join(cacheRoot(), 'recolour-masks');

/** A file's sha256, hex. */
export async function sha256File(file: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

/** Whether `file` is there with this sha256. */
export async function checkModelFile(file: string, sha256: string): Promise<boolean> {
  try {
    return (await sha256File(file)) === sha256;
  } catch {
    return false;
  }
}

/** A download that didn't match its hash: not kept. */
export class ModelRefused extends Error {}

/** `url` into `dest` through a temp name, kept only if its sha256 is `sha256`. */
async function download(url: string, dest: string, sha256: string, fetchFn: typeof fetch): Promise<void> {
  await fs.mkdir(path.dirname(dest), { recursive: true });
  const part = `${dest}.${randomUUID().slice(0, 8)}.part`;
  try {
    const res = await fetchFn(url, { redirect: 'follow', headers: { 'user-agent': 'colour-archive' }, signal: AbortSignal.timeout(20 * 60_000) });
    if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`);
    const hash = createHash('sha256');
    const tap = new Transform({
      transform(chunk: Buffer, _enc, done) {
        hash.update(chunk);
        done(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(res.body as WebReadableStream<Uint8Array>), tap, createWriteStream(part));
    const got = hash.digest('hex');
    if (got !== sha256) throw new ModelRefused(`${path.basename(dest)}: sha256 ${got}, expected ${sha256}`);
    await fs.rename(part, dest);
  } finally {
    await fs.rm(part, { force: true });
  }
}

const ready = new Map<string, Promise<string>>();

/**
 * The model package, every file checked against its sha256; files missing or
 * wrong are downloaded (one download at a time, however many ask). Its path.
 * `root`, `files` and `fetch` stand in for the real ones in tests.
 */
export function ensureModel(opts: { root?: string; files?: ModelFile[]; fetch?: typeof fetch } = {}): Promise<string> {
  const dir = path.join(opts.root ?? MODELS_ROOT(), MODEL.dir);
  const had = ready.get(dir);
  if (had) return had;
  const made = (async () => {
    const pkg = path.join(dir, MODEL.package);
    let fetched = false;
    for (const file of opts.files ?? MODEL.files) {
      const dest = path.join(pkg, file.path);
      if (await checkModelFile(dest, file.sha256)) continue;
      console.log(`[recolour] fetching the masks model: ${file.path}`);
      await download(modelUrl(file.path), dest, file.sha256, opts.fetch ?? fetch);
      fetched = true;
    }
    // Compiled from what was there before: compiled again by the helper.
    if (fetched) await fs.rm(path.join(dir, MODEL.package.replace(/\.mlpackage$/, '.mlmodelc')), { recursive: true, force: true });
    return pkg;
  })();
  ready.set(dir, made);
  // Only a yes is remembered: a failed download is tried again next time.
  void made.catch(() => { if (ready.get(dir) === made) ready.delete(dir); });
  return made;
}

// --- The Swift helper ---------------------------------------------------------------

/**
 * `masks <model.mlpackage> <in> <out.png> <long edge>`: an RGB PNG at the
 * picture's size (long edge at most <long edge>), R sky, G people, B plants,
 * each DETR's classes scaled up smoothly, people the larger of that and
 * Vision's person matte; the shares as one JSON line on stdout. Compiles the
 * package beside itself the first time.
 */
export const MASKS_SWIFT_SOURCE = String.raw`
import CoreImage
import CoreML
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

func fail(_ s: String, _ code: Int32) -> Never {
  FileHandle.standardError.write((s + "\n").data(using: .utf8)!)
  exit(code)
}
let args = CommandLine.arguments
guard args.count == 5, let edge = Int(args[4]), edge > 0 else { fail("usage: masks <model.mlpackage> <in> <out.png> <long edge>", 2) }
let t0 = Date()
let fm = FileManager.default

// The model, compiled once and kept beside its package.
let pkg = URL(fileURLWithPath: args[1])
let compiled = pkg.deletingPathExtension().appendingPathExtension("mlmodelc")
if !fm.fileExists(atPath: compiled.path) {
  let made: URL
  do { made = try MLModel.compileModel(at: pkg) } catch { fail("compile: \(error)", 4) }
  let part = compiled.path + ".part-\(getpid())"
  try? fm.removeItem(atPath: part)
  do { try fm.moveItem(at: made, to: URL(fileURLWithPath: part)) } catch { fail("compile: \(error)", 4) }
  // Another run may have got there first: keep theirs.
  if rename(part, compiled.path) != 0 { try? fm.removeItem(atPath: part) }
}
let cfg = MLModelConfiguration()
cfg.computeUnits = .all
guard let ml = try? MLModel(contentsOf: compiled, configuration: cfg), let vm = try? VNCoreMLModel(for: ml) else {
  // Compiled badly: compiled again next time.
  try? fm.removeItem(at: compiled)
  fail("no model", 4)
}

guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: args[2]) as CFURL, nil),
      let cg = CGImageSourceCreateImageAtIndex(src, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
else { fail("unreadable", 3) }
let k = min(1, Double(edge) / Double(max(cg.width, cg.height)))
let W = max(1, Int((Double(cg.width) * k).rounded())), H = max(1, Int((Double(cg.height) * k).rounded()))

// DETR: one class per pixel, 448 × 448 over the whole picture, top row first.
let seg = VNCoreMLRequest(model: vm)
seg.imageCropAndScaleOption = .scaleFill
let handler = VNImageRequestHandler(cgImage: cg, options: [:])
do { try handler.perform([seg]) } catch { fail("vision: \(error)", 5) }
let S = 448
guard let obs = seg.results?.first as? VNCoreMLFeatureValueObservation, let arr = obs.featureValue.multiArrayValue,
      arr.dataType == .int32, arr.count == S * S
else { fail("no segmentation", 5) }
let classes = arr.dataPointer.bindMemory(to: Int32.self, capacity: S * S)

// The model's own labels, by name.
var names = [String]()
if let meta = ml.modelDescription.metadata[.creatorDefinedKey] as? [String: String],
   let params = meta["com.apple.coreml.model.preview.params"]?.data(using: .utf8),
   let obj = try? JSONSerialization.jsonObject(with: params) as? [String: Any],
   let list = obj["labels"] as? [String] { names = list }
func ids(_ want: [String]) -> Set<Int32> { Set(names.enumerated().filter { want.contains($0.element) }.map { Int32($0.offset) }) }
let SKY = ids(["sky (other)"])
let PEOPLE = ids(["person"])
let PLANTS = ids(["tree", "grass", "flower", "potted plant"])
if SKY.isEmpty || PEOPLE.isEmpty || PLANTS.isEmpty { fail("labels", 4) }

let ctx = CIContext(options: [.workingColorSpace: NSNull(), .outputColorSpace: NSNull()])
let frame = CGRect(x: 0, y: 0, width: W, height: H)
func render(_ img: CIImage) -> [UInt8] {
  var buf = [UInt8](repeating: 0, count: W * H)
  ctx.render(img, toBitmap: &buf, rowBytes: W, bounds: frame, format: .L8, colorSpace: nil)
  return buf
}
/** One set of classes at the picture's size, scaled up and blurred about one cell; its share of the 448². */
func classMask(_ set: Set<Int32>) -> ([UInt8], Double) {
  var bytes = [UInt8](repeating: 0, count: S * S)
  var n = 0
  for i in 0..<(S * S) where set.contains(classes[i]) { bytes[i] = 255; n += 1 }
  let small = CIImage(bitmapData: Data(bytes), bytesPerRow: S, size: CGSize(width: S, height: S), format: .L8, colorSpace: nil)
  let big = small.transformed(by: CGAffineTransform(scaleX: CGFloat(W) / CGFloat(S), y: CGFloat(H) / CGFloat(S)))
    .clampedToExtent().applyingGaussianBlur(sigma: Double(max(W, H)) / Double(S)).cropped(to: frame)
  return (render(big), Double(n) / Double(S * S))
}
let (sky, _) = classMask(SKY)
let (plants, _) = classMask(PLANTS)
var (people, detrPeople) = classMask(PEOPLE)

// Vision's person matte finds people too small for DETR's 448 cells, but also
// a person-shaped blob in an empty street: used only where DETR sees someone.
if detrPeople >= 0.002 {
  let person = VNGeneratePersonSegmentationRequest()
  person.qualityLevel = .accurate
  person.outputPixelFormat = kCVPixelFormatType_OneComponent8
  if (try? handler.perform([person])) != nil, let pb = person.results?.first?.pixelBuffer {
    let pm = CIImage(cvPixelBuffer: pb)
    let v = render(pm.transformed(by: CGAffineTransform(scaleX: CGFloat(W) / pm.extent.width, y: CGFloat(H) / pm.extent.height)).cropped(to: frame))
    for i in 0..<(W * H) where v[i] > people[i] { people[i] = v[i] }
  }
}

var rgb = [UInt8](repeating: 0, count: W * H * 3)
var sums = [0, 0, 0]
for i in 0..<(W * H) {
  rgb[3 * i] = sky[i]; rgb[3 * i + 1] = people[i]; rgb[3 * i + 2] = plants[i]
  sums[0] += Int(sky[i]); sums[1] += Int(people[i]); sums[2] += Int(plants[i])
}
guard let provider = CGDataProvider(data: Data(rgb) as CFData),
      let out = CGImage(width: W, height: H, bitsPerComponent: 8, bitsPerPixel: 24, bytesPerRow: W * 3,
                        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.none.rawValue),
                        provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent),
      let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: args[3]) as CFURL, UTType.png.identifier as CFString, 1, nil)
else { fail("write", 6) }
CGImageDestinationAddImage(dest, out, nil)
guard CGImageDestinationFinalize(dest) else { fail("write", 6) }
let share = { (s: Int) in Double(s) / Double(255 * W * H) }
print("{\"width\":\(W),\"height\":\(H),\"sky\":\(share(sums[0])),\"people\":\(share(sums[1])),\"plants\":\(share(sums[2])),\"ms\":\(Int(Date().timeIntervalSince(t0) * 1000))}")
`;

export const sourceHash = (source: string): string => createHash('sha256').update(source).digest('hex').slice(0, 12);

let helper: Promise<string | null> | null = null;

/** The compiled helper, or null where it can't be: not a Mac, no Command Line Tools. */
export function masksHelper(): Promise<string | null> {
  if (process.env.RECOLOUR_MASKS_HELPER) return Promise.resolve(process.env.RECOLOUR_MASKS_HELPER);
  helper ??= (async () => {
    if (process.platform !== 'darwin') return null;
    const bin = path.join(cacheRoot(), `masks-${sourceHash(MASKS_SWIFT_SOURCE)}`);
    try {
      accessSync(bin, constants.X_OK);
      return bin;
    } catch {}
    try {
      // /usr/bin/swiftc without the tools asks to install them; ask first instead.
      await run('/usr/bin/xcode-select', ['-p'], { timeout: 10_000 });
      await fs.mkdir(cacheRoot(), { recursive: true });
      const src = `${bin}.swift`;
      const part = `${bin}.${randomUUID().slice(0, 8)}`;
      await fs.writeFile(src, MASKS_SWIFT_SOURCE);
      await run('/usr/bin/xcrun', ['swiftc', '-O', '-o', part, src], { timeout: 5 * 60_000 });
      await fs.rename(part, bin);
      return bin;
    } catch (err) {
      console.warn('[recolour] no masks helper:', err instanceof Error ? err.message.split('\n')[0] : err);
      return null;
    }
  })();
  const made = helper;
  // Only a yes is remembered: installing the tools works without a restart.
  void made.then((bin) => { if (!bin && helper === made) helper = null; });
  return made;
}

// --- Masks --------------------------------------------------------------------------

export interface Masks {
  /** RGB, the picture's size: R sky, G people, B plants. */
  png: Buffer;
  width: number;
  height: number;
  /** Each matte's share of the picture, 0–1. */
  sky: number;
  people: number;
  plants: number;
}

/** No helper here (not a Mac, or no Command Line Tools). */
export class MasksUnavailable extends Error {}

/** What a picture's kept masks are filed under. */
export function masksKey(parts: { source: string; file: string; size: number; mtimeMs: number }): string {
  return createHash('sha256').update(JSON.stringify([parts.source, parts.file, parts.size, parts.mtimeMs])).digest('hex').slice(0, 32);
}

/** The helper's source and the fitting, as they stand: a change to either makes every picture's masks again. */
export const MASKS_SOURCE = `${sourceHash(MASKS_SWIFT_SOURCE)}:${MATTE_VERSION}:${sourceHash(JSON.stringify(MATTE))}`;

/** The key for a picture's masks as it is now; `preview`: the file is used as it is. */
export async function keyFor(file: string, preview: boolean): Promise<string> {
  const st = await fs.stat(file);
  return masksKey({ source: `${MASKS_SOURCE}:${preview ? 'as is' : 'preview'}`, file: path.resolve(file), size: st.size, mtimeMs: st.mtimeMs });
}

async function readKept(dir: string, key: string): Promise<Masks | null> {
  try {
    const stats = JSON.parse(await fs.readFile(path.join(dir, `${key}.json`), 'utf8')) as Omit<Masks, 'png'>;
    const png = await fs.readFile(path.join(dir, `${key}.png`));
    return { png, width: stats.width, height: stats.height, sky: stats.sky, people: stats.people, plants: stats.plants };
  } catch {
    return null;
  }
}

/** Written through a temp name, so a reader never sees half of it. */
async function writeAtomic(file: string, data: Buffer | string): Promise<void> {
  const part = `${file}.${randomUUID().slice(0, 8)}.part`;
  try {
    await fs.writeFile(part, data);
    await fs.rename(part, file);
  } finally {
    await fs.rm(part, { force: true });
  }
}

let queue: Promise<unknown> = Promise.resolve();
/** One helper at a time: each uses the GPU and the Neural Engine whole. */
function oneByOne<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => {});
  return next;
}
const making = new Map<string, Promise<Masks>>();

/**
 * A picture's masks: kept ones, else made (seconds; the model is fetched
 * first if it isn't here). `file` is the picture, made into the sheet's
 * preview first, or with `preview`, already the preview (an import's).
 * Throws MasksUnavailable where there's no helper.
 */
export async function masksFor(file: string, opts: { preview?: boolean; cacheDir?: string } = {}): Promise<Masks> {
  const dir = opts.cacheDir ?? MASKS_DIR();
  const key = await keyFor(file, !!opts.preview);
  const kept = await readKept(dir, key);
  if (kept) return kept;
  const had = making.get(key);
  if (had) return had;
  const made = (async () => {
    const bin = await masksHelper();
    if (!bin) throw new MasksUnavailable('Masks need the Mac');
    const pkg = await ensureModel();
    return oneByOne(() => whileBusy(() => make(bin, pkg, file, !!opts.preview, dir, key)));
  })();
  making.set(key, made);
  try {
    return await made;
  } finally {
    making.delete(key);
  }
}

async function make(bin: string, pkg: string, file: string, asIs: boolean, dir: string, key: string): Promise<Masks> {
  const t0 = performance.now();
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'colour-archive-masks-'));
  try {
    const picture = asIs ? file : path.join(tmp, 'picture.jpg');
    if (!asIs) await fs.writeFile(picture, await previewJpeg(file));
    const out = path.join(tmp, 'coarse.png');
    await run(bin, [pkg, picture, out, String(PREVIEW_EDGE)], { timeout: 5 * 60_000 });
    const pic = await sharp(picture, { failOn: 'none' }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
    const { width, height } = pic.info;
    // The matte's values are data, not colours.
    let coarse = sharp(out, { ignoreIcc: true }).removeAlpha();
    const meta = await sharp(out).metadata();
    if (meta.width !== width || meta.height !== height) coarse = coarse.resize(width, height, { fit: 'fill' });
    const coarseRgb = await coarse.raw().toBuffer();
    const packed = packMattes(refineMasks({ width, height, rgb: pic.data }, coarseRgb));
    const png = await sharp(packed.rgb, { raw: { width, height, channels: 3 } }).png({ compressionLevel: 6 }).toBuffer();
    const masks: Masks = { png, width, height, sky: packed.sky, people: packed.people, plants: packed.plants };
    await fs.mkdir(dir, { recursive: true });
    await writeAtomic(path.join(dir, `${key}.png`), png);
    await writeAtomic(path.join(dir, `${key}.json`), JSON.stringify({ width, height, sky: masks.sky, people: masks.people, plants: masks.plants }));
    const pc = (v: number) => `${(v * 100).toFixed(1)}%`;
    console.log(`[recolour] masks in ${Math.round(performance.now() - t0)} ms: sky ${pc(masks.sky)}, people ${pc(masks.people)}, plants ${pc(masks.plants)}`);
    return masks;
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}
