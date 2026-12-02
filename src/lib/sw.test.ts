/**
 * The service worker, run for real in a sandbox.
 *
 * `public/sw.js` is a plain script with no exports, so there is nothing to
 * import — but it is also the one file here that can take the whole app offline
 * by being subtly wrong, and it has done exactly that twice: once by pinning
 * third-party assets forever, and once by evicting them and leaving the basemap
 * with nothing to fall back on. Both were behaviours, not typos, and only a
 * test that actually runs the fetch handler would have caught either.
 *
 * So it is evaluated in a `vm` context with a stubbed cache, network and clock,
 * and driven the way a browser would drive it.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const SOURCE = readFileSync(
  fileURLToPath(new URL('../../public/sw.js', import.meta.url)),
  'utf8',
);
/** The worker's own cache name, so bumping `VERSION` in sw.js needs no edit here. */
const CACHE_NAME = `colour-archive-${SOURCE.match(/const VERSION = '([^']+)'/)?.[1] ?? 'v?'}`;

const ORIGIN = 'https://archive.local';

type Handlers = Record<string, (event: unknown) => void>;

/** A cache faithful enough for what the worker asks of it. */
class FakeCache {
  readonly store = new Map<string, Response>();
  /** How many more entries this cache will accept before it is full. */
  room = Infinity;
  async match(req: Request | string) {
    return this.store.get(typeof req === 'string' ? req : req.url);
  }
  async put(req: Request | string, res: Response) {
    const url = typeof req === 'string' ? req : req.url;
    // What Safari does when the origin's Cache Storage quota is spent. The name
    // is the only thing distinguishing it from an ordinary failure.
    if (!this.store.has(url) && this.room <= 0) {
      const err = new Error('quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    }
    if (!this.store.has(url)) this.room--;
    this.store.set(url, res);
  }
  async delete(req: Request | string) {
    return this.store.delete(typeof req === 'string' ? req : req.url);
  }
  async keys() {
    return [...this.store.keys()].map((url) => ({ url }));
  }
}

function boot(options: {
  /** What the network does for a given URL. */
  network?: (url: string) => Promise<Response>;
  /** Pre-existing cache contents, url → body. */
  cached?: Record<string, string>;
} = {}) {
  const caches = new Map<string, FakeCache>();
  const handlers: Handlers = {};
  const timers: Array<() => void> = [];
  const messages: Array<Record<string, unknown>> = [];
  let fetches = 0;

  const cache = new FakeCache();
  caches.set(CACHE_NAME, cache);
  for (const [url, body] of Object.entries(options.cached ?? {})) {
    cache.store.set(url, new Response(body, { status: 200 }));
  }

  const context: Record<string, unknown> = {
    URL,
    Response,
    Request,
    Promise,
    Array,
    Object,
    console,
    self: {
      location: { origin: ORIGIN },
      addEventListener: (type: string, fn: (event: unknown) => void) => {
        handlers[type] = fn;
      },
      skipWaiting: () => {},
      clients: {
        claim: async () => {},
        // One page listening, which is what the pill on screen is.
        matchAll: async () => [{ postMessage: (m: Record<string, unknown>) => messages.push(m) }],
      },
    },
    caches: {
      keys: async () => [...caches.keys()],
      open: async (name: string) => {
        if (!caches.has(name)) caches.set(name, new FakeCache());
        return caches.get(name)!;
      },
      delete: async (name: string) => caches.delete(name),
    },
    fetch: async (req: Request | string) => {
      fetches++;
      const url = typeof req === 'string' ? req : req.url;
      if (!options.network) return new Response('from network', { status: 200 });
      return options.network(url);
    },
    // A clock we hold: the worker's patience timer only fires when we say so.
    setTimeout: (fn: (v: unknown) => void, _ms: number, value: unknown) => {
      timers.push(() => fn(value));
      return timers.length;
    },
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(SOURCE, context);

  /** Drive one GET through the fetch handler and return what it answered. */
  const request = async (url: string, init: RequestInit = {}) => {
    let answer: Promise<Response> | Response | undefined;
    const req = new Request(url, { method: 'GET', ...init });
    handlers.fetch?.({
      request: req,
      respondWith: (r: Promise<Response> | Response) => {
        answer = r;
      },
    });
    return answer === undefined ? undefined : await answer;
  };

  const activate = async () => {
    let work: Promise<unknown> | undefined;
    handlers.activate?.({ waitUntil: (p: Promise<unknown>) => (work = p) });
    await work;
  };

  /** Hand the worker a warm list, the way the page does on load. */
  const warm = async (urls: string[], opts: { sig?: string; path?: string; tag?: string } = {}) => {
    let work: Promise<unknown> | undefined;
    handlers.message?.({
      data: { type: 'WARM', urls, sig: opts.sig, path: opts.path, tag: opts.tag },
      waitUntil: (p: Promise<unknown>) => (work = p),
    });
    await work;
    return messages[messages.length - 1] ?? {};
  };

  /** Hand the worker a signature check, the way the page does before `warm`. */
  const warmSig = async (sig: string, path = '/') => {
    let work: Promise<unknown> | undefined;
    handlers.message?.({
      data: { type: 'WARM_SIG', sig, path },
      waitUntil: (p: Promise<unknown>) => (work = p),
    });
    await work;
    return messages[messages.length - 1] ?? {};
  };

  return {
    request,
    activate,
    warm,
    warmSig,
    messages,
    cache,
    /**
     * Run the patience timer out.
     *
     * It has to be waited for rather than simply fired: the worker looks in the
     * cache before it sets the timer, so at the moment a request is handed over
     * there is nothing to run yet.
     */
    runOutThePatience: async () => {
      for (let i = 0; i < 50 && !timers.length; i++) await new Promise(setImmediate);
      assert.ok(timers.length, 'the worker never set a patience timer');
      timers.splice(0).forEach((t) => t());
    },
    fetchCount: () => fetches,
  };
}

const SPRITE = 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm@2x.json';
const OWN_ASSET = `${ORIGIN}/_astro/index.abc123.js`;

describe('the service worker: our own assets', () => {
  it('answers from the cache without touching the network', async () => {
    const sw = boot({ cached: { [OWN_ASSET]: 'cached copy' } });
    const res = await sw.request(OWN_ASSET);
    assert.equal(await res!.text(), 'cached copy');
    assert.equal(sw.fetchCount(), 0, 'a cache hit must not go to the network');
  });

  it('fetches and stores one it has never seen', async () => {
    const sw = boot();
    const res = await sw.request(OWN_ASSET);
    assert.equal(await res!.text(), 'from network');
    assert.ok(await sw.cache.match(OWN_ASSET), 'it should have been kept');
  });
});

describe('the service worker: third-party assets', () => {
  it('prefers the network, so a sprite is never pinned to the first visit', async () => {
    const sw = boot({
      cached: { [SPRITE]: 'last month' },
      network: async () => new Response('today', { status: 200 }),
    });
    const res = await sw.request(SPRITE);
    assert.equal(await res!.text(), 'today');
    assert.equal(await (await sw.cache.match(SPRITE))!.text(), 'today', 'and refreshed');
  });

  it('falls back to the stored copy when the network fails', async () => {
    // The regression that broke the basemap: with nothing kept, this is an error.
    const sw = boot({
      cached: { [SPRITE]: 'last month' },
      network: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const res = await sw.request(SPRITE);
    assert.equal(res!.type !== 'error', true, 'must not answer with a network error');
    assert.equal(await res!.text(), 'last month');
  });

  it('does not wait on a slow network when it already has a copy', async () => {
    const sw = boot({
      cached: { [SPRITE]: 'last month' },
      network: () => new Promise(() => {}), // never settles
    });
    const pending = sw.request(SPRITE);
    await sw.runOutThePatience();
    const res = await pending;
    assert.equal(await res!.text(), 'last month');
  });

  it('reports the failure honestly when there is nothing to fall back on', async () => {
    const sw = boot({
      network: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const res = await sw.request(SPRITE);
    assert.equal(res!.type, 'error');
  });
});

describe('the service worker: navigation pages', () => {
  it('caches a fetched page under its own URL', async () => {
    const sw = boot({ network: async () => new Response('scout page', { status: 200 }) });
    await sw.request(`${ORIGIN}/scout`, { headers: { accept: 'text/html' } });
    assert.equal(await (await sw.cache.match(`${ORIGIN}/scout`))!.text(), 'scout page');
  });

  it('does not let visiting another page overwrite the offline start_url', async () => {
    // The regression: cache.put('/', res.clone()) used to run for every
    // navigation, not just one for '/' itself, so the last page visited before
    // going offline — not the homepage — is what '/' served up.
    const sw = boot({
      network: async (url) =>
        new Response(url.endsWith('/scout') ? 'scout page' : 'home page', { status: 200 }),
    });
    await sw.request(`${ORIGIN}/`, { headers: { accept: 'text/html' } });
    await sw.request(`${ORIGIN}/scout`, { headers: { accept: 'text/html' } });
    assert.equal(await (await sw.cache.match('/'))!.text(), 'home page');
  });

  it('falls back to the cached start_url when a navigation has no cached copy of its own', async () => {
    const sw = boot({
      cached: { '/': 'home page' },
      network: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const res = await sw.request(`${ORIGIN}/never-visited`, { headers: { accept: 'text/html' } });
    assert.equal(await res!.text(), 'home page');
  });
});

describe('the service worker: activation', () => {
  it('keeps the third-party copies rather than evicting them', async () => {
    // Evicting these is what left the map with no sprite and no way to get one.
    const sw = boot({ cached: { [SPRITE]: 'the offline copy', [OWN_ASSET]: 'js' } });
    await sw.activate();
    assert.ok(await sw.cache.match(SPRITE), 'the offline copy must survive activation');
    assert.ok(await sw.cache.match(OWN_ASSET));
  });
});

describe('the service worker: warming the snapshot', () => {
  const photos = (n: number) =>
    Array.from({ length: n }, (_, i) => `${ORIGIN}/img/photo-${i}.avif`);

  it('reports a complete run as complete', async () => {
    const sw = boot();
    const done = await sw.warm(photos(5));
    assert.equal(done.type, 'WARM_DONE');
    assert.equal(done.full, false);
    assert.equal(done.have, 5, 'the whole list is on the device');
    assert.equal(done.added, 5);
  });

  it('says it ran out of room instead of claiming a snapshot it does not have', async () => {
    // The iPad is the case this exists for: a far smaller quota than a desktop,
    // tens of megabytes of photographs, and nothing evicted to make room. The
    // run used to end on "Saved for offline" whether or not anything landed.
    const sw = boot();
    sw.cache.room = 2;
    const done = await sw.warm(photos(20));
    assert.equal(done.full, true);
    assert.equal(done.have, 2, 'and says how much of the archive is really here');
    assert.equal(done.total, 20);
  });

  it('stops fetching once there is nowhere to put anything', async () => {
    // Every byte past this point is someone's data allowance spent on a file
    // that is thrown away on arrival.
    const sw = boot();
    sw.cache.room = 2;
    await sw.warm(photos(20));
    assert.ok(sw.fetchCount() < 20, `kept downloading: ${sw.fetchCount()} of 20 fetched`);
  });

  it('counts what is already stored, so a full cache is not read as an empty one', async () => {
    const sw = boot({
      cached: Object.fromEntries(photos(3).map((u) => [u, 'already here'])),
    });
    sw.cache.room = 0;
    const done = await sw.warm(photos(5));
    assert.equal(done.full, true);
    assert.equal(done.added, 0);
    assert.equal(done.have, 3, 'three of five, not none');
  });

  it('finishes the count even when the network is gone', async () => {
    const sw = boot({
      network: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const done = await sw.warm(photos(5));
    assert.equal(done.done, 5, 'the bar must always reach the end');
    assert.equal(done.have, 0);
    assert.equal(done.full, false, 'a dead network is not a full cache');
  });

  it('echoes a tag back on every message, so one caller can tell its own run apart from another', async () => {
    // Scout's own "save this area" button posts a tagged WARM alongside the
    // archive's untagged, automatic per-page one — both land in the same
    // client's message listener, and the tag is the only thing that lets
    // either side ignore a run it didn't start.
    const sw = boot();
    const done = await sw.warm(photos(5), { tag: 'scout-area' });
    assert.equal(done.tag, 'scout-area');
  });

  it('leaves the tag undefined for an untagged run, same as not being there at all', async () => {
    const sw = boot();
    const done = await sw.warm(photos(5));
    assert.equal(done.tag, undefined);
  });
});

describe('the service worker: the signature fast path', () => {
  const photos = (n: number) =>
    Array.from({ length: n }, (_, i) => `${ORIGIN}/img/photo-${i}.avif`);

  it('asks for the full list on a signature it has never recorded', async () => {
    const sw = boot();
    const res = await sw.warmSig('sig-a', '/');
    assert.equal(res.type, 'WARM_NEED_URLS');
  });

  it('answers from the record instead of re-walking the cache once a run has completed', async () => {
    const sw = boot();
    await sw.warm(photos(5), { sig: 'sig-a', path: '/' });
    const res = await sw.warmSig('sig-a', '/');
    assert.equal(res.type, 'WARM_DONE');
    assert.equal(res.have, 5);
    assert.equal(res.total, 5);
    assert.equal(res.added, 0, 'nothing new — this is the whole point');
  });

  it('asks for the full list again once the signature changes', async () => {
    const sw = boot();
    await sw.warm(photos(5), { sig: 'sig-a', path: '/' });
    const res = await sw.warmSig('sig-b', '/');
    assert.equal(res.type, 'WARM_NEED_URLS');
  });

  it('keeps one page from answering for another', async () => {
    // `/`'s signature saying nothing changed says nothing about `/inspiration`.
    const sw = boot();
    await sw.warm(photos(5), { sig: 'sig-a', path: '/' });
    const res = await sw.warmSig('sig-a', '/inspiration');
    assert.equal(res.type, 'WARM_NEED_URLS');
  });

  it('does not record a run that ran out of room, so the next visit still retries it', async () => {
    const sw = boot();
    sw.cache.room = 2;
    await sw.warm(photos(5), { sig: 'sig-a', path: '/' });
    const res = await sw.warmSig('sig-a', '/');
    assert.equal(res.type, 'WARM_NEED_URLS', 'a full run must not look complete next time');
  });
});

describe('the service worker: what it stays out of', () => {
  it('never answers for /api/, which is uploads and originals', async () => {
    const sw = boot({ cached: { [`${ORIGIN}/api/similar`]: 'stale' } });
    assert.equal(await sw.request(`${ORIGIN}/api/similar?ref=1`), undefined);
  });

  it('never answers a POST', async () => {
    const sw = boot();
    assert.equal(await sw.request(OWN_ASSET, { method: 'POST' }), undefined);
  });

  it('never answers for a moving photo’s loop, which plays by byte ranges', async () => {
    const loop = `${ORIGIN}/img/0123456789abcdef-loop-960.mp4`;
    const sw = boot({ cached: { [loop]: 'a whole copy' } });
    assert.equal(await sw.request(loop, { headers: { range: 'bytes=0-1' } }), undefined);
    assert.equal(sw.fetchCount(), 0);
  });
});
