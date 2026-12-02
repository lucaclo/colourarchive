import { execFile } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

// ffmpeg and ffprobe, for moving photos. Never through a shell: every call is
// execFile with an argument list, so a clip's name can't become a command.
//
// Found in this order: FFMPEG_PATH / FFPROBE_PATH, then Homebrew's two homes,
// then the bare name on PATH. The Mac app runs the server in an Electron
// utility process with Finder's minimal PATH, which has neither Homebrew folder.

const run = promisify(execFile);

const DIRS = ['/opt/homebrew/bin', '/usr/local/bin'];

/** Long renders (a 4K clip) take a while; a stuck one still ends. */
const TIMEOUT_MS = 15 * 60 * 1000;
const MAX_BUFFER = 256 * 1024 * 1024;

export function locate(name: 'ffmpeg' | 'ffprobe', env: NodeJS.ProcessEnv = process.env, dirs: string[] = DIRS): string {
  const set = env[name === 'ffmpeg' ? 'FFMPEG_PATH' : 'FFPROBE_PATH'];
  if (set) return set;
  for (const dir of dirs) {
    const file = path.join(dir, name);
    try {
      accessSync(file, constants.X_OK);
      return file;
    } catch {}
  }
  return name;
}

/** Run ffmpeg quietly (errors only, which execFile puts in the thrown error). */
export async function ffmpeg(args: string[]): Promise<void> {
  await run(locate('ffmpeg'), ['-hide_banner', '-nostdin', '-v', 'error', '-y', ...args], {
    timeout: TIMEOUT_MS,
    maxBuffer: MAX_BUFFER,
  });
}

/** Run ffmpeg and keep what it writes to stdout (raw frames, in the tests). */
export async function ffmpegOut(args: string[]): Promise<Buffer> {
  const { stdout } = await run(locate('ffmpeg'), ['-hide_banner', '-nostdin', '-v', 'error', ...args], {
    timeout: TIMEOUT_MS,
    maxBuffer: MAX_BUFFER,
    encoding: 'buffer',
  });
  return stdout;
}

export async function ffprobe(args: string[]): Promise<string> {
  const { stdout } = await run(locate('ffprobe'), ['-hide_banner', '-v', 'error', ...args], {
    timeout: 60_000,
    maxBuffer: MAX_BUFFER,
  });
  return stdout;
}

let found = false;

/** Whether both tools run. Only a yes is remembered, so installing ffmpeg
 *  while the app is open works without a restart. */
export async function hasFfmpeg(): Promise<boolean> {
  if (found) return true;
  try {
    await Promise.all([
      run(locate('ffmpeg'), ['-version'], { timeout: 10_000 }),
      run(locate('ffprobe'), ['-version'], { timeout: 10_000 }),
    ]);
    found = true;
  } catch {
    found = false;
  }
  return found;
}
