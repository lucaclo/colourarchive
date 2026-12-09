/**
 * Your photos on the map — and the fold that places them.
 *
 * Owns the `#fold-mine` block, a clustered GeoJSON source, and the HTML
 * markers drawn from it: each located archive photo is a thumbnail pin, and
 * photos close together at the current zoom stack into one pin with a count.
 * The clustering is MapLibre's own (`cluster: true`), so the stacks re-form on
 * every zoom for free; the markers are HTML because a photograph cannot be a
 * circle layer. The source's single layer is invisible and exists only so the
 * source loads — the markers are read off it with `querySourceFeatures`.
 *
 * Places mostly arrive on their own: camera GPS, or a suggestion read off the
 * iPhone photos taken at the same time (issue #139), one tap to accept.
 * Placing by hand is the fallback, folded away, and two taps: a photo in the
 * fold's grid, then the map. The page's
 * click handler asks `consumeClick` first, so while a photo is waiting the tap
 * places it rather than moving the scouting pin.
 *
 * Mac-only. The list comes from `/api/scout/mine`, which the static publish
 * does not have, and the locations are private besides (see `scout/mine.ts`),
 * so on the published site the fold stays hidden and nothing is fetched.
 */

import type { GeoJSONSource, Map as MapLibreMap, Marker, Popup } from 'maplibre-gl';
import { initialBearing, type LatLon } from '../geo';
import { mineFeatures, minePinSize, type MinePhoto } from '../mine';
import { encodePlanAgain } from '../share';
import { ASSUMED_HFOV_DEG, maskCentroidX, subjectBearing, subjectLight } from '../subject-light';
import { sunPosition } from '../sun';
import { $, on } from './dom';

type MapLibreModule = typeof import('maplibre-gl');

export const MINE_SOURCE = 'scout-mine';
const MINE_LAYER = 'scout-mine-anchor';
const SHOWN_KEY = 'scout.mine.shown';

export interface MinePorts {
  lib: MapLibreModule;
  map(): MapLibreMap | null;
  /** Make this the place being scouted. */
  scoutAt(at: LatLon): void;
  notify(text: string): void;
  /** The Photo hotspots layer toggle; off, your pins go with it. */
  hotspotsOn(): boolean;
}

export interface MineLayer {
  /** Add the source and its anchor layer. Call on every `style.load` —
   *  `setStyle` drops them. */
  attach(): void;
  /** True if the tap was a placement and must go no further. */
  consumeClick(at: LatLon): boolean;
  /** Call when the Photo hotspots toggle changes. */
  syncHotspots(): void;
}

