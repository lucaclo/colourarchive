import { work, type GradeJob, type GradeResult, type LutJob, type RegionsJob, type RegionsResult, type WorkReply, type WorkRequest } from './grade-work';
import type { Table } from './table';

// The page's side of the grading worker (W3). Each channel is its own queue
// with its own worker, started on first use, so a LUT's bake doesn't hold
// the preview's grade. Within a channel the latest job wins: a job waiting
// behind the running one is replaced by a newer one, and its promise rejects
// with an AbortError (ignore it). The running job always finishes. With no
// Worker, or one that fails to start, the same jobs run on this thread.

export type GradeChannel = 'preview' | 'strip' | 'lut';

/** What the client needs of a worker: a real one, or a test's stand-in. */
export interface GradeWorker {
  onmessage: ((e: MessageEvent<WorkReply>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  onmessageerror?: ((e: MessageEvent) => void) | null;
  postMessage(message: WorkRequest, transfer: Transferable[]): void;
  terminate(): void;
}

export interface GradeClient {
  /** The grade and its table's parts (`tableFromParts` makes the table at a strength). */
  grade(channel: GradeChannel, job: GradeJob): Promise<GradeResult>;
  /** The three region grades (W8) and their tables' parts; it shares the channel's queue with `grade`. */
  regions(channel: GradeChannel, job: RegionsJob): Promise<RegionsResult>;
  /** The LUT, on the 'lut' channel. */
  lut(job: LutJob): Promise<Table>;
  /** Stops the workers: what is running or waiting rejects with an AbortError. A later job starts again. */
  terminate(): void;
}

export interface GradeClientOptions {
  /** Starts a channel's worker; null (or a throw) runs the jobs on this thread. */
  startWorker?: () => GradeWorker | null;
}

function startGradeWorker(): GradeWorker | null {
  if (typeof Worker === 'undefined') return null;
  return new Worker(new URL('./grade-worker.ts', import.meta.url), { type: 'module' });
}

type Work = { kind: 'grade'; job: GradeJob } | { kind: 'regions'; job: RegionsJob } | { kind: 'lut'; job: LutJob };
type Result = GradeResult | RegionsResult | Table;
interface Pending {
  work: Work;
  resolve: (result: Result) => void;
  reject: (err: unknown) => void;
}
interface Running extends Pending {
  id: number;
}
interface Channel {
  /** Undefined until first used; null runs the channel's jobs on this thread. */
  worker: GradeWorker | null | undefined;
  running: Running | null;
  waiting: Pending | null;
  timer: ReturnType<typeof setTimeout> | undefined;
}

const aborted = (message: string) => new DOMException(message, 'AbortError');

function errorFrom({ name, message }: { name: string; message: string }): Error {
  const e = new Error(message);
  e.name = name;
  return e;
}

export function createGradeClient({ startWorker = startGradeWorker }: GradeClientOptions = {}): GradeClient {
  const channels = new Map<GradeChannel, Channel>();
  let nextId = 1;
  /** Once a worker has failed to start, every channel runs here. */
  let noWorker = false;

  function channel(name: GradeChannel): Channel {
    let c = channels.get(name);
    if (!c) channels.set(name, (c = { worker: undefined, running: null, waiting: null, timer: undefined }));
    return c;
  }

  function workerFor(c: Channel): GradeWorker | null {
    if (c.worker !== undefined) return c.worker;
    let w: GradeWorker | null = null;
    if (!noWorker) {
      try {
        w = startWorker();
      } catch {
        w = null;
      }
    }
    if (!w) {
      noWorker = true;
      return (c.worker = null);
    }
    const mine = w;
    mine.onmessage = (e) => {
      if (c.worker === mine) settle(c, e.data);
    };
    // A worker that fails to start (an old browser, a blocked script) hands
    // its job, and the channel's after it, back to this thread.
    mine.onerror = () => {
      if (c.worker !== mine) return;
      mine.terminate();
      c.worker = null;
      noWorker = true;
      if (c.running) runHere(c, c.running);
    };
    mine.onmessageerror = () => {
      if (c.worker === mine && c.running) settle(c, { id: c.running.id, ok: false, error: { name: 'DataCloneError', message: 'The grading worker’s answer could not be read' } });
    };
    return (c.worker = mine);
  }

  /** On this thread, after the current task, so a newer job can still take a waiting one's place. */
  function runHere(c: Channel, r: Running) {
    c.timer = setTimeout(() => {
      c.timer = undefined;
      settle(c, work({ id: r.id, ...r.work }).reply);
    }, 0);
  }

  function start(c: Channel, p: Pending) {
    const r: Running = { ...p, id: nextId++ };
    c.running = r;
    const w = workerFor(c);
    if (!w) {
      runHere(c, r);
      return;
    }
    try {
      w.postMessage({ id: r.id, ...r.work }, []);
    } catch (err) {
      // A job that can't be copied to the worker (DataCloneError).
      settle(c, { id: r.id, ok: false, error: { name: (err as Error)?.name ?? 'Error', message: String((err as Error)?.message ?? err) } });
    }
  }

  function settle(c: Channel, reply: WorkReply) {
    const r = c.running;
    if (!r || r.id !== reply.id) return;
    c.running = null;
    if (reply.ok) r.resolve(reply.result);
    else r.reject(errorFrom(reply.error));
    const next = c.waiting;
    c.waiting = null;
    if (next) start(c, next);
  }

  function submit<T extends Result>(name: GradeChannel, w: Work): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const c = channel(name);
      const p: Pending = { work: w, resolve: (result) => resolve(result as T), reject };
      if (!c.running) {
        start(c, p);
        return;
      }
      c.waiting?.reject(aborted('A newer job took its place'));
      c.waiting = p;
    });
  }

  return {
    grade: (name, job) => submit<GradeResult>(name, { kind: 'grade', job }),
    regions: (name, job) => submit<RegionsResult>(name, { kind: 'regions', job }),
    lut: (job) => submit<Table>('lut', { kind: 'lut', job }),
    terminate() {
      for (const c of channels.values()) {
        const { worker, running, waiting, timer } = c;
        c.worker = undefined;
        c.running = null;
        c.waiting = null;
        c.timer = undefined;
        worker?.terminate();
        clearTimeout(timer);
        running?.reject(aborted('The grading stopped'));
        waiting?.reject(aborted('The grading stopped'));
      }
    },
  };
}
