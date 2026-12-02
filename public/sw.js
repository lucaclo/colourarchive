/* Colour Archive — offline service worker.
 *
 * Lets the iPad keep a full, browsable snapshot of the archive on-device.
 * Visit once while on the same Wi-Fi (laptop app running); everything the page
 * references is cached. After that the Home Screen app opens and scrolls fully
 * offline — laptop off, Wi-Fi gone — showing the last snapshot it saw.
 *
 * Strategy:
 *   • HTML pages   → network-first (fresh when online, cached copy when not)
 *   • own assets/images/fonts → cache-first (instant, and the basis of offline)
 *   • third-party assets → network-first with a short fuse, then the cached copy
 *   • /api/*       → never cached (uploads, removals, full-res originals)
 */
// v2 (2026-11-18): a phone still showed an old build after a deploy; a new
// version drops every device's saved copy once, on its next visit.
const VERSION = 'v2';
const CACHE = `colour-archive-${VERSION}`;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();

    // Nothing is evicted here. An earlier version of this fix cleared out the
    // third-party entries on the reasoning that they were stale — and took the
    // offline copy of every map sprite and DEM tile with them, so the first
    // network hiccup after it landed left the basemap with nothing to fall back
    // on and the map failed to draw. The staleness is already handled below by
    // going to the network first; a stale entry that is only ever read when
    // there is no network is not a bug, it is the entire point of having one.
  })());
});

function isCacheableAsset(url) {
  if (url.pathname.startsWith('/_astro/') || url.pathname.startsWith('/img/')) return true;
  // Fonts are served from this origin now (public/fonts) — the woff2 rule below
  // covers them, so there is no third-party font host left to special-case.
  if (/\.(css|js|avif|webp|png|svg|ico|woff2?|json)$/.test(url.pathname)) return true;
  return false;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Dynamic, machine-side endpoints — leave them to the network.
  if (url.pathname.startsWith('/api/')) return;
  // Moving photos' loops: a video plays by byte ranges, the Cache API refuses
  // a 206, and a cached 200 stops Safari playing it. Untouched, always.
  if (url.pathname.endsWith('.mp4')) return;
  // The build stamp says which build is live; a saved copy would say which one
  // was live when it was saved. The page checks it to reload itself (Layout).
  if (url.pathname === '/publish.json') return;

  const isNavigation =
    req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');

  if (isNavigation) {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const cache = await caches.open(CACHE);
        cache.put(req, res.clone());
        // start_url for offline launch — only ever overwritten by a request for
        // '/' itself. This used to run for every navigation regardless of path,
        // so visiting any other page (e.g. /scout) clobbered the cached '/' entry
        // with that page's HTML; the next time '/' had to fall back to cache
        // (network hiccup, offline), it silently served the wrong page.
        if (url.origin === self.location.origin && url.pathname === '/') cache.put('/', res.clone());
        return res;
      } catch {
        const cache = await caches.open(CACHE);
        return (await cache.match(req)) || (await cache.match('/')) || Response.error();
      }
    })());
    return;
  }

  if (isCacheableAsset(url)) {
    // Our own assets are either content-hashed or ours to change, so a cache hit
    // is always the right answer and answering from disk is the whole point.
    //
    // Third-party ones are neither. Scout pulls a map style, its sprite sheet
    // (a .json and a .png) and terrarium DEM tiles (.png) from hosts that update
    // on their own schedule — served cache-first they are pinned to whatever was
    // seen on the first visit, and a sprite that no longer matches the style it
    // was cut for draws the wrong icons with no error anywhere. Go to the network
    // for those and keep the cached copy for when there isn't one.
    //
    // Of our own, only the content-hashed build output (/_astro/) and the photo
    // derivatives (/img/) never change under the same URL. Everything else of
    // ours is a fixed name with changing contents — the dev server's
    // /src/styles/global.css, the fonts, the public JSON — and cache-first
    // pinned those too: a stale global.css from before the segmented controls'
    // sliding thumb, paired with fresh scripts that add the thumb, left it as
    // a plain 44px box beside Scout's 2D (an empty cell). Those go
    // network-first like the third-party ones, still answered from the cache
    // offline.
    const immutable = url.origin === self.location.origin
      && (url.pathname.startsWith('/_astro/') || url.pathname.startsWith('/img/'));
    event.respondWith(immutable ? cacheFirst(req) : networkFirst(req));
  }
});

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    // The `.catch` matters and its absence was a real defect. `cache.put` is not
    // awaited — deliberately, so a slow write cannot delay the response — which
    // means a rejection here has nobody to receive it and becomes an unhandled
    // rejection inside the worker. It rejects for an ordinary reason, too: iOS
    // gives a site a far smaller Cache Storage quota than a desktop does, and
    // this archive warms tens of megabytes of photographs into it, so a full
    // quota is the expected end state on a phone rather than an exotic one.
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch {
    return Response.error();
  }
}

/**
 * Fresh if the network is prompt, the stored copy otherwise.
 *
 * Plain network-first was not enough. A map needs hundreds of these — sprites,
 * DEM tiles, a style — and on a slow connection making every one of them wait
 * for the network is how a map that used to appear instantly starts crawling;
 * on no connection at all, a bare `fetch` rejection means the basemap simply
 * fails. So the request races a short timer: whoever answers first wins, the
 * network keeps filling the cache either way, and a copy we already hold is
 * always better than an error.
 */