export function createMineLayer(ports: MinePorts): MineLayer {
  let photos: MinePhoto[] = [];
  let shown = readShown();
  let placingId: string | null = null;
  const markers = new Map<string, Marker>();
  let popup: Popup | null = null;

  // Your own switch and the Photo hotspots layer both have to be on.
  const visible = () => shown && ports.hotspotsOn();
  const byId = (id: string) => photos.find((p) => p.id === id);
  const located = () => photos.filter((p) => p.lat !== undefined);

  /* ── The list ──────────────────────────────────────────────────────── */

  void (async () => {
    try {
      const response = await fetch('/api/scout/mine');
      const data = await response.json();
      if (!data.ok) throw new Error(data.error);
      photos = data.photos as MinePhoto[];
    } catch (err) {
      // No server, or it failed: the fold stays hidden rather than showing
      // an archive with nothing in it.
      console.warn('[scout] your photos unavailable', err);
      return;
    }
    $<HTMLElement>('fold-mine').hidden = false;
    renderFold();
    refreshSource();
    void loadSuggestions();
    void loadShared();
    placeFromLink();
  })();

  /* ── Shared to Scout's hotspots ────────────────────────────────────── */

  let sharedIds = new Set<string>();
  async function loadShared() {
    try {
      const data = await fetch('/api/scout/shared', { cache: 'no-store' }).then((r) => r.json());
      if (data.ok) sharedIds = new Set(data.shared as string[]);
    } catch {
      /* the card simply offers Share */
    }
  }
  async function setShared(id: string, shared: boolean): Promise<boolean> {
    try {
      const data = await fetch('/api/scout/shared', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, shared }),
      }).then((r) => r.json());
      if (!data.ok) return false;
      if (shared) sharedIds.add(id);
      else sharedIds.delete(id);
      // Scout's own hotspots read the same feed; tell them it changed.
      document.dispatchEvent(new Event('scout:shared'));
      return true;
    } catch {
      return false;
    }
  }

  /** `?place=<id>` (from the lightbox's Share): that photo, ready to place; `&then=share` shares it once placed. */
  let shareAfterPlacing: string | null = null;
  function placeFromLink() {
    const params = new URLSearchParams(location.search);
    const id = params.get('place');
    if (!id || !byId(id)) return;
    if (params.get('then') === 'share') shareAfterPlacing = id;
    const group = document.getElementById('group-yours') as HTMLDetailsElement | null;
    if (group) group.open = true;
    $<HTMLDetailsElement>('fold-mine').open = true;
    const hand = document.getElementById('mine-hand') as HTMLDetailsElement | null;
    if (hand) hand.open = true;
    startPlacing(id);
    requestAnimationFrame(() => $('fold-mine').scrollIntoView({ block: 'start' }));
  }

  /* ── Suggestions from the iPhone (issue #139) ──────────────────────── */

  interface Suggestion { id: string; lat: number; lon: number; gap: string; thumb?: string; placeholder: string; chapter: string }
  let suggestions: Suggestion[] = [];

  async function loadSuggestions() {
    const note = $('mine-suggest-note');
    try {
      const data = await fetch('/api/scout/places').then((r) => r.json());
      if (!data.ok) throw new Error(data.error);
      suggestions = data.suggestions as Suggestion[];
      note.textContent = data.problem ?? '';
      note.hidden = !data.problem;
    } catch (err) {
      console.warn('[scout] place suggestions unavailable', err);
      suggestions = [];
    }
    renderSuggestions();
  }

  function renderSuggestions() {
    const box = $<HTMLElement>('mine-suggest');
    box.hidden = suggestions.length === 0;
    $('mine-suggest-head').textContent = `From your iPhone · ${suggestions.length} to check`;
    $('mine-suggest-list').replaceChildren(...suggestions.map(suggestionItem));
  }

  function suggestionItem(s: Suggestion): HTMLLIElement {
    const li = document.createElement('li');
    const look = document.createElement('button');
    look.type = 'button';
    look.className = 'ms-thumb';
    look.style.backgroundImage = `url("${s.placeholder}")`;
    look.setAttribute('aria-label', 'Show where on the map');
    if (s.thumb) look.append(thumb({ thumb: s.thumb } as MinePhoto, true));
    look.addEventListener('click', () => ports.map()?.flyTo({ center: [s.lon, s.lat], zoom: 14 }));
    const words = document.createElement('span');
    words.className = 'ms-words';
    const place = document.createElement('span');
    place.className = 'ms-place';
    place.textContent = 'Taken near here?';
    const gap = document.createElement('span');
    gap.className = 'ms-gap';
    gap.textContent = s.gap;
    words.append(place, gap);
    void fetch(`/api/scout/reverse?lat=${s.lat}&lon=${s.lon}&zoom=10`)
      .then((r) => r.json())
      .then((d) => { if (d.ok && d.place?.name) place.textContent = `Taken near ${d.place.name}?`; })
      .catch(() => {});
    const actions = document.createElement('span');
    actions.className = 'ms-actions';
    const yes = action('Yes', () => void answer(s, true));
    yes.className = 'ms-yes';
    actions.append(yes, action('No', () => void answer(s, false)));
    li.append(look, words, actions);
    return li;
  }

  async function answer(s: Suggestion, accept: boolean) {
    suggestions = suggestions.filter((x) => x.id !== s.id);
    renderSuggestions();
    const photo = byId(s.id);
    if (accept && photo) {
      Object.assign(photo, { lat: s.lat, lon: s.lon, source: 'phone' });
      if (!shown) shown = true;
      renderFold();
      refreshSource();
    }
    try {
      const data = await fetch('/api/scout/places', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(accept ? { id: s.id, action: 'accept', location: { lat: s.lat, lon: s.lon } } : { id: s.id, action: 'dismiss' }),
      }).then((r) => r.json());
      if (!data.ok) throw new Error(data.error);
      if (accept) ports.notify('Photo placed');
    } catch (err) {
      suggestions = [s, ...suggestions];
      renderSuggestions();
      if (accept) await reload();
      ports.notify(`Could not save that: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /* ── The fold ──────────────────────────────────────────────────────── */

  function renderFold() {
    const placed = located().length;
    $('mine-count').textContent = photos.length
      ? `${placed} of ${photos.length} on the map`
      : 'The archive is empty.';
    const showButton = $<HTMLButtonElement>('mine-show');
    showButton.setAttribute('aria-pressed', String(shown));
    showButton.disabled = !ports.hotspotsOn();
    showButton.textContent = !ports.hotspotsOn() ? 'Off with Photo hotspots' : shown ? 'Shown on map' : 'Hidden';
    $<HTMLButtonElement>('mine-fit').disabled = placed === 0;

    const unplaced = photos.filter((p) => p.lat === undefined);
    $('mine-hint').textContent = unplaced.length
      ? 'Tap a photo below, then tap the map where you took it.'
      : 'Every photo has a place. Tap a pin to move one.';
    // The grid is the fallback now: only shown open while placing.
    if (placingId) $<HTMLDetailsElement>('mine-hand').open = true;
    const grid = $('mine-grid');
    grid.replaceChildren(
      ...unplaced.map((photo) => {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.id = photo.id;
        button.setAttribute('aria-pressed', String(photo.id === placingId));
        button.setAttribute('aria-label', `Place this ${photo.chapter.toLowerCase()} photo`);
        button.style.backgroundImage = `url("${photo.placeholder}")`;
        button.append(thumb(photo, true));
        item.append(button);
        return item;
      }),
    );
  }

  on('mine-grid', 'click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-id]');
    if (!button) return;
    const id = button.dataset.id!;
    startPlacing(placingId === id ? null : id);
  });

  on('mine-show', 'click', () => {
    shown = !shown;
    try {
      localStorage.setItem(SHOWN_KEY, shown ? '1' : '0');
    } catch {
      // A private window: the choice lasts this visit only.
    }
    renderFold();
    if (visible()) markDirty();
    else refreshMarkers();
  });

  on('mine-fit', 'click', () => {
    const map = ports.map();
    const points = located();
    if (!map || !points.length) return;
    if (!shown) {
      shown = true;
      renderFold();
    }
    if (points.length === 1) {
      map.flyTo({ center: [points[0].lon!, points[0].lat!], zoom: 14 });
      return;
    }
    const bounds = new ports.lib.LngLatBounds();
    for (const p of points) bounds.extend([p.lon!, p.lat!]);
    map.fitBounds(bounds, { padding: 80, maxZoom: 15 });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && placingId) startPlacing(null);
    if (event.key === 'Escape' && facing) endFacing();
  });

  /* ── Placing ───────────────────────────────────────────────────────── */

  function startPlacing(id: string | null) {
    placingId = id;
    popup?.remove();
    renderFold();
    if (id) ports.notify('Now tap the map where you took it. Esc to cancel.');
  }

  function consumeClick(at: LatLon): boolean {
    if (!placingId) return false;
    const id = placingId;
    placingId = null;
    void save(id, at);
    return true;
  }

  async function save(id: string, at: LatLon | null) {
    const photo = byId(id);
    if (!photo) return;
    const before = { lat: photo.lat, lon: photo.lon, source: photo.source };
    // Optimistic: the pin lands on the tap, and is taken back if the write
    // fails, so a slow disk never makes the map feel like it ignored you.
    if (at) Object.assign(photo, { lat: at.lat, lon: at.lon, source: 'placed' });
    else Object.assign(photo, { lat: undefined, lon: undefined, source: undefined });
    if (at && !shown) shown = true;
    const thenShare = at && shareAfterPlacing === id;
    if (thenShare) shareAfterPlacing = null;
    renderFold();
    refreshSource();
    try {
      const response = await fetch('/api/scout/mine', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, location: at }),
      });
      const data = await response.json();
      if (!data.ok) throw new Error(data.error);
      // Clearing a placement falls back to GPS if the file has one — only the
      // server knows that, so ask it rather than guess.
      if (!at) await reload();
      if (thenShare && (await setShared(id, true))) {
        ports.notify('Placed and shared. It shows on the published Scout after the next publish.');
      } else ports.notify(at ? 'Photo placed' : 'Location removed');
    } catch (err) {
      Object.assign(photo, before);
      renderFold();
      refreshSource();
      ports.notify(`Could not save that: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function reload() {
    const data = await fetch('/api/scout/mine').then((r) => r.json());
    if (data.ok) photos = data.photos;
    renderFold();
    refreshSource();
  }

  /* ── The map ───────────────────────────────────────────────────────── */

  function attach() {
    const map = ports.map();
    if (!map || map.getSource(MINE_SOURCE)) return;
    map.addSource(MINE_SOURCE, {
      type: 'geojson',
      data: mineFeatures(photos),
      cluster: true,
      clusterRadius: 48,
      // Past street level, two photos a few metres apart are two spots.
      clusterMaxZoom: 16,
      // The lowest index in a stack is its cover photo — numbers aggregate,
      // strings do not, hence `order` rather than the id.
      clusterProperties: { cover: ['min', ['get', 'order']] },
    });
    map.addLayer({
      id: MINE_LAYER,
      type: 'circle',
      source: MINE_SOURCE,
      paint: { 'circle-radius': 1, 'circle-opacity': 0 },
    });
    // Markers are DOM and survive a style swap, but the stacks they show
    // belong to the new source; rebuild them once it has loaded.
    for (const marker of markers.values()) marker.remove();
    markers.clear();
  }

  function refreshSource() {
    const source = ports.map()?.getSource(MINE_SOURCE) as GeoJSONSource | undefined;
    source?.setData(mineFeatures(photos));
    // `setData` re-clusters in a worker; the render hook below redraws when
    // done. Hiding is immediate, though, and does not need to wait for it.
    if (!visible()) refreshMarkers();
    else markDirty();
  }

  function refreshMarkers() {
    const map = ports.map();
    if (!map) return;
    if (!visible() || !map.getSource(MINE_SOURCE) || !map.isSourceLoaded(MINE_SOURCE)) {
      if (!visible()) {
        for (const marker of markers.values()) marker.remove();
        markers.clear();
      }
      return;
    }
    const wanted = new Map<string, GeoJSON.Feature>();
    for (const feature of map.querySourceFeatures(MINE_SOURCE)) {
      const props = feature.properties ?? {};
      // A feature spanning a tile boundary is returned once per tile.
      const key = props.cluster ? `c${props.cluster_id}` : `p${props.id}`;
      if (!wanted.has(key)) wanted.set(key, feature);
    }
    for (const [key, marker] of markers) {
      if (!wanted.has(key)) {
        marker.remove();
        markers.delete(key);
      }
    }
    for (const [key, feature] of wanted) {
      if (markers.has(key)) continue;
      const [lon, lat] = (feature.geometry as GeoJSON.Point).coordinates;
      const element = pinElement(feature.properties ?? {});
      if (!element) continue;
      markers.set(key, new ports.lib.Marker({ element }).setLngLat([lon, lat]).addTo(map));
    }
  }

  function pinElement(props: Record<string, unknown>): HTMLElement | null {
    const cover = photos[Number(props.cluster ? props.cover : props.order)];
    if (!cover) return null;
    const element = document.createElement('button');
    element.type = 'button';
    element.className = props.cluster ? 'mine-pin mine-cluster' : 'mine-pin';
    element.style.setProperty('--ring', cover.colour);
    element.style.backgroundImage = `url("${cover.placeholder}")`;
    element.append(thumb(cover));
    if (props.cluster) {
      const count = Number(props.point_count);
      const badge = document.createElement('b');
      badge.textContent = String(count);
      element.append(badge);
      element.setAttribute('aria-label', `${count} of your photos here. Zoom in`);
    } else {
      element.setAttribute('aria-label', `Your ${cover.chapter.toLowerCase()} photo`);
    }
    element.addEventListener('click', (event) => {
      // The map's own click would otherwise move the scouting pin too.
      event.stopPropagation();
      if (props.cluster) void openCluster(Number(props.cluster_id), element);
      else openCard(cover);
    });
    return element;
  }

  async function openCluster(clusterId: number, element: HTMLElement) {
    const map = ports.map();
    const source = map?.getSource(MINE_SOURCE) as GeoJSONSource | undefined;
    if (!map || !source) return;
    const zoom = await source.getClusterExpansionZoom(clusterId);
    const marker = [...markers.values()].find((m) => m.getElement() === element);
    map.easeTo({ center: marker?.getLngLat() ?? map.getCenter(), zoom: Math.max(zoom, map.getZoom() + 1) });
  }

  function openCard(photo: MinePhoto) {
    const map = ports.map();
    if (!map || photo.lat === undefined || photo.lon === undefined) return;
    popup?.remove();
    const card = document.createElement('div');
    card.className = 'mine-card';
    card.append(thumb(photo));
    const caption = document.createElement('p');
    const when = photo.capturedAt
      ? new Date(photo.capturedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
      : null;
    caption.textContent = [photo.chapter, when, photo.source === 'gps' ? 'from GPS' : photo.source === 'phone' ? 'from your iPhone' : 'placed by hand']
      .filter(Boolean)
      .join(' · ');
    // Issue #222: the light on its subject, under the date. With no heading
    // yet, the card asks for one, once; a drag on the map answers it.
    const light = document.createElement('p');
    light.className = 'mine-card-light';
    light.hidden = true;
    let bearing: number | undefined;
    if (photo.heading !== undefined && photo.takenAt) {
      const heading = photo.heading;
      const takenAt = photo.takenAt;
      const place = { lat: photo.lat, lon: photo.lon };
      void subjectX(photo.id).then((x) => {
        const b = subjectBearing(heading, x, photo.hfov ?? ASSUMED_HFOV_DEG);
        const words = subjectLight(sunPosition(place.lat, place.lon, new Date(takenAt)), b);
        if (!words) return;
        bearing = b;
        light.textContent = words;
        light.hidden = false;
      });
    }
    const actions = document.createElement('div');
    actions.className = 'mine-card-actions';
    const at = { lat: photo.lat, lon: photo.lon };
    actions.append(
      action('Scout here', () => {
        popup?.remove();
        ports.scoutAt(at);
      }),
      action('Move', () => startPlacing(photo.id)),
    );
    // Shared to the published Scout's hotspots, or not.
    const isShared = sharedIds.has(photo.id);
    actions.append(
      action(isShared ? 'Stop sharing' : 'Share to Scout', async () => {
        popup?.remove();
        const ok = await setShared(photo.id, !isShared);
        ports.notify(
          !ok ? 'Couldn’t save that' : isShared ? 'No longer shared, from the next publish' : 'Shared. It shows on the published Scout after the next publish.',
        );
      }),
    );
    // Issue #160: its lens, here, at the next time the light repeats.
    if (photo.plan) {
      const query = `${photo.plan}&at=${photo.lat},${photo.lon}`;
      // With the light named, Plan again looks for the same light on the subject.
      actions.append(action('Plan again', () => (location.href = `/scout?${query}${bearing === undefined ? '' : `&${encodePlanAgain({ bearing })}`}`)));
    }
    // A GPS position is the file's, not a choice made here, so there is no
    // placement to take back.
    if (photo.source === 'placed' || photo.source === 'phone') actions.append(action('Remove', () => (popup?.remove(), void save(photo.id, null))));
    card.append(caption, light);
    if (photo.heading === undefined && photo.takenAt) {
      const ask = document.createElement('p');
      ask.append(action('Which way were you facing?', () => startFacing(photo)));
      ask.className = 'mine-card-ask';
      card.append(ask);
    }
    card.append(actions);
    popup = new ports.lib.Popup({ offset: 28, maxWidth: '260px', closeButton: true, className: 'mine-popup' })
      .setLngLat([photo.lon, photo.lat])
      .setDOMContent(card)
      .addTo(map);
  }

  /* ── The subject, and which way you faced (issue #222) ───────────────── */

  /** Where the subject sits across the frame (0..1), from its #209 cover mask;
   *  null for the frame's centre: no mask, a moving photo (409), or no server. */
  const subjectXs = new Map<string, Promise<number | null>>();
  function subjectX(id: string): Promise<number | null> {
    let known = subjectXs.get(id);
    if (!known) {
      known = (async () => {
        try {
          const response = await fetch('/api/cover/mask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
          const data = response.ok ? await response.json() : null;
          if (!data?.ok || !data.mask) return null;
          const img = new Image();
          img.src = data.mask;
          await img.decode();
          const w = 96;
          const h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const g = canvas.getContext('2d', { willReadFrequently: true });
          if (!g) return null;
          g.drawImage(img, 0, 0, w, h);
          return maskCentroidX(g.getImageData(0, 0, w, h).data, w, h);
        } catch {
          return null;
        }
      })();
      subjectXs.set(id, known);
    }
    return known;
  }

  /** The drag that sets a heading: a DOM layer over the map, a line from the
   *  photo's place to the pointer. Arrow keys turn it, Enter keeps it. */
  let facing: { photo: MinePhoto; overlay: HTMLElement; heading: number | null; redraw(): void } | null = null;
  function startFacing(photo: MinePhoto) {
    const map = ports.map();
    if (!map || photo.lat === undefined || photo.lon === undefined) return;
    popup?.remove();
    endFacing();
    const from = { lat: photo.lat, lon: photo.lon };
    const ns = 'http://www.w3.org/2000/svg';
    const overlay = document.createElement('div');
    overlay.className = 'mine-facing';
    overlay.tabIndex = 0;
    overlay.setAttribute('role', 'slider');
    overlay.setAttribute('aria-valuemin', '0');
    overlay.setAttribute('aria-valuemax', '359');
    // The arrow keys count from north until a drag says otherwise.
    overlay.setAttribute('aria-valuenow', '0');
    const label = document.createElement('p');
    label.className = 'mine-facing-ask';
    label.id = 'mine-facing-ask';
    label.textContent = 'Which way were you facing?';
    overlay.setAttribute('aria-labelledby', label.id);
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    const line = document.createElementNS(ns, 'line');
    svg.append(line);
    overlay.append(svg, label);
    map.getContainer().append(overlay);
    const state = { photo, overlay, heading: null as number | null, redraw };
    facing = state;
    function redraw() {
      const m = ports.map();
      if (!m) return;
      const p = m.project([from.lon, from.lat]);
      line.setAttribute('x1', String(p.x));
      line.setAttribute('y1', String(p.y));
      const h = state.heading;
      line.style.display = h === null ? 'none' : '';
      if (h !== null) {
        const r = 120;
        // A short ray along the heading, turned with the map's own bearing.
        const a = ((h - m.getBearing()) * Math.PI) / 180;
        line.setAttribute('x2', String(p.x + r * Math.sin(a)));
        line.setAttribute('y2', String(p.y - r * Math.cos(a)));
        overlay.setAttribute('aria-valuenow', String(Math.round(h)));
      }
    }
    const headingAt = (event: PointerEvent): number | null => {
      const m = ports.map();
      if (!m) return null;
      const box = overlay.getBoundingClientRect();
      const x = event.clientX - box.left;
      const y = event.clientY - box.top;
      const p = m.project([from.lon, from.lat]);
      if (Math.hypot(x - p.x, y - p.y) < 12) return null;
      const to = m.unproject([x, y]);
      return initialBearing(from, { lat: to.lat, lon: to.lng });
    };
    let dragging = false;
    overlay.addEventListener('pointerdown', (event) => {
      dragging = true;
      overlay.setPointerCapture(event.pointerId);
      state.heading = headingAt(event) ?? state.heading;
      redraw();
    });
    overlay.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      state.heading = headingAt(event) ?? state.heading;
      redraw();
    });
    overlay.addEventListener('pointerup', () => {
      if (!dragging) return;
      dragging = false;
      if (state.heading !== null) void keepHeading(photo, state.heading);
    });
    overlay.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        state.heading = ((state.heading ?? 0) + (event.key === 'ArrowRight' ? 5 : 355)) % 360;
        redraw();
      } else if (event.key === 'Enter' && state.heading !== null) {
        event.preventDefault();
        void keepHeading(photo, state.heading);
      }
    });
    map.on('move', redraw);
    redraw();
    overlay.focus();
  }

  function endFacing() {
    if (!facing) return;
    ports.map()?.off('move', facing.redraw);
    facing.overlay.remove();
    facing = null;
  }

  async function keepHeading(photo: MinePhoto, heading: number) {
    endFacing();
    const rounded = Math.round(heading * 10) / 10 % 360;
    photo.heading = rounded;
    openCard(photo);
    try {
      const data = await fetch('/api/scout/mine', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: photo.id, heading: rounded }),
      }).then((r) => r.json());
      if (!data.ok) throw new Error(data.error);
    } catch (err) {
      delete photo.heading;
      popup?.remove();
      ports.notify(`Could not save that: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Marked dirty by anything that can change the stacks, and rebuilt on the
  // next frame the source is loaded for. Waiting on `sourcedata` alone missed
  // a zoom back to tiles already cached — no load, so no event, and the pins
  // stayed gone until the next pan.
  let dirty = true;
  const map = ports.map();
  const markDirty = () => {
    dirty = true;
    map?.triggerRepaint();
  };
  map?.on('sourcedata', (event) => {
    if (event.sourceId === MINE_SOURCE) markDirty();
  });
  map?.on('moveend', markDirty);
  // The pins shrink as you zoom out (see minePinSize). A variable on the
  // container rather than a transform: MapLibre owns each marker's transform.
  const sizePins = () => map?.getContainer().style.setProperty('--mine-size', `${minePinSize(map.getZoom())}px`);
  map?.on('zoom', sizePins);
  sizePins();
  map?.on('render', () => {
    if (!dirty || !map.getSource(MINE_SOURCE) || !map.isSourceLoaded(MINE_SOURCE)) return;
    dirty = false;
    refreshMarkers();
  });

  function syncHotspots() {
    // The fold is only up once the list has loaded.
    if (!$<HTMLElement>('fold-mine').hidden) renderFold();
    popup?.remove();
    if (visible()) markDirty();
    else refreshMarkers();
  }

  return { attach, consumeClick, syncHotspots };
}

/** Lazy only in the fold's grid. Inside a MapLibre marker or popup the
 *  browser's visibility check does not reliably fire, and the pin stays on
 *  its blurred placeholder — and a marker only exists while it is in view
 *  anyway. */
function thumb(photo: MinePhoto, lazy = false): HTMLImageElement {
  const img = document.createElement('img');
  img.src = photo.thumb;
  img.alt = '';
  img.loading = lazy ? 'lazy' : 'eager';
  img.decoding = 'async';
  return img;
}

function action(label: string, run: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', run);
  return button;
}

function readShown(): boolean {
  try {
    return localStorage.getItem(SHOWN_KEY) !== '0';
  } catch {
    return true;
  }
}