const NETWORK_PATIENCE_MS = 2500;

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  // Never rejects, so a slow request that loses the race cannot go unhandled.
  const network = fetch(req)
    .then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {});
      return res;
    })
    .catch(() => null);

  const hit = await cache.match(req);
  if (!hit) return (await network) || Response.error();

  const patience = new Promise((resolve) => setTimeout(resolve, NETWORK_PATIENCE_MS, null));
  return (await Promise.race([network, patience])) || hit;
}

// Per-page record of the last completed warm run, so a later visit that
// changed nothing can be answered without walking the whole URL list again.
// Keyed by pathname (a request in this origin's own cache) because each page
// warms its own subset of the archive — `/`'s signature saying nothing
// changed says nothing about whether `/inspiration` did.
function signatureKey(path) {
  return new Request(`${self.location.origin}/__warm_signature__${path}`);
}

async function notify(type, extra) {
  const clients = await self.clients.matchAll();
  clients.forEach((c) => c.postMessage(Object.assign({ type }, extra)));
}

// The page first hands us just a signature of the URL list it would send —
// not the few hundred URLs themselves. If it matches what the last completed
// run for this page already recorded, the snapshot is unchanged and we can
// answer from that record with a single cache read instead of re-walking
// cache.match over every image again for a page load that changed nothing.
// A mismatch (first visit, or the archive changed) asks the page for the
// real list, same as before this existed.
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'WARM_SIG' && typeof data.sig === 'string') {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE);
      const stored = await cache.match(signatureKey(data.path || '/'));
      const manifest = stored ? await stored.json().catch(() => null) : null;
      if (manifest && manifest.sig === data.sig) {
        await notify('WARM_DONE', { total: manifest.total, have: manifest.have, added: 0, full: false });
      } else {
        await notify('WARM_NEED_URLS');
      }
    })());
    return;
  }
  if (data.type !== 'WARM' || !Array.isArray(data.urls)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const queue = data.urls.slice();
    const total = queue.length;
    // `have` is what the snapshot actually holds — already stored plus newly
    // added — which is the only number that answers "can I walk away now?".
    let added = 0, have = 0, done = 0, lastPost = 0, full = false;
    const say = async (type, extra) => {
      const clients = await self.clients.matchAll();
      // `tag` rides along untouched so a caller other than the automatic
      // per-page warm (Scout's own "save this area", say) can tell its own
      // run's progress apart from — and Layout.astro's generic pill can
      // ignore — a run it didn't start. Untagged (the common case) comes
      // back as `tag: undefined`, same as not being there at all.
      clients.forEach((c) => c.postMessage(Object.assign({ type, total, done, added, tag: data.tag }, extra)));
    };
    const tick = () => {
      done++;
      // Report at most every 4 files: enough for a count that visibly moves,
      // few enough that postMessage isn't competing with the downloads.
      if (done - lastPost >= 4 || done === total) { lastPost = done; say('WARM_PROGRESS'); }
    };
    // Bounded concurrency. Firing every derivative at once (hundreds of AVIFs,
    // several MB each) saturates the LAN, and iOS starts failing requests under
    // that load — the snapshot came out with holes in it. Six at a time keeps
    // the page responsive while it fills and every fetch actually lands.
    const worker = async () => {
      for (let u = queue.shift(); u !== undefined; u = queue.shift()) {
        try {
          // Still counted while full: knowing how much of the archive is on the
          // device is the whole answer, and it costs one cache lookup.
          if (await cache.match(u)) have++;
          else if (!full) {
            // No `cache: 'no-store'`. Every derivative is named by the hash of
            // its own bytes, so a given URL can never point at different pixels
            // — there is nothing to go stale, and bypassing the HTTP cache only
            // meant re-downloading over the network what the browser already had
            // on disk. On a phone filling a snapshot that is tens of megabytes
            // of someone's data allowance spent to arrive at the same bytes.
            const res = await fetch(u);
            if (res && (res.ok || res.type === 'opaque')) {
              try {
                await cache.put(u, res.clone());
                added++; have++;
              } catch (err) {
                // iOS gives a site a small fraction of the quota a desktop does
                // and this archive warms tens of megabytes of photographs into
                // it, so a full cache is an expected end state on a phone. Since
                // nothing is evicted to make room (see `activate`), the run
                // cannot recover: stop fetching what cannot be stored — that is
                // someone's data allowance — and let the page say it is full.
                // Safari names the rejection; anything else falls to the outer
                // catch and is counted as simply missing, as before.
                if (err && err.name === 'QuotaExceededError') full = true;
                else throw err;
              }
            }
          }
        } catch { /* offline or missing — skip */ }
        tick();   // counts attempted, not succeeded: the bar must always finish
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, total) }, worker));
    // Only a complete run is worth remembering. A `full` cache means this
    // exact list still has gaps — recording it as "done" would make the next
    // visit's signature check skip the very entries that still need a fetch,
    // with no way to recover as more quota frees up.
    if (!full && data.sig) {
      await cache.put(signatureKey(data.path || '/'), new Response(JSON.stringify({ sig: data.sig, total, have })));
    }
    await say('WARM_DONE', { full, have });
  })());
});

// --- Kept-spot notifications (issue #142) ----------------------------------
// The Mac sends { title, body, url, tag } when a kept spot reads lit
// (src/lib/push.ts). One tag per spot, so a newer one replaces an older one.
self.addEventListener('push', (event) => {
  let data;
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Colour Archive', {
    body: data.body || '',
    tag: data.tag || 'colour-archive',
    data: { url: data.url || '/scout' },
    icon: '/icon-192.png',
    badge: '/icon-192.png',
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/scout', self.location.origin).href;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const here = open.find((c) => new URL(c.url).origin === self.location.origin);
    if (here) { await here.focus(); return here.navigate(url); }
    return self.clients.openWindow(url);
  })());
});
