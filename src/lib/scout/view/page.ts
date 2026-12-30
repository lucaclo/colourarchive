/**
 * Everything Scout does once the page has loaded.
 *
 * This was five thousand lines inside `scout.astro`, where nothing could reach
 * it: `tsc` does not look inside .astro files, no test can import one, and the
 * only way to exercise any of it was to open a browser. It is one function
 * because it genuinely is one — the map, the arithmetic and the panel are wired
 * together by a shared set of mutable variables, and the honest way to hold
 * those is a closure rather than a module-level `let` that any importer could
 * reach in and change.
 *
 * The parts that did *not* need that closure have been lifted out into the
 * modules beside this one — `palette`, `shading`, `format`, `session`,
 * `state`, `scout-api`, `dom`, and the feature islands that own their own DOM.
 * What is left here is the orchestration, which is the part that is genuinely
 * about how the pieces fit rather than about any one of them.
 *
 * Nothing runs at import time. The page calls `startScout()`, and the dynamic
 * `import('maplibre-gl')` inside it is what keeps the library in a chunk of its
 * own — see the note at that line.
 */

// Pinned to maplibre-gl v5, which ships one default export carrying
// everything (v6 moved to named exports with no default).
//
// Types only. The library itself is a megabyte of WebGL that this page used to
// pull into its own entry chunk — 1,186 kB of scout script, of which about
// fifty was scout. It now arrives through a dynamic `import()` below, which
// Rollup gives a chunk of its own, leaving this page's script at 145 kB.
//
// `import type` is what keeps that true: a value import here, or in any module
// this one reaches, silently drags the whole library back into the entry.
// `view/dome-layer.ts`, `shadow-layer.ts` and `terrain-shadows.ts` all take it
// the same way for the same reason.
import type MapLibre from 'maplibre-gl';
type MapLibreMap = MapLibre.Map;
type GeoJSONSource = MapLibre.GeoJSONSource;
type ColourExpression = MapLibre.DataDrivenPropertyValueSpecification<string>;

import {
  boundingBox,
  circleFeature,
  compassPoint,
  destination,
  distance,
  formatDistance,
  initialBearing,
  type LatLon,
} from '../geo';
import {
  EYE_FAR_PLANE_M,
  EYE_HEIGHT_M,
  EYE_PITCH_LEVEL,
  EYE_PITCH_MAX,
  EYE_TERRAIN_BIAS,
  EYE_TERRAIN_MAX_ZOOM,
  clampEyePitch,
  degreesPerPixel,
  eyeTileZoom,
  lookTarget,
  nextTerrainBias,
  pixelsPerMetre,
  turnHead,
  type EyePose,
  type TileZoomFunction,
} from '../eye-camera';
import { SUN_ALTITUDE, shadowBearing, shadowLengthRatio, sunPosition, type SunSample } from '../sun';
import {
  BUILDING_EDGE_COLOUR,
  contrastOverrides,
  pastelHidden,
  pastelUnpatterned,
  pastelIconless,
  pastelMix,
  pastelOverrides,
  placeLabelLayers,
  ONE_NAME,
  satelliteOverrides,
  treeColours,
  daylightWash,
  directionalIntensity,
  extrusionLightColour,
  lightPosition,
  shadowColour,
  skyColour,
  sunlightColour,
} from '../basemap';
import {
  domePath,
  domePosition,
  domeRadiusFor,
  dotStride,
  hourMarks,
  splitAtHorizon,
} from '../dome';
import { decodePlanAgain, decodeScoutLink, encodeScoutLink, wallClockToInstant, type LinkLens, type PlanAgain } from '../share';
import { sameLightAhead } from '../relight';
import { ARCHIVE_SOURCE, parseSharedFeed, sharedNear, type SharedFeed } from '../sources/archive';
import {
  addProof,
  addSpot,
  addVisit,
  closestVisit,
  describeFrame,
  formatVisitDate,
  indexOfSpot,
  mergeProofs,
  readPhoto,
  readProof,
  readSpots,
  removeSpot,
  updateSpot,
  MAX_OUTCOME,
  MAX_PHOTOS,
  MAX_PROOFS,
  type LightProof,
  type SavedSpot,
  type SpotFrame,
  type SpotPhoto,
  type SpotVisit,
} from '../spots';
import { crossCheckProof } from '../proof-check';
import { PHOTO_SEARCH_RADIUS_M, type RawPhoto } from '../sources/types';
import { photographerCount, toHotspots } from '../sources/photo-client';
import { isLandmark, placeNameFor, type NamedPlace } from '../place-names';
import { shortPlaceName } from '../short-name';
import { DemUploadError, elevationWithOverride, parseGeoTiffDem } from '../dem-upload';
import { removeUpload, saveUpload, uploadsFor, type StoredDem } from './dem-store';
import { shootPlan } from '../report';
import {
  BoundsGrid,
  boundsOverlap,
  buildingHeight,
  castPrisms,
  terrainReach,
  castShadow,
  castShadows,
  convexHull,
  heightIsEstimated,
  maxShadowLength,
  buildingSetSignature,
  padBounds,
  ringBounds,
  ringIntersects,
  shadowCeilingAt,
  squareFootprint,
  type Bounds,
  type Ring,
} from '../shadows';
import { ShadowGeometry, createShadowLayer, type ShadowLayer } from './shadow-layer';
import { WindowGeometry, createWindowLayer, footprintSeed } from './window-layer';
import { nightCameraConstraintsFor } from './night-camera';
import { isAfterDark, lightWord, morningRows, nextLight, phaseRows, readableTitle } from '../glance';
import { monthGrid, monthTitle, shiftMonth } from '../calendar';
import { bearingsFor, skyDays, skyMarks, type ModelCloud, type SkyEvent, type SkyMark } from '../sky-week';
import { disablePush, enablePush, isMuted, pushOn, pushSupported, syncPush, testPush, toggleMuted } from './push-client';
import { keptOrder, lightSpots, lightWords, type NextLight } from '../kept-light';
import { spotKey } from '../push-plan';
import { knownPicture, satellitePicture } from './kept-picture';
import { directionsUrl, onApple } from '../directions';
import {
  MINUTES_PER_DAY,
  PHASE_LABEL,
  clockMinute,
  describeLightWindows,
  describeNextChange,
  formatClock,
  formatDayLabel,
  formatDuration,
  formatMinute,
  formatShadowRatio,
  formatZoneAbbreviation,
  isoDateIn,
  scoutDay,
  shadeOverlayGradient,
  shiftIsoDate,
  sunEventRows,
  twilightRows,
  zonedNoon,
  type ScoutDay,
  type SunEventRow,
} from '../daylight';
import {
  MOON_PHASE_LABEL,
  MOONRISE_ALTITUDE,
  moonIllumination,
  moonPosition,
  moonTimes,
  moonTrack,
  moonlightNote,
  type MoonSample,
} from '../moon';
import { aodAt, type AirReport } from '../air';
import {
  CORE_RISE_ALTITUDE,
  coreNight,
  bestCoreNights,
  corePosition,
  coreTrack,
  type CoreNight,
  type CoreSample,
} from '../galactic';
import { lightPollutionZoneAt, ZONE_COUNT, type LightPollutionField } from '../light-pollution';
import { loadLightPollution } from './light-pollution-loader';
import {
  airmass,
  constellationLines,
  CONSTELLATION_NAME,
  FIELD_STAR_MAG_SPREAD,
  FIELD_STAR_MIN_MAG,
  galacticBandBrightness,
  galacticFieldPositions,
  galacticFieldStars,
  galacticPlane,
  limitingMagnitude,
  prominentConstellations,
  reddenForAirmass,
  starAlpha,
  starColour,
  starPositions,
  starVisibility,
  twinkle,
  type ConstellationEdge,
  type FieldStar,
  type Star,
} from '../stars';
import { describeSeeingPoint, seeingAt, type SeeingForecast } from '../seeing';
import {
  RESOLUTIONS,
  frameTheCore,
  inFrameWindows,
  pixelPitchMm,
  trailLimit,
} from '../astrophoto';
import { bracketingSolstices, seasonEvents, seasonName } from '../almanac';
import {
  buildBuildingGrid,
  buildSkyline,
  lightWindows,
  mergeHorizon,
  nearbyBuildings,
  nextChange,
  obstructionAt,
  type BuildingGrid,
  type LightWindow,
  type Skyline,
} from '../skyline';
import { compareSpots, litMinutesAhead } from '../lighting';
import {
  elevationAt,
  terrainFacets,
  terrainHorizon,
  terrainShadowAt,
  type HeightField,
} from '../terrain';
import {
  aerosolFor,
  chromaticityToSrgb,
  precipitableWater,
  readLight,
  spectralLight,
} from '../atmosphere';
import {
  DomeGeometry,
  createDomeLayer,
  mergeDomeGeometry,
  type DomeGeometryData,
  type DomeVertex,
  type RGBA,
} from './dome-layer';
import { createTerrainShadows, type TerrainShadows } from './terrain-shadows';
import { doneOn } from '../../ui/done';
import { scrubTo, tick, type Scrub } from '../../ui/haptics';
import { growFrom } from '../../ui/grow-from';
import { DESPIKED_TERRAIN_PROTOCOL, registerDespikedTerrainProtocol } from './terrain-protocol';
import { SATELLITE_TILES, registerSatelliteProtocol } from './satellite-protocol';
import { loadStars } from './stars-loader';
import {
  cloudStructure,
  blockingCover,
  directLightFractionFor,
  horizonReading,
  horizonSampleDistanceM,
  hourAt,
  lightQuality,
  stalenessNote,
  summariseHour,
  weatherCondition,
  type WeatherReport,
} from '../weather';
import {
  APERTURES,
  FOCAL_LENGTHS,
  SENSORS,
  depthOfField,
  describeLens,
  describeFrameSize,
  sensorShortName,
  frameSizeAt,
  PERSON_HEIGHT_M,
  fieldOfView,
  frameAxis,
  frameOffsetToSky,
  frameWedge,
  sensorByKey,
  type Orientation,
  type SkyTarget,
} from '../frame';
import { lineOfSight, profileGeometry, type LineOfSight } from '../profile';
import {
  BASE_SHUTTER_SPEEDS_S,
  FILTER_STOPS,
  describeFilter,
  longExposureNotes,
  parseFilter,
  countdownAfter,
  formatCountdown,
  formatExposureDuration,
  formatShutterSpeed,
  ndExposureSeconds,
  startCountdown,
  type Countdown,
} from '../exposure';
import { TIMELAPSE_FRAME_RATES, TIMELAPSE_INTERVALS_S, formatStorage, timelapse } from '../timelapse';
import {
  fetchAirQualityDirect,
  fetchForecastDirect,
  fetchHistoricalWeatherDirect,
  fetchHorizonPairDirect,
  fetchModelCloud,
  fetchExposureDirect,
  fetchPhotosDirect,
  fetchSpaceWeatherDirect,
} from '../browser/sources';
import { formatSettings, type ExposureSettings } from '../sources/exif';
import { $, markerElement, on } from './dom';
import {
  LAYER_TOGGLES,
  defaultLens,
  defaultShown,
  defaultSlab,
  defaultTarget,
  themeOf,
  type Basemap,
  type Lens,
  type PlaceLabel,
  type Shown,
  type SightTarget,
  type Slab,
  type ViewMode,
} from './state';
import { WIDTH, inkColour, liftColour, rgbOf } from './palette';
import { buildingFill, DRAWN_IN_3D, shadowDarkness, shadowFade, windowStyle } from './shading';
import { mappedTreesIn } from './tree-client';
import { scatterTrees, treeJitter, treeParts, type ScatterArea, type Tree } from '../trees';
import { bearingLabel, formatCoords, moonDiscPath, shadowCaveat } from './format';
import {
  SPOTS_KEY,
  STORE_KEY,
  readSession,
  writeSession,
  type SavedView,
} from './session';
import { getScoutJson, type Place } from './scout-api';
import { createSearchBox } from './search-box';
import { pace } from './pacing';
import { sunHereLabel, sunHereSpans, sunTickGradient, sunTicks, type SunSpan } from '../sun-here';
import { keyMoments, stepTime } from '../time-keys';
// Alignment, aurora, go-tonight, sweep-export, month-grid and ar-camera are
// all loaded lazily — see `lazyFoldPanel` and each construction site below —
// so only their types are imported here.
import type { AlignmentPanel, HorizonReading } from './alignment-panel';
import { createGapPanel } from './gap-panel';
import { createMineLayer } from './mine';
import { initToolTabs } from './tool-tabs';
import { initSections } from './sections';
import { skyGround, skyGroundKey } from '../sky-ground';
import type { ColourGap } from '../../gaps';
import { createTidePanel, type TideApiResponse } from './tide-panel';
import type { GoTonightPanel, GoTonightPair } from './go-tonight-panel';
import type { AuroraPanel } from './aurora-panel';
import type { MeteorPanel } from './meteor-panel';
import { createOfflineWarm } from './offline-warm';
import { createPlanPanel, PLAN_SOURCE } from './plan-panel';
import type { MonthGridView } from './month-grid';
import type { ArCameraView } from './ar-camera';
import { createInfoTips } from './infotip';
import { createGlossary } from './glossary';
import { bindNightVisionPeek, nightVisionOn, setNightVision } from '../../night-vision';
import { kitFocalLengths, readKit, type KitEntry } from '../kit';
import { SHARPNESS_LABEL, circleOfConfusionMm, readSharpness, sharpWhere } from '../sharpness';
import { FILM_STOCKS, correctExposure, filmStock, formatStops } from '../reciprocity';
import { describeStack, groundNearPoint, planStack, stackText, type GroundNear, type StackPlan } from '../stack';
import { FOCUS_INFINITY_M, axisTicks, describeSplit, distanceX, dofSplit, focusToSlider, roundFocus, sliderToFocus, zoneX } from '../dof-diagram';
import { distanceUnits, formatHeight, formatLength, readDistanceUnits, setDistanceUnits } from '../units';
import { createFirstVisitOrientation } from './orientation';
import { mountSpace, spaceShows } from './space';

/** Wire the page up. Called once, from the bootstrap in `scout.astro`. */
export async function startScout(): Promise<void> {
  // The galaxy round the globe, behind the map's transparent canvas.
  const haze = document.getElementById('scout-space-haze');
  const stars = document.getElementById('scout-space');
  const spaceView = haze instanceof HTMLCanvasElement && stars instanceof HTMLCanvasElement ? mountSpace(haze, stars) : null;

  /**
   * True in the published build, which has no API of its own.
   *
   * Baked in at build time rather than probed at runtime: a static host answers
   * an unknown /api/ path with its 404 page, so a probe would have to tell an
   * HTML error body from a JSON one and would get it wrong the first time the
   * Mac's server was merely slow. One flag, two known arrangements.
   */
  const STATIC = import.meta.env.PUBLIC_STATIC === 'true';
  // Issue #142: kept-spot notifications (see renderPush). Declared up here
  // because renderKept runs during start-up.
  const PUSH = pushSupported(STATIC);
  let pushReady = false;
  let pushEnabled = false;

  /* ── Sources and layers ──────────────────────────────────────────────── */

  const RING_SOURCE = 'scout-radius';
  const SUN_SOURCE = 'scout-sun';
  const MOON_SOURCE = 'scout-moon';
  const SHADOW_SOURCE = 'scout-shadows-src';
  const SLAB_SOURCE = 'scout-slab-src';
  const WASH_SOURCE = 'scout-daylight-src';
  const TERRAIN_SOURCE = 'scout-terrain';
  const SATELLITE_SOURCE = 'scout-satellite';
  const PHOTO_SOURCE = 'scout-photos-src';
  const FRAME_SOURCE = 'scout-frame-src';
  /** A past visit's own frame, overlaid dimmed alongside the live one — #60. */
  const GHOST_FRAME_SOURCE = 'scout-ghost-frame-src';
  const SIGHT_SOURCE = 'scout-sight-src';

  /** OpenMapTiles only carries building footprints from z14. */
  const BUILDING_MIN_ZOOM = 14;
  /** Trees appear a step closer in than buildings: below this a tree is a
   *  pixel, and five thousand of them are overdraw for nothing. */
  const TREE_MIN_ZOOM = 14.5;
  const TREE_SOURCE = 'scout-trees';
  /** Metres round the middle of the view that trees are gathered in. */
  const TREE_REACH_M = 700;
  /** The gathering box snaps out to this world grid (degrees, ~550 m), so a
   *  small pan keeps the same trees instead of sliding the edge through them. */
  const TREE_SNAP = 0.005;
  /** Most trees drawn at once. Each is three extruded shapes plus a shadow,
   *  so a phone gets fewer. Mapped trees are counted first. */
  const TREE_BUDGET = matchMedia('(pointer: coarse)').matches ? 500 : 1200;
  const MAX_SHADOW_BUILDINGS = 4000;
  /**
   * How far out a building can still put a point in shade — `buildSkyline`'s
   * own default, named here because three separate things now have to agree
   * about it: which footprints are kept for the pin, which are gathered for a
   * hotspot, and how much of the map must have been collected before either
   * answer can be trusted.
   */
  const SKYLINE_RADIUS_M = 1500;

  /**
   * A hotspot's colour is what the light is doing there, right now.
   *
   * Four states and not two, because the pin is the only part of the join most
   * people will ever read. Gold is direct sun; blue is the sun up and something
   * in the way; slate is the sun down, which is not the same finding as shade
   * and must not look like it. The original flat cyan is kept for a spot whose
   * light has not been computed — it is the one colour here that asserts
   * nothing, which is exactly right for "we have not worked this one out".
   *
   * All four are light enough to carry the count in dark text.
   */
  const HOTSPOT_COLOUR = [
    'case',
    ['!', ['coalesce', ['get', 'known'], false]],
    '#6fc3f0',
    ['coalesce', ['get', 'lit'], false],
    '#f6c67e',
    ['coalesce', ['get', 'sunUp'], false],
    '#7fa8c4',
    '#94a0ad',
  ] as unknown as ColourExpression;

  const STYLES = {
    light: 'https://tiles.openfreemap.org/styles/liberty',
    dark: 'https://tiles.openfreemap.org/styles/dark',
  } as const;

  /** The sun altitude the empty globe is lit at, before any place is chosen. */
  const WELCOME_ALTITUDE = 35;

  /**
   * Satellite is the light vector style with imagery slid underneath and the
   * style's own ground fills switched off — so it comes out as a hybrid, with
   * real roads and labels over real ground, rather than as a bare photograph you
   * cannot navigate. The imagery is Esri's, which is free to use with the
   * attribution below and needs no key, like everything else here. Its tiles
   * come through `satellite-protocol.ts` (`SATELLITE_TILES`), which fills the
   * places Esri has no imagery at a zoom from the zoom above instead of
   * showing its grey "Map data not yet available" square.
   */
  /** Source layers whose fills would cover the imagery. */
  const GROUND_LAYERS = new Set(['landcover', 'landuse', 'park', 'water', 'waterway', 'aeroway']);

  /* ── State ───────────────────────────────────────────────────────────── */

  let centre: LatLon | null = null;
  let label: PlaceLabel = { name: '', detail: '' };
  let timeZone = 'UTC';
  let radiusKm = 10;
  let styleReady = false;
  let basemap: Basemap = 'light';
  let view: ViewMode = '2d';
  /** Standing at the pin (see "Stand here"): the camera to go back to, and
   *  what undoes the standing setup. Up here because terrain, taps and
   *  moveend all ask about them. */
  let eyeView: { bearing: number; pitch: number; zoom: number; center: MapLibre.LngLatLike; view: ViewMode } | null = null;
  let eyeCleanup: (() => void) | null = null;
  /** True during a look-around drag while standing. */
  let eyeDragging = false;
  let day: ScoutDay | null = null;
  /** Minutes into the solar day — the slider's unit. */
  let minute = 720;
  /** The pastel palette's last applied mix, and the glass tone's — declared up
   *  here because `style.load` can reach both before the code beside them runs. */
  let lastPastel = -1;
  let glassMix = 1;
  /** The date being scouted, as `YYYY-MM-DD` where the place is. */
  let isoDate = '';
  let moonSamples: MoonSample[] = [];
  /**
   * The core's path across the night that *follows* the chosen date.
   *
   * Sampled more coarsely than the sun and the moon because nothing indexes
   * into it — the slider does not scrub the core, and the arc is a shape rather
   * than a timeline. Built only while the layer is on: it is off by default and
   * costs a track nobody asked for on every date change otherwise.
   */
  let coreSamples: CoreSample[] = [];
  /**
   * The bundled star catalogue and its computed stick figures.
   *
   * Fetched once, lazily, on the first time the layer is switched on — most
   * sessions never open it, and the catalogue is a real (if small) network
   * request. `starEdges` is derived from `starCatalog` once and reused every
   * frame: the constellations a star belongs to do not change with the time
   * slider, only where they currently sit does.
   */
  let starCatalog: Star[] | null = null;
  let starEdges: ConstellationEdge[] | null = null;
  /** The faintest magnitude actually present in whatever catalogue loaded —
   *  read off the data rather than duplicating `fetch-bright-stars.ts`'s own
   *  MAG_LIMIT as a second constant here, which is exactly the kind of two
   *  numbers-that-must-agree-and-don't this project keeps single sources of
   *  truth to avoid. Regenerate the catalogue at a different limit and this
   *  follows it with no edit needed here. */
  let starCatalogLimit = 4.0;
  let starsLoading: Promise<void> | null = null;
  /** True once a fetch has come back with nothing — a blocked request, a
   *  static Drop deploy with no `public/data/` asset, whatever the cause.
   *  Distinct from "still loading": the panel says something different for
   *  each, rather than the layer just silently doing nothing forever. */
  let starsUnavailable = false;

  /** The unresolved-starlight scatter behind the catalogue, generated once
   *  from a fixed seed and reused every frame — see `galacticFieldStars`. */
  let fieldStars: FieldStar[] | null = null;
  /**
   * Where the catalogue stars actually visible on the dome last landed, for
   * tap-to-identify — see `findTappedStar`. Rebuilt every time the star
   * layer redraws (same cadence as everything else about it), so a tap
   * always tests against what is genuinely on screen right now rather than
   * a stale frame's positions.
   */
  let visibleStars: Array<{ star: Star; point: { lon: number; lat: number; altitudeM: number } }> = [];
  const FIELD_STAR_COUNT = 1400;
  const FIELD_STAR_SEED = 20260819;
  /** Below this magnitude a star is bright enough to earn the additive
   *  bloom pass, roughly the naked-eye first-magnitude stars — 1.5 rather
   *  than 1.2 so the bloom, the one deliberately non-physical flourish in
   *  this whole pass, reaches a few more of the stars actually worth making
   *  radiant instead of just the handful brightest of the bright. */
  const HALO_MAG_THRESHOLD = 1.5;
  /**
   * A presentation-only lift applied to how *visible* the night sky's own
   * layers are — point size, halo size, and the band and field stars'
   * opacity — never to a star's magnitude, colour index or the airmass and
   * moonlight maths that turn those into its actual alpha. A phone screen
   * at arm's length in a lit room is a dimmer, lower-contrast instrument
   * than a dark-adapted eye under a real sky, and this is the difference
   * made up for that — the same star still outshines the same neighbour by
   * the same margin, just at a size that reads on the screen it is
   * actually being looked at on.
   */
  const NIGHT_VISIBILITY_BOOST = 1.35;
  /** Whether a twinkle repaint is already queued, so a render that finds
   *  stars still on screen doesn't stack up duplicate timers. */
  let twinkleScheduled = false;

  /** `shown.stars` as of the previous `updateDome`, so the moment it flips
   *  false→true can be told apart from every frame after — see
   *  `starsFadeStart`. */
  let starsWereShown = false;
  /** `performance.now()` from the instant stars most recently turned on, or
   *  null once they're off. The whole catalogue used to snap in at full
   *  brightness the instant the mode's time-jump landed on a dark moment —
   *  jarring next to the eased camera and basemap wash either side of it —
   *  so `updateDome` ramps every star-related alpha up from here over
   *  `STAR_FADE_MS` instead of drawing them at full strength immediately. */
  let starsFadeStart: number | null = null;
  const STAR_FADE_MS = 900;

  /**
   * Keeps the sky repainting on its own while stars are visibly twinkling,
   * without needing to be wired into every place stars can turn on or off.
   * Each call that actually draws stars asks for one more turn of this;
   * once a render's early-out paths are taken instead — daylight, the mode
   * switched off, the moon washing everything out — nothing asks again and
   * the loop lapses on its own.
   */
  function scheduleTwinkleFrame(): void {
    if (twinkleScheduled || prefersReducedMotion()) return;
    twinkleScheduled = true;
    // ~16fps: real atmospheric scintillation is a slow shimmer, not fast
    // enough to need a full 60fps repaint budget spent chasing it.
    setTimeout(() => {
      twinkleScheduled = false;
      if (shown.stars) invalidate({ dome: true });
    }, 60);
  }

  function ensureStarsLoaded(): Promise<void> {
    if (starCatalog) return Promise.resolve();
    if (!starsLoading) {
      starsLoading = loadStars().then((stars) => {
        if (!stars || !stars.length) {
          starsUnavailable = true;
          invalidate({ dome: true });
          return;
        }
        starCatalog = stars;
        starEdges = constellationLines(stars);
        starCatalogLimit = stars.reduce((max, s) => Math.max(max, s.mag), -Infinity);
        invalidate({ dome: true });
      });
    }
    return starsLoading;
  }

  /**
   * Where the core will be at the best moment of the coming night.
   *
   * Kept because the "At the core" button aims at a moment that has not
   * happened, unlike the sun and moon buttons which aim at the slider's own
   * minute. Null when the core never clears the horizon, and the button then
   * has nothing to do — which is the honest answer at Tromsø.
   */
  let coreAim: { azimuth: number; altitude: number; declination: number } | null = null;
  /**
   * The night the core fold last computed, kept so turning the camera does not
   * recompute it.
   *
   * `coreNight` is three interval sweeps over twenty-four hours plus a peak
   * scan — well over a thousand trigonometric solves — and it depends on the
   * place, the date and nothing else. The aim slider fires faster than the
   * screen refreshes, and putting that behind it would stick the slider for the
   * sake of an answer that cannot have changed.
   */
  let coreNightCache: { night: CoreNight; window: { from: Date; to: Date } } | null = null;
  let weather: WeatherReport | null = null;
  /** The aerosol column over the pin, when the air-quality host answered. */
  let air: AirReport | null = null;
  /**
   * Seeing and transparency near the pin, when 7Timer answered — issue #47.
   * Location-keyed rather than date-keyed like the weather, since it is
   * fetched once per pin and read against whatever night is being planned;
   * `seeingKey` remembers which coordinate it is for, so `loadSeeing` can
   * skip a call that would only fetch the same three days again.
   */
  let seeingForecast: SeeingForecast | null = null;
  let seeingKey: string | null = null;
  /**
   * The bundled light-pollution raster — issue #46. One static asset for the
   * whole session rather than a per-pin fetch, since `loadLightPollution`
   * itself caches the decode; this just remembers whether it has resolved
   * yet so `renderCoreDay` has something to sample.
   *
   * Kicked off here rather than on the first pin — a global asset has no
   * pin to wait for, and starting the fetch now means it is very likely
   * already decoded by the time anyone reaches the core panel, rather than
   * racing it. `renderCoreDay` reads whatever `lightPollutionField` holds at
   * the moment it runs; this callback exists only to redraw the panel if it
   * was already showing an answer computed before the raster arrived.
   */
  let lightPollutionField: LightPollutionField | null = null;
  void loadLightPollution().then((field) => {
    lightPollutionField = field;
    if (coreNightCache) renderCoreDay();
  });
  /**
   * The forecast where the sunrise or sunset light passes low over the ground —
   * three hundred kilometres away, in the sun's own direction. Kept beside the
   * pin's forecast rather than merged into it, because they are answers to
   * different questions and the panel says which is which.
   */
  let horizonGate: WeatherReport | null = null;
  /** Which event the gate above was fetched for, so it is refetched when it flips. */
  let gateEvent: 'sunrise' | 'sunset' | null = null;
  let gateBearing = 0;
  let skyline: Skyline | null = null;
  let spotWindows: ReturnType<typeof lightWindows> = [];
  /** The pin's direct sun, merged out of `spotWindows`: the tile's words and the bar's ticks. */
  let sunSpans: SunSpan[] = [];
  /** Tomorrow morning's rows, shown in place of today's once it's dark. */
  let tomorrowRows: SunEventRow[] = [];
  /** The day's main rows, kept for the glance and the half-day filter. */
  let eventRows: SunEventRow[] = [];
  /** "All times" pressed: show the whole day, not just the half still ahead. */
  let allTimes = false;
  /** "All" pressed under Best right now: eight rows instead of three. */
  let bestAll = false;
  /** The missing Flickr key has been logged once this visit. */
  let flickrKeyNoted = false;
  let terrainShadows: TerrainShadows | null = null;
  /** The last solved sightline, kept so the chart and the panel agree. */
  let sight: LineOfSight | null = null;

  // Mutated in place by the restore, which merges a stored session over them —
  // see `state.ts` for why each of these arrives from a function.
  const shown: Shown = defaultShown();
  const slab: Slab = defaultSlab();
  const lens: Lens = defaultLens();
  const target: SightTarget = defaultTarget();

  /* ── Map ─────────────────────────────────────────────────────────────── */

  const msgEl = $<HTMLDivElement>('mapmsg');
  type MessageKind = 'none' | 'not-painted' | 'no-webgl' | 'basemap';
  let messageKind = 'none' as MessageKind;

  // A note, not an alarm: the title alone in the corner, the reason behind a
  // tap, and a close that holds for the rest of the visit. A problem that
  // doesn't stop the page (a tile source down, a slow first frame) also
  // folds itself away after a while; no WebGL stays, since nothing draws.
  const dismissedKinds = new Set<MessageKind>();
  const msgToggle = $<HTMLButtonElement>('mapmsg-toggle');
  const msgBody = $<HTMLElement>('mapmsg-body');
  let msgTimer = 0;
  const MESSAGE_FADES_MS = 9000;

  function showMapMessage(kind: typeof messageKind, title: string, body: string) {
    if (dismissedKinds.has(kind)) return;
    messageKind = kind;
    $('mapmsg-title').textContent = title;
    msgBody.textContent = body;
    msgBody.hidden = true;
    msgToggle.setAttribute('aria-expanded', 'false');
    msgEl.hidden = false;
    clearTimeout(msgTimer);
    if (kind !== 'no-webgl') {
      msgTimer = window.setTimeout(() => {
        // Not while someone is reading it.
        if (msgBody.hidden && !msgEl.matches(':hover, :focus-within')) clearMapMessage(kind);
      }, MESSAGE_FADES_MS);
    }
  }
  function clearMapMessage(only?: typeof messageKind) {
    if (only && messageKind !== only) return;
    messageKind = 'none';
    msgEl.hidden = true;
    clearTimeout(msgTimer);
  }
  msgToggle.addEventListener('click', () => {
    const open = msgBody.hidden;
    msgBody.hidden = !open;
    msgToggle.setAttribute('aria-expanded', String(open));
    if (open) clearTimeout(msgTimer);
  });
  $('mapmsg-close').addEventListener('click', () => {
    dismissedKinds.add(messageKind);
    clearMapMessage();
  });


  // The map is optional. Everything else on this page — the search, the sun
  // times, the slider — is arithmetic, and works perfectly well without a GPU.
  let map: MapLibreMap | null = null;
  /** Follows the page's metres-or-feet setting (issue #159). */
  let scaleControl: maplibregl.ScaleControl | null = null;

  /**
   * The library, fetched as its own chunk rather than as part of this page.
   *
   * What the split buys is the chunk boundary, not a change of order. A
   * top-level `await` in a module script — which is what Astro emits here —
   * suspends everything written below it, and everything below it is the whole
   * page, so this still finishes before the search box is wired up. The gains
   * are that the megabyte is now a separate, content-hashed file that survives
   * every edit to this page, and that no other route pays for it at all.
   *
   * Letting the search and the sun times run *while* it is in flight is a
   * different change: it needs the map's setup separated from the arithmetic's,
   * which is what breaking this script into modules is for (#17).
   *
   * Named `maplibregl` deliberately. Every `new maplibregl.Map(...)` and
   * `maplibregl.MercatorCoordinate` below this line is the same call it was
   * before the split, and a rename would have been seven chances to miss one.
   */
  const maplibregl = (await import('maplibre-gl')).default;
  registerDespikedTerrainProtocol(maplibregl);
  registerSatelliteProtocol(maplibregl);

  // Asking MapLibre for the map is the WebGL test: it throws when no context
  // can be had. A separate probe canvas cost 360 ms of a cold load in
  // SwiftShader, and its context was never released, so the page held two.
  try {
    map = new maplibregl.Map({
      container: 'map',
      style: STYLES.light,
      center: [0, 25],
      zoom: 1.4,
      // Above MapLibre's default of 60 — the everyday 3D view only asks for
      // 55, but Milky Way mode leans much further toward the horizon than
      // that, close enough to it that the ground shrinks to a thin band and
      // the sky genuinely dominates the screen, the way looking up actually
      // feels. 90 would be looking exactly along the ground. This is a global
      // ceiling — MapLibre's own dragRotate could in principle push the
      // everyday terrain-on 3D view this steep too — but free-look is the
      // view that actually lives up here and it turns terrain off entirely
      // (see enableFreeLook), which is what the z-fighting this used to sit
      // just under 85 for was ever about.
      maxPitch: 88,
      // The light-pollution raster (issue #46) is not a map source — it is
      // sampled from a bundled PNG, never drawn as a layer — so it has no
      // other way into this control. CC BY-NC 4.0 requires attribution;
      // this is where every other data credit already surfaces.
      attributionControl: {
        compact: true,
        customAttribution:
          'Light pollution: World Atlas of Artificial Night Sky Brightness (Falchi et al. 2016), CC BY-NC 4.0',
      },
      // Kept so the view can be exported as an image — see "Save as an image".
      //
      // Nested, because MapLibre v5 moved the WebGL context attributes under
      // `canvasContextAttributes`. Passed at the top level — where it used to
      // live, and where this page was still passing it — it is silently
      // ignored, and the export comes back as an empty frame with no error to
      // say why. Nothing warns about an unknown map option.
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
  } catch {
    map = null;
    document.querySelector('#map canvas')?.remove();
  }
  if (!map) {
    showMapMessage(
      'no-webgl',
      'No map in this browser',
      "The map needs WebGL, which this browser has switched off (embedded preview panes, " +
        "VS Code’s Simple Browser for one, often do). Open Scout in Chrome, Safari or Firefox " +
        'to see it. Everything else here works.',
    );
  } else {
    scaleControl = new maplibregl.ScaleControl({ unit: 'metric' });
    map.addControl(scaleControl, 'bottom-right');
    // Out at the whole globe the scale can't measure the screen and prints
    // "NaN m". Hide it until there's a distance to show. Looked up each time:
    // standing removes the control and a later add builds a new element.
    const scaleSays = () => {
      const bar = map?.getContainer().querySelector<HTMLElement>('.maplibregl-ctrl-scale');
      if (bar) bar.style.visibility = /NaN/.test(bar.textContent ?? '') ? 'hidden' : '';
    };
    map.on('move', scaleSays);
    map.once('idle', scaleSays);
    /**
     * Start the credit folded.
     *
     * `compact: true` above already asks MapLibre for the ⓘ form, but compact
     * still *opens* on load, and on a 375px screen that is a 355px bar of source
     * names lying across the map. The bottom of the screen has no room to put it
     * — sheet to timebar is an 8px gap — so it sits under the tools instead, and
     * folded it is a marked button one tap from the same text.
     *
     * Not hidden and not removed: this project does not show other people's work
     * without their name on it, and that applies to whoever surveyed the roads
     * as much as to whoever made the photographs.
     */
    // It started open on anything wider than a phone, "because there it costs
    // nothing". It did cost something: on a desktop it opened as a 1,270 px bar
    // of source names across the middle of the map. Folded everywhere now,
    // still one tap from the full credit.
    //
    // MapLibre opens it again by itself: the compact form is only switched on
    // once a source brings its credit, which is after `load`. So it is folded
    // whenever MapLibre opens it, until someone opens it by hand.
    const credit = map.getContainer().querySelector<HTMLElement>('.maplibregl-ctrl-attrib');
    if (credit) {
      let byHand = false;
      credit.addEventListener('pointerdown', () => { byHand = true; }, { once: true });
      credit.addEventListener('keydown', () => { byHand = true; }, { once: true });
      const fold = () => {
        if (byHand) return watcher.disconnect();
        if (credit.classList.contains('maplibregl-compact-show')) credit.classList.remove('maplibregl-compact-show');
      };
      const watcher = new MutationObserver(fold);
      watcher.observe(credit, { attributes: true, attributeFilter: ['class'] });
      fold();
    }
    watchForFirstPaint(map);

    // The space round the globe is only worth its memory while it shows.
    if (spaceView) {
      const m = map;
      /* Up close MapLibre's globe can leave a strip of the canvas unpainted
         along the bottom edge (it measured 30 px by 970 under the tab bar at
         z12 with the sidebar's padding), and the haze's navy showed through
         as a black bar. While no space shows the haze takes the land colour
         instead, so a gap reads as ground. Not while the night
         dims the ground: that look is the navy showing through on purpose. */
      const hazeBox = haze instanceof HTMLElement ? haze : null;
      const shows = () => {
        const box = m.getContainer();
        return spaceShows(m.getZoom(), box.clientWidth, box.clientHeight, (x, y) =>
          m.transform.isPointOnMapSurface(new maplibregl.Point(x, y)));
      };
      let showing = true;
      const check = () => {
        showing = shows();
        spaceView.setVisible(showing);
        if (!hazeBox) return;
        const ground = !showing && m.getLayer('background') ? m.getPaintProperty('background', 'background-color') : null;
        const opacity = ground ? m.getPaintProperty('background', 'background-opacity') : null;
        hazeBox.style.backgroundColor = typeof ground === 'string' && (opacity == null || opacity === 1) ? ground : '';
      };
      // While it moves, not once it stops: zooming out would show land colour
      // round the globe until the fingers lift.
      m.on('move', () => { if (shows() !== showing) check(); });
      m.on('resize', check);
      m.on('styledata', check);
      check();
    }
  }

  // A handle on the internals, in development only. The diagnostics endpoint
  // this replaces reported to the server on a timer whether anyone was looking
  // or not; this costs nothing, ships nothing to production, and is there when
  // a shadow percentage looks wrong and you need to know what the field under it
  // actually covers.
  if (import.meta.env.DEV) {
    Object.assign(window as unknown as Record<string, unknown>, {
      scout: {
        map: () => map,
        state: () => ({
          centre,
          radiusKm,
          minute,
          isoDate,
          timeZone,
          view,
          basemap,
          shown,
          // Issue #46: the raster's own answer at the pin, read the same way
          // `renderCoreDay` does, so a smoke test can check the real asset
          // decoded and classified correctly rather than trusting the unit
          // tests' hand-built fixture to also describe the shipped PNG.
          lightPollutionZone:
            centre && lightPollutionField ? lightPollutionZoneAt(lightPollutionField, centre.lon, centre.lat) : null,
          // Issue #60: the ghost's own bearing, distinct from the live lens's
          // — a smoke test can then turn the camera and confirm the ghost
          // held its ground rather than following.
          ghostFrame,
        }),
        terrain: () => terrainShadows?.state(),
        // What is actually being cast, which is the only honest scale for a
        // timing run: the count of buildings in the vector tiles says nothing
        // about how many survived the collection box, and a measurement taken
        // before the set finished populating reads as a speed-up.
        shadows: () => ({ castable: castable.length, stats: shadowStats, pinShade: { ...pinShade } }),
        // The join, as numbers: what each hotspot's light was computed to be at
        // the minute the slider is on, and what it was computed *from*. The
        // basis is the half worth checking — a spot outside the collected box
        // has no buildings and must not be reported as though it had.
        spots: () =>
          hotspots.map((spot, index) => ({
            id: spot.id,
            count: spot.count,
            at: spot.at,
            distanceM: centre ? Math.round(distance(centre, spot.at)) : null,
            lit: spotLitAt(index, Math.min(Math.max(minute, 0), 1439)),
            litMinutesAhead: spotLights[index]
              ? litMinutesAhead(spotLights[index].windows, Math.min(Math.max(minute, 0), 1439))
              : null,
            windows: spotLights[index]?.windows.length ?? 0,
            buildingsKnown: spotLights[index]?.buildingsKnown ?? false,
            considered: spotLights[index]?.considered ?? 0,
            phrase: spotLights.length ? spotLightPhrase(index) : null,
          })),
        // Runs one batched frame by hand. Needed because a backgrounded tab
        // suspends requestAnimationFrame entirely, so the scheduler that draws
        // this page never fires there — which is correct behaviour and makes
        // the page impossible to measure from an automated browser without it.
        tick: () => runFrame(),
        // How many gathered buildings have a shadow stopped by rising ground,
        // and the terrain relief under them — see `measureReach`.
        reach: () => ({
          stopped: castable.filter((b) => b.reachM != null).length,
          of: castable.length,
          relief: terrainShadows?.state().field ? reliefUnder(terrainShadows.state().field!) : null,
        }),
        setMinute: (value: number) => setMinute(value),
        // The sightline ring, which is also the alignment finder's aim. Placing
        // it is a drag on the map, and a drag is the gesture an automated
        // browser reproduces least reliably — so the thing under the drag is
        // exposed rather than the drag being simulated.
        setSightTarget: (lat: number, lon: number) => {
          target.lat = lat;
          target.lon = lon;
          solveSight();
          drawSight();
          renderSight();
          alignPanel.restate();
        },
        // Issue #58: a smoke test cannot read localStorage's own write timing
        // reliably, and this is the one place the in-memory list — the thing
        // `addVisit`/`renderNotebook` actually act on — is already held.
        keptSpots: () => keptSpots,
      },
    });
  }

  /**
   * A canvas that never paints looks exactly like a canvas painting black.
   *
   * MapLibre draws on `requestAnimationFrame`, which browsers suspend entirely
   * in a hidden tab — no frames, and therefore no tile requests either. That is
   * legitimate, so the watchdog waits for the page to be visible before it
   * starts counting, and withdraws the message the moment a frame arrives.
   */
  function watchForFirstPaint(instance: MapLibreMap) {
    let painted = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const onPaint = () => {
      if (painted) return;
      painted = true;
      clearTimeout(timer);
      instance.off('render', onPaint);
      // Only withdraw the watchdog's own complaint — a basemap failure reported
      // in the meantime is still true and must stay on screen.
      clearMapMessage('not-painted');
    };
    instance.once('idle', onPaint);
    instance.on('render', onPaint);

    const arm = () => {
      if (painted || document.visibilityState !== 'visible') return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (painted) return;
        showMapMessage(
          'not-painted',
          'The map isn’t drawing',
          'No frame has been drawn yet. Usually WebGL is off or throttled, most often in an ' +
            'embedded preview pane rather than a browser window. The times and the slider still work.',
        );
      }, 6000);
    };

    document.addEventListener('visibilitychange', arm);
    arm();
  }

  /**
   * Where to slot our layers so labels stay on top.
   *
   * Computed per style, never hard-coded: the dark style's first symbol layer is
   * `water_name`, the light one's is `road_one_way_arrow`, and MapLibre does not
   * complain about an unknown `beforeId` — it silently declines to add the layer
   * at all. That failure mode cost an afternoon; it is not allowed to recur.
   */
  /** Only some layer kinds carry a `source-layer`, so it is read, not indexed. */
  const sourceLayerOf = (layer: unknown): string | undefined =>
    (layer as { 'source-layer'?: string })['source-layer'];

  function labelAnchor(instance: MapLibreMap): string | undefined {
    return (instance.getStyle().layers ?? []).find((l) => l.type === 'symbol')?.id;
  }
  let BELOW_LABELS: string | undefined;

  /**
   * Where the hillshade goes: under the water, over the land. Above the first
   * non-background layer would put it at the bottom of the stack, where every
   * landcover fill paints over it.
   */
  function hillshadeAnchor(instance: MapLibreMap): string | undefined {
    const layers = instance.getStyle().layers ?? [];
    return (
      layers.find((l) => sourceLayerOf(l) === 'water' && l.type === 'fill')?.id ??
      layers.find((l) => l.type !== 'background')?.id
    );
  }

  const domeLayer = createDomeLayer('scout-dome');

  /**
   * True once the custom shadow layer has proved the context can run it.
   *
   * Until then — and for good on a context that cannot — the plain fill layer
   * keeps drawing shadows the old way: pooled where they cross, and painted
   * over whatever they land on. Worse, but not nothing, and the decision is
   * made in `onAdd`, before a frame is drawn, so the two are never both up.
   */
  /** Windows on the 3D buildings — see `window-layer.ts`. */
  const windowLayer = createWindowLayer('scout-windows');

  let glShadows = false;
  const shadowLayer: ShadowLayer = createShadowLayer('scout-shadows-gl', (ready) => {
    glShadows = ready;
    applyVisibility();
    if (!ready) {
      console.warn('[scout] falling back to flat shadows — no framebuffer or MAX blending');
      // Nothing has ever been put in the GeoJSON source, so the fallback layer
      // would come up empty without being asked to cast again.
      lastCast = null;
      invalidate({ shadows: true });
    }
  });

  /* ── Markers ─────────────────────────────────────────────────────────── */

  /**
   * The centre, as a marker you can drag.
   *
   * Dragging is the only way to scout a spot that has no name to type — the
   * north side of the square, the bridge rather than the town. Decision 5 holds:
   * still no GPS, still a coordinate chosen deliberately.
   */
  const pin = new maplibregl.Marker({ element: markerElement('pin'), draggable: true });
  const slabMarker = new maplibregl.Marker({ element: markerElement('slabmark'), draggable: true });
  /** The far end of the sightline. Declared here so the handlers below can see it. */
  const sightMarker = new maplibregl.Marker({ element: markerElement('sightmark'), draggable: true });

  /**
   * How much of a marker survives being on the far side of something.
   *
   * MapLibre uses one setting for two different situations, and they do not
   * want the same answer. Behind a *hill*, a ghost of the pin is useful — it
   * says the place is over there, out of sight, which is exactly the kind of
   * thing this page exists to tell you. Behind the *planet*, a ghost is a lie:
   * there is nothing to see through, and a faint pin over the Pacific while the
   * spot is in Scotland reads as a bug.
   *
   * So it is switched with the projection. The transition state is the same
   * number the shaders key off, so the marker and the dome stop being drawn on
   * the same frame.
   */
  let coveredOpacity = '';
  function applyMarkerOcclusion(instance: MapLibreMap) {
    const onGlobe = ((instance.style as { projection?: { transitionState?: number } })?.projection
      ?.transitionState ?? 0) > 0;
    // MapLibre's own default behind terrain is 0.2, and that is the one to keep.
    const covered = onGlobe ? '0' : '0.2';
    if (covered === coveredOpacity) return;
    coveredOpacity = covered;
    // Only the second argument: passing neither resets both, and the first is
    // the marker's ordinary opacity, which nothing here wants to touch.
    for (const marker of [pin, slabMarker, sightMarker]) marker.setOpacity(undefined, covered);
  }

  pin.on('dragend', () => {
    const position = pin.getLngLat();
    setCentreCoordinates({ lat: position.lat, lon: position.lng });
  });
  slabMarker.on('drag', () => {
    const position = slabMarker.getLngLat();
    slab.lat = position.lat;
    slab.lon = position.lng;
    drawSlab();
  });
  slabMarker.on('dragend', () => {
    drawSlab();
    save();
  });
  // The sightline redraws live while the ring is dragged but only *solves* when
  // it is let go: the march is over a grid in memory and cheap, the chart it
  // feeds is not worth rebuilding sixty times a second, and a profile that
  // flickered through every intermediate ridge would be unreadable.
  sightMarker.on('drag', () => {
    const position = sightMarker.getLngLat();
    target.lat = position.lat;
    target.lon = position.lng;
    drawSight();
  });
  sightMarker.on('dragend', () => {
    solveSight();
    drawSight();
    renderSight();
    // The ring is the alignment finder's aim. Moving it does not rerun the
    // search — it marks whatever is on screen as answering the old bearing.
    alignPanel.restate();
    save();
  });

  /* ── Style ───────────────────────────────────────────────────────────── */

  /**
   * The world as a sphere, flattening on the way in.
   *
   * `'globe'` is MapLibre's adaptive projection, not a fixed one: it draws the
   * vertical perspective of a planet while the whole world is in view and
   * crosses to mercator around the zoom where a city fills the screen. That
   * crossing is the point. Scouting happens at street zoom, where mercator is
   * the honest projection and every existing measurement on this page is
   * already made in it; a sphere is only the truthful shape when you are far
   * enough out that a flat map would put a Reykjavík evening and a Nairobi one
   * side by side at wildly different scales.
   *
   * Re-applied on every `style.load` because projection is a property *of the
   * style*, so `setStyle` — which is how this page switches between the light
   * and dark basemaps — silently drops it and the globe springs flat.
   */
  function applyProjection(instance: MapLibreMap) {
    try {
      instance.setProjection({ type: 'globe' });
    } catch (error) {
      // Not fatal: the page is entirely usable on a flat map, and it was flat
      // until this was added. Better a plane than a blank rectangle.
      console.warn('[scout] globe projection unavailable', error);
    }
  }

  /**
   * Change the basemap, which tears down every source and layer on the map.
   *
   * Two things have to happen *before* the swap, and both fail several frames
   * later and somewhere else, which is why they are gathered here rather than
   * left to each caller to remember.
   *
   * `styleReady` goes down because every draw on this page is guarded by it,
   * and the sources those draws write to stop existing the moment `setStyle`
   * is called. Most of them cope — `getSource` returns undefined and the draw
   * quietly does nothing — but `map.setLight` throws outright, once per frame,
   * until the new style lands. The basemap buttons already did this; restoring
   * a saved dark or satellite view did not, so the one path that runs on
   * *every* return visit was the one that threw.
   *
   * Terrain comes off because MapLibre's own depth pass reads
   * `style.projection.shaderPreludeCode` without checking it exists, and
   * `style.projection` is undefined between the old style being dropped and
   * the new one loading. With terrain set — which is to say in 3D — every
   * frame in that window throws from inside the renderer, where nothing here
   * can catch it. `style.load` calls `applyView`, which puts terrain back if
   * the view still wants it.
   */
  /**
   * The floating chrome is dark glass over every basemap, so the Layers panel,
   * the map buttons and the tab bar match the black sheet beside them. Only
   * the map's own tone still follows the basemap.
   */
  function applyGlass(mix = glassMix) {
    glassMix = mix;
    const stageEl = document.querySelector<HTMLElement>('.scout-stage');
    if (!stageEl) return;
    stageEl.dataset.glass = 'dark';
    // What the map looks like right now: the pastel style is paper by day
    // and dark at night, and only paper wants inverting for night vision.
    stageEl.dataset.mapTone = basemap === 'satellite' ? 'imagery' : basemap === 'light' && mix >= 0.5 ? 'paper' : 'dark';
  }

  /** The stylesheet the map holds; satellite shares the light one. */
  let loadedStyle: string = STYLES.light;

  function swapStyle() {
    applyGlass();
    if (!map) return;
    const wanted = STYLES[basemap === 'dark' ? 'dark' : 'light'];
    // Light and satellite are the same stylesheet with imagery slid under it,
    // so moving between them is a layer, not a style: instant, and none of the
    // half-loaded window in which terrain and markers crash the renderer.
    if (wanted === loadedStyle) {
      // Not loaded yet: its own `style.load` installs whichever is wanted.
      if (!styleReady) return;
      if (basemap === 'satellite') installSatellite(map);
      else {
        uninstallSatellite(map);
        for (const id of pastelIconless(map.getStyle().layers ?? [])) {
          try {
            map.setPaintProperty(id, 'icon-opacity', 0);
          } catch {
            /* no icon on this one */
          }
        }
        applyPastel(current()?.altitude ?? WELCOME_ALTITUDE, true);
      }
      applyGlass();
      // The shadow's tint depends on the basemap (see applySunLight).
      invalidate({ sky: true });
      map.triggerRepaint();
      return;
    }
    loadedStyle = wanted;
    // Imagery tiles still queued when their source is torn down trip a bug in
    // MapLibre's image queue (an abort controller read after it was deleted).
    if (map.getSource(SATELLITE_SOURCE)) {
      try {
        if (map.getLayer('scout-satellite')) map.removeLayer('scout-satellite');
        map.removeSource(SATELLITE_SOURCE);
      } catch {
        /* already gone */
      }
    }
    satelliteSaved.clear();
    styleReady = false;
    try {
      map.setTerrain(null);
    } catch {
      /* no terrain to take off, which is the same as having taken it off */
    }
    map.setStyle(STYLES[basemap === 'dark' ? 'dark' : 'light']);
  }

  /**
   * Put a custom WebGL layer on the map, replacing one that outlived a swap.
   *
   * `setStyle` diffs the two stylesheets rather than rebuilding from nothing
   * when it can, and a custom layer is not the sort of thing a stylesheet diff
   * knows how to remove — so after switching basemaps it is *still there*, and
   * adding it again throws "Layer already exists on this map". That error was
   * being raised twice on every basemap change: harmless in that the layer kept
   * drawing, but it is a failure being reported and ignored, which is the state
   * this page tries not to be in.
   *
   * Taken off and put back rather than merely skipped, because the position it
   * was added at was computed against the *old* style's layer names — the light
   * style's first symbol layer is not the dark style's — and a sun path drawn
   * under the wrong labels is the kind of thing nobody notices until it matters.
   */
  function addCustomLayer(
    instance: MapLibreMap,
    layer: MapLibre.CustomLayerInterface,
    before?: string,
  ) {
    if (instance.getLayer(layer.id)) instance.removeLayer(layer.id);
    instance.addLayer(layer as never, before);
  }

  // Your own photographs, as pins. Mac-only — see `view/mine.ts`.
  const mineLayer =
    STATIC || !map
      ? null
      : createMineLayer({
          lib: maplibregl,
          map: () => map,
          notify: (text) => notify(text),
          hotspotsOn: () => shown.photos,
          scoutAt: (at) => {
            if (!centre) placeFirstSpotAt(at);
            else {
              setCentreCoordinates(at);
              pin.setLngLat([at.lon, at.lat]);
            }
            map?.flyTo({ center: [at.lon, at.lat], zoom: Math.max(map.getZoom(), 15) });
          },
        });

  /** MapLibre's draped layer types: with terrain on, drawn into textures laid on the ground. */
  const DRAPED_TYPES = new Set(['background', 'fill', 'line', 'raster', 'hillshade', 'color-relief']);
  const isDraped = (m: MapLibreMap, id: string) => DRAPED_TYPES.has(m.getLayer(id)?.type ?? '');

  /**
   * Every other layer above every draped one, kept that way as layers come
   * and go. With terrain on, MapLibre draws each unbroken run of draped
   * layers into textures of its own, and its cache of 30 hands one run's
   * textures to the next: this style's five runs redrew every terrain tile
   * five times a frame, moving or not (280 redraws over 8 still frames at
   * Zermatt, against none). Draped layers lie on the ground whatever comes
   * between them; the 3D layers, circles and names keep their own order.
   */
  function keepDrapedTogether(m: MapLibreMap) {
    let queued = false;
    const tidy = () => {
      queued = false;
      const order = m.getLayersOrder();
      const firstOther = order.findIndex((id) => !isDraped(m, id));
      if (firstOther < 0) return;
      const rest = order.slice(firstOther);
      if (!rest.some((id) => isDraped(m, id))) return;
      for (const id of rest) if (!isDraped(m, id)) m.moveLayer(id);
    };
    // Once a frame at most: styledata also fires for every paint change.
    m.on('styledata', () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(tidy);
    });
  }
  if (map) keepDrapedTogether(map);

  map?.on('style.load', () => {
    if (!map) return;

    applyProjection(map);
    applyMarkerOcclusion(map);

    // First, before anything is added: every layer below is anchored with it,
    // and computing it afterwards anchored them with the *previous* style's id.
    BELOW_LABELS = labelAnchor(map);

    // --- Satellite, if it is on ------------------------------------------
    if (basemap === 'satellite') installSatellite(map);

    // --- The light of the hour -------------------------------------------
    // A wash over the whole basemap. A world-covering fill rather than a second
    // `background` layer, because a fill drapes onto terrain in 3D.
    map.addSource(WASH_SOURCE, {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          // Deliberately past ±85.05°, where web mercator gives out.
          //
          // On a flat map the extra latitude is clipped away and costs nothing.
          // On the globe it is the difference between a washed planet and one
          // with a bare polar cap: MapLibre extends a fill to the pole only
          // when its geometry reaches the top edge of the top tile, and a
          // polygon that stops at ±85 stops just short of it. The Arctic Ocean
          // then keeps its daylight colour through the night, which reads as a
          // hole in the drawing rather than as the edge of a projection.
          coordinates: [
            [[-180, -89.9], [180, -89.9], [180, 89.9], [-180, 89.9], [-180, -89.9]],
          ],
        },
      },
    });
    map.addLayer(
      {
        id: 'scout-daylight',
        type: 'fill',
        source: WASH_SOURCE,
        paint: { 'fill-color': '#000000', 'fill-opacity': 0, 'fill-antialias': false },
      },
      BELOW_LABELS,
    );

    map.addSource(RING_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer(
      {
        id: 'scout-radius-fill',
        type: 'fill',
        source: RING_SOURCE,
        paint: { 'fill-color': '#e8e4dc', 'fill-opacity': 0.05 },
      },
      BELOW_LABELS,
    );
    map.addLayer(
      {
        id: 'scout-radius-line',
        type: 'line',
        source: RING_SOURCE,
        paint: {
          'line-color': '#e8e4dc',
          'line-width': 1.2,
          'line-opacity': 0.5,
          'line-dasharray': [3, 3],
        },
      },
      BELOW_LABELS,
    );

    // --- The moon ---------------------------------------------------------
    map.addSource(MOON_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer(
      {
        id: 'scout-moon-ray',
        type: 'line',
        source: MOON_SOURCE,
        filter: ['==', ['get', 'kind'], 'ray'],
        // Cooler and thinner than the sun's: the same notation, one rank down.
        paint: { 'line-color': '#d6e0f2', 'line-width': 2.4, 'line-opacity': 0.9 },
      },
      BELOW_LABELS,
    );
    map.addLayer(
      {
        id: 'scout-moon-dot',
        type: 'circle',
        source: MOON_SOURCE,
        filter: ['==', ['get', 'kind'], 'moon'],
        paint: {
          'circle-radius': 7,
          'circle-color': '#eef3ff',
          'circle-blur': 0.5,
          // Faded by how much of it is lit — a new moon is not a light source
          // and should not be drawn as one.
          'circle-opacity': ['+', 0.25, ['*', 0.75, ['get', 'lit']]],
          'circle-stroke-width': 2,
          'circle-stroke-color': 'rgba(12,14,20,0.65)',
        },
      },
      BELOW_LABELS,
    );

    // --- The sun ----------------------------------------------------------
    map.addSource(SUN_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    // Each ground line is drawn twice: a soft dark casing underneath, then the
    // line itself over it. Without the casing a thin warm ray disappears
    // against pale ground and a satellite basemap eats it entirely — and this
    // is the mark that says which way the light is coming from.
    map.addLayer(
      {
        id: 'scout-sun-riseset-casing',
        type: 'line',
        source: SUN_SOURCE,
        filter: ['==', ['get', 'kind'], 'riseset'],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': 'rgba(12,14,20,0.28)', 'line-width': 6, 'line-blur': 1.5 },
      },
      BELOW_LABELS,
    );
    map.addLayer(
      {
        id: 'scout-sun-riseset',
        type: 'line',
        source: SUN_SOURCE,
        filter: ['==', ['get', 'kind'], 'riseset'],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'colour'], 'line-width': 3.2, 'line-opacity': 0.95 },
      },
      BELOW_LABELS,
    );
    map.addLayer(
      {
        id: 'scout-sun-shadow-casing',
        type: 'line',
        source: SUN_SOURCE,
        filter: ['==', ['get', 'kind'], 'shadow'],
        paint: { 'line-color': 'rgba(0,0,0,0.45)', 'line-width': 6.5, 'line-blur': 3 },
      },
      BELOW_LABELS,
    );
    map.addLayer(
      {
        id: 'scout-sun-shadow',
        type: 'line',
        source: SUN_SOURCE,
        filter: ['==', ['get', 'kind'], 'shadow'],
        paint: {
          'line-color': '#8f9ec4',
          'line-width': 2.6,
          'line-opacity': 0.95,
          'line-dasharray': [2, 1.8],
        },
      },
      BELOW_LABELS,
    );
    map.addLayer(
      {
        id: 'scout-sun-ray-glow',
        type: 'line',
        source: SUN_SOURCE,
        filter: ['==', ['get', 'kind'], 'ray'],
        paint: { 'line-color': '#f0b866', 'line-width': 11, 'line-opacity': 0.22, 'line-blur': 7 },
      },
      BELOW_LABELS,
    );
    map.addLayer(
      {
        id: 'scout-sun-ray',
        type: 'line',
        source: SUN_SOURCE,
        filter: ['==', ['get', 'kind'], 'ray'],
        paint: { 'line-color': '#ffd79a', 'line-width': 3.2, 'line-opacity': 0.98 },
      },
      BELOW_LABELS,
    );
    map.addLayer(
      {
        id: 'scout-sun-events',
        type: 'circle',
        source: SUN_SOURCE,
        filter: ['==', ['get', 'kind'], 'event'],
        paint: {
          'circle-radius': 6.5,
          'circle-color': ['get', 'colour'],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
        },
      },
      BELOW_LABELS,
    );
    map.addLayer(
      {
        id: 'scout-sun-dot',
        type: 'circle',
        source: SUN_SOURCE,
        filter: ['==', ['get', 'kind'], 'sun'],
        paint: {
          // Halo, disc, dark rim: findable on snow and on a night basemap alike.
          'circle-radius': 8,
          'circle-color': '#ffd79a',
          'circle-blur': 0.9,
          'circle-stroke-width': 2,
          'circle-stroke-color': 'rgba(12,14,20,0.65)',
        },
      },
      BELOW_LABELS,
    );

    // --- The frame, and the line of sight ---------------------------------
    // Both go under the sun furniture: they are context for where the sun is,
    // and a wedge painted over the sun's own disc would bury the thing being
    // framed. The wedge is a flat wash with a bright edge rather than a solid,
    // because it covers a lot of ground and everything under it still has to be
    // readable — it is a statement about what is in shot, not a mask.
    //
    // The ink follows the basemap. A pale wash is invisible over the light
    // style's own paper and a dark one disappears into the dark style, and a
    // wedge you cannot see is worse than no wedge: the toggle appears broken.
    //
    // Keyed off the basemap rather than off `theme()`, which calls satellite
    // "light" because it is the light vector style — but satellite is aerial
    // imagery, and imagery is nearly always darker than paper.
    const frameInk = basemap === 'light' ? '#1c2530' : '#f2efe8';
    // Same reasoning for the sightline: the pale green reads against imagery and
    // the dark style, and washes out on paper.
    const clearInk = basemap === 'light' ? '#2f7d4f' : '#8fd6a8';
    map.addSource(FRAME_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer(
      {
        id: 'scout-frame-fill',
        type: 'fill',
        source: FRAME_SOURCE,
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': frameInk, 'fill-opacity': 0.1 },
      },
      BELOW_LABELS,
    );
    map.addLayer(
      {
        id: 'scout-frame-edge',
        type: 'line',
        source: FRAME_SOURCE,
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'line-color': frameInk, 'line-width': 1.4, 'line-opacity': 0.8 },
      },
      BELOW_LABELS,
    );
    map.addLayer(
      {
        id: 'scout-frame-axis',
        type: 'line',
        source: FRAME_SOURCE,
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-color': frameInk, 'line-width': 1.4, 'line-dasharray': [3, 2], 'line-opacity': 0.9 },
      },
      BELOW_LABELS,
    );

    // The ghost frame (#60): the same three layers, at a fraction of the
    // opacity and with no fill at all — a composition you are lining the
    // camera back up against reads as an outline to aim at, not a claim about
    // what is happening there right now, which the live wedge's own fill is.
    map.addSource(GHOST_FRAME_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer(
      {
        id: 'scout-ghost-frame-edge',
        type: 'line',
        source: GHOST_FRAME_SOURCE,
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'line-color': frameInk, 'line-width': 1.4, 'line-dasharray': [1, 2], 'line-opacity': 0.55 },
      },
      BELOW_LABELS,
    );
    map.addLayer(
      {
        id: 'scout-ghost-frame-axis',
        type: 'line',
        source: GHOST_FRAME_SOURCE,
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-color': frameInk, 'line-width': 1, 'line-dasharray': [1, 2], 'line-opacity': 0.5 },
      },
      BELOW_LABELS,
    );

    map.addSource(SIGHT_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    // Blocked and clear are two layers, not one layer in two colours. Partly so
    // the state reads without relying on hue, and partly because `line-dasharray`
    // is not data-driven in MapLibre — an expression there is accepted at the
    // type level and then quietly ignored.
    map.addLayer(
      {
        id: 'scout-sight-clear',
        type: 'line',
        source: SIGHT_SOURCE,
        filter: ['==', ['get', 'clear'], true],
        paint: { 'line-color': clearInk, 'line-width': 2 },
      },
      BELOW_LABELS,
    );
    map.addLayer(
      {
        id: 'scout-sight-blocked',
        type: 'line',
        source: SIGHT_SOURCE,
        filter: ['==', ['get', 'clear'], false],
        paint: { 'line-color': '#c1863c', 'line-width': 2, 'line-dasharray': [2, 2] },
      },
      BELOW_LABELS,
    );

    // --- Photo hotspots ---------------------------------------------------
    // Above the sun furniture, because these are the only things on the map
    // you are meant to *click*, and a target you have to hunt for is not one.
    //
    // At city zoom a hundred and fifty numbered discs buried central London
    // and outshouted the sun ring. Spots now gather on screen: near ones
    // become one paper disc with their total, which a tap opens up, and a lone
    // spot below z13 is a small dot in its light colour, numbered from z13.
    map.addSource(PHOTO_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      cluster: true,
      // Wide enough that two 34px badges can't touch: at 44 they overlapped
      // ("83" over "44" by Tower Bridge), and more so once the map tilts and
      // the far side's spacing shrinks on screen.
      clusterRadius: 64,
      clusterMaxZoom: 15,
      clusterProperties: { total: ['+', ['get', 'count']] },
    });
    const single: MapLibre.FilterSpecification = ['!', ['has', 'point_count']];
    const grouped: MapLibre.FilterSpecification = ['has', 'point_count'];
    map.addLayer({
      id: 'scout-photos-halo',
      type: 'circle',
      source: PHOTO_SOURCE,
      filter: single,
      minzoom: 13,
      paint: {
        // Grows with how many people stopped here — the size *is* the finding.
        'circle-radius': ['interpolate', ['linear'], ['get', 'count'], 1, 11, 10, 17, 60, 26, 200, 34],
        'circle-color': HOTSPOT_COLOUR,
        'circle-opacity': 0.2,
        'circle-blur': 0.6,
      },
    });
    map.addLayer({
      id: 'scout-photos',
      type: 'circle',
      source: PHOTO_SOURCE,
      filter: single,
      paint: {
        'circle-radius': [
          'interpolate', ['linear'], ['zoom'],
          12.5, 5,
          13, ['interpolate', ['linear'], ['get', 'count'], 1, 7, 10, 11, 60, 16, 200, 21],
        ],
        'circle-color': HOTSPOT_COLOUR,
        'circle-opacity': 0.92,
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12.5, 1, 13, 2],
        'circle-stroke-color': 'rgba(10,14,22,0.75)',
      },
    });
    map.addLayer({
      id: 'scout-photos-count',
      type: 'symbol',
      source: PHOTO_SOURCE,
      filter: single,
      minzoom: 13,
      layout: {
        'text-field': ['to-string', ['get', 'count']],
        'text-size': 11,
        'text-allow-overlap': true,
        // The map's own face, which the tile server actually has. Left to
        // MapLibre's default stack it asked for Open Sans, got 404s for every
        // glyph range, and drew the digits in a local fallback font.
        'text-font': ['Noto Sans Bold'],
      },
      paint: { 'text-color': '#08121c' },
    });
    map.addLayer({
      id: 'scout-photos-cluster',
      type: 'circle',
      source: PHOTO_SOURCE,
      filter: grouped,
      paint: {
        // Capped well below the old 24 px: on a phone a 160-photo bubble was
        // 48 px across, sitting on the pin and burying the labels around it.
        'circle-radius': ['interpolate', ['linear'], ['get', 'total'], 1, 10, 10, 12, 60, 15, 200, 17],
        'circle-color': '#f4efe6',
        'circle-opacity': 0.95,
        'circle-stroke-width': 1.5,
        'circle-stroke-color': '#3a3d42',
      },
    });
    map.addLayer({
      id: 'scout-photos-cluster-count',
      type: 'symbol',
      source: PHOTO_SOURCE,
      filter: grouped,
      layout: {
        'text-field': ['to-string', ['get', 'total']],
        'text-size': 11,
        'text-allow-overlap': true,
        // The map's own face, which the tile server actually has. Left to
        // MapLibre's default stack it asked for Open Sans, got 404s for every
        // glyph range, and drew the digits in a local fallback font.
        'text-font': ['Noto Sans Bold'],
      },
      paint: { 'text-color': '#08121c' },
    });

    // --- The day's route ---------------------------------------------------
    // Straight legs, because a straight line is exactly what the travel
    // estimate assumes. Drawing a road route over a great-circle number would
    // show a precision the number underneath does not have. Dashed for the
    // same reason: it reads as a connection, not as a way to drive.
    map.addSource(PLAN_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'scout-plan-leg',
      type: 'line',
      source: PLAN_SOURCE,
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#f0b866',
        'line-width': 2.2,
        'line-opacity': 0.9,
        'line-dasharray': [2, 2],
      },
    });
    map.addLayer({
      id: 'scout-plan-stop',
      type: 'circle',
      source: PLAN_SOURCE,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': 11,
        'circle-color': '#f0b866',
        'circle-stroke-width': 2,
        'circle-stroke-color': 'rgba(10,14,22,0.8)',
      },
    });
    map.addLayer({
      id: 'scout-plan-order',
      type: 'symbol',
      source: PLAN_SOURCE,
      filter: ['==', ['geometry-type'], 'Point'],
      layout: {
        'text-field': ['to-string', ['get', 'order']],
        'text-size': 12,
        'text-allow-overlap': true,
        // The map's own face, which the tile server actually has. Left to
        // MapLibre's default stack it asked for Open Sans, got 404s for every
        // glyph range, and drew the digits in a local fallback font.
        'text-font': ['Noto Sans Bold'],
      },
      paint: { 'text-color': '#08121c' },
    });

    // --- Legibility -------------------------------------------------------
    // The stock dark style draws its roads about 1.1:1 against its own
    // background. It renders perfectly and looks like a blank rectangle.
    for (const { layerId, property, value } of themeOf(basemap) === 'dark'
      ? contrastOverrides(map.getStyle().layers ?? [])
      : []) {
      try {
        map.setPaintProperty(layerId, property, value as never);
      } catch {
        /* a layer the style no longer has is not worth failing over */
      }
    }

    // One name a place, not two scripts — see `ONE_NAME`.
    for (const id of placeLabelLayers(map.getStyle().layers ?? [])) {
      try {
        map.setLayoutProperty(id, 'text-field', ONE_NAME as never);
      } catch {
        /* not a text layer after all */
      }
    }

    // The pastel treatment: shields, arrows and small POIs out, the big POIs
    // keep their names without their icons, and the palette is laid down for
    // whatever hour it is — forced, because the style just arrived in its own
    // stock colours whatever the last mix was.
    if (basemap === 'light') {
      const styleLayers = map.getStyle().layers ?? [];
      for (const id of pastelHidden(styleLayers)) map.setLayoutProperty(id, 'visibility', 'none');
      for (const id of pastelUnpatterned(styleLayers)) map.setPaintProperty(id, 'fill-pattern', undefined);
      for (const id of pastelIconless(styleLayers)) {
        try {
          map.setPaintProperty(id, 'icon-opacity', 0);
        } catch {
          /* no icon on this one */
        }
      }
      applyPastel(current()?.altitude ?? WELCOME_ALTITUDE, true);
    }

    // The style's own building layers step aside: ours are lit by the sun and
    // theirs are not, so they would z-fight.
    for (const id of ['building-3d', 'building_3d']) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
    }

    // --- Terrain ----------------------------------------------------------
    // Mapterhorn's open elevation, routed through DESPIKED_TERRAIN_PROTOCOL
    // rather than straight at the host — see terrain-protocol.ts: it cleans
    // bad pixels, and cuts the tiles Mapterhorn lacks at a depth from their
    // nearest ancestor, so the 404s below its deepest zoom are never holes.
    //
    // maxzoom 14 at 512 px is 4.8 m a sample at the equator, 3.3 m in the
    // Alps: twice as fine as the AWS tiles at z14 were, and past it MapLibre
    // overzooms. Not 15, though Mapterhorn has more there: the basemap's
    // vector tiles stop at z14, and with the elevation deeper than them
    // MapLibre warns "cannot calculate elevation if elevation maxzoom >
    // source.maxzoom": labels on overzoomed tiles are then raised against
    // whichever coarser elevation tile it still has cached, not the one the
    // ground is drawn from. Where Mapterhorn stops at z12 (Patagonia, the
    // Sahara) this also keeps the resampled tiles to two levels.
    map.addSource(TERRAIN_SOURCE, {
      type: 'raster-dem',
      tiles: [`${DESPIKED_TERRAIN_PROTOCOL}://mapterhorn/{z}/{x}/{y}.webp`],
      encoding: 'terrarium',
      tileSize: 512,
      maxzoom: 14,
      attribution: 'Elevation: <a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener">© Mapterhorn</a>',
    });
    map.addLayer(
      {
        id: 'scout-hillshade',
        type: 'hillshade',
        source: TERRAIN_SOURCE,
        paint: {
          // Anchored to the map, so the terrain is lit from a compass direction
          // rather than from wherever the screen happens to face.
          'hillshade-illumination-anchor': 'map',
          'hillshade-illumination-direction': 315,
          'hillshade-exaggeration': 0.4,
        },
      },
      hillshadeAnchor(map),
    );

    // --- Cast shadows -----------------------------------------------------
    map.addSource(SHADOW_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer(
      {
        id: 'scout-shadows',
        type: 'fill',
        source: SHADOW_SOURCE,
        paint: { 'fill-color': '#141a2c', 'fill-opacity': shadowFade(0, cloudScale()) as never },
      },
      BELOW_LABELS,
    );
    // Sits directly over the fill layer and takes its place the moment it says
    // it can — see `shadow-layer.ts` for what a fill layer cannot do here.
    addCustomLayer(map, shadowLayer, BELOW_LABELS);

    // The monolith's own shadow, drawn apart from the buildings' — it is the one
    // shadow here cast from a height that was stated rather than inferred, and
    // it is drawn harder because of it.
    map.addSource(SLAB_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer(
      {
        id: 'scout-slab-shadow',
        type: 'fill',
        source: SLAB_SOURCE,
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': '#0e1420', 'fill-opacity': 0.55 },
      },
      BELOW_LABELS,
    );

    // --- Buildings in three dimensions ------------------------------------
    map.addLayer(
      {
        id: 'scout-buildings',
        type: 'fill-extrusion',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: BUILDING_MIN_ZOOM,
        filter: DRAWN_IN_3D as never,
        paint: {
          'fill-extrusion-color': buildingFill(-90, themeOf(basemap)) as never,
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 0],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.94,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      BELOW_LABELS,
    );

    // --- Trees ------------------------------------------------------------
    // Drawn from a trunk and two tiers of crown (see `treeParts`), lit by the
    // same sun as the buildings. Estimated trees are drawn the same as mapped
    // ones — the difference is carried by their shadows, and by the facts.
    map.addSource(TREE_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    for (const part of ['trunk', 'crown'] as const) {
      map.addLayer(
        {
          id: `scout-tree-${part}s`,
          type: 'fill-extrusion',
          source: TREE_SOURCE,
          minzoom: TREE_MIN_ZOOM,
          filter: ['==', ['get', 'part'], part],
          layout: { visibility: shown.trees ? 'visible' : 'none' },
          paint: {
            'fill-extrusion-color': (part === 'crown' ? shadedLeaves(treeColours(WELCOME_ALTITUDE).crown) : treeColours(WELCOME_ALTITUDE).trunk) as never,
            'fill-extrusion-base': ['get', 'base'],
            'fill-extrusion-height': ['get', 'top'],
            'fill-extrusion-opacity': 1,
            'fill-extrusion-vertical-gradient': true,
          },
        },
        BELOW_LABELS,
      );
    }

    // A fixed hairline around every footprint. `fill-extrusion` cannot draw
    // its own outline, so without this a row of similarly-lit buildings at a
    // low angle reads as one shape rather than as buildings — see
    // `BUILDING_EDGE_COLOUR`. Dark theme only, matching `contrastOverrides`:
    // the light style's own building layer already carries a stock outline.
    if (themeOf(basemap) === 'dark') {
      map.addLayer(
        {
          id: 'scout-building-edges',
          type: 'line',
          source: 'openmaptiles',
          'source-layer': 'building',
          minzoom: BUILDING_MIN_ZOOM,
          paint: {
            'line-color': BUILDING_EDGE_COLOUR,
            'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.3, 18, 1],
            'line-opacity': 0.55,
          },
        },
        BELOW_LABELS,
      );
    }

    // Straight over the buildings it draws on.
    addCustomLayer(map, windowLayer, BELOW_LABELS);

    map.addLayer({
      id: 'scout-slab',
      type: 'fill-extrusion',
      source: SLAB_SOURCE,
      filter: ['==', ['get', 'kind'], 'slab'],
      paint: {
        'fill-extrusion-color': '#e4e8f0',
        'fill-extrusion-height': ['get', 'height'],
        'fill-extrusion-opacity': 0.95,
      },
    });

    // Sky is a root style property in MapLibre v5, not a layer — `addLayer`
    // with `type: 'sky'` is accepted and then silently dropped.
    // No place chosen yet, so there is no sun position to compute — this is
    // not a measurement, it is the same call Google Earth's own default view
    // makes: a globe lit mid-morning, not one left at the dead of night. A
    // tab about the sun should not welcome you with a black planet.
    applySky(WELCOME_ALTITUDE, null);
    addCustomLayer(map, domeLayer);
    mineLayer?.attach();

    terrainShadows?.destroy();
    terrainShadows = createTerrainShadows(map);

    styleReady = true;
    // The shadow source and the layer's buffers above are brand new and empty,
    // so nothing may be skipped on the grounds that it is already drawn.
    lastCast = null;
    blockerSet = null;
    castableSignature = '';
    // The photo source is new and empty too, so the pins must be redrawn even
    // though their colours have not changed.
    hotspotPaint = '';
    applyView();
    applyVisibility();
    redrawEverything();
  });

  map?.on('moveend', () => {
    // Free-look's own `jumpTo` fires this synchronously on every call — no
    // animation to wait out, so no debounce — which means every pointer
    // move of a look-around drag was re-querying every loaded building tile
    // and re-fetching the terrain field. Skipped while free-look is active:
    // `center` and `zoom` never move during it by construction (see
    // `enableFreeLook`), only bearing and pitch, and the ground is dimmed
    // to a fifth of its usual opacity in that mode besides — nobody is
    // reading the shadows on it. `disableFreeLook`'s own camera restore
    // ends in a real, single `moveend` once it settles, so both refresh
    // correctly for wherever the view actually lands.
    // A look-around drag while standing does the same; it refreshes once at
    // the end of the drag instead (see `standHere`).
    if (freeLookCleanup || eyeDragging) return;
    collectBuildings();
    collectTrees();
    refreshTerrain();
  });

  map?.on('click', (event) => {
    // Milky Way mode's free-look turns dragPan off, and MapLibre's own
    // suppression of the click that would otherwise follow a drag is tied to
    // dragPan noticing the movement — with it disabled, every look-around
    // drag still ends in an ordinary 'click' event at wherever the pointer
    // came up. Nothing below this point is a click a person meant to make,
    // and letting it through relocated the pin mid-orbit, which is exactly
    // the thing free-look exists to prevent. Standing here turns dragPan off
    // the same way, and the pin is under your feet.
    if (freeLookCleanup || eyeCleanup) return;
    // With Layers or Share open, this click is the
    // one that closes them (the document listener further down, which runs
    // after this one) and nothing else. It used to move the pin as well.
    if (['layers', 'share-menu'].some((id) => !$<HTMLElement>(id).hidden)) return;
    // A photo from "Your photos" is waiting for its place — this tap is that.
    if (mineLayer?.consumeClick({ lat: event.lngLat.lat, lon: event.lngLat.lng })) return;
    // Nowhere chosen yet. A tap can choose the first spot, but only once the map
    // is close enough in for a fingertip to mean something — see
    // `placeFirstSpotAt`, which is also the only way in when there is no server
    // to search with.
    if (!centre) {
      if (map!.getZoom() < TAP_TO_PLACE_ZOOM) {
        notify('Zoom in to pick a spot. From this far out, one tap covers tens of kilometres.');
        return;
      }
      placeFirstSpotAt({ lat: event.lngLat.lat, lon: event.lngLat.lng });
      return;
    }

    // A hotspot is the one thing on this map you are meant to click, so it
    // wins over moving the pin. Without this, opening a photo spot would also
    // silently relocate the place you are scouting.
    const hit = map!.queryRenderedFeatures(event.point, { layers: ['scout-photos-cluster', 'scout-photos'] })[0];
    if (hit?.properties?.cluster) {
      // A gathered group opens up: zoom to where it splits.
      const source = map!.getSource(PHOTO_SOURCE) as GeoJSONSource;
      const at = (hit.geometry as GeoJSON.Point).coordinates as [number, number];
      void source.getClusterExpansionZoom(Number(hit.properties.cluster_id)).then((zoom) => {
        map!.easeTo({ center: at, zoom: Math.min(zoom + 0.2, 17), duration: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 500 });
      });
      return;
    }
    if (hit) {
      openHotspot(Number(hit.properties?.index));
      return;
    }
    // Markers and controls sit in their own DOM above the canvas and never
    // reach this, so dragging the monolith is unaffected.
    const next = { lat: event.lngLat.lat, lon: event.lngLat.lng };
    setCentreCoordinates(next);
    pin.setLngLat([next.lon, next.lat]);
  });
  // `sourcedata` fires for every tile that finishes, so at a city zoom this
  // arrives in bursts of dozens — and `collectBuildings` walks every loaded
  // tile each time. Collapsing a burst into one pass on the next frame turns
  // that into a single walk, with no visible delay.
  let gatherQueued = 0;
  map?.on('sourcedata', (e) => {
    if (e.sourceId !== 'openmaptiles' || !e.isSourceLoaded || gatherQueued) return;
    gatherQueued = requestAnimationFrame(() => {
      gatherQueued = 0;
      collectBuildings();
      collectTrees();
      nameSpots();
    });
  });
  // The dome stands on the ground under the pin, and that height is unknown
  // until the DEM tile covering the pin has loaded — until then it reads as
  // zero, which on high ground draws the whole ring underneath the map. A
  // terrain tile landing is therefore a reason to redraw; the height comparison
  // inside `updateDome` makes every call that changes nothing free.
  map?.on('sourcedata', (e) => {
    if (e.sourceId !== TERRAIN_SOURCE || !e.isSourceLoaded) return;
    invalidate({ dome: true });
  });
  map?.on('rotate', () => {
    document.documentElement.style.setProperty('--bearing', `${-(map?.getBearing() ?? 0)}deg`);
  });
  // Crossing between globe and flat changes what "covered" means for a marker.
  map?.on('zoom', () => map && applyMarkerOcclusion(map));

  map?.on('error', (e) => {
    const detail = e?.error?.message ?? String(e);
    console.warn('[scout] map error', detail);
    // A single tile failing on a flaky connection is noise. The style or the
    // tile source failing means an empty rectangle, and that has to be said
    // rather than left to look like a design choice. A layer this page asked
    // about before adding it ("Cannot style non-existing layer") is this
    // page's own slip, not the basemap's, and the console is where it goes;
    // matching it on the word "style" once put it in front of the map as
    // "The basemap could not load".
    if (/non-existing|does not exist|cannot (style|remove)/i.test(detail)) return;
    if (/style|sprite|glyph|tiles\.json|source/i.test(detail)) {
      showMapMessage(
        'basemap',
        'Part of the map didn’t load',
        'A map source did not answer, so some of the map may be blank. The sun, the times and the shadows are unaffected.',
      );
    }
  });

  function installSatellite(instance: MapLibreMap) {
    if (!instance.getSource(SATELLITE_SOURCE)) {
      instance.addSource(SATELLITE_SOURCE, {
        type: 'raster',
        tiles: [SATELLITE_TILES],
        tileSize: 256,
        maxzoom: 19,
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
      });
    }
    const layers = instance.getStyle().layers ?? [];
    const anchor = layers.find((l) => l.type !== 'background')?.id;
    if (!instance.getLayer('scout-satellite')) {
      instance.addLayer({ id: 'scout-satellite', type: 'raster', source: SATELLITE_SOURCE }, anchor);
    }
    // Hide the fills that would otherwise paint over the photograph, and only
    // those — roads and labels stay, which is what makes it a hybrid rather
    // than a picture you cannot navigate.
    for (const layer of layers) {
      const source = sourceLayerOf(layer);
      if (source && GROUND_LAYERS.has(source) && layer.type === 'fill') {
        try {
          instance.setLayoutProperty(layer.id, 'visibility', 'none');
        } catch {
          /* gone from the style already */
        }
      }
    }
    // The same quiet the paper map has: no shields, arrows or shop icons, and
    // roads and labels re-inked for a photograph. What each property was is
    // kept, so going back to paper restores it without reloading the style.
    for (const id of pastelHidden(layers)) {
      try {
        instance.setLayoutProperty(id, 'visibility', 'none');
      } catch {
        /* not in this style */
      }
    }
    const paint = [
      ...satelliteOverrides(layers),
      ...pastelIconless(layers).map((layerId) => ({ layerId, property: 'icon-opacity', value: 0 })),
    ];
    for (const { layerId, property, value } of paint) {
      const key = `${layerId}|${property}`;
      try {
        if (!satelliteSaved.has(key)) satelliteSaved.set(key, instance.getPaintProperty(layerId, property));
        instance.setPaintProperty(layerId, property, value as never);
      } catch {
        /* a property this layer type does not take */
      }
    }
  }

  /** What `installSatellite` re-inked, as it was, keyed `layer|property`. */
  const satelliteSaved = new Map<string, unknown>();

  /**
   * Back to paper without a new style: the imagery out, the ground fills back,
   * the paint the hybrid changed put back as it was, and the pastel palette
   * laid over it again. A `setStyle` here would tear down and rebuild every
   * source and layer on the page to get back to the stylesheet it already has.
   */
  function uninstallSatellite(instance: MapLibreMap) {
    if (instance.getLayer('scout-satellite')) instance.removeLayer('scout-satellite');
    if (instance.getSource(SATELLITE_SOURCE)) instance.removeSource(SATELLITE_SOURCE);
    for (const layer of instance.getStyle().layers ?? []) {
      const source = sourceLayerOf(layer);
      if (source && GROUND_LAYERS.has(source) && layer.type === 'fill') {
        try {
          instance.setLayoutProperty(layer.id, 'visibility', 'visible');
        } catch {
          /* gone from the style already */
        }
      }
    }
    for (const [key, value] of satelliteSaved) {
      const [layerId, property] = key.split('|');
      try {
        instance.setPaintProperty(layerId, property, value as never);
      } catch {
        /* gone from the style already */
      }
    }
    satelliteSaved.clear();
  }

  /* ── Drawing ─────────────────────────────────────────────────────────── */

  const current = (): SunSample | null => day?.samples[minute] ?? null;
  const currentMoon = (): MoonSample | null => moonSamples[minute] ?? null;
  const currentInstant = (): Date | null =>
    day ? new Date(day.dayStart.getTime() + minute * 60_000) : null;

  /**
   * The solstice days, kept because they cost a full day's solar track each and
   * only change when the place or the year does — not when the slider moves.
   */
  let solsticeDays: { june: ScoutDay; december: ScoutDay } | null = null;

  function rebuildSolstices() {
    if (!centre || !isoDate) {
      solsticeDays = null;
      return;
    }
    const { june, december } = bracketingSolstices(zonedNoon(isoDate, timeZone));
    solsticeDays = {
      june: scoutDay(centre.lat, centre.lon, june),
      december: scoutDay(centre.lat, centre.lon, december),
    };
  }

  function drawRing() {
    if (!centre || !styleReady) return;
    const source = map?.getSource(RING_SOURCE) as GeoJSONSource | undefined;
    source?.setData({ type: 'FeatureCollection', features: [circleFeature(centre, radiusKm * 1000)] });
    pin.setLngLat([centre.lon, centre.lat]).addTo(map!);
  }

  /**
   * Fit the ring into the part of the map the sheet leaves. MapLibre adds this
   * margin to the map's own padding (the sheet), and on the globe a fit that
   * can't be made throws instead of returning nothing. On a phone with the
   * sheet up it threw, and the place was never saved (R13-30). So the margin
   * shrinks to what is free, and any failure falls back to flying to the centre.
   */
  function frameRing() {
    if (!centre || !map) return;
    const m = map;
    const [west, south, east, north] = boundingBox(centre, radiusKm * 1000);
    const bounds: [[number, number], [number, number]] = [
      [west, south],
      [east, north],
    ];
    const own = m.getPadding();
    const { clientWidth: w, clientHeight: h } = m.getContainer();
    const freeW = Math.max(0, w - (own.left ?? 0) - (own.right ?? 0));
    const freeH = Math.max(0, h - (own.top ?? 0) - (own.bottom ?? 0));
    // The desk's margins, scaled down so they never take more than half the free space.
    const sx = Math.min(1, (freeW * 0.5) / 140);
    const sy = Math.min(1, (freeH * 0.5) / 260);
    const padding = {
      top: Math.floor(70 * sy),
      bottom: Math.floor(190 * sy),
      left: Math.floor(70 * sx),
      right: Math.floor(70 * sx),
    };
    try {
      if (freeW > 40 && freeH > 40 && m.cameraForBounds(bounds, { padding, maxZoom: 15 })) {
        m.fitBounds(bounds, { padding, duration: 900, maxZoom: 15 });
        return;
      }
    } catch (err) {
      console.warn('[scout] fitting the ring failed; flying to the centre instead', err);
    }
    // The radius takes about 40% of the shorter free side. Metres per pixel at
    // zoom z on 512 px tiles: 40 075 017 · cos(lat) / (512 · 2^z).
    const span = Math.max(40, Math.min(freeW, freeH)) * 0.42;
    const metresPerPx = (radiusKm * 1000) / span;
    const cosLat = Math.max(0.01, Math.cos((centre.lat * Math.PI) / 180));
    const zoom = Math.min(15, Math.max(1, Math.log2((40_075_017 * cosLat) / (512 * metresPerPx))));
    try {
      m.flyTo({ center: [centre.lon, centre.lat], zoom, duration: 900 });
    } catch (err) {
      console.warn('[scout] flying to the place failed', err);
    }
  }

  function drawSun() {
    if (!styleReady) return;
    const source = map?.getSource(SUN_SOURCE) as GeoJSONSource | undefined;
    if (!source) return;
    if (!centre || !day) {
      source.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const at = centre;
    const features: GeoJSON.Feature[] = [];
    /** Where a bearing meets the radius ring — the horizon, on the ground. */
    const onRing = (azimuth: number) => {
      const p = destination(at, azimuth, radiusKm * 1000);
      return [p.lon, p.lat] as [number, number];
    };

    // Sunrise and sunset sit on the ring where the sun will actually come up and
    // go down, so the ring doubles as a compass for the day — and each gets a
    // ray from where you stand, cool for the morning and warm for the evening,
    // so the two directions of the day read from across the room.
    for (const [when, colour] of [
      [day.times.sunrise, '#8cc3ea'],
      [day.times.sunset, '#f08a3c'],
    ] as const) {
      if (!when) continue;
      const index = Math.round((when.getTime() - day.dayStart.getTime()) / 60_000);
      const sample = day.samples[Math.min(day.samples.length - 1, Math.max(0, index))];
      const edge = onRing(sample.azimuth);
      features.push({
        type: 'Feature',
        properties: { kind: 'riseset', colour },
        geometry: { type: 'LineString', coordinates: [[at.lon, at.lat], edge] },
      });
      features.push({
        type: 'Feature',
        properties: { kind: 'event', colour },
        geometry: { type: 'Point', coordinates: edge },
      });
    }

    const now = current();
    if (now && now.altitude > -0.833) {
      const sunEdge = destination(at, now.azimuth, radiusKm * 1000);
      features.push({
        type: 'Feature',
        properties: { kind: 'ray' },
        geometry: { type: 'LineString', coordinates: [[at.lon, at.lat], [sunEdge.lon, sunEdge.lat]] },
      });
      // Direction only, at a fixed length. True shadow length is metres, not
      // kilometres — a 10m wall at 5° throws 114m, a single pixel at this scale.
      const shadowEdge = destination(at, shadowBearing(now.azimuth), radiusKm * 550);
      features.push({
        type: 'Feature',
        properties: { kind: 'shadow' },
        geometry: { type: 'LineString', coordinates: [[at.lon, at.lat], [shadowEdge.lon, shadowEdge.lat]] },
      });
    }
    if (now && now.altitude > -0.833) {
      // The bearing marker, at the end of its own ray. The sun *itself* is drawn
      // in the sky by the dome layer; this is the point on the ground the ray
      // arrives at, which is what tells you where to stand.
      features.push({
        type: 'Feature',
        properties: { kind: 'sun' },
        geometry: { type: 'Point', coordinates: onRing(now.azimuth) },
      });
    }

    source.setData({ type: 'FeatureCollection', features });
  }

  function drawMoon() {
    if (!styleReady) return;
    const source = map?.getSource(MOON_SOURCE) as GeoJSONSource | undefined;
    if (!source) return;
    if (!centre || !moonSamples.length || !shown.moonPath) {
      source.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const at = centre;
    const features: GeoJSON.Feature[] = [];

    const now = currentMoon();
    const instant = currentInstant();
    if (now && instant && now.altitude > -0.833) {
      const edge = destination(at, now.azimuth, radiusKm * 1000);
      features.push({
        type: 'Feature',
        properties: { kind: 'ray' },
        geometry: { type: 'LineString', coordinates: [[at.lon, at.lat], [edge.lon, edge.lat]] },
      });
      features.push({
        type: 'Feature',
        properties: { kind: 'moon', lit: moonIllumination(instant).fraction },
        geometry: { type: 'Point', coordinates: [edge.lon, edge.lat] },
      });
    }

    source.setData({ type: 'FeatureCollection', features });
  }


  /**
   * What the shadow pass last knew about the monolith.
   *
   * The monolith is the one caster that moves without the sun moving, so the
   * recast guard cannot see a change in it. Rather than have six call sites
   * remember to say so, `drawSlab` compares it to what was last drawn and
   * speaks up only when it has genuinely moved, grown or gone away — which
   * keeps a slider scrub, where it has done none of those, free.
   */
  let lastSlab = '';

  /** The monolith: its footprint extruded, and the shadow it throws. */
  function drawSlab() {
    if (!styleReady) return;
    const source = map?.getSource(SLAB_SOURCE) as GeoJSONSource | undefined;
    if (!source) return;

    const signature =
      shown.monolith && centre ? `${slab.lon},${slab.lat},${slab.heightM},${slab.sizeM}` : '';
    if (glShadows && signature !== lastSlab) {
      lastSlab = signature;
      lastCast = null;
      invalidate({ shadows: true });
    }

    if (!shown.monolith || !centre) {
      source.setData({ type: 'FeatureCollection', features: [] });
      slabMarker.remove();
      return;
    }

    slabMarker.setLngLat([slab.lon, slab.lat]).addTo(map!);
    const features: GeoJSON.Feature[] = [
      {
        type: 'Feature',
        properties: { kind: 'slab', height: slab.heightM },
        geometry: { type: 'Polygon', coordinates: [monolithFootprint()] },
      },
    ];

    // Under the custom layer the monolith's shadow is cast with the buildings'
    // instead, so that the two cannot pool where they cross. Here it is only
    // ever the fallback's copy.
    const now = current();
    const shadow = glShadows ? null : now && monolithShadow(now);
    if (shadow) {
      features.push({
        type: 'Feature',
        properties: { kind: 'shadow', lengthM: Math.round(shadow.lengthM) },
        geometry: { type: 'Polygon', coordinates: [shadow.ring] },
      });
    }
    source.setData({ type: 'FeatureCollection', features });
  }

  /* ── The frame ─────────────────────────────────────────────────────────
     Where the lens is pointed, drawn on the ground, and what that means for
     the sun. The wedge is only the horizontal half of the answer — the frame
     is a rectangle in the sky and the vertical half needs the tilt, which no
     map can show. That part is in the panel, not here. */

  /** Field of view for the lens currently chosen. */
  const currentFov = () =>
    fieldOfView(sensorByKey(lens.sensor) ?? SENSORS[0], lens.focalLengthMm, lens.orientation);

  function drawFrame() {
    if (!styleReady) return;
    const source = map?.getSource(FRAME_SOURCE) as GeoJSONSource | undefined;
    const ghostSource = map?.getSource(GHOST_FRAME_SOURCE) as GeoJSONSource | undefined;
    if (!source || !ghostSource) return;
    if (!shown.frame || !centre) {
      source.setData({ type: 'FeatureCollection', features: [] });
      ghostSource.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    // Drawn to the radius, because that is the area being scouted. It is not a
    // claim about what the lens can resolve at that distance.
    const rangeM = radiusKm * 1000;
    const fov = currentFov();
    source.setData({
      type: 'FeatureCollection',
      features: [
        frameWedge(centre, lens.bearing, fov.horizontalDeg, rangeM),
        frameAxis(centre, lens.bearing, rangeM),
      ],
    });

    // Issue #60: a past visit's own frame, drawn from this same coordinate —
    // its own sensor and focal length decide its own field of view, never the
    // live lens's, since the whole point is showing the *original* framing
    // rather than describing it through today's settings.
    if (!ghostFrame) {
      ghostSource.setData({ type: 'FeatureCollection', features: [] });
    } else {
      const ghostFov = fieldOfView(sensorByKey(ghostFrame.sensor) ?? SENSORS[0], ghostFrame.focalLengthMm, ghostFrame.orientation);
      ghostSource.setData({
        type: 'FeatureCollection',
        features: [
          frameWedge(centre, ghostFrame.bearing, ghostFov.horizontalDeg, rangeM),
          frameAxis(centre, ghostFrame.bearing, rangeM),
        ],
      });
    }
  }

  /* ── The line of sight ─────────────────────────────────────────────────
     Bare-earth only, and it says so everywhere it appears. The height field is
     the one the landform shadows already loaded, so this costs a march over
     data that is in memory rather than a fetch. */

  function solveSight() {
    sight = null;
    if (!shown.sight || !centre) return;
    const field = terrainShadows?.state().field;
    if (!field) return;
    if (target.lat === 0 && target.lon === 0) return;
    sight = lineOfSight(field, centre, { lat: target.lat, lon: target.lon }, {
      targetM: target.heightM,
      samples: 320,
    });
  }

  function drawSight() {
    if (!styleReady) return;
    const source = map?.getSource(SIGHT_SOURCE) as GeoJSONSource | undefined;
    if (!source) return;
    if (!shown.sight || !centre) {
      source.setData({ type: 'FeatureCollection', features: [] });
      sightMarker.remove();
      return;
    }
    sightMarker.setLngLat([target.lon, target.lat]).addTo(map!);
    source.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          // `clear` drives which of the two line layers draws it, so it must be
          // a real boolean even before a height field has arrived — an absent
          // property would match neither filter and the line would vanish.
          properties: { clear: sight?.clear === true },
          geometry: {
            type: 'LineString',
            coordinates: [[centre.lon, centre.lat], [target.lon, target.lat]],
          },
        },
      ],
    });
  }

  const SIGHT_CHART = { width: 320, height: 84 };

  function renderSight() {
    const box = $<HTMLElement>('sightline');
    if (!shown.sight || !centre) {
      box.hidden = true;
      return;
    }
    box.hidden = false;

    if (!sight || !sight.samples.length) {
      $('sight-ground').setAttribute('d', '');
      $('sight-ray').setAttribute('d', '');
      $('sight-block').setAttribute('cx', '-10');
      // Say which of the three reasons it is. "Waiting for the elevation" is
      // true of all of them and useful for none — at a wide view it never
      // arrives, and a message that waits forever reads as a hung feature
      // rather than as a map you need to zoom.
      const terrain = terrainShadows?.state();
      $('sight-verdict').textContent =
        sight?.note
        ?? (terrain?.tooWide
          ? 'Zoom in to load the elevation this needs.'
          : terrain?.field
            ? 'Drag the ring to what you want to see.'
            : 'Waiting for the elevation.');
      $('sight-detail').textContent = '';
      return;
    }

    const geometry = profileGeometry(sight, SIGHT_CHART.width, SIGHT_CHART.height);
    $('sight-ground').setAttribute('d', geometry.terrainPath);
    $('sight-ray').setAttribute('d', geometry.sightPath);
    const block = $('sight-block');
    block.setAttribute('cx', String(geometry.blockPoint ? geometry.blockPoint[0] : -10));
    block.setAttribute('cy', String(geometry.blockPoint ? geometry.blockPoint[1] : -10));

    $('sight-verdict').textContent = sight.note;
    const rise = sight.targetAltitudeDeg;
    $('sight-detail').textContent = [
      `${formatDistance(sight.distanceM)} ${compassPoint(sight.bearing)}`,
      rise == null ? '' : `${rise >= 0 ? '+' : ''}${rise.toFixed(1)}° above level`,
      `eye ${formatLength(sight.eyeM)}${sight.targetM ? `, subject ${formatHeight(sight.targetM)}` : ''}`,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  /* ── The dome ──────────────────────────────────────────────────────────
     Split in two, because almost none of it depends on the time. The horizon
     ring, the day's own arc, the hour beads, the solstice arcs and the moon's
     path are all properties of *the day* — rebuilding six hundred trigonometric
     points on every pointer move of the slider was most of why dragging it
     stuttered. Only the sun's disc, its ray, its plumb line and the moon's
     marker actually move, and that is four points. */

  /**
   * The ground the dome stands on, in the metres the renderer is using.
   *
   * `dome.ts` states its altitudes as metres above the ground *at the centre*,
   * and `MercatorCoordinate.fromLngLat` measures from sea level. Those are the
   * same number only at the coast. Anywhere higher the whole ring was drawn
   * that far underground — on a 600 m plateau the horizon ring sat 600 m below
   * the street, the arc appeared to saw through the hills it was supposed to
   * stand over, and the sun could be buried in a ridge it was clearing by a
   * kilometre.
   *
   * Read back from the renderer rather than from the DEM on purpose:
   * `queryTerrainElevation` returns the height *with the terrain exaggeration
   * applied*, and the arc has to agree with the ground actually drawn rather
   * than with the ground as surveyed. Null means terrain is off, and then the
   * ground genuinely is the plane at zero.
   */
  let domeBaseM = 0;

  function groundUnderPin(): number {
    if (!map || !centre) return 0;
    try {
      return map.queryTerrainElevation(centre) ?? 0;
    } catch {
      return 0;
    }
  }

  /**
   * Terrain height at a point, in the dome's own frame.
   *
   * For the marks that belong *on* the ground — the horizon ring, the foot of
   * the plumb line. A flat ring at the pin's own height is right only on a
   * plain; on a hillside half of it hovers and the other half is buried, which
   * is the single most obvious way this drawing used to look broken.
   */
  function groundOffsetAt(lon: number, lat: number): number {
    if (!map) return 0;
    try {
      const height = map.queryTerrainElevation({ lng: lon, lat });
      return height == null ? 0 : height - domeBaseM;
    } catch {
      return 0;
    }
  }

  /**
   * A dome point in the units both projections need.
   *
   * `altitudeM` arrives measured from the ground under the pin, which is what
   * `dome.ts` deals in; both numbers that come back are measured from sea
   * level, which is what the map deals in. `domeBaseM` is the difference.
   *
   * The metres are not a convenience — the globe projection takes elevation in
   * metres and the mercator one takes it in mercator units, and a vertex that
   * states only one of them is wrong under the other. See `dome-layer.ts`.
   */
  const projectToMercator = (lon: number, lat: number, altitudeM: number): DomeVertex => {
    const seaLevelM = altitudeM + domeBaseM;
    const m = maplibregl.MercatorCoordinate.fromLngLat({ lng: lon, lat }, seaLevelM);
    return [m.x, m.y, m.z ?? 0, seaLevelM];
  };

  /** Everything on the dome that stays put for a whole day. */
  let domeStatic: DomeGeometryData | null = null;
  const EMPTY_DOME: DomeGeometryData = {
    lines: new Float32Array(0),
    runs: [],
    points: new Float32Array(0),
  };

  function rebuildDomeStatic() {
    domeStatic = null;
    if (!map || !styleReady || !centre || !day) return;

    // Milky Way mode's dome used to be a fixed NIGHT_DOME_RADIUS_M, on its
    // own scale — that collapsed into this same call once its dome started
    // tracking the scouting radius too. See `domeRadiusFor`'s own header.
    const radius = domeRadiusFor(radiusKm * 1000);
    const geometry = new DomeGeometry(projectToMercator);
    const ink = inkColour(basemap);

    // Sampling is a *drawing* decision here, not a smoothness one.
    //
    // The arc's weight comes from soft sprites laid along it, so the spacing of
    // the samples is the spacing of the sprites: at one point every eight
    // minutes they landed several pixels apart and the sun's path — the loudest
    // mark on the page — rendered as a chain of beads with a hairline threaded
    // through it. A ring framed in the viewport is roughly two thousand pixels
    // around, so it takes a few hundred samples before the sprites overlap into
    // a stroke. Line vertices are cheap; a dotted arc is not.
    const step = Math.max(1, Math.floor(day.samples.length / 720));
    const coarse = day.samples.filter((_, i) => i % step === 0);

    /**
     * A path on the dome: solid where the body is up, dotted where it is not.
     *
     * The dotted half is the whole reason this is a ring rather than an arc. An
     * arc that stops at the horizon tells you where the sun goes; a ring that
     * carries on underneath tells you *how* it gets there — how far round and
     * how steeply it comes back — and at a glance that is the difference between
     * a shallow northern evening and a vertical tropical one.
     *
     * Drawn as spaced points rather than as a dashed line because a GL line
     * strip has no dash pattern, and points at this spacing read as one.
     */
    const ridePath = (
      samples: Array<{ azimuth: number; altitude: number }>,
      solid: RGBA | ((index: number) => RGBA),
      dotted: RGBA,
      width = WIDTH.arc,
      dotSize = 3,
      lift: RGBA | null = null,
    ) => {
      const { above, below } = splitAtHorizon(domePath(centre!, samples, radius));
      // The whole lift first, then the whole mark: one buffer, drawn in the
      // order it was filled, so anything pushed later sits on top.
      if (lift) {
        for (const run of above) geometry.push(run, 'strip', lift, width + WIDTH.lift);
      }
      let seen = 0;
      for (const run of above) {
        // The colour callback is indexed within its own run, but a path split
        // at the horizon arrives in pieces — so the offset has to be carried
        // across or the second piece would repeat the first's colours.
        const from = seen;
        const at = typeof solid === 'function' ? (i: number) => solid(from + i) : solid;
        geometry.push(run, 'strip', at, width);
        seen += run.length;
      }
      // Evenly spaced in ring angle rather than in array index, so a coarsely
      // sampled path and a finely sampled one produce the same dotted line.
      const stride = dotStride(samples.length);
      for (const run of below) {
        geometry.push(run.filter((_, i) => i % stride === 0), 'points', dotted, dotSize);
      }
    };

    if (shown.sunPath) {
      // The horizon itself, as a ring on the ground. It is what the arc is
      // measured against — where it crosses this circle is sunrise and sunset —
      // and without it the tilt of the arc has nothing to be tilted relative to.
      // Laid on the terrain rather than on a plane through the pin. A flat ring
      // is right only where the ground is flat; on a slope it used to hover at
      // one side and vanish into the hill at the other, which read as a bug
      // rather than as the level circle it is.
      //
      // Height is sampled every four degrees and the vertices are stepped every
      // half degree between them. The two densities answer different questions:
      // the terrain does not change shape between adjacent samples, but the
      // sprites that give the ring its weight have to be a few pixels apart or
      // the circle comes out dashed. Sampling the DEM at the drawing density
      // would mean seven hundred terrain queries on every rebuild for a ground
      // profile that four degrees already describes.
      const SAMPLE_DEG = 4;
      const DRAW_DEG = 0.5;
      const seats: number[] = [];
      for (let bearing = 0; bearing <= 360; bearing += SAMPLE_DEG) {
        const point = domePosition(centre, bearing, 0, radius);
        seats.push(groundOffsetAt(point.lon, point.lat));
      }
      const horizon: Array<{ lon: number; lat: number; altitudeM: number }> = [];
      for (let bearing = 0; bearing <= 360; bearing += DRAW_DEG) {
        const at = bearing / SAMPLE_DEG;
        const low = Math.min(Math.floor(at), seats.length - 1);
        const high = Math.min(low + 1, seats.length - 1);
        const height = seats[low] + (seats[high] - seats[low]) * (at - low);
        const point = domePosition(centre, bearing, 0, radius);
        // Two metres of daylight under it: at ground level the ring disappears
        // into the terrain it is drawn on wherever the DEM and the vector map
        // disagree by a hair.
        horizon.push({ ...point, altitudeM: height + 2 });
      }
      geometry.push(horizon, 'strip', [...ink, 0.26] as RGBA, WIDTH.horizon);

      // The arc, painted with the light along it.
      //
      // It used to be one flat ink line, which said only *where* the sun goes.
      // The same curve carrying the colour of the light at each moment says
      // *when* as well: deep blue before dawn, the orange band at the horizon,
      // pale gold climbing to white at noon. It costs one lookup a vertex and
      // turns a piece of geometry into a timeline you can read at a glance.
      //
      // That lookup is now the *spectral* one, the same integral the panel's
      // swatch and the day strip come out of, rather than the hand-fitted
      // altitude ramp `sunlightColour` still drives the basemap with. Two
      // pictures of the same light, computed two different ways, were free to
      // disagree — and did, because only one of them knew where it was: the
      // ramp has no idea whether the pin is a coast or a ridge, and this does.
      //
      // Issue #23 asked for a deliberate choice between this — the per-vertex
      // light colour, which reads as a timeline — and a neutral heavy stroke,
      // which reads more clearly at a glance and is closer to the reference
      // it linked. This keeps the timeline. The reference is one screenshot of
      // one moment; the colour is the answer to "what is the light doing" for
      // every moment of the day at once, which is Scout's actual subject, and
      // throwing it away for a flatter mark would be trading the thing this
      // page is for in exchange for looking more like someone else's page.
      // `WIDTH.arc` and `liftColour` were raised instead, in the same commit,
      // so the ring gets the reference's *weight* without losing its colour.
      const aboveHorizon = coarse.filter((s) => s.altitude > -0.5);
      const arcField = terrainShadows?.state().field ?? null;
      const arcAir = atmosphereNow(
        arcField && centre ? elevationAt(arcField, centre.lon, centre.lat) : null,
        arcField,
        currentInstant(),
      );
      const arcColour = (i: number): RGBA => {
        const sample = aboveHorizon[Math.min(i, aboveHorizon.length - 1)];
        return [...rgbOf(beamColour(sample?.altitude ?? 0, arcAir)), 0.95] as RGBA;
      };
      ridePath(coarse, arcColour, [...ink, 0.5] as RGBA, WIDTH.arc, 3.4, liftColour(basemap));

      // Hour beads. The arc they sit on is now a dark band on every basemap —
      // that is what the lift is for — so the beads are light on all of them.
      // Ink here would be dark on dark on the paper map, which is where the
      // hours became unreadable.
      const marks = hourMarks(centre, coarse, radius, timeZone);
      if (marks.length) {
        geometry.push(marks, 'points', [...liftColour(basemap).slice(0, 3), 0.6] as RGBA, 11);
        geometry.push(marks, 'points', [0.99, 0.99, 1, 0.97] as RGBA, 6, 2);
      }
    }

    // The two extremes of the year, on the same dome and in the same units as
    // today's. One day's path says where the sun goes today; these say what this
    // spot can ever do — whether a wall shaded now is shaded all year or only
    // until June.
    if (shown.solstice && solsticeDays) {
      // The one mark on the dome with no lift stroke underneath it at all —
      // every other path here got one from issue #23 onward, this one was
      // simply never carried along, and on the paper basemap it was the
      // easiest of the four to lose entirely. Half the sun arc's lift width,
      // in keeping with how quiet the solstice paths are meant to stay.
      //
      // Both seasons' runs are collected before anything is drawn, then every
      // lift stroke, then every tint — the same "whole lift first, then the
      // whole mark" ordering ridePath uses above, so June's tint can never be
      // painted over by December's lift where the two paths cross.
      const solsticeLift = liftColour(basemap);
      const seasonRuns: Array<{ tint: RGBA; runs: ReturnType<typeof splitAtHorizon>['above'] }> = [];
      for (const [season, reference] of [
        ['june', solsticeDays.june],
        ['december', solsticeDays.december],
      ] as const) {
        const tint: RGBA =
          season === 'june' ? [0.94, 0.68, 0.35, 0.7] : [0.52, 0.62, 0.85, 0.7];
        const referenceStep = Math.max(1, Math.floor(reference.samples.length / 120));
        const path = domePath(
          centre,
          reference.samples.filter((_, i) => i % referenceStep === 0),
          radius,
        );
        seasonRuns.push({ tint, runs: splitAtHorizon(path).above });
      }
      for (const { runs } of seasonRuns) {
        for (const run of runs) {
          geometry.push(
            run,
            'strip',
            [solsticeLift[0], solsticeLift[1], solsticeLift[2], solsticeLift[3] * 0.45] as RGBA,
            WIDTH.solstice + WIDTH.lift * 0.5,
          );
        }
      }
      for (const { tint, runs } of seasonRuns) {
        for (const run of runs) {
          geometry.push(run, 'strip', tint, WIDTH.solstice);
        }
      }
    }

    if (shown.corePath && coreSamples.length) {
      // A dusty violet, deliberately in neither family: the sun's arc is warm
      // and the moon's is cool silver, so a third mark in either would read as a
      // variant of one of them rather than as another object. Quieter than both,
      // because it is the only one of the three that is often not there at all.
      const coreLift = liftColour(basemap);
      ridePath(coreSamples, [0.74, 0.6, 0.95, 0.8], [0.74, 0.6, 0.95, 0.38], WIDTH.moon, 3, [
        coreLift[0],
        coreLift[1],
        coreLift[2],
        coreLift[3] * 0.56,
      ]);
    }

    if (shown.moonPath && moonSamples.length) {
      const moonCoarse = moonSamples.filter((_, i) => i % step === 0);
      // Cool silver, so it never competes with the sun's warm arc — but silver
      // on a white basemap is nothing at all, so it gets a lift of its own,
      // lighter than the sun's because it must stay the quieter of the two.
      const moonLift = liftColour(basemap);
      ridePath(moonCoarse, [0.72, 0.79, 0.92, 0.86], [0.72, 0.79, 0.92, 0.45], WIDTH.moon, 3, [
        moonLift[0],
        moonLift[1],
        moonLift[2],
        moonLift[3] * 0.68,
      ]);
    }

    domeStatic = geometry.data();
  }

  /**
   * The moving parts, merged onto the day's static geometry.
   *
   * One buffer upload either way, but the expensive half — projecting several
   * hundred points through mercator — happens once a day instead of once a
   * frame.
   */
  function updateDome() {
    if (!map || !styleReady || !centre || !day) {
      domeLayer.setGeometry(EMPTY_DOME);
      return;
    }
    // The ground under the pin arrives with the terrain tiles, not with the
    // page, and changes again when the view is switched or the terrain
    // exaggerated. A day's geometry built against the old base is in the wrong
    // place by the difference, so it is dropped rather than merged onto.
    const base = groundUnderPin();
    if (domeStatic && Math.abs(base - domeBaseM) > 0.5) domeStatic = null;
    domeBaseM = base;

    if (!domeStatic) rebuildDomeStatic();
    const now = current();
    if (!now || !domeStatic) {
      domeLayer.setGeometry(EMPTY_DOME);
      return;
    }

    if (shown.stars) {
      if (!starsWereShown) starsFadeStart = performance.now();
    } else {
      starsFadeStart = null;
    }
    starsWereShown = shown.stars;

    // Milky Way mode's dome used to be a fixed NIGHT_DOME_RADIUS_M, on its
    // own scale — that collapsed into this same call once its dome started
    // tracking the scouting radius too. See `domeRadiusFor`'s own header.
    const radius = domeRadiusFor(radiusKm * 1000);
    const moving = new DomeGeometry(projectToMercator);
    const ink = inkColour(basemap);
    const lift = liftColour(basemap);

    // Issue #48: the frame's own rectangle, drawn on the sky it actually
    // frames rather than left to two separate panels — the ground wedge
    // `drawFrame` already draws, and the sun/moon/core paths this dome
    // already carries. `frameOffsetToSky` (the inverse of the FOV solver's
    // own `projectToFrame`) walks each edge in the image plane and asks
    // where in the sky that point is; `domePosition` then puts it on the
    // same dome everything else here is drawn on, so the two cannot drift
    // out of registration with each other.
    if (shown.frame) {
      const aim = { bearing: lens.bearing, tiltDeg: lens.tiltDeg };
      const fov = currentFov();
      const halfH = fov.horizontalDeg / 2;
      const halfV = fov.verticalDeg / 2;
      // Corners, walked clockwise from the top left, with the first repeated
      // to close the ring exactly.
      const corners: Array<[number, number]> = [
        [-halfH, halfV],
        [halfH, halfV],
        [halfH, -halfV],
        [-halfH, -halfV],
        [-halfH, halfV],
      ];
      const STEPS_PER_EDGE = 16;
      const rectSky: SkyTarget[] = [];
      for (let e = 0; e < corners.length - 1; e++) {
        const [a0, u0] = corners[e];
        const [a1, u1] = corners[e + 1];
        for (let i = 0; i < STEPS_PER_EDGE; i++) {
          const t = i / STEPS_PER_EDGE;
          rectSky.push(frameOffsetToSky(a0 + (a1 - a0) * t, u0 + (u1 - u0) * t, aim));
        }
      }
      rectSky.push(rectSky[0]);
      const rectPoints = rectSky.map((sky) => domePosition(centre!, sky.azimuth, sky.altitude, radius));
      moving.push(rectPoints, 'strip', [...ink, 0.75] as RGBA, WIDTH.frameOverlay);
    }

    if (shown.moonPath) {
      const moonNow = currentMoon();
      if (moonNow && moonNow.altitude > -1) {
        // Cold and bright, with a small halo. The moon should look like the
        // moon and not like a second, paler sun.
        const at = domePosition(centre, moonNow.azimuth, moonNow.altitude, radius);
        moving.push([at], 'points', [lift[0], lift[1], lift[2], lift[3] * 0.8] as RGBA, 12);
        moving.push([at], 'points', [0.93, 0.95, 1, 0.98] as RGBA, 15, 2.4);
      }
    }

    if (now.altitude > -1) {
      const lit = rgbOf(sunlightColour(now.altitude));
      const sun = domePosition(centre, now.azimuth, now.altitude, radius);
      // The plumb line ends on the hillside under the sun, not at the height of
      // the pin — otherwise it stops in mid-air across a valley and buries
      // itself in a slope.
      const ground = {
        lon: sun.lon,
        lat: sun.lat,
        altitudeM: groundOffsetAt(sun.lon, sun.lat),
      };
      const origin = { lon: centre.lon, lat: centre.lat, altitudeM: 0 };

      // The ray you are actually standing in, and the plumb line down from the
      // sun — without the second one the height of the arc is ambiguous in
      // perspective. The ray fades along its length, from full at the sun to
      // nearly nothing at your feet, so it reads as light arriving rather than
      // as a stick joining two dots.
      moving.push([origin, sun], 'lines', [lift[0], lift[1], lift[2], lift[3] * 0.8] as RGBA, WIDTH.ray + WIDTH.lift);
      moving.push(
        [origin, sun],
        'lines',
        (i) => [...lit, i === 0 ? 0.32 : 1] as RGBA,
        WIDTH.ray,
      );
      moving.push([sun, ground], 'lines', [...ink, 0.4] as RGBA, WIDTH.plumb);

      // The disc itself: a hot near-white core inside a wide halo of the
      // moment's own colour. At noon that halo is pale and tight; at sunset it
      // is a broad orange bloom, which is what the sun actually looks like and
      // what makes the marker findable on a bright satellite basemap.
      const core: RGBA = [
        Math.min(1, lit[0] * 0.35 + 0.65),
        Math.min(1, lit[1] * 0.45 + 0.55),
        Math.min(1, lit[2] * 0.55 + 0.45),
        1,
      ];
      // Seated on a dark disc, for the same reason the arc is: a hot white core
      // over a white plaza is nothing. The seat is only a little wider than the
      // core — enough to give it an edge, not enough to read as a ring of its
      // own — and the halo is wider than both.
      // Big enough to be picked up: the disc is also the handle for dragging
      // time (see "Dragging the sun"), so it is drawn at a fingertip's size.
      moving.push([sun], 'points', [lift[0], lift[1], lift[2], lift[3] * 0.9] as RGBA, 24);
      moving.push([sun], 'points', [...lit, 0.95] as RGBA, 38, 3.4);
      moving.push([sun], 'points', core, 19);
    }

    // The catalogue sky: stars, their constellations, and the galactic
    // plane's own band — what the core's single arc could never show, which
    // is the shape of the rest of the night around it. Recomputed every
    // frame like the sun and moon markers above rather than cached with the
    // day's static geometry: a star's altitude and azimuth change with
    // sidereal time exactly as fast as the sun's do, so a figure built once
    // and left in place would visibly drift out of register as the slider
    // moved through the night.
    const instant = currentInstant();
    const starsNote = $<HTMLElement>('core-stars-note');
    starsNote.hidden = true;
    const sayStars = (text: string) => {
      starsNote.hidden = false;
      starsNote.textContent = text;
    };
    // Reset here, once, rather than in each of the branches below that can
    // leave the catalogue undrawn (too bright, no catalogue, moon-washed) —
    // a tap has nothing to find in any of those cases, and a stale list from
    // whenever stars were last actually up would answer it wrongly instead
    // of not at all.
    visibleStars = [];
    if (shown.stars && starsUnavailable) {
      sayStars('Couldn’t load the star catalogue. Everything else still works.');
    }
    if (shown.stars && starCatalog && instant) {
      // 0 the instant stars turn on, 1 once `STAR_FADE_MS` has passed — folded
      // into `dark` below so the band and the field haze ramp up with it, and
      // multiplied separately wherever a pass (the catalogue stars themselves,
      // their constellation lines, the brightest stars' bloom) draws at a
      // strength `dark` does not otherwise touch.
      const fadeIn =
        prefersReducedMotion() || starsFadeStart == null
          ? 1
          : Math.min(1, (performance.now() - starsFadeStart) / STAR_FADE_MS);
      const dark = starVisibility(now.altitude) * fadeIn;
      // Captured once so the closures below (`.flatMap`, `.map`) see a value
      // TS can still prove is non-null — `centre` is a mutable outer `let`,
      // and narrowing does not survive into a closure over one.
      const pin = centre;
      if (dark <= 0) {
        // The layer is on and doing nothing, and a control that appears to
        // have stopped working is worse than one that says plainly why: the
        // sky is still too bright, not broken.
        sayStars('Too bright for stars yet. They start to show after civil twilight.');
      } else {
        const moonNow = currentMoon();
        const limit = limitingMagnitude(
          now.altitude,
          moonNow?.altitude ?? -90,
          moonIllumination(instant).fraction,
          starCatalogLimit,
        );

        if (limit <= -2) {
          sayStars('The moon is too bright right now for any catalogue star to show.');
        } else {
          const all = starPositions(starCatalog, pin.lat, pin.lon, instant, -1);
          const posById = new Map(all.map((p) => [p.star.id, p]));
          const above = all
            .map((p) => ({ ...p, alpha: starAlpha(p.apparentMag, limit) }))
            .filter((p) => p.altitudeApparent > 0 && p.alpha > 0.02);

          const constellations = prominentConstellations(above);
          // Named stars bright enough to be worth calling out by name rather
          // than only by the constellation they belong to — most catalogue
          // entries have no proper name at all, so this is a short list even
          // when a great deal of the sky is up.
          const namedStars = above
            .filter((p) => p.star.name && p.alpha > 0.6)
            .sort((a, b) => a.star.mag - b.star.mag)
            .slice(0, 4)
            .map((p) => p.star.name);

          if (constellations.length) {
            sayStars(
              namedStars.length
                ? `Now overhead: ${constellations.join(', ')}. Brightest up: ${namedStars.join(', ')}.`
                : `Now overhead: ${constellations.join(', ')}.`,
            );
          } else {
            sayStars('Nothing in the catalogue clears the horizon from here right now.');
          }

          // The band first, so stars sit over it rather than under it. Three
          // passes at different galactic latitudes — the plane itself, and a
          // pass either side of it — for actual visual width rather than a
          // thread-thin great circle; the outer two are both fainter and
          // narrower, which is what gives the middle pass the look of a
          // bright core inside a hazy band rather than three equal rings.
          const bandLift = liftColour(basemap);
          const BAND_STEP_DEG = 3;
          const bandPasses: Array<{ galacticLatitude: number; widthScale: number; alphaScale: number }> = [
            { galacticLatitude: 0, widthScale: 1, alphaScale: 1 },
            { galacticLatitude: 6, widthScale: 0.7, alphaScale: 0.55 },
            { galacticLatitude: -6, widthScale: 0.7, alphaScale: 0.55 },
          ];
          for (const pass of bandPasses) {
            const bandSamples = galacticPlane(pin.lat, pin.lon, instant, BAND_STEP_DEG, pass.galacticLatitude);
            const bandPath = domePath(pin, bandSamples, radius);
            const { above: bandAbove } = splitAtHorizon(bandPath);
            let seen = 0;
            for (const run of bandAbove) {
              const from = seen;
              const brightnessAt = (i: number) => galacticBandBrightness((from + i) * BAND_STEP_DEG) * pass.alphaScale;
              if (pass.galacticLatitude === 0) {
                moving.push(
                  run,
                  'strip',
                  (i) =>
                    [
                      bandLift[0],
                      bandLift[1],
                      bandLift[2],
                      Math.min(1, bandLift[3] * 0.5 * NIGHT_VISIBILITY_BOOST * dark * brightnessAt(i)),
                    ] as RGBA,
                  WIDTH.moon + WIDTH.lift,
                );
              }
              moving.push(
                run,
                'strip',
                (i) => [0.86, 0.88, 0.95, Math.min(1, 0.4 * NIGHT_VISIBILITY_BOOST * dark * brightnessAt(i))] as RGBA,
                WIDTH.moon * pass.widthScale,
              );
              seen += run.length;
            }
          }

          if (starEdges?.length) {
            const linePoints: ReturnType<typeof domePosition>[] = [];
            const lineAlphas: number[] = [];
            for (const edge of starEdges) {
              const a = posById.get(edge.a.id);
              const b = posById.get(edge.b.id);
              if (!a || !b || a.altitudeApparent <= 0 || b.altitudeApparent <= 0) continue;
              const edgeAlpha = Math.min(starAlpha(a.apparentMag, limit), starAlpha(b.apparentMag, limit));
              if (edgeAlpha <= 0.02) continue;
              linePoints.push(
                domePosition(pin, a.azimuth, a.altitudeApparent, radius),
                domePosition(pin, b.azimuth, b.altitudeApparent, radius),
              );
              lineAlphas.push(edgeAlpha, edgeAlpha);
            }
            moving.push(linePoints, 'lines', (i) => [...ink, 0.28 * lineAlphas[i] * fadeIn] as RGBA, 1);
          }

          // The unresolved background: millions of ordinary stars too faint
          // for any catalogue, individually invisible and collectively the
          // actual haze that makes the band read as a band rather than a
          // line — see `galacticFieldStars`. Static, not twinkle-modulated:
          // a real observer does not see any *one* of these flicker, only
          // the catalogue stars bright enough to resolve individually do.
          fieldStars ??= galacticFieldStars(FIELD_STAR_COUNT, FIELD_STAR_SEED);
          const fieldAbove = galacticFieldPositions(fieldStars, pin.lat, pin.lon, instant)
            .filter((p) => p.altitude > 0);
          // 0 at the faint end of the synthetic range, 1 at the bright end —
          // never negative, unlike a bare `(5.2 - mag)` would be for the
          // fainter half of the range.
          const fieldT = (i: number) => 1 - (fieldAbove[i].mag - FIELD_STAR_MIN_MAG) / FIELD_STAR_MAG_SPREAD;
          moving.push(
            fieldAbove.map((p) => domePosition(pin, p.azimuth, p.altitude, radius)),
            'points',
            (i) => [0.82, 0.85, 0.94, Math.min(1, dark * (0.1 + fieldT(i) * 0.45) * NIGHT_VISIBILITY_BOOST)] as RGBA,
            (i) => (1 + fieldT(i) * 0.8) * NIGHT_VISIBILITY_BOOST,
          );

          // A soft additive haze layered behind the fine dust above — the
          // same galactic-plane-weighted scatter, thinned out and blown up
          // through the engine's existing additive halo pass (see `push`'s
          // `glow` argument, and the sun/moon discs a few passes up, which
          // are the same trick at a different scale) rather than through
          // any new machinery. Real positions, not invented cloud shapes: a
          // long exposure blows a dense field of unresolved starlight into
          // exactly this kind of glow, and this is that, drawn instead of
          // photographed. Every point's own alpha stays low on purpose —
          // what reads as a billowing band is many of these overlapping in
          // screen space and adding together, the same way the real haze
          // is millions of individually-invisible stars, not one bright
          // shape.
          const PUFF_STRIDE = 5;
          const puffSource = fieldAbove.filter((_, i) => i % PUFF_STRIDE === 0);
          if (puffSource.length) {
            const puffT = (i: number) => 1 - (puffSource[i].mag - FIELD_STAR_MIN_MAG) / FIELD_STAR_MAG_SPREAD;
            moving.push(
              puffSource.map((p) => domePosition(pin, p.azimuth, p.altitude, radius)),
              'points',
              (i) => [0.86, 0.89, 0.98, Math.min(1, dark * (0.03 + puffT(i) * 0.05) * NIGHT_VISIBILITY_BOOST)] as RGBA,
              (i) => 14 + puffT(i) * 20,
              3,
            );
          }

          // Real time, not the scouted instant — scintillation is the
          // atmosphere moving *now*, unrelated to which moment of the night
          // the slider is parked on. `airmassAt` is shared with the colour
          // pass below it so the two stay physically consistent: the same
          // star at the same altitude gets the same airmass either way.
          const nowMs = performance.now();
          const airmassAt = (p: (typeof above)[number]) => airmass(p.altitudeApparent);
          const starPoints = above.map((p) => domePosition(pin, p.azimuth, p.altitudeApparent, radius));
          visibleStars = above.map((p, i) => ({ star: p.star, point: starPoints[i] }));
          moving.push(
            starPoints,
            'points',
            (i) => {
              const p = above[i];
              const [r, g, b] = reddenForAirmass(starColour(p.star.ci), airmassAt(p));
              const flicker = twinkle(p.star.id, nowMs, airmassAt(p));
              return [r, g, b, Math.min(1, p.alpha * flicker * fadeIn)] as RGBA;
            },
            // Boosted for visibility (see `NIGHT_VISIBILITY_BOOST`), not for
            // brightness — this scales the whole clamped curve by the same
            // factor, so a star that used to draw twice the size of a
            // fainter neighbour still does; it is just a bigger dot doing
            // it, not a differently-shaped one.
            (i) => Math.min(6, Math.max(1, 4.2 - above[i].star.mag * 0.7)) * NIGHT_VISIBILITY_BOOST,
          );

          // A soft additive bloom for the handful of stars bright enough
          // that the naked eye actually sees them as radiant rather than as
          // a sharp point — the same treatment the sun and moon already get,
          // scaled down to something a star's actual brightness earns rather
          // than borrowing their exact numbers. Already the one deliberately
          // non-physical layer in this pass, so `NIGHT_VISIBILITY_BOOST`
          // applies to its alpha as well as its size, not just size like the
          // sharp point above it.
          const brilliant = above.filter((p) => p.star.mag < HALO_MAG_THRESHOLD);
          if (brilliant.length) {
            const haloPoints = brilliant.map((p) => domePosition(pin, p.azimuth, p.altitudeApparent, radius));
            moving.push(
              haloPoints,
              'points',
              (i) => {
                const p = brilliant[i];
                const [r, g, b] = reddenForAirmass(starColour(p.star.ci), airmassAt(p));
                return [r, g, b, Math.min(1, p.alpha * NIGHT_VISIBILITY_BOOST * fadeIn)] as RGBA;
              },
              (i) => Math.min(6, Math.max(1, 4.2 - brilliant[i].star.mag * 0.7)) * 2.6 * NIGHT_VISIBILITY_BOOST,
              2.2,
            );
          }

          // Self-perpetuating: each call that actually draws a twinkling
          // sky asks for one more, at a stride well under 60fps because a
          // slow atmospheric shimmer does not need a browser's full refresh
          // rate to read as smooth, and stops asking the moment stars are no
          // longer being drawn at all — daylight, the mode turning off, the
          // moon washing everything out — rather than needing to be told to
          // from anywhere else.
          scheduleTwinkleFrame();
        }
      }
    }

    domeLayer.setGeometry(mergeDomeGeometry(domeStatic, moving.data()));
    map.triggerRepaint();
  }

  /* ── Lighting ────────────────────────────────────────────────────────── */

  /** How much of the direct light survives the forecast cloud, 0–1. */
  function cloudScale(): number {
    const instant = currentInstant();
    if (!weather || !instant) return 1;
    // Never below a quarter: even under solid cloud the geometry is worth seeing
    // faintly, and fading it to nothing would look like the feature had broken.
    //
    // Reads the deck split where the forecast has it, so cirrus over a clear sun
    // no longer softens a shadow that would in fact still have an edge. Falls
    // back to the plain total where it does not.
    return 0.25 + 0.75 * directLightFractionFor(hourAt(weather, instant));
  }

  /**
   * The sun's colour for the map's own paint, from the same integral as the rest.
   *
   * Spectral while the sun is up, so the hillshade's highlight and the sky's
   * horizon are graded by *this place's* air rather than by a ramp that knows
   * only the altitude — a hazy coast and a clear ridge had been drawn with the
   * same light at the same hour.
   *
   * Below the horizon it falls back to the ramp, and that is not a compromise:
   * there is no beam to have a colour, and `sunlightColour`'s twilight hues are
   * a deliberate *look* rather than a measurement of anything. Also the fallback
   * before a place is chosen, when there is no air to speak of.
   */
  /**
   * The sun's colour as a hillshade highlight: part of the way to white and
   * half transparent. Opaque, an evening beam laid over every west-facing
   * slope came out as a mauve-brown stain across the Alps that read as a
   * rendering fault — the warmth belongs on the slope, not instead of it.
   */
  /**
   * The crown colour, a touch lighter or darker per tree by its `shade`
   * property — one canopy, not one green stamped across a park.
   */
  function shadedLeaves(colour: string): unknown {
    const m = colour.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i);
    if (!m) return colour;
    const channel = (h: string) => ['min', 255, ['*', parseInt(h, 16), ['coalesce', ['get', 'shade'], 1]]];
    return ['rgba', channel(m[1]), channel(m[2]), channel(m[3]), 1];
  }

  function softHighlight(colour: string): string {
    const m = colour.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i);
    if (!m) return colour;
    const [r, g, b] = [m[1], m[2], m[3]].map((h) => Math.round(parseInt(h, 16) * 0.6 + 255 * 0.4));
    return `rgba(${r}, ${g}, ${b}, 0.5)`;
  }

  function sunPaintColour(altitude: number, air: ReturnType<typeof atmosphereNow> | null): string {
    return altitude > 0 && air ? beamColour(altitude, air) : sunlightColour(altitude);
  }

  /**
   * The light basemap's own colours for this sun — see `pastelOverrides`.
   * Sixty-odd paint properties, so only repainted when the quantised mix
   * actually moves, which is only ever during twilight.
   */
  function applyPastel(altitude: number, force = false) {
    const mixNow = pastelMix(altitude);
    applyGlass(mixNow);
    if (!map || basemap !== 'light') return;
    if (!force && mixNow === lastPastel) return;
    lastPastel = mixNow;
    for (const { layerId, property, value } of pastelOverrides(map.getStyle().layers ?? [], altitude)) {
      try {
        map.setPaintProperty(layerId, property, value as never);
      } catch {
        /* a layer the style no longer has is not worth failing over */
      }
    }
  }

  function applySunLight() {
    if (!map || !styleReady) return;
    const now = current();
    const altitude = now?.altitude ?? -90;
    const azimuth = now?.azimuth ?? 0;

    // Computed once and handed on: this runs inside the batched frame, and the
    // sky wants the same answer the hillshade just got.
    const field = terrainShadows?.state().field ?? null;
    const air =
      centre && altitude > 0
        ? atmosphereNow(
            field ? elevationAt(field, centre.lon, centre.lat) : null,
            field,
            currentInstant(),
          )
        : null;

    map.setLight({
      anchor: 'map',
      // Hue from the sun, brightness from the buildings themselves — MapLibre
      // multiplies one by the other, so a literal sunlight colour here crushes
      // the whole city towards black at exactly the hours worth scouting.
      position: lightPosition(azimuth, altitude),
      color: extrusionLightColour(altitude, themeOf(basemap)),
      intensity: directionalIntensity(altitude, themeOf(basemap)),
    });

    // MapLibre doesn't throw for a missing layer, it fires an `error` event,
    // so the layer is checked first; the catch is for a bad value.
    const set = (layer: string, property: string, value: unknown) => {
      if (!map!.getLayer(layer)) return;
      try {
        map!.setPaintProperty(layer, property, value as never);
      } catch {
        /* a value this layer type won't take */
      }
    };

    // The pastel map carries the time of day in its own colours now, so the
    // wash over it only has to add the warmth of the low sun, not the dark.
    const wash = daylightWash(altitude);
    set('scout-daylight', 'fill-color', wash.colour);
    set(
      'scout-daylight',
      'fill-opacity',
      globeWashOpacity(basemap === 'light' ? wash.opacity * 0.4 : wash.opacity, altitude),
    );
    applyPastel(centre ? altitude : WELCOME_ALTITUDE);

    set('scout-hillshade', 'hillshade-illumination-direction', Math.round(azimuth) % 360);
    set('scout-hillshade', 'hillshade-highlight-color', softHighlight(sunPaintColour(altitude, air)));
    set('scout-hillshade', 'hillshade-shadow-color', shadowColour(altitude));
    // Deeper relief when the sun is low and raking, flat when it is overhead or
    // gone — the same reason the buildings' side-lighting peaks at dawn.
    set(
      'scout-hillshade',
      'hillshade-exaggeration',
      altitude > 0 ? 0.28 + 0.34 * Math.max(0, 1 - altitude / 25) : 0.1,
    );

    set('scout-shadows', 'fill-color', shadowColour(altitude));
    set('scout-shadows', 'fill-opacity', shadowFade(altitude, cloudScale()));
    // The custom layer holds the same ramp as a uniform. A shadow at dawn is a
    // different colour from one at noon, and that has to survive the change of
    // renderer or the two draw visibly different pictures.
    // Over a photograph the shadow darkens what is there. The paper map's
    // coloured shadow, lifted for 3D, is a mid grey-blue — lighter than dark
    // vegetation, so on satellite it read as bands of fog, not shade.
    shadowLayer.tint = basemap === 'satellite' ? [0.02, 0.025, 0.04] : rgbOf(shadowColour(altitude));
    shadowLayer.opacity = cloudScale();
    set('scout-slab-shadow', 'fill-opacity', 0.55 * cloudScale());
    set('scout-buildings', 'fill-extrusion-color', buildingFill(altitude, themeOf(basemap)));
    windowLayer.style = windowStyle(altitude, themeOf(basemap));
    const leaves = treeColours(altitude);
    set('scout-tree-crowns', 'fill-extrusion-color', shadedLeaves(leaves.crown));
    set('scout-tree-trunks', 'fill-extrusion-color', leaves.trunk);
    applySky(altitude, air);
  }

  /**
   * How strongly the globe's limb glows, by zoom.
   *
   * MapLibre's `atmosphere-blend` is the same idea Google Earth's globe is
   * built on: a soft halo along the curved edge, not a hard outline against
   * black. It only reads as atmosphere while the curvature is visible, so it
   * fades out over the same zoom range the globe itself flattens toward
   * Mercator — full at world scale, gone by the time a place fills the
   * screen, where a haze over the buildings would just look like fog.
   *
   * Kept low on purpose. `horizon-color` at a high sun is close to true
   * white — physically correct for the beam colour it is (see `beamColour`),
   * but the atmosphere shader spreads that colour across the *entire* disc,
   * not just the limb, so anything past a light touch overexposes the whole
   * globe at midday. 0.85 did exactly that. This is the same lesson the wash
   * ramp already had to learn once — a colour that is honest for a beam is
   * not automatically honest for a wash over everything under it.
   */
  const ATMOSPHERE_BLEND: unknown = ['interpolate', ['linear'], ['zoom'], 0, 0.22, 3, 0.12, 6, 0];

  /**
   * How much darker the night side of the *globe* gets than the same hour
   * would read at city zoom.
   *
   * `daylightWash`'s opacity tops out at 0.5 — tuned for a subtle mood over
   * a city, where anything stronger would start hiding the buildings and
   * shadows the page exists to show. A whole planet has no such buildings to
   * protect, and half-strength black over the stock basemap's midtones reads
   * as overcast dusk, not midnight — nothing like the stark day/night split
   * a globe like Google Earth's actually shows. So the globe gets its own,
   * darker ceiling, faded back to the city's own number over the same zoom
   * range the atmosphere ring fades out on.
   */
  const GLOBE_NIGHT_BOOST = 1.85;

  /**
   * How much of the night boost applies, 0–1, by altitude.
   *
   * Ramped in below the horizon only. The first version of this boosted
   * *any* wash strong enough to matter, which caught dawn and dusk as well
   * as midnight — and boosting an already-warm golden-hour wash by nearly
   * double did not make it a richer sunset, it smeared it into a flat pale
   * wash over the dark basemap's much darker midtones. Night is where the
   * wash goes from colour to near-black; that transition is exactly where
   * the boost should ramp in too, and nowhere else.
   */
  function globeNightBoostFactor(altitude: number): number {
    if (altitude >= 0) return 0;
    return Math.min(1, -altitude / 18);
  }

  function globeWashOpacity(baseOpacity: number, altitude: number): unknown {
    const boost = 1 + (GLOBE_NIGHT_BOOST - 1) * globeNightBoostFactor(altitude);
    const boosted = Math.min(1, baseOpacity * boost);
    return ['interpolate', ['linear'], ['zoom'], 0, boosted, 4, baseOpacity];
  }

  /**
   * The distance haze. It was the sky of a 2° sun at every hour — a dusk
   * brown — so in 3D every daytime ridge and the sky above it went mauve.
   * Low sun keeps that warm tone; as the sun climbs the haze follows the real
   * sky and pales toward white, the way air does over distance by day.
   */
  function fogColour(altitude: number): string {
    const base = skyColour(altitude);
    const k = Math.max(0, Math.min(1, (altitude - 2) / 10)) * 0.6;
    const m = base.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i);
    if (!m || k === 0) return base;
    return `#${[m[1], m[2], m[3]].map((h) => Math.round(parseInt(h, 16) * (1 - k) + 236 * k).toString(16).padStart(2, '0')).join('')}`;
  }

  function applySky(altitude: number, air: ReturnType<typeof atmosphereNow> | null) {
    if (!map) return;
    try {
      map.setSky({
        'sky-color': skyColour(altitude),
        'horizon-color': sunPaintColour(altitude, air),
        'fog-color': fogColour(altitude),
        'sky-horizon-blend': 0.55,
        'horizon-fog-blend': 0.55,
        'fog-ground-blend': 0.08,
        'atmosphere-blend': ATMOSPHERE_BLEND as never,
      });
    } catch {
      /* older builds without sky support simply go without */
    }
  }

  /* ── Building shadows ────────────────────────────────────────────────── */

  let shadowStats = { cast: 0, estimated: 0, longestM: 0, tooFar: false, omitted: 0 };
  /** Which shadows cover the pin now: from recorded heights, from estimated ones (S2). */
  let pinShade = { known: false, guessed: false };
  /** A shadow counts at the pin where the map draws it on the ground (above this, metres). */
  const PIN_EYE_M = 0.3;
  /** The footprints near the centre, kept for the skyline. */
  let nearby: Array<{ ring: Ring; height: number; estimated: boolean }> = [];
  /**
   * Everything in range to cast, gathered once per view rather than per frame,
   * each footprint carrying its own hull.
   *
   * The hull is computed once per gather and read by both passes — the cast and
   * the blocker depth map — because both used to derive it per building per
   * frame. See `ShadowOptions.hull`.
   */
  let castable: Array<{ ring: Ring; height: number; base?: number; estimated: boolean; hull?: Ring; bbox?: Bounds; reachM?: number }> = [];
  /**
   * The box `castable` was collected from.
   *
   * Kept because the hotspots are up to 2 km from the pin and this box is not:
   * it is bounded by the viewport. A spot outside it has no buildings loaded
   * around it, and a skyline built from an empty set says "lit all day" for a
   * courtyard — the one kind of error a scouting tool must never make quietly.
   * `buildingsCover` turns that into a stated absence instead.
   */
  let castableBox: { west: number; south: number; east: number; north: number } | null = null;
  /**
   * `castable`, bucketed for fast nearby queries.
   *
   * Rebuilt alongside `castable` — same trigger, same signature guard — so a
   * hotspot's skyline (`dayLightAt`) can look up only the buildings within
   * `SKYLINE_RADIUS_M` of *its own* point without scanning the whole set.
   * With H hotspots and B buildings in view, that turns O(H·B) into O(H·k).
   */
  let buildingGrid: BuildingGrid | null = null;
  /**
   * What `castable` was last gathered from, so a gather that found the same
   * buildings can stop rather than reassigning and forcing a recast. Cleared,
   * not just recomputed, wherever `castable` is emptied or the layers holding
   * its output are thrown away — a signature that outlived its geometry would
   * skip the one gather that had to happen.
   */
  let castableSignature = '';

  /**
   * The widest the length cap ever opens, whatever the sun is doing.
   *
   * The collection box used to be built from the *current* sun's throw, which
   * meant the set of buildings changed as the slider moved: buildings entered
   * and left the box on their own schedule and their shadows popped in and out
   * of existence mid-scrub. Gathering against a fixed margin instead makes the
   * set a property of where you are looking, so shadows only ever lengthen and
   * swing — which is the only thing they should do when time passes.
   */
  const COLLECT_MARGIN_M = maxShadowLength(90);

  /**
   * Gather the footprints worth casting. Expensive, and deliberately not on the
   * slider's path: `querySourceFeatures` walks every loaded tile.
   */
  /* ── Trees ───────────────────────────────────────────────────────────────
     Mapped trees where OpenStreetMap has them, estimated ones in the parks
     and woods where it does not — see `trees.ts` for why the two are kept
     apart. The shadow blockers built here feed the *drawing* only; they are
     never added to `castable`, so no estimated tree ever moves a light window
     or a hotspot's ranking. */
  let treeBlockers: Array<{ ring: Ring; height: number; estimated: boolean }> = [];
  let treeSignature = '';
  let treeTally = { mapped: 0, estimated: 0, pending: 0, failed: 0 };
  let treeWaitingForTiles = false;

  function collectTrees() {
    if (!map || !styleReady) return;
    const source = map.getSource(TREE_SOURCE) as GeoJSONSource | undefined;
    if (!source) return;
    if (shown.trees && map.getZoom() >= TREE_MIN_ZOOM && !map.isSourceLoaded('openmaptiles')) {
      // Half-loaded tiles hold half the parks: planting from them now, then
      // again once the rest land, is what made trees vanish and come back.
      // Keep what is drawn and plant once, when the tiles have settled.
      if (!treeWaitingForTiles) {
        treeWaitingForTiles = true;
        map.once('idle', () => { treeWaitingForTiles = false; collectTrees(); });
      }
      return;
    }
    if (!shown.trees || map.getZoom() < TREE_MIN_ZOOM) {
      if (treeSignature) {
        treeSignature = '';
        treeBlockers = [];
        treeTally = { mapped: 0, estimated: 0, pending: 0, failed: 0 };
        source.setData({ type: 'FeatureCollection', features: [] });
        invalidate({ shadows: true });
      }
      return;
    }

    // Anchored to the world, not the screen: the reach round the centre,
    // snapped outward to a fixed grid. Clipping to the viewport moved the
    // edge on every pan (and a pitched view's bounds run out to the horizon),
    // so trees along it blinked in and out.
    const middle = map.getCenter();
    const [rw, rs, re, rn] = boundingBox({ lat: middle.lat, lon: middle.lng }, TREE_REACH_M);
    const box = {
      west: Math.floor(rw / TREE_SNAP) * TREE_SNAP,
      south: Math.floor(rs / TREE_SNAP) * TREE_SNAP,
      east: Math.ceil(re / TREE_SNAP) * TREE_SNAP,
      north: Math.ceil(rn / TREE_SNAP) * TREE_SNAP,
    };

    const areas: ScatterArea[] = [];
    const addAreas = (features: GeoJSON.Feature[], kindOf: (p: Record<string, unknown>) => ScatterArea['kind'] | null) => {
      for (const feature of features) {
        const kind = kindOf((feature.properties ?? {}) as Record<string, unknown>);
        if (!kind) continue;
        const g = feature.geometry;
        const polygons = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
        for (const polygon of polygons) if (polygon[0]) areas.push({ ring: polygon[0] as Ring, kind });
      }
    };
    try {
      // Parks proper — not national parks or reserves, which run across
      // mountains and lakes and would be planted like a lawn.
      addAreas(map.querySourceFeatures('openmaptiles', { sourceLayer: 'park' }), (p) =>
        p.class === 'park' || p.class === 'garden' ? 'park' : null,
      );
      // Woods and forests are not planted. The basemap already shades them,
      // and filling a hillside with guessed trees every 9 m drew a solid
      // green slab — thousands of shapes, each with a shadow — that said
      // nothing true about the place and was the heaviest thing on a phone.
      addAreas(map.querySourceFeatures('openmaptiles', { sourceLayer: 'landcover' }), (p) =>
        p.subclass === 'park' ? 'park' : null,
      );
    } catch {
      return;
    }

    const water: Ring[] = [];
    try {
      for (const feature of map.querySourceFeatures('openmaptiles', { sourceLayer: 'water' })) {
        const g = feature.geometry;
        const polygons = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
        for (const polygon of polygons) if (polygon[0] && ringIntersects(polygon[0] as Ring, box)) water.push(polygon[0] as Ring);
      }
    } catch {
      /* no water layer, no exclusion */
    }

    const known = mappedTreesIn(box, () => collectTrees());
    // A street-tree city maps thousands per square kilometre. Over budget,
    // thin by a rank fixed to each tree's position, so the same trees stay
    // whichever way the view arrived.
    let mapped = known.trees;
    if (mapped.length > TREE_BUDGET) {
      const rank = (t: Tree) => {
        const h = Math.imul(Math.round(t.lon * 1e6), 0x27d4eb2d) ^ Math.imul(Math.round(t.lat * 1e6), 0x165667b1);
        return (Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0) / 4294967296;
      };
      const cut = mapped.map(rank).sort((a, b) => a - b)[TREE_BUDGET - 1];
      mapped = mapped.filter((t) => rank(t) <= cut).slice(0, TREE_BUDGET);
    }
    const estimatedRoom = Math.max(0, TREE_BUDGET - mapped.length);
    // Tiles clip polygons with a buffer, so a park on a seam arrives as two
    // overlapping pieces. The scatter is anchored to the world, so both pieces
    // grow the same tree in the overlap — dedupe by position.
    const seen = new Set<string>();
    const trees: Tree[] = [];
    const scattered = estimatedRoom ? scatterTrees(areas, box, known.trees, estimatedRoom, water) : [];
    for (const tree of [...mapped, ...scattered]) {
      const key = `${tree.lon.toFixed(6)},${tree.lat.toFixed(6)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      trees.push(tree);
    }

    const signature = `${trees.length}:${trees[0]?.lon ?? 0}:${trees[trees.length - 1]?.lat ?? 0}:${known.pending}`;
    if (signature === treeSignature) return;
    treeSignature = signature;

    const features: GeoJSON.Feature[] = [];
    const blockers: typeof treeBlockers = [];
    for (const tree of trees) {
      const parts = treeParts(tree);
      // Untagged mapped trees are drawn varied; their shadows stay at the
      // default they were measured with. See `treeParts`.
      const vary = !tree.heightKnown && !tree.estimated;
      const drawn = vary ? treeParts(tree, { vary }) : parts;
      const shade = Math.round(treeJitter(tree).shade * 1000) / 1000;
      for (const { ring, base, top, part } of drawn) {
        features.push({
          type: 'Feature',
          properties: { part, base, top, estimated: tree.estimated, shade },
          geometry: { type: 'Polygon', coordinates: [ring] },
        });
      }
      blockers.push({ ring: parts[1].ring, height: tree.heightM, estimated: tree.estimated });
    }
    source.setData({ type: 'FeatureCollection', features });
    treeBlockers = blockers;
    treeTally = {
      mapped: mapped.length,
      estimated: trees.length - mapped.length,
      pending: known.pending,
      failed: known.failed,
    };
    invalidate({ shadows: true });
    renderFacts();
  }

  function collectBuildings() {
    if (!map || !styleReady || !centre) return;

    if (map.getZoom() < BUILDING_MIN_ZOOM || !shown.buildings) {
      if (castable.length) windowLayer.setGeometry(EMPTY_GEOMETRY);
      castable = [];
      castableSignature = '';
      castableBox = null;
      buildingGrid = null;
      nearby = [];
      shadowStats = {
        cast: 0,
        estimated: 0,
        longestM: 0,
        omitted: 0,
        tooFar: map.getZoom() < BUILDING_MIN_ZOOM,
      };
      invalidate({ shadows: true });
      renderFacts();
      return;
    }

    let features: GeoJSON.Feature[];
    try {
      features = map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' });
    } catch {
      return;
    }

    // Only what is on screen, plus a margin for shadows falling in from just
    // outside it. Without this a single Shibuya MultiPolygon contributes nearly
    // twelve thousand sub-polygons, most of them off the edge of the map.
    const bounds = map.getBounds();
    const viewport = padBounds(
      {
        west: bounds.getWest(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        north: bounds.getNorth(),
      },
      COLLECT_MARGIN_M,
    );

    // Bounded three ways, and the tightest wins. A pitched camera sees to the
    // horizon: at 55° over Tokyo the viewport alone catches thirty-seven
    // thousand buildings, nearly all far past anywhere a shadow could reach.
    const centreOfView = map.getCenter();
    const [vw, vs, ve, vn] = boundingBox(
      { lat: centreOfView.lat, lon: centreOfView.lng },
      Math.max(1200, COLLECT_MARGIN_M * 1.5),
    );
    const [rw, rs, re, rn] = boundingBox(centre, radiusKm * 1000);
    const box = {
      west: Math.max(viewport.west, vw, rw),
      south: Math.max(viewport.south, vs, rs),
      east: Math.min(viewport.east, ve, re),
      north: Math.min(viewport.north, vn, rn),
    };
    castableBox = box;

    // The same building appears once per tile it touches, so dedupe before
    // casting — otherwise a block on a tile seam gets a doubly dark shadow.
    const seen = new Set<string>();
    const buildings: Array<{ ring: Ring; height: number; base?: number; estimated: boolean; hull?: Ring; bbox?: Bounds }> = [];
    const close: typeof buildings = [];
    let estimated = 0;

    for (const feature of features) {
      // A building mapped in parts casts from its parts, as it is drawn (see DRAWN_IN_3D).
      if (feature.properties?.hide_3d === true) continue;
      const height = buildingHeight(feature.properties as Record<string, unknown>);
      if (!(height > 0)) continue;
      const geometry = feature.geometry;
      const polygons =
        geometry.type === 'Polygon'
          ? [geometry.coordinates]
          : geometry.type === 'MultiPolygon'
            ? geometry.coordinates
            : [];
      const isEstimated = heightIsEstimated(feature.properties as Record<string, unknown>);
      // Where a building:part starts — the setback that stands on another part.
      const base = Number(feature.properties?.render_min_height) || 0;
      for (const polygon of polygons) {
        const ring = polygon[0] as Ring;
        if (!ring || ring.length < 4) continue;
        if (!ringIntersects(ring, box)) continue;
        const key = `${ring[0][0].toFixed(6)},${ring[0][1].toFixed(6)},${height}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (isEstimated) estimated++;
        const entry = { ring, height, base, estimated: isEstimated };
        buildings.push(entry);
        // Within reach of the pin: the ones that can put it in shade.
        if (distance(centre, { lat: ring[0][1], lon: ring[0][0] }) < SKYLINE_RADIUS_M) {
          close.push(entry);
        }
      }
    }

    // Tallest first, then cut — and cut *here*, once, so the same buildings are
    // drawn all day. If there is more in view than can be cast smoothly, the
    // ones worth keeping are the ones throwing the long shadows.
    let omitted = 0;
    if (buildings.length > MAX_SHADOW_BUILDINGS) {
      buildings.sort((a, b) => b.height - a.height);
      omitted = buildings.length - MAX_SHADOW_BUILDINGS;
      buildings.length = MAX_SHADOW_BUILDINGS;
    }

    // Almost every gather returns exactly what the last one did.
    //
    // `sourcedata` fires per tile, so at a city zoom this runs dozens of times
    // a second, and once the tiles around a viewport have settled the set stops
    // changing while the events do not. Assigning `castable` a fresh array
    // regardless was quietly expensive: the recast guard below holds the set by
    // *reference*, so a new array for identical buildings looked like new
    // buildings and bought a full four-thousand-building recast — about 9 ms —
    // for every one of those bursts.
    //
    // The pin is in the signature because `close` is filtered by distance from
    // it, so the same buildings around a moved pin are not the same answer.
    const signature = `${buildingSetSignature(buildings)}@${centre.lat},${centre.lon}`;
    if (signature === castableSignature) return;
    castableSignature = signature;

    // Hull each footprint once, here, rather than once per building per minute
    // inside `castShadow` — see `ShadowOptions.hull`. Deliberately *after* the
    // signature check: a gather that returns the set we already hold does no
    // work at all, and at a city zoom `sourcedata` brings dozens a second.
    // The bbox rides along for the same reason and the same reuse: issue #51's
    // wall curtains bbox-prune every building against every cast shadow on
    // every recast, and a set of a few thousand is not a shape worth walking
    // twice a frame when it has not actually changed.
    for (const building of buildings) {
      building.hull = convexHull(building.ring);
      building.bbox = ringBounds(building.hull);
    }

    castable = buildings;
    rebuildWindows();
    // Indexed once here, against the pin — every hotspot's own skyline query
    // (`dayLightAt`) reuses this rather than re-scanning `castable` itself.
    buildingGrid = buildBuildingGrid(castable, centre);
    shadowStats = { cast: 0, estimated, longestM: 0, omitted, tooFar: false };

    // The skyline does not depend on the time at all, so it is rebuilt with the
    // buildings rather than with the sun.
    //
    // Compared by content, not by count. A pan that brings one building in as
    // another leaves keeps the length identical, and this used to read that as
    // "nothing changed" — leaving the spot's light windows, the basis line
    // under them and the shade overlay on the slider track describing buildings
    // that are no longer there.
    nearby = close;
    rebuildSpot();

    invalidate({ shadows: true });
    renderFacts();
  }

  /**
   * What the polygons currently on the map were cast from: the set itself, held
   * by reference so that re-gathering invalidates it on its own, and the two
   * numbers that decide where a shadow lands.
   */
  let lastCast: { set: typeof castable; trees: typeof treeBlockers; azimuth: number; ratio: number; field?: unknown } | null = null;
  /** Wall curtains were skipped mid-gesture and are due once it ends. */
  let wallsOwed = false;

  /** Cast the gathered set at the sun of the moment. Cheap enough for a frame. */
  function castCurrentShadows() {
    if (!map || !styleReady) return;
    const source = map.getSource(SHADOW_SOURCE) as GeoJSONSource | undefined;
    if (!source) return;

    const now = current();
    const buildingsCast = shown.buildings && castable.length > 0;
    const treesCast = shown.trees && treeBlockers.length > 0 && glShadows;
    if (!now || now.altitude <= 0 || (!buildingsCast && !treesCast)) {
      source.setData({ type: 'FeatureCollection', features: [] });
      shadowLayer.setShadows(EMPTY_GEOMETRY);
      shadowLayer.setWalls(EMPTY_GEOMETRY);
      map.triggerRepaint();
      shadowStats.cast = 0;
      shadowStats.longestM = 0;
      lastCast = null;
      return;
    }

    // Casting is 3 ms; rebuilding and re-uploading the geometry for up to four
    // thousand buildings is the rest of the frame, and it is the largest single
    // cost on the slider's path either way round. A cast shadow is fixed by
    // exactly two things — the bearing it points along and how far it reaches —
    // so when neither has moved enough to shift a polygon by more than about a
    // pixel, what is already on the map *is* the answer and rebuilding it buys
    // nothing. (Azimuth crossing north reads as a 360° jump and simply recasts,
    // which is the harmless direction to be wrong in.)
    const ratio = 1 / Math.tan((now.altitude * Math.PI) / 180);
    if (
      lastCast &&
      lastCast.set === castable &&
      lastCast.trees === treeBlockers &&
      // The ground a shadow can run into (see `measureReach`) arrives later
      // than the buildings do.
      lastCast.field === (terrainShadows?.state().field ?? null) &&
      Math.abs(now.azimuth - lastCast.azimuth) < 0.1 &&
      Math.abs(ratio - lastCast.ratio) < 0.005 * lastCast.ratio &&
      // Walls held back during a gesture are owed once it ends, even when the
      // sun has not moved far enough since to recast anything else.
      !(wallsOwed && !timeIsMoving())
    ) {
      return;
    }

    const options = { maxLengthM: maxShadowLength(now.altitude) };

    if (glShadows) {
      if (buildingsCast) measureReach(now.azimuth, now.altitude, options.maxLengthM);
      const result = castPrisms(buildingsCast ? castable : [], now.azimuth, now.altitude, options);
      const geometry = new ShadowGeometry(projectFlat);
      // Issue #51's wall curtains bbox-prune every building against every
      // cast shadow below, so each prism's own box and re-based anchor
      // elevation are worth keeping alongside it rather than recomputed once
      // per candidate building that survives the prune.
      const prismInfo: Array<{ bounds: Bounds; baseElevM: number; darkness: number }> = [];
      // Is the pin shaded only by heights nobody recorded (S2)? Then its tile says so.
      let shadeKnown = false;
      let shadeGuessed = false;
      const notePin = (shadow: Parameters<typeof shadowCeilingAt>[0], estimated: boolean) => {
        if (!centre) return;
        const ceiling = shadowCeilingAt(shadow, centre.lon, centre.lat);
        if (ceiling == null || ceiling < PIN_EYE_M) return;
        if (estimated) shadeGuessed = true; else shadeKnown = true;
      };
      for (const prism of result.prisms) {
        notePin(prism, prism.estimated);
        // Issue #51: the ceiling castShadow returns is relative to the
        // building's own base — exactly right for its shape, silent about
        // where that base actually sits. Re-based here, once per building
        // rather than once per vertex, onto the same sea-level datum the
        // height field now compares everything against; the ground each
        // vertex is *positioned* on, by contrast, genuinely varies along a
        // shadow that can run hundreds of metres across sloped terrain, so
        // that one stays a per-vertex lookup.
        const baseElevM = groundElevationAt(prism.anchorLon, prism.anchorLat);
        const absoluteCeilings = prism.ceilings.map((c) => baseElevM + c);
        const groundM = prism.ring.map(([lon, lat]) => groundElevationAt(lon, lat));
        // A storey-count guess casts a lighter, hatched shadow (S2): it must not
        // read with a recorded height's confidence. Its wall curtain stays plain.
        const darkness = shadowDarkness(prism.lengthM, now.altitude);
        geometry.addShadow(prism.ring, absoluteCeilings, groundM, prism.estimated ? darkness * 0.8 : darkness, prism.estimated);
        prismInfo.push({ bounds: ringBounds(prism.ring), baseElevM, darkness });
      }

      // The monolith joins the same pass rather than keeping its own layer.
      // Two fill layers would pool against each other exactly the way crossing
      // shadows used to, and the one shadow here cast from a height that was
      // *stated* is the last one that should be drawn twice over.
      const slabShadow = monolithShadow(now);
      if (slabShadow) {
        const baseElevM = groundElevationAt(slabShadow.anchorLon, slabShadow.anchorLat);
        geometry.addShadow(
          slabShadow.ring,
          slabShadow.ceilings.map((c) => baseElevM + c),
          slabShadow.ring.map(([lon, lat]) => groundElevationAt(lon, lat)),
          0.55,
        );
      }

      // Trees, into the same pass so crossing shadows take the darker rather
      // than pooling. A shade under a building's — a crown lets some light
      // through — and a clear step lighter when the tree itself is an
      // estimate: a shadow from a tree nobody mapped must not read as
      // confidently as one from a wall. (At half strength they measured about
      // 0.23 opacity on the pastel map, which reads as no shadow at all.)
      if (treesCast) {
        for (const tree of treeBlockers) {
          const shadow = castShadow(tree.ring, tree.height, now.azimuth, now.altitude, options);
          if (!shadow) continue;
          const baseElevM = groundElevationAt(shadow.anchorLon, shadow.anchorLat);
          geometry.addShadow(
            shadow.ring,
            shadow.ceilings.map((c) => baseElevM + c),
            shadow.ring.map(([lon, lat]) => groundElevationAt(lon, lat)),
            shadowDarkness(shadow.lengthM, now.altitude) * (tree.estimated ? 0.7 : 0.95),
            tree.estimated,
          );
          notePin(shadow, tree.estimated);
        }
      }
      if (shadeGuessed !== pinShade.guessed || shadeKnown !== pinShade.known) {
        pinShade = { guessed: shadeGuessed, known: shadeKnown };
        renderGlance();
      }

      // Issue #51: wall curtains — one shaded band around each building's own
      // outline, base to roof, rather than the shadow stopping dead at the
      // roofline the way the ground/roof mask alone leaves it.
      //
      // One ceiling sample per building, at the same anchor `ensureBlockers`
      // already samples for its blocker — the same trade that function's own
      // comment already makes ("a building is small next to the DEM grid it
      // sits on"), applied here to the shadow ceiling instead of the terrain.
      // Bbox-pruned against every candidate shadow first: testing a building
      // against a shadow whose box does not even reach it would be most of
      // this loop's cost for none of its answer, on a view that can hold a
      // few thousand of each.
      //
      // Even pruned, testing every building against every shadow box was
      // sixteen million comparisons a frame in central London (95 ms a slider
      // minute). The grid hands each building only the shadows near it, and
      // the tie-break below keeps the answer the same as the full scan.
      // Only in 3D: the curtains shade walls, and 2D hides the walls they
      // would shade — tilted, they stood up as translucent towers with the
      // streets showing through. And not mid-gesture: matching every building
      // against every nearby shadow was a fifth of a scrub's frame, for bands
      // that shift by a few pixels a minute. The last set stays up while the
      // slider moves and is brought up to date the moment it stops.
      const wallsWanted = view === '3d' && result.prisms.length > 0 && buildingsCast;
      const wallsNow = wallsWanted && !timeIsMoving();
      wallsOwed = wallsWanted && !wallsNow;
      if (wallsNow) {
        const near = new BoundsGrid(prismInfo.map((p) => p.bounds));
        for (const building of castable) {
          if (!(building.height > 0) || !building.hull || !building.bbox) continue;
          const [anchorLon, anchorLat] = building.ring[0];
          let bestCeiling: number | null = null;
          let bestDarkness = 0;
          let bestIndex = -1;
          for (const i of near.candidates(building.bbox)) {
            const prism = result.prisms[i];
            // A building never shades its own wall — the ceiling formula
            // already answers that with "exactly the roof" on its own
            // footprint (see shadowCeilingAt), but skipping the self pair
            // outright is cheaper than evaluating it to find that out.
            if (prism.anchorLon === anchorLon && prism.anchorLat === anchorLat) continue;
            const info = prismInfo[i];
            if (!boundsOverlap(building.bbox, info.bounds)) continue;
            const relCeiling = shadowCeilingAt(prism, anchorLon, anchorLat);
            if (relCeiling === null) continue;
            const absCeiling = info.baseElevM + relCeiling;
            // Candidates arrive unordered; on a tie the lower index wins, as
            // it did when this loop scanned every prism in order.
            if (bestCeiling === null || absCeiling > bestCeiling || (absCeiling === bestCeiling && i < bestIndex)) {
              bestCeiling = absCeiling;
              bestDarkness = info.darkness;
              bestIndex = i;
            }
          }
          if (bestCeiling === null) continue;
          const groundM = groundElevationAt(anchorLon, anchorLat);
          geometry.addWallCurtain(building.hull, groundM, building.height, bestCeiling, bestDarkness);
        }
      }

      ensureBlockers();
      shadowLayer.setShadows(geometry.shadowVertices());
      if (!wallsOwed) shadowLayer.setWalls(geometry.wallVertices());
      map.triggerRepaint();
      shadowStats.cast = result.cast;
      shadowStats.longestM = result.longestM;
    } else {
      const result = castShadows(castable, now.azimuth, now.altitude, options);
      source.setData(result.collection);
      shadowStats.cast = result.cast;
      shadowStats.longestM = result.longestM;
    }

    lastCast = { set: castable, trees: treeBlockers, azimuth: now.azimuth, ratio, field: terrainShadows?.state().field ?? null };
  }

  const EMPTY_GEOMETRY = new Float32Array(0);

  const projectFlat = (lon: number, lat: number, elevationM: number): [number, number, number] => {
    const m = maplibregl.MercatorCoordinate.fromLngLat({ lng: lon, lat }, elevationM);
    return [m.x, m.y, m.z ?? 0];
  };

  /**
   * The ground's own elevation at a coordinate, or sea level when neither an
   * uploaded survey nor the global field has an answer — issue #51.
   * Falling back to 0 rather than refusing to draw is the same choice
   * `loadHeightField` already makes for a tile that failed to load: the
   * least harmful guess, since it reproduces exactly today's flat-ground
   * behaviour rather than inventing a wrong one.
   *
   * Issue #50's override sits in front of the global DEM here rather than as
   * a separate code path: every caller of `groundElevationAt` — shadows,
   * blockers, terrain facets — gets the sharper survey for free wherever one
   * covers the point, with nothing else about how they use elevation
   * changing.
   */
  /**
   * Where each building's shadow meets rising ground, onto `castable`.
   *
   * Only where the ground under the gathered buildings has real relief —
   * London's City is a few metres either way and skips this outright. Up a
   * hillside a shadow ends where the slope rises to meet the line from the
   * roof to the sun (see `terrainReach`); without this, tilted views showed
   * Tai Hang's towers throwing kilometre-long sheets up Mount Butler.
   */
  function measureReach(azimuth: number, altitude: number, capM: number) {
    const field = terrainShadows?.state().field ?? null;
    const relief = field ? reliefUnder(field) : 0;
    if (relief < 4) {
      for (const b of castable) b.reachM = undefined;
      return;
    }
    const rad = Math.PI / 180;
    const bearing = shadowBearing(azimuth);
    const east = Math.sin(bearing * rad);
    const north = Math.cos(bearing * rad);
    const tanAlt = Math.tan(altitude * rad);
    const cell = field!.scaleM[field!.scaleM.length >> 1] || 20;
    const stepM = Math.max(8, cell) * (timeIsMoving() ? 2 : 1);
    const ground = (lon: number, lat: number) => {
      const global = (lo: number, la: number) => (elevationAt(field!, lo, la) ?? null);
      return elevationWithOverride(demUploads, global, lon, lat) ?? 0;
    };
    for (const b of castable) {
      if (!(b.height > 0)) continue;
      // From the footprint's down-sun corner, which is where castShadow's
      // length is measured from too.
      const outline = b.hull ?? b.ring;
      let origin = outline[0];
      let best = -Infinity;
      for (const v of outline) {
        const a = v[0] * east * Math.cos(v[1] * rad) + v[1] * north;
        if (a > best) { best = a; origin = v; }
      }
      const reach = terrainReach({
        originLon: origin[0],
        originLat: origin[1],
        baseM: groundElevationAt(b.ring[0][0], b.ring[0][1]),
        heightM: b.height,
        bearingDeg: bearing,
        tanAlt,
        capM,
        stepM,
        ground,
      });
      b.reachM = reach ?? undefined;
    }
  }

  /** Elevation range under the gathered buildings, metres; per field and box. */
  let reliefKey: { field: unknown; box: unknown } | null = null;
  let reliefM = 0;
  function reliefUnder(field: HeightField): number {
    if (reliefKey && reliefKey.field === field && reliefKey.box === castableBox) return reliefM;
    reliefKey = { field, box: castableBox };
    const box = castableBox;
    if (!box) return (reliefM = 0);
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i <= 24; i++) {
      for (let j = 0; j <= 24; j++) {
        const e = elevationAt(field, box.west + ((box.east - box.west) * i) / 24, box.south + ((box.north - box.south) * j) / 24);
        if (e == null) continue;
        if (e < lo) lo = e;
        if (e > hi) hi = e;
      }
    }
    return (reliefM = hi > lo ? hi - lo : 0);
  }

  const elevationMemo = new Map<number, number>();
  let elevationMemoField: unknown = null;
  let elevationMemoDem: unknown = null;
  function groundElevationAt(lon: number, lat: number): number {
    const field = terrainShadows?.state().field;
    // Memoised on a grid of about a metre, and only for as long as the ground
    // it was read from: half of every shadow's vertices are the building's own
    // footprint, which never moves, and a slider minute was re-reading every
    // one of them from the DEM — two fifths of the cast.
    if (field !== elevationMemoField || demUploads !== elevationMemoDem) {
      elevationMemo.clear();
      elevationMemoField = field;
      elevationMemoDem = demUploads;
    }
    const key = Math.round(lon * 1e5) * 4e7 + Math.round(lat * 1e5);
    const known = elevationMemo.get(key);
    if (known !== undefined) return known;
    const global = (lo: number, la: number) => (field ? (elevationAt(field, lo, la) ?? null) : null);
    const metres = elevationWithOverride(demUploads, global, lon, lat) ?? 0;
    if (elevationMemo.size > 400_000) elevationMemo.clear();
    elevationMemo.set(key, metres);
    return metres;
  }

  /** What the blocker buffer was last built from. */
  let blockerSet: typeof castable | null = null;
  let blockerSlab = '';
  let blockerField: HeightField | null = null;
  let blockerDem: typeof demUploads | null = null;

  /**
   * Hand the layer the things a shadow can land on — but only when they have
   * actually changed.
   *
   * Everything gathered goes in, not just what threw a shadow: a building with
   * no height on record casts nothing, but it is still standing, and a shadow
   * crossing it should stop at its roof rather than be painted through it.
   *
   * The set turns over when the view moves or the monolith does, and at no
   * other time — so scrubbing a whole day rebuilds it exactly never, which is
   * the point of keeping it out of the shadow buffer. The field is watched by
   * the same rule, added for issue #51's terrain facets: `ensureField` only
   * ever replaces it with a new object when the loaded area actually changes,
   * so its identity is as cheap a dedupe key as the building set's already is.
   * `demUploads` (issue #50) is watched the same way: `loadDemUploads` only
   * ever assigns a new array once its fetch actually resolves with something
   * different, so an upload finishing mid-session rebuilds the blockers
   * exactly once rather than on every frame that happens to check.
   */
  function ensureBlockers() {
    const slabKey =
      shown.monolith && centre ? `${slab.lon},${slab.lat},${slab.heightM},${slab.sizeM}` : '';
    const field = terrainShadows?.state().field ?? null;
    if (
      blockerSet === castable &&
      blockerSlab === slabKey &&
      blockerField === field &&
      blockerDem === demUploads
    )
      return;
    blockerSet = castable;
    blockerSlab = slabKey;
    blockerField = field;
    blockerDem = demUploads;

    const geometry = new ShadowGeometry(projectFlat);
    for (const building of castable) {
      // One sample for the whole footprint (issue #51's note on addBlocker) —
      // the anchor is the same vertex castShadow itself measures the building
      // from, so a shadow's re-based ceiling and its own blocker agree about
      // which ground they are both standing on.
      const groundM = groundElevationAt(building.ring[0][0], building.ring[0][1]);
      geometry.addBlocker(building.ring, groundM + building.height, groundM, building.hull);
    }
    if (slabKey) {
      const groundM = groundElevationAt(slab.lon, slab.lat);
      geometry.addBlocker(monolithFootprint(), groundM + slab.heightM, groundM);
    }

    // The terrain itself, in the same pass and at the same absolute
    // elevation as everything standing on it — issue #51's other gap. A
    // mountain now competes for each pixel the identical way a taller
    // building already did, which is what lets it occlude a shadow that
    // would otherwise be drawn straight through it.
    if (field) {
      for (const facet of terrainFacets(field)) geometry.addTerrainFacet(facet);
    }

    shadowLayer.setBlockers(geometry.blockerVertices());
  }

  /**
   * The window layer's walls and roofs, from the same gathered set the
   * shadows cast from — rebuilt when that set changes, never with the sun.
   */
  function rebuildWindows() {
    if (!map) return;
    const geometry = new WindowGeometry(projectFlat);
    for (const building of castable) {
      const groundM = groundElevationAt(building.ring[0][0], building.ring[0][1]);
      geometry.addBuilding(building.ring, groundM, building.base ?? 0, building.height, footprintSeed(building.ring));
    }
    const at = map.getCenter();
    windowLayer.mercPerMetre = maplibregl.MercatorCoordinate.fromLngLat(at, 0).meterInMercatorCoordinateUnits();
    windowLayer.setGeometry(geometry.vertices());
    map.triggerRepaint();
  }

  /** The monolith's footprint, wherever it currently stands. */
  const monolithFootprint = (): Ring => squareFootprint({ lat: slab.lat, lon: slab.lon }, slab.sizeM);

  /** The monolith's shadow, or null when it is not down or there is no sun. */
  function monolithShadow(now: { azimuth: number; altitude: number }) {
    if (!shown.monolith || !centre || !(now.altitude > 0)) return null;
    // Given its own length cap: this height is known, so there is no reason to
    // cut its shadow short the way a guessed one is cut short.
    return castShadow(monolithFootprint(), slab.heightM, now.azimuth, now.altitude, {
      maxLengthM: 4000,
    });
  }

  /* ── Landform shadows ────────────────────────────────────────────────── */

  function refreshTerrain() {
    if (!map || !terrainShadows || !shown.landform) return;
    // Nothing to shade until somewhere has been chosen. Without this the page
    // opens on the whole world and asks for elevation to cover it, which is
    // both meaningless and, before `MAX_TILES` existed, catastrophic.
    if (!centre) return;
    const bounds = map.getBounds();
    void terrainShadows
      .ensureField({
        west: bounds.getWest(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        north: bounds.getNorth(),
      })
      .then(() => {
        paintTerrain();
        // The elevation grid is also what the pin's horizon is built from, so a
        // freshly loaded field is a reason to recompute the spot's day.
        rebuildSpot();
        renderFacts();
        // The focus stack reads its near point off this same ground.
        renderStack();
      });
  }

  function paintTerrain(moving = false) {
    if (!terrainShadows || !shown.landform) return;
    const now = current();
    terrainShadows.update(
      now?.azimuth ?? 0,
      now?.altitude ?? -90,
      {
        beforeId: map?.getLayer('scout-shadows') ? 'scout-shadows' : BELOW_LABELS,
        colour: [10, 14, 26],
        // Landform shade is deeper than a building's — a mountain shadow is a
        // whole valley out of the sun, not a strip across a street.
        opacity: 0.5 * cloudScale(),
      },
      moving,
    );
  }

  /* ── The spot's own day ──────────────────────────────────────────────── */

  /**
   * What blocks the sun *here*, and therefore when the light arrives.
   *
   * Two profiles, measured differently and merged: the buildings around the pin
   * as exact geometry, and the landscape as a ray cast over the elevation grid.
   * Kept apart until the last moment so each stays honest about its own method.
   */
  function rebuildSpot() {
    if (!centre || !day) {
      spotWindows = [];
      sunSpans = [];
      timeInput.style.setProperty('--scout-ticks', 'none');
      skyline = null;
      renderSpot();
      return;
    }

    let profile = buildSkyline(centre, nearby);
    const field = terrainShadows?.state().field;
    if (field) {
      const horizon = terrainHorizon(field, centre.lon, centre.lat, { stepDeg: 1 });
      if (horizon.elevationM != null) profile = mergeHorizon(profile, horizon);
    }
    skyline = profile;
    spotWindows = lightWindows(profile, day.samples.slice(0, 1440));

    // The shade mask over the slider track — the day's phases underneath, this
    // spot's own shadow over the top.
    timeInput.style.setProperty('--scout-shade', shadeOverlayGradient(spotWindows));
    // Two ticks over it at the first and last direct sun, on the same scale.
    sunSpans = sunHereSpans(spotWindows);
    const ticks = sunTicks(sunSpans);
    timeInput.style.setProperty('--scout-ticks', sunTickGradient(ticks));
    timeInput.dataset.sunFirst = ticks.first == null ? '' : String(ticks.first);
    timeInput.dataset.sunLast = ticks.last == null ? '' : String(ticks.last);
    renderSpot();

    // Every input the hotspots' own light depends on — the buildings, the
    // terrain field, the date — has just been settled for the pin, and they
    // share all three. Guarded by its own signature, so a rebuild that changes
    // nothing costs one string compare.
    rebuildHotspotLight();
    drawHotspots();
    renderBest();
    renderSheetLight();

    // The day plan rests on exactly the same three things, and a stop's light
    // must not go stale while the pin's own timeline is refreshed beside it.
    // At most six spots, so this is a few milliseconds and it only runs when
    // the buildings, the place or the date actually moved.
    planPanel.rebuild();

    // The alignment finder measures its target's height off this same profile,
    // so a profile that just changed may have left a standing answer behind.
    // Restating is a redraw, not a research: an arriving terrain tile must not
    // empty a list somebody is reading.
    alignPanel.restate();
  }

  /** The countdown, which is the only part of the spot box that ticks. */
  function renderSpotNext() {
    if (!day || !spotWindows.length) {
      $('spot-next').textContent = '';
      return;
    }
    $('spot-next').textContent = describeNextChange(
      nextChange(spotWindows, Math.min(minute, 1439)),
      day.dayStart,
      timeZone,
    );
  }

  function renderSpot() {
    if (!day || !centre) {
      $('spot-windows').textContent = '—';
      $('spot-next').textContent = '';
      $('spot-basis').textContent = '';
      return;
    }
    $('spot-windows').textContent = describeLightWindows(spotWindows, day.dayStart, timeZone);
    renderSpotNext();

    // Say what the answer rests on. A timeline computed from eleven buildings
    // and no elevation is a different claim from one computed from four hundred
    // and a loaded terrain grid, and they must not look alike.
    const field = terrainShadows?.state().field;
    const parts: string[] = [];
    parts.push(
      skyline?.considered
        ? `${skyline.considered} building${skyline.considered === 1 ? '' : 's'} in range`
        : 'no buildings loaded here',
    );
    parts.push(field ? 'terrain included' : 'terrain not loaded');
    if (skyline?.estimated) parts.push(`${skyline.estimated} height${skyline.estimated === 1 ? '' : 's'} estimated`);
    if (skyline?.enclosed) parts.push('the pin is inside a building');
    $('spot-basis').textContent = `From ${parts.join(' · ')}.`;
    renderGlance();
  }

  /**
   * The top of the panel and the three tiles under it: the answer first,
   * each tile one takeaway, the detail behind a tap. It only reads what
   * the slider minute already has, so scrubbing stays a lookup.
   */
  /** A sky thick enough that "lit" is geometry, not light: 70% cover or
   *  more, or a low deck in front of the sun, at the slider's minute. */
  function overcastNow(): boolean {
    const instant = currentInstant();
    const hour = weather && instant ? hourAt(weather, instant) : null;
    if (!hour) return false;
    const structure = cloudStructure(hour);
    return (structure?.blocking ?? hour.cloudCover ?? 0) >= 70 || Boolean(structure?.flat);
  }

  /** How near the pin's next sun or shade has to be to take the tile's small line. */
  const SOON_CHANGE_MINUTES = 60;

  function renderGlance() {
    const now = current();
    const instant = currentInstant();
    const set = (id: string, text: string) => {
      $(id).textContent = text;
    };
    if (!day || !now || !instant) {
      for (const id of ['glance-head', 'tile-sky-v', 'tile-here-v']) set(id, '—');
      for (const id of ['glance-next', 'tile-sky-s', 'tile-here-s']) set(id, '');
      delete $('tile-here-s').dataset.text;
      return;
    }
    const lookup = Math.min(minute, 1439);
    const clock = (date: Date) => formatClock(date, timeZone);

    const hour = weather ? hourAt(weather, instant) : null;
    const structure = hour ? cloudStructure(hour) : null;
    const cover = hour ? (structure?.blocking ?? hour.cloudCover) : null;
    const segment = day.segments.find((s) => lookup >= s.startMinute && lookup < s.endMinute);
    // A low deck in front of the sun is flat light whatever the cover figure,
    // the same call the deck note under the Sky tile makes.
    const word = structure?.flat && now.altitude > -0.833 ? 'Flat light' : lightWord(cover, now.altitude);
    set('glance-head', word ?? (segment ? PHASE_LABEL[segment.phase] : '—'));

    const next = nextLight(eventRows, instant);
    if (next.kind === 'now') set('glance-next', `${next.label} until ${clock(next.until)}`);
    else if (next.kind === 'next') {
      const minutes = Math.max(1, Math.round((next.at.getTime() - instant.getTime()) / 60_000));
      set('glance-next', `${next.label} in ${formatDuration(minutes)} · ${clock(next.at)}`);
    } else {
      // The day is over: what's next is tomorrow's first light, the same
      // roll-forward the times list makes.
      const first = tomorrowRows.find((row) => row.key === 'civilDawn')?.start;
      const last = eventRows.find((row) => row.key === 'civilDusk')?.start;
      if (first) {
        const minutes = Math.max(1, Math.round((first.getTime() - instant.getTime()) / 60_000));
        set('glance-next', `First light in ${formatDuration(minutes)} · ${clock(first)}`);
      } else set('glance-next', last ? `Last light was ${clock(last)}` : '');
    }

    if (!weather) {
      set('tile-sky-v', '…');
      set('tile-sky-s', '');
    } else if (!hour) {
      set('tile-sky-v', 'No forecast');
      set('tile-sky-s', 'this far out');
    } else {
      set('tile-sky-v', weatherCondition(hour.weatherCode).label);
      set('tile-sky-s', hour.cloudCover == null ? '' : `${Math.round(hour.cloudCover)}% cloud`);
    }

    const here = spotWindows.find((w) => lookup >= w.startMinute && lookup < w.endMinute);
    if (!here) {
      set('tile-here-v', '—');
      set('tile-here-s', '');
      delete $('tile-here-s').dataset.text;
      return;
    }
    // The geometry says lit; a thick sky says there'll be no sun to speak of.
    // At 70% cover or more (or a low deck in front of the sun) the pin is
    // "Open to the sun": true either way, and not a promise of shadows.
    const overcast = overcastNow();
    const shaded = !(now.altitude <= 0 || here.belowHorizon) && !here.lit;
    set('tile-here-v', now.altitude <= 0 || here.belowHorizon ? 'No sun' : here.lit ? (overcast ? 'Open to sun' : 'In sun') : 'In shade');
    // S2: in shade only because of storey-count guesses, or in sun under an
    // estimated tree's shadow (those never move the light windows): say so first.
    const guess = shaded && pinShade.guessed && !pinShade.known ? 'Heights estimated\n'
      : !shaded && here.lit && pinShade.guessed ? 'Estimated shade\n' : '';
    // A change within the hour is the news; otherwise the pin's whole day.
    const change = nextChange(spotWindows, lookup);
    if (change && change.inMinutes > 0 && change.inMinutes <= SOON_CHANGE_MINUTES) {
      setWrapsBetweenTimes($('tile-here-s'), `${guess}${change.lit ? 'sun' : 'shade'} at ${formatMinute(day.dayStart, change.atMinute, timeZone)}`);
    } else {
      setWrapsBetweenTimes($('tile-here-s'), guess + sunHereLabel(sunSpans, day.dayStart, timeZone));
    }
  }

  /**
   * The tile is a third of the sheet wide, so "Sun here 07:05–18:41" takes
   * two lines. It may break between words, never inside "07:05–18:41" (a
   * line may otherwise end on the dash). Inline style: the spans are made
   * here, out of reach of the page's scoped CSS.
   */
  function setWrapsBetweenTimes(el: HTMLElement, text: string) {
    if (el.dataset.text === text) return;
    el.dataset.text = text;
    // A "\n" is a line of its own (S2's "Estimated shade" above the hours).
    el.replaceChildren(
      ...text.split('\n').flatMap((line, l) => [
        ...(l ? [document.createElement('br')] : []),
        ...line.split(/(\d\d:\d\d–\d\d:\d\d)/).map((part, i) => {
          if (i % 2 === 0) return document.createTextNode(part);
          const run = document.createElement('span');
          run.style.whiteSpace = 'nowrap';
          run.textContent = part;
          return run;
        }),
      ]),
    );
  }

  /* ── Panel ───────────────────────────────────────────────────────────── */

  /** The parts that only change when the *place* does. */
  function renderPanel() {
    // Every path that changes where you are ends up here, so this is the one
    // place the star and the notebook have to be told about it. The notebook
    // belongs to a spot, not to the page: moving the pin off a kept place must
    // take its note off the panel with it.
    renderStar();
    renderNotebook();
    if (!centre) {
      $<HTMLElement>('panel').hidden = true;
      return;
    }
    $<HTMLElement>('panel').hidden = false;
    $('panel-name').textContent = label.name;
    $('panel-detail').textContent = label.detail;
    $('sheet-name').textContent = label.name;
    $('sheet-short').textContent = shortPlaceName(label.name, navigator.languages ?? [navigator.language]);
    renderLive();
    renderFacts();
  }

  /**
   * The parts that change with the slider — and nothing else.
   *
   * Everything here is a handful of string writes. The elevation lookup that
   * used to sit among them is a bilinear sample of the height field and belongs
   * with the facts, which settle rather than track.
   */
  function renderLive() {
    if (!centre) return;
    const now = current();
    const up = Boolean(now && now.altitude > -0.833);

    $('c-azimuth').textContent = now && up ? bearingLabel(now.azimuth) : '—';
    $('c-altitude').textContent = now ? `${now.altitude.toFixed(1)}°` : '—';
    $('c-shadow').textContent = now ? formatShadowRatio(now.altitude) : '—';

    // The one line visible when the panel is shut, so it has to be the three
    // numbers you would otherwise open it for.
    $('panel-glance').textContent = now
      ? `${up ? bearingLabel(now.azimuth) : 'sun down'} · ${now.altitude.toFixed(1)}° · ${formatShadowRatio(now.altitude)}`
      : '';
    $('tile-sun-v').textContent = now ? (up ? bearingLabel(now.azimuth) : 'Down') : '—';
    $('tile-sun-s').textContent = now && up ? `${Math.round(now.altitude)}° high` : '';

    markCurrentEvent();
    renderMoonNow();
    renderWeather();
    renderSpotNext();
    renderGlance();
    // The join, on the slider's clock. All three read precomputed windows —
    // no skyline is built here — so scrubbing stays a lookup and a sort.
    drawHotspots();
    renderBest();
    renderSheetLight();
  }

  /**
   * What the light here is *like*, as opposed to where it is.
   *
   * The geometry has always been exact and said nothing about quality: the same
   * sun at the same altitude is hard and blue over a dry ridge and soft and
   * white over a tropical coast, and the difference is entirely the air in
   * between. `atmosphere.ts` computes it; this decides what may honestly be fed
   * in.
   *
   * Elevation comes from the DEM already loaded, so the mountain half is
   * measured. The aerosol half is not — nothing here can sample the air — but
   * how much *sea* surrounds the pin can be measured, from the same height
   * field, and sea air is the thing that makes coastal light soft and white.
   * That is an inference from real terrain rather than a guess, and it is
   * labelled as an inference.
   */
  /**
   * The atmosphere over the pin, as the light model wants it.
   *
   * Everything that draws the light's colour goes through here — the panel's
   * swatch, the day strip and the arc on the dome — so the three can never be
   * computed from different air. Where a measurement exists it is used and
   * labelled; where none does, the table is used and labelled.
   */
  function atmosphereNow(
    elevation: number | null,
    field: HeightField | null | undefined,
    instant: Date | null,
  ) {
    const sea = seaFraction(field);
    const aerosol = aerosolFor({ aod550: instant ? aodAt(air, instant) : null, seaFraction: sea });
    // The dew point comes from the forecast that was being fetched anyway.
    const hour = weather && instant ? hourAt(weather, instant) : null;
    const dew = hour?.dewPointC ?? null;
    return {
      elevationM: elevation ?? 0,
      aerosol: aerosol.value,
      waterCm: dew == null ? undefined : precipitableWater(dew),
      provenance: {
        aerosol,
        water:
          dew == null
            ? 'water column assumed temperate'
            : `water column ${precipitableWater(dew).toFixed(1)} cm, from a ${dew.toFixed(0)}° dew point`,
        elevation:
          elevation == null
            ? 'elevation assumed at sea level'
            : `${Math.round(elevation)} m, from the DEM`,
      },
    };
  }

  /** The beam's colour at an altitude, from the same model as everything else. */
  function beamColour(altitudeDeg: number, air: ReturnType<typeof atmosphereNow>): string {
    // Floored rather than allowed to run to the horizon. Below about a quarter
    // of a degree the air mass runs away, the modelled beam is a rounding error
    // and its chromaticity stops meaning anything — while the arc still has
    // vertices there that have to be some colour.
    return chromaticityToSrgb(
      spectralLight({
        altitudeDeg: Math.max(0.25, altitudeDeg),
        elevationM: air.elevationM,
        aerosol: air.aerosol,
      }).sun,
    );
  }

  function renderLightQuality(elevation: number | null, field: HeightField | null | undefined) {
    const cell = $('f-light');
    const swatch = $('light-swatch');
    const text = $('light-text');
    const now = current();
    if (!now || !(now.altitude > 0)) {
      text.textContent = now ? 'no direct sun' : '—';
      swatch.style.removeProperty('background');
      cell.title = '';
      renderLightDay(elevation, field);
      return;
    }

    const air = atmosphereNow(elevation, field, now.date);
    const reading = readLight({ altitudeDeg: now.altitude, ...air });

    text.textContent = `${Math.round(reading.sun.cct / 50) * 50} K · ${reading.contrastStops.toFixed(1)} stops`;
    swatch.style.background = chromaticityToSrgb(reading.sun);

    // The provenance, where there is room for it: which parts were measured.
    // "Clear sky" is not a hedge here, it is the model's actual scope — Bird is
    // a clear-sky model and cloud is never an input to it.
    const cover = weather ? blockingCover(hourAt(weather, now.date)) : null;
    cell.title = [
      `EV ${reading.ev100.toFixed(1)} at ISO 100`,
      air.provenance.elevation,
      air.provenance.aerosol.note,
      air.provenance.water,
      cover != null && cover > 25
        ? `assumes clear sky; ${Math.round(cover)}% cloud will change it`
        : 'clear-sky model',
    ].join(' · ');

    renderLightDay(elevation, field);
  }

  /**
   * The day's light as a strip.
   *
   * A colour temperature at one minute answers "what do I set the camera to";
   * it cannot answer "when is this place worth photographing", which is a shape
   * over a day and is what someone opens this page for. Built from the same
   * `spectralLight` as the swatch beside it and the arc on the map.
   */
  function renderLightDay(elevation: number | null, field: HeightField | null | undefined) {
    const box = $<HTMLElement>('lightday');
    if (!day || !centre) {
      box.hidden = true;
      return;
    }
    const air = atmosphereNow(elevation, field, currentInstant());

    // Every twelfth minute: 120 stops across the day, which is finer than the
    // strip is wide in pixels and costs one spectral integral each, once a day.
    const stops: string[] = [];
    const STEP = 12;
    for (let i = 0; i < MINUTES_PER_DAY; i += STEP) {
      const sample = day.samples[i];
      const percent = ((i / MINUTES_PER_DAY) * 100).toFixed(1);
      // Night is not a colour of sunlight, it is the absence of one, and
      // painting the twilight ramp here would invent a beam that is not there.
      const colour = sample && sample.altitude > 0 ? beamColour(sample.altitude, air) : '#00000000';
      stops.push(`${colour} ${percent}%`);
    }
    box.hidden = false;
    $<HTMLElement>('lightday-strip').style.background = `linear-gradient(to right, ${stops.join(', ')})`;
    $('lightday-note').textContent = `The beam’s own colour through the day · ${air.provenance.aerosol.basis === 'measured' ? 'aerosol measured' : 'aerosol from a table'}`;
  }

  /**
   * How much of the loaded terrain is at or below sea level.
   *
   * A proxy for maritime air, and an honest one: it measures the ground, not
   * the atmosphere, and the caller says so. Null when there is no field to
   * measure, because assuming a coast is as wrong as assuming a desert.
   */
  let seaField: HeightField | null = null;
  let seaCached: number | null = null;

  function seaFraction(field: HeightField | null | undefined): number | null {
    if (!field || !field.heights.length) return null;
    // Held against the field itself: this runs on every settle and the answer
    // cannot change until a new field is loaded.
    if (field === seaField) return seaCached;
    let sea = 0;
    // Every sixteenth sample: this runs on settle, and the answer is a ratio
    // that does not need every cell to be stable.
    let counted = 0;
    for (let i = 0; i < field.heights.length; i += 16) {
      if (field.heights[i] <= 1) sea++;
      counted++;
    }
    seaField = field;
    seaCached = counted ? sea / counted : null;
    return seaCached;
  }

  function renderFacts() {
    if (!centre) return;
    $('f-coords').textContent = formatCoords(centre);
    $('f-radius').textContent = formatDistance(radiusKm * 1000);

    const elevationField = terrainShadows?.state().field;
    const elevation = elevationField ? elevationAt(elevationField, centre.lon, centre.lat) : null;
    $('c-elevation').textContent = elevation == null ? '—' : formatHeight(elevation);

    renderLightQuality(elevation, elevationField);

    const now = current();
    const up = Boolean(now && now.altitude > -0.833);
    const ratio = now ? shadowLengthRatio(now.altitude) : Infinity;
    $('f-throw').textContent = !up
      ? '—'
      : Number.isFinite(ratio)
        ? `throws ${formatDistance(ratio * 10)}`
        : // Above the sunrise threshold but at or below the true horizon: the
          // disc is only visible because of refraction, and the shadow it casts
          // has no length worth quoting.
          'sun on the horizon';

    const cell = $('f-buildings');
    if (!shown.buildings) cell.textContent = 'off';
    else if (shadowStats.tooFar) cell.textContent = 'zoom in for shadows';
    else if (!shadowStats.cast) cell.textContent = up ? 'none in view' : '—';
    else {
      // Say when heights were guessed, and say when the cap bit — near the
      // horizon a whole city is within casting range, and silence here would let
      // a triaged shadow map pass for a complete one.
      const guessed = shadowStats.estimated ? ` · ${shadowStats.estimated} est.` : '';
      cell.textContent = shadowStats.omitted
        ? `${shadowStats.cast} tallest of ${(shadowStats.cast + shadowStats.omitted).toLocaleString('en-GB')}${guessed}`
        : `${shadowStats.cast} casting${guessed}`;
    }

    // Which trees are surveyed and which are guessed, said every time — the
    // estimated ones look the same as the rest on the map, by design, so
    // this is the only place the difference is stated.
    const treesCell = $('f-trees');
    const { mapped, estimated, pending, failed } = treeTally;
    if (!shown.trees) treesCell.textContent = 'off';
    else if (!mapped && !estimated) treesCell.textContent = map && map.getZoom() < TREE_MIN_ZOOM ? 'zoom in for trees' : 'none in view';
    else {
      const parts = [];
      if (mapped) parts.push(`${mapped} mapped`);
      if (estimated) parts.push(`${estimated} estimated`);
      if (pending) parts.push('asking OpenStreetMap…');
      else if (failed) parts.push('OpenStreetMap unreachable');
      treesCell.textContent = parts.join(' · ');
    }

    const photos = $('f-photos');
    if (!shown.photos) photos.textContent = 'off';
    // A wide radius is a dozen round trips to Commons. Saying nothing for ten
    // seconds and then saying "nothing found" is indistinguishable from being
    // broken, so the search says it is still going.
    else if (photoSearching) photos.textContent = 'searching…';
    // The whole search failed outright — a route or network error, not a tier
    // going quiet on its own. Worth its own word: "nothing found" would read
    // as an honest empty place, which this is not.
    else if (photoFailed) photos.textContent = 'search failed';
    else {
      // A source with no key configured was never asked, not asked and
      // ignored — it must not read as a broken tier alongside the ones that
      // actually failed. Counted separately, below.
      const reportable = photoTiers.filter((t) => !t.needsKey);
      const okTiers = reportable.filter((t) => t.ok).length;
      // Say when a tier went quiet, so a broken source and an honestly empty
      // place stop looking identical — the bug this fact row used to have.
      const answered =
        reportable.length && okTiers < reportable.length
          ? ` (${okTiers} of ${reportable.length} sources answered)`
          : '';
      // A source with no key is a setup detail, not something to read on the
      // map: it goes to the console once, not into the panel.
      if (photoTiers.some((t) => t.accolade === 'flickr' && t.needsKey) && !flickrKeyNoted) {
        flickrKeyNoted = true;
        console.info('Scout: Flickr is skipped because FLICKR_API_KEY is not set.');
      }
      const partial = answered;
      // With Commons off (the default), an empty place usually means none of
      // your photographers has been here, which is worth saying as such.
      if (!hotspots.length) photos.textContent = shown.commons ? `nothing found${partial}` : `none by your photographers${partial} · Commons off`;
      else {
        const total = hotspots.reduce((n, spot) => n + spot.count, 0);
        photos.textContent = `${total} in ${hotspots.length} spot${hotspots.length === 1 ? '' : 's'}${partial}`;
      }
    }

    const landform = $('f-landform');
    const state = terrainShadows?.state();
    if (!shown.landform) landform.textContent = 'off';
    else if (state?.tooWide) landform.textContent = 'zoom in for landform';
    else if (!state?.field) landform.textContent = 'loading elevation…';
    else if (state.tilesMissing) landform.textContent = `${state.tilesMissing} tiles missing`;
    else {
      // Deliberately *not* the fraction of the field in shade. The field is
      // padded well past the viewport, and around a coastline most of that
      // padding is open sea, which is never in terrain shadow and dragged the
      // number towards zero however deep the valley you were looking at. It
      // read as a fact about the view and was a fact about the ocean.
      //
      // The pin's own state is the one that is both unambiguous and worth
      // knowing, and it is measured at the pin rather than averaged over
      // anything.
      const shaded = terrainShadowAt(
        state.field,
        centre.lon,
        centre.lat,
        current()?.azimuth ?? 0,
        current()?.altitude ?? -90,
      );
      const resolution = `${Math.round(state.field.scaleM[Math.floor(state.field.height / 2)])} m grid`;
      landform.textContent =
        shaded == null
          ? `off the grid · ${resolution}`
          : shaded
            ? `pin in shade · ${resolution}`
            : `sun on the pin · ${resolution}`;
    }
  }

  /**
   * The event rows, built once per day rather than once per pointer move.
   *
   * They only change when the day does — dragging the slider changes which row
   * is *current*, and that is one class on one element. Rebuilding thirteen
   * buttons and their listeners sixty times a second was smooth enough to get
   * away with and wasteful enough not to.
   */
  function renderEvents() {
    if (!day) return;
    // `pick` replaces the default "move the slider to this time": tomorrow's
    // rows have no minute on today's slider, so they change the date first.
    const build = (rows: SunEventRow[], into: HTMLElement, pick?: (row: SunEventRow) => void) => {
      into.replaceChildren(
        ...rows.map((row) => {
          const li = document.createElement('li');
          li.dataset.key = row.key;
          const button = document.createElement('button');
          button.type = 'button';

          const name = document.createElement('span');
          name.className = 'ev-label';
          name.textContent = row.label;

          const when = document.createElement('span');
          when.className = 'ev-time';
          if (!row.start) {
            // A day with no sunrise has no sunrise to print. Saying so is the
            // answer; dropping the row would leave the reader to notice a gap.
            when.textContent = 'none today';
            button.disabled = true;
          } else if (row.end) {
            when.textContent = `${formatClock(row.start, timeZone)} → ${formatClock(row.end, timeZone)}`;
          } else {
            when.textContent = formatClock(row.start, timeZone);
          }

          const target = row.start && !pick ? eventMinute(row.start) : null;
          if (pick) button.disabled = !row.start;
          else if (target == null) button.disabled = true;
          // Kept on the element so the highlight pass can read the window back
          // without recomputing every event time.
          if (target != null) {
            when.dataset.from = String(target);
            when.dataset.to = String(row.end ? (eventMinute(row.end) ?? target) : target);
          }

          button.append(name, when);
          button.addEventListener('click', () => {
            if (pick) pick(row);
            else if (target != null) setMinute(target);
          });
          li.append(button);
          return li;
        }),
      );
    };

    eventRows = sunEventRows(day.times);
    build(eventRows, $('events'));
    if (centre) {
      const nextIso = shiftIsoDate(isoDate || todayHere(), 1);
      const next = scoutDay(centre.lat, centre.lon, zonedNoon(nextIso, timeZone));
      tomorrowRows = morningRows(sunEventRows(next.times));
      build(tomorrowRows, $('events-tomorrow'), (row) => {
        setDate(nextIso);
        const target = row.start ? eventMinute(row.start) : null;
        if (target != null) setMinute(target);
      });
    }
    build(twilightRows(day.times), $('twilight'));
    markCurrentEvent();
  }

  /**
   * Only the half of the day still ahead, as Flighty only shows what the
   * current phase of a trip needs. A class toggle per minute, no rebuild.
   */
  function filterEvents() {
    const now = currentInstant();
    // Once the day's last light has gone, what's ahead is tomorrow morning.
    const dark = !allTimes && !!now && tomorrowRows.length > 0 && isAfterDark(eventRows, now);
    $<HTMLElement>('events-next').hidden = !dark;
    $<HTMLElement>('events').hidden = dark;
    const keep = allTimes || !now ? null : new Set(phaseRows(eventRows, now).map((row) => row.key));
    for (const li of $('events').children as HTMLCollectionOf<HTMLElement>) {
      li.hidden = keep ? !keep.has(li.dataset.key ?? '') : false;
    }
  }

  /** Light up whichever event the slider is sitting in. */
  function markCurrentEvent() {
    for (const element of document.querySelectorAll<HTMLElement>('.events .ev-time')) {
      const from = Number(element.dataset.from);
      const to = Number(element.dataset.to);
      if (!Number.isFinite(from)) continue;
      // An instant gets a couple of minutes of grace either side; a window is
      // current for as long as it lasts.
      const inside = to > from ? minute >= from && minute < to : Math.abs(minute - from) <= 2;
      element.classList.toggle('ev-now', inside);
    }
    filterEvents();
  }

  /** Moonrise and moonset: a property of the day, so computed once per day. */
  function renderMoonDay() {
    if (!centre || !day) return;
    const times = moonTimes(centre.lat, centre.lon, day.dayStart, day.times.dayEnd, 5);
    const clock = (date: Date | null) => (date ? formatClock(date, timeZone) : '—');
    $('moon-times').textContent = times.alwaysUp
      ? 'Up all day'
      : times.alwaysDown
        ? 'Down all day'
        : `Rises ${clock(times.rise)} · sets ${clock(times.set)}`;
  }

  /**
   * The night that *follows* the chosen date, noon to noon.
   *
   * Not the solar day the rest of the page runs on. That one starts at solar
   * midnight, which cuts a night in half — the first hours of tonight would sit
   * at one end of the slider and the rest at the other, and "the core rises at
   * 23:40" would be reported against a day that had already ended. Noon to noon
   * contains exactly one night, which is the thing being asked about.
   */
  function nightWindow(): { from: Date; to: Date } | null {
    if (!day) return null;
    const noon = day.dayStart.getTime() + 12 * 3_600_000;
    return { from: new Date(noon), to: new Date(noon + 24 * 3_600_000) };
  }

  /** The core's arc, built only while the layer is on. */
  function rebuildCore() {
    const window = nightWindow();
    coreSamples =
      centre && window && shown.corePath
        ? coreTrack(centre.lat, centre.lon, window.from, window.to, 5)
        : [];
  }

  /**
   * The core's night: three conditions, and which of them failed.
   *
   * Reported for the whole night rather than for the slider's minute, because
   * unlike the sun and the moon this is not a question about a moment. Nobody
   * scrubs to find the core; they want to know whether tonight is worth driving
   * out for, and that is a window or it is nothing.
   */
  function renderCoreDay() {
    const window = nightWindow();
    if (!centre || !window) return;

    const zone = lightPollutionField ? lightPollutionZoneAt(lightPollutionField, centre.lon, centre.lat) : null;
    const night = coreNight(centre.lat, centre.lon, window.from, window.to, undefined, undefined, zone);
    coreNightCache = { night, window };
    const clock = (date: Date) => formatClock(date, timeZone);
    const { core } = night;

    $('core-times').textContent = core.alwaysDown
      ? 'Never rises at this latitude'
      : [
          core.rise ? `Rises ${clock(core.rise)}` : 'Already up at dusk',
          core.transit
            ? `highest ${clock(core.transit)} at ${core.peakAltitude.toFixed(0)}°`
            : `peaks at ${core.peakAltitude.toFixed(0)}°`,
          core.set ? `sets ${clock(core.set)}` : 'still up at dawn',
        ].join(' · ');

    // Only the windows that satisfy all three conditions are offered as such.
    // The darkness and the moon-free stretches are on their own no use — the
    // core has to be in the sky for them to be about anything.
    $('core-window').textContent = night.visible.length
      ? night.visible
          .map(
            (w) =>
              `${clock(w.from)} → ${clock(w.to)} (${formatDuration(
                Math.round((+w.to - +w.from) / 60_000),
              )})`,
          )
          .join(' · ')
      : '—';

    // The zone rides along even on a good night — issue #46's point is not
    // only to refuse a bright sky but to say, on a night that does work, how
    // dark that "works" actually is. A window found at zone 8 of 13 is real
    // but marginal, and a reader planning a drive should be able to tell that
    // apart from zone 1.
    const zoneNote = zone === null ? '' : ` (light-pollution zone ${zone} of ${ZONE_COUNT - 1})`;
    $('core-note').textContent = night.best
      ? `Best at ${clock(night.best.at)}, ${night.best.altitude.toFixed(0)}° up.${zoneNote}`
      : night.refusal;

    renderCoreLens(night, window);
    renderCoreAhead();
  }

  /* ── The best core nights ahead ──────────────────────────────────────────
     Issue #154. Thirty nights from the one shown (or from tonight, if the
     date shown is past), ranked by minutes of moonless dark with the core
     up, worked out only while the fold is open and only once per place and
     start. The first week carries the forecast cloud. */
  let coreAheadKey = '';
  let coreAheadTimer: ReturnType<typeof setTimeout> | null = null;

  function renderCoreAhead() {
    const box = $<HTMLElement>('core-ahead');
    const window = nightWindow();
    if (!centre || !window || !$<HTMLDetailsElement>('fold-core').open) return;
    // From the night shown, or tonight if that is already over.
    let start = window.from.getTime();
    const tonight = Date.now() - 12 * 3_600_000;
    while (start < tonight) start += 86_400_000;
    const zone = lightPollutionField ? lightPollutionZoneAt(lightPollutionField, centre.lon, centre.lat) : null;
    const key = `${centre.lat.toFixed(3)},${centre.lon.toFixed(3)}|${start}|${zone}|${weather ? weather.hours.length : 0}|${isoDate}|${distanceUnits()}`;
    if (key === coreAheadKey) return;
    coreAheadKey = key;
    if (coreAheadTimer) clearTimeout(coreAheadTimer);
    const at = centre;
    const zoneNow = timeZone;
    // Thirty nights of sun, moon and core: a few tens of milliseconds, kept
    // off the frame that opened the fold.
    coreAheadTimer = setTimeout(() => {
      const ahead = bestCoreNights(at.lat, at.lon, new Date(start), 30, 3, zone);
      const fromToday = start <= Date.now() + 12 * 3_600_000;
      $('core-ahead-head').textContent = fromToday
        ? 'Best nights in the next 30'
        : `Best nights in the 30 from ${new Date(start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: zoneNow })}`;
      const day = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: zoneNow });
      let beyondForecast = false;
      $('core-ahead-list').replaceChildren(
        ...ahead.best.map((n) => {
          const li = document.createElement('li');
          const b = document.createElement('button');
          b.type = 'button';
          const evening = isoDateIn(n.from, zoneNow);
          if (evening === isoDate) b.setAttribute('aria-current', 'date');
          const hour = weather ? hourAt(weather, n.best.at) : null;
          if (!hour) beyondForecast = true;
          const cloud =
            hour?.cloudCover == null ? '' : hour.cloudCover < 15 ? ' · clear in the forecast' : ` · ${Math.round(hour.cloudCover)}% cloud forecast`;
          b.append(
            Object.assign(document.createElement('span'), { className: 'ca-date', textContent: day(n.from) }),
            Object.assign(document.createElement('span'), { className: 'ca-time', textContent: formatDuration(n.minutes) }),
            Object.assign(document.createElement('span'), {
              className: 'ca-detail',
              textContent: `Best ${formatClock(n.best.at, zoneNow)}, ${n.best.altitude.toFixed(0)}° up${cloud}`,
            }),
          );
          b.setAttribute('aria-label', `${day(n.from)}: ${formatDuration(n.minutes)} of dark sky with the core up and the moon down. Go to that night.`);
          b.addEventListener('click', () => goToInstant(n.best.at));
          li.append(b);
          return li;
        }),
      );
      $('core-ahead-note').textContent = !ahead.best.length
        ? ahead.refusal
        : beyondForecast
          ? 'Minutes of dark sky with the core up and the moon down. Cloud only where the forecast reaches, about a week.'
          : 'Minutes of dark sky with the core up and the moon down.';
      box.hidden = false;
    }, 30);
  }
  $<HTMLDetailsElement>('fold-core').addEventListener('toggle', () => renderCoreAhead());

  /**
   * The core against the lens: where it falls in the picture, and how long an
   * exposure it will take before it stops being a point.
   *
   * Both are answered for **the best moment of the night**, not for the slider's
   * minute, for the same reason the rest of this fold is: nobody scrubs to find
   * the core. `coreAim` is remembered here so the "At the core" button can point
   * the camera at a moment that has not happened yet.
   */
  /**
   * Redo only the half of the core fold that depends on the lens.
   *
   * The night itself cannot have moved because the camera did, and recomputing
   * it would put a thousand trigonometric solves behind a slider that fires
   * faster than the screen refreshes.
   */
  function refreshCoreLens() {
    if (coreNightCache) renderCoreLens(coreNightCache.night, coreNightCache.window);
  }

  function renderCoreLens(night: CoreNight, window: { from: Date; to: Date }) {
    const frameLine = $('core-frame');
    const extentLine = $('core-extent');
    const exposureLine = $('core-exposure');
    if (!centre) return;
    const clock = (date: Date) => formatClock(date, timeZone);

    const at = night.best?.at ?? night.core.transit;
    coreAim = at ? corePosition(centre.lat, centre.lon, at) : null;

    // Issue #47. Read for the same moment as the rest of this fold — the
    // night's best moment, not the slider's minute, for the reason given at
    // the top of this function: nobody scrubs to find the core. Silent when
    // there is nothing to say: no aim, no forecast fetched yet, or the night
    // in question is past 7Timer's own 3-day horizon are the same case here.
    const seeingEl = $<HTMLElement>('core-seeing');
    const seeingPoint = at ? seeingAt(seeingForecast, at.getTime()) : null;
    seeingEl.hidden = !seeingPoint;
    if (seeingPoint) seeingEl.textContent = describeSeeingPoint(seeingPoint);

    // The shutter needs the lens and the target's declination, and no aim at
    // all, so it is offered whether or not the frame layer is up. It names the
    // focal length and the pixel it was worked out from, because a shutter
    // limit nobody can reproduce is worth no more than a sunset score.
    const sensor = sensorByKey(lens.sensor) ?? SENSORS[0];
    exposureLine.textContent = coreAim
      ? trailLimit({
          focalLengthMm: lens.focalLengthMm,
          pixelPitchMm: pixelPitchMm(sensor, lens.megapixels),
          declinationDeg: coreAim.declination,
        }).note
      : '';

    // Where it lands in the frame does need an aim, and one nobody chose would
    // be an invention. Off until the lens is on the map.
    if (!shown.frame || !coreAim || !at) {
      frameLine.textContent = '';
      extentLine.textContent = '';
      return;
    }

    const aim = { bearing: lens.bearing, tiltDeg: lens.tiltDeg };
    const fov = currentFov();
    const region = frameTheCore(coreAim, aim, fov);

    // How long the composition holds. The sky turns fifteen degrees an hour, so
    // this is the number that decides how many frames there are to stack — and
    // on a long lens it is startlingly short.
    const held = inFrameWindows(
      window.from,
      window.to,
      (t) => corePosition(centre!.lat, centre!.lon, t),
      aim,
      fov,
    );
    const holding = held
      .map((w) => `${clock(w.from)} → ${clock(w.to)}`)
      .join(' · ');

    frameLine.textContent =
      `At ${clock(at)}: ${region.centre.note}` + (holding ? ` In frame ${holding}.` : '');
    extentLine.textContent = region.note;
  }

  function renderMoonNow() {
    const instant = currentInstant();
    if (!instant || !centre || !day) return;

    const phase = moonIllumination(instant);
    $<SVGPathElement>('moon-lit').setAttribute('d', moonDiscPath(phase.fraction, phase.waxing));
    $('moon-phase').textContent = `${MOON_PHASE_LABEL[phase.name]} · ${Math.round(phase.fraction * 100)}% lit`;

    const now = currentMoon();
    $('moon-now').textContent = now
      ? now.altitude > -0.833
        ? `${bearingLabel(now.azimuth)} · ${now.altitude.toFixed(1)}° · ${Math.round(now.distanceKm).toLocaleString('en-GB')} km`
        : 'Below the horizon'
      : '—';
    $('moon-note').textContent = now ? moonlightNote(now.altitude, phase.fraction) : '';
  }

  const WX_GLYPH: Record<string, string> = {
    clear: '☀',
    partly: '⛅',
    cloudy: '☁',
    fog: '≡',
    drizzle: '☂',
    rain: '☂',
    snow: '❄',
    thunder: '⚡',
  };

  function renderWeather() {
    const box = $<HTMLElement>('wx');
    const instant = currentInstant();
    const decks = $('wx-decks');
    const horizon = $<HTMLElement>('wx-horizon');
    if (!weather || !instant) {
      box.hidden = true;
      $('wx-note').textContent = '';
      decks.textContent = '';
      horizon.textContent = '';
      return;
    }
    const hour = hourAt(weather, instant);
    if (!hour) {
      // Past the end of the forecast. Saying so beats showing the last hour it
      // does have as though it applied to a date a fortnight away.
      box.hidden = false;
      $('wx-icon').textContent = '·';
      $('wx-label').textContent = 'No forecast this far out';
      $('wx-sum').textContent = '';
      $('wx-stale').textContent = '';
      $('wx-note').textContent = '';
      decks.textContent = '';
      horizon.textContent = '';
      return;
    }

    const condition = weatherCondition(hour.weatherCode);
    box.hidden = false;
    $('wx-icon').textContent = WX_GLYPH[condition.icon] ?? '·';
    $('wx-label').textContent = condition.label;
    $('wx-sum').textContent = summariseHour(hour);
    $('wx-stale').textContent = stalenessNote(weather.fetchedAt, Date.now());
    // The blocking decks decide whether there is an edge to a shadow; the total
    // does not. Where the split is missing this falls back to the total, which
    // is what `blockingCover` returning null means.
    const structure = cloudStructure(hour);
    // With a low deck in front of the sun, the deck note's "flat light" is
    // the specific reading and the cover-based sentence would contradict it.
    $('wx-note').textContent =
      structure.flat
        ? ''
        : lightQuality(structure.blocking ?? hour.cloudCover, current()?.altitude ?? -90);
    decks.textContent = structure.note;
    renderHorizon();
    renderGlance();
  }

  /**
   * The sunset's own sky, which is three hundred kilometres away.
   *
   * Shown for whichever of sunrise and sunset the slider is nearer to, because
   * that is the one being planned. It is deliberately *not* tied to the current
   * minute otherwise — at two in the afternoon the question is still "what will
   * this evening do", and a reading that blanked out between the two events
   * would be useless exactly when it is wanted.
   */
  let lastRecorded = '';
  function renderHorizon() {
    const box = $<HTMLElement>('wx-horizon');
    const event = chosenSkyEvent();
    if (!weather || !day || !event) {
      box.textContent = '';
      box.removeAttribute('data-verdict');
      return;
    }
    const when = event === 'sunrise' ? day.times.sunrise : day.times.sunset;
    if (!when) {
      box.textContent = '';
      box.removeAttribute('data-verdict');
      return;
    }
    const reading = horizonReading(
      horizonGate ? hourAt(horizonGate, when) : null,
      hourAt(weather, when),
      gateBearing,
      horizonSampleDistanceM(),
    );
    box.dataset.verdict = reading.verdict;
    if (lastRecorded !== `${isoDate} ${event} ${reading.verdict}`) {
      lastRecorded = `${isoDate} ${event} ${reading.verdict}`;
      recordSkyReadings([{ iso: isoDate, event, when: +when, verdict: reading.verdict, note: reading.note }]);
    }
    // "Can't say" is not worth a line of its own.
    box.textContent = reading.verdict === 'unknown' ? '' : `${event === 'sunrise' ? 'Sunrise' : 'Sunset'}: ${reading.note}`;
  }

  /** Sunrise or sunset — whichever the slider is closer to. */
  function chosenSkyEvent(): 'sunrise' | 'sunset' | null {
    if (!day) return null;
    const noon = minuteFor(day.times.solarNoon) ?? 720;
    return minute < noon ? 'sunrise' : 'sunset';
  }

  /** The sun's azimuth at that event — the direction the gate sample lies in. */
  function skyEventBearing(event: 'sunrise' | 'sunset'): number | null {
    if (!day) return null;
    const when = event === 'sunrise' ? day.times.sunrise : day.times.sunset;
    const index = minuteFor(when);
    if (index == null) return null;
    return day.samples[Math.min(day.samples.length - 1, Math.max(0, index))].azimuth;
  }

  /* ── Time ────────────────────────────────────────────────────────────── */

  const timeInput = $<HTMLInputElement>('time');

  function renderTime() {
    const now = current();
    if (!day || !now) {
      $<HTMLElement>('timebar').hidden = true;
      return;
    }
    $<HTMLElement>('timebar').hidden = false;
    $<HTMLElement>('edge-time').hidden = false;
    const clock = formatClock(now.date, timeZone);
    $('chip-clock').textContent = clock;
    // The bar reads as the time, not a count of minutes.
    timeInput.setAttribute('aria-valuetext', clock);
    // The day sits by the zone under the place's name, so even the smallest
    // sheet says which day the map is showing.
    const dayName = isoDate && !isToday() ? formatDayLabel(isoDate, timeZone) : 'Today';
    $('sheet-zone').textContent = `${dayName} · ${formatZoneAbbreviation(now.date, timeZone)}`;
    paintSkyGround(now.altitude);

    // "Golden hour · 22 m left" — the countdown is what turns the slider from a
    // readout into a decision. Segments cover minutes 0–1439; the slider's last
    // stop is 1440, so clamp rather than let the label blank out at the far right.
    const lookup = Math.min(minute, 1439);
    const segment = day.segments.find((s) => lookup >= s.startMinute && lookup < s.endMinute);
    if (segment) {
      const left = segment.endMinute - minute;
      $('chip-phase').textContent =
        left <= 180
          ? `${PHASE_LABEL[segment.phase]} · ${formatDuration(left)} left`
          : PHASE_LABEL[segment.phase];
    } else {
      $('chip-phase').textContent = '';
    }
    if (timeIsMoving()) showScrubReadout(clock, segment ? PHASE_LABEL[segment.phase] : '');
  }

  /* ── The sheet's ground, from the sky ──────────────────────────────────
     The sheet takes the colour of the light at the minute on the bar, kept
     dark (sky-ground.ts): near-black at noon and at night, leather through
     golden hour, slate through blue hour. Rounded so a scrub restyles it only
     when the colour has visibly moved; the dock's own 600 ms ease carries it. */
  const sheetEl = document.getElementById('dock');
  let skyKey = '';
  function paintSkyGround(altitude: number) {
    if (!sheetEl) return;
    const ground = skyGround(altitude);
    const key = skyGroundKey(ground);
    if (key === skyKey) return;
    skyKey = key;
    sheetEl.style.setProperty('--bg', ground.hex);
  }

  /* ── The minute, large over the map ────────────────────────────────────
     While the time moves (the bar, the sun dragged round its ring, Play), the
     clock and its light stand over the map, where the eye is watching the
     shadows, and go 650 ms after the last move: the app's instrument readout. */
  const scrubReadout = document.getElementById('scrub-readout');
  let scrubReadoutTimer: ReturnType<typeof setTimeout> | undefined;
  function showScrubReadout(clock: string, phase: string) {
    if (!scrubReadout) return;
    $('scrub-time').textContent = clock;
    $('scrub-phase').textContent = phase;
    scrubReadout.classList.add('on');
    clearTimeout(scrubReadoutTimer);
    scrubReadoutTimer = setTimeout(() => scrubReadout.classList.remove('on'), 650);
  }

  /* ── One frame, one pass ───────────────────────────────────────────────
     A pointer dragging the slider fires far faster than the screen refreshes,
     and every one of those events used to run the whole pipeline end to end:
     text, GeoJSON, eight paint properties, six hundred projected dome points, a
     full re-query of every building tile and a terrain mask. The work could not
     fit in a frame, frames were dropped, and the thumb appeared to stick and
     then jump.

     Now an event only records *what* went out of date. The work happens once per
     animation frame, in one pass, and the genuinely expensive things wait for
     the scrub to settle. */

  const dirty = { clock: false, live: false, sky: false, dome: false, shadows: false };
  let frame = 0;
  /** True from the first slider move until a beat after the last one. */
  let scrubbing = false;
  /**
   * True while the day is being played. Declared here rather than with the rest
   * of the playback state below, because `timeIsMoving` reads it and is called
   * from `setMinute` — sixteen hundred lines earlier. Every caller is
   * asynchronous today, so the dead zone is never entered, but a declaration
   * that far from its use is one reorder away from taking the page down with
   * "Cannot access 'playing' before initialization".
   */
  let playing = false;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Whether the clock is being driven faster than the settled passes can follow.
   *
   * `scrubbing` alone was not that. It is set by the slider's own `input`
   * handler and by nothing else, so playing the day — which calls `setMinute`
   * on every animation frame — left it false and took the *settled* path
   * everywhere. That path is a timer that gets cleared and re-armed by the next
   * call, so at sixty calls a second it never fired: the landform shade froze
   * for the whole of playback while the building shadows kept swinging, which
   * reads as the terrain layer having broken. `terrain-shadows.ts` carries a
   * comment about a debounce that never fires during a continuous drag; this is
   * the same failure arriving through a different caller.
   */
  function timeIsMoving(): boolean {
    return scrubbing || playing;
  }

  /**
   * How often the shadows may be recast while the clock is running.
   *
   * A recast is the largest single cost on this page — the geodesic offset, a
   * convex hull and a ceiling for every one of up to four thousand buildings,
   * about 9 ms — and the guard inside `castCurrentShadows` cannot help with it:
   * it holds when the sun has moved less than a tenth of a degree, and one
   * slider minute moves it between 0.2° and 0.4°. So every minute of a scrub
   * paid the full cost, against a frame budget of 16.7 ms that MapLibre also
   * has to draw the map in, and the thumb stuck.
   *
   * The same interval the terrain overlay already uses, for the same reason and
   * so that the two layers step together rather than beating against each
   * other. Nothing is drawn differently — every building still casts, at full
   * quality — the picture is only rebuilt about nine times a second instead of
   * sixty while a gesture is in progress.
   */
  const SHADOW_MOVING_INTERVAL_MS = 110;
  /**
   * A recast this cheap is not worth throttling.
   *
   * Four thousand buildings cost about 9 ms; a quiet village costs a fraction
   * of one, and capping *that* at nine frames a second would make the common
   * case worse to fix the expensive one. So the last recast's own duration
   * decides: the throttle engages only where it is earning something, and a
   * scene that fits inside a frame keeps running at frame rate.
   */
  const SHADOW_CHEAP_MS = 3;
  let lastShadowCastAt = 0;
  let lastShadowCastMs = 0;
  let shadowCatchUp: ReturnType<typeof setTimeout> | undefined;

  function castAndTime() {
    const started = performance.now();
    castCurrentShadows();
    lastShadowCastAt = performance.now();
    lastShadowCastMs = lastShadowCastAt - started;
  }

  function recastShadows() {
    clearTimeout(shadowCatchUp);
    const answer = pace({
      moving: timeIsMoving(),
      lastDurationMs: lastShadowCastMs,
      sinceLastMs: performance.now() - lastShadowCastAt,
      intervalMs: SHADOW_MOVING_INTERVAL_MS,
      cheapMs: SHADOW_CHEAP_MS,
    });
    // Trailing as well as leading: the minute a gesture *ends* on almost always
    // arrives inside the interval, and dropping it would leave the map showing
    // a moment you had already left.
    if (answer.run) castAndTime();
    else shadowCatchUp = setTimeout(castAndTime, answer.waitMs);
  }

  function invalidate(flags: Partial<typeof dirty>) {
    Object.assign(dirty, flags);
    if (!frame) frame = requestAnimationFrame(runFrame);
  }

  function runFrame() {
    frame = 0;
    const todo = { ...dirty };
    dirty.clock = dirty.live = dirty.sky = dirty.dome = dirty.shadows = false;

    if (todo.clock) renderTime();
    if (todo.live) renderLive();
    if (todo.sky) {
      drawSun();
      drawMoon();
      drawSlab();
      applySunLight();
    }
    if (todo.dome) updateDome();
    if (todo.shadows) recastShadows();
  }

  /**
   * What happens once the slider stops: the passes too expensive to run while it
   * is moving, at full quality.
   */
  function settle() {
    scrubbing = false;
    paintTerrain(false);
    // The gesture is over, so anything the throttle deferred is due now.
    recastShadows();
    renderFacts();
    // Crossing noon changes which horizon the reading is about, and that needs a
    // forecast from the other side of the sky.
    refreshHorizonGate();
    // A march over the height field, so it belongs with the other things that
    // wait for the gesture to end — though unlike them it does not depend on the
    // time at all, and re-solving here only costs when the field has changed.
    solveSight();
    drawSight();
    renderSight();
    announce();
  }

  /**
   * Say what changed, once the time has stopped changing.
   *
   * Every number on this page is a live region's worst case: the clock, the
   * phase and the sun's angles all turn over on every minute of a scrub, and a
   * region that announced each one would produce hundreds of interruptions per
   * drag and be worse than silence. So it is spoken only from `settle`, which
   * already exists precisely because it marks the end of a gesture.
   *
   * Assembled from the rendered text rather than recomputed, so a screen reader
   * cannot be told something different from what is on screen.
   */
  function announce() {
    if (!centre || !day) return;
    const said = [
      $('chip-clock').textContent,
      formatDayLabel(isoDate, timeZone),
      $('chip-phase').textContent,
      $('panel-glance').textContent,
    ]
      .map((part) => (part ?? '').trim())
      .filter(Boolean)
      .join(' · ');
    const say = $('say');
    // Only when it actually differs: repeating identical text is not always
    // re-announced, and when it is, it is noise.
    if (say.textContent !== said) say.textContent = said;
  }

  function scheduleSettle() {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, 180);
  }

  function setMinute(next: number, { fromSlider = false } = {}) {
    const wanted = Math.min(1440, Math.max(0, Math.round(next)));
    if (wanted === minute && fromSlider) return;
    minute = wanted;
    if (!fromSlider) timeInput.value = String(minute);

    invalidate({ clock: true, live: true, sky: true, dome: true, shadows: true });
    // Coarse and throttled while moving, exact once it settles.
    paintTerrain(timeIsMoving());
    scheduleSettle();
  }

  /**
   * Index into the day for an instant, or null when it falls outside it.
   * Rounded to the nearest minute; a named event (sunrise, sunset) goes
   * through `eventMinute` instead, so it lands on the minute the list prints.
   */
  function minuteFor(when: Date | null | undefined): number | null {
    if (!when || !day) return null;
    const index = Math.round((when.getTime() - day.dayStart.getTime()) / 60_000);
    return index >= 0 && index <= 1440 ? index : null;
  }

  /** The minute the day's list prints for an event, so a jump lands on it. */
  function eventMinute(when: Date | null | undefined): number | null {
    return day ? clockMinute(day.dayStart, when) : null;
  }

  /* ── The day and the date ────────────────────────────────────────────── */

  const todayHere = () => (centre ? isoDateIn(new Date(), timeZone) : '');
  const isToday = () => isoDate === todayHere();

  function rebuildDay({ keepMinute = false } = {}) {
    if (!centre) {
      day = null;
      $<HTMLElement>('timebar').hidden = true;
      return;
    }
    const anchor = isoDate ? zonedNoon(isoDate, timeZone) : new Date();
    day = scoutDay(centre.lat, centre.lon, anchor);
    // One sample a minute for the moon too, so the slider indexes line up
    // exactly with the sun's and neither can drift from the other.
    moonSamples = moonTrack(centre.lat, centre.lon, day.dayStart, day.times.dayEnd, { stepMinutes: 1 });

    timeInput.style.setProperty('--scout-track', day.gradient);
    renderDateChips();
    renderEvents();
    renderMoonDay();
    rebuildCore();
    renderCoreDay();

    const wanted = keepMinute
      ? minute
      : (isToday() ? minuteFor(new Date()) : null) ?? minuteFor(day.times.solarNoon) ?? 720;
    rebuildSolstices();
    // The horizon ring, the arc, the beads and the solstice rings all belong to
    // this day, so they are dropped and rebuilt on the next frame that draws.
    domeStatic = null;
    rebuildSpot();
    setMinute(wanted);
  }

  function renderDateChips() {
    if (!centre) return;
    $<HTMLElement>('edge-date').hidden = false;
    $('chip-date').textContent = formatDayLabel(isoDate, timeZone);
    $<HTMLButtonElement>('chip-today').disabled = isToday();
    renderCalendar();

    // The four corners of the year, seeded from the date on screen so the list
    // reads forwards from where you are rather than from January.
    const anchor = zonedNoon(isoDate, timeZone);
    const year = anchor.getUTCFullYear();
    const events = [...seasonEvents(year), ...seasonEvents(year + 1)]
      .filter((event) => event.date.getTime() > anchor.getTime() - 40 * 86_400_000)
      .slice(0, 4);
    $('seasons').replaceChildren(
      ...events.map((event) => {
        const button = document.createElement('button');
        button.type = 'button';
        const name = document.createElement('span');
        name.textContent = seasonName(event.key, centre!.lat);
        const when = document.createElement('span');
        when.className = 'se-when';
        // A date, never a time: the solver is worth about ten minutes and
        // printing an hour and minute would be four digits it does not have.
        //
        // The year is added whenever it is not the year on screen. The list
        // reaches a little way back so a solstice that has just gone is still
        // offered, and "Sun 21 Jun" sitting above "Sat 20 Mar" with no years on
        // either is genuinely ambiguous about which way round they are.
        // The date *where the place is*, which is also the date the button
        // jumps to. Taking the label from the UTC date and the target from the
        // local one put "Sat 20 Mar" on a button that landed you on the 21st —
        // in Hong Kong the 2027 equinox falls after local midnight.
        const target = isoDateIn(event.date, timeZone);
        const day = formatDayLabel(target, timeZone);
        const eventYear = Number(target.slice(0, 4));
        when.textContent = eventYear === year ? day : `${day} ${eventYear}`;
        button.append(name, when);
        button.addEventListener('click', () => setDate(target));
        return button;
      }),
    );

  }

  /* ── The calendar under the date chip ──────────────────────────────────
     Replaces a native date field and a seven-day list: one month you can
     page through, today ringed, the chosen day filled. */
  let calMonth = '';

  /* The week's sky (Alpenglow's seven days, Sunsethue): each forecast day
     carries the panel's own horizon verdict for the sunset, or the sunrise
     when the morning is the one being planned. Lit is a filled mark, bare
     a ring, blocked nothing; the reason is the day's tooltip. Fetched when
     the calendar opens, once per place, event and day. */
  let skyWeek: { key: string; event: SkyEvent; marks: Map<string, SkyMark> } | null = null;
  let skyWeekLoading = '';

  async function loadSkyWeek() {
    if (!centre) return;
    const at = centre;
    const event: SkyEvent = chosenSkyEvent() ?? 'sunset';
    const from = todayHere();
    const key = `${at.lat.toFixed(3)},${at.lon.toFixed(3)},${event},${from}`;
    if (skyWeek?.key === key || skyWeekLoading === key) return;
    skyWeekLoading = key;
    const days = skyDays(at.lat, at.lon, from, timeZone, event);
    const distanceM = horizonSampleDistanceM();
    let pin: WeatherReport | null = null;
    const gates = new Map<number, WeatherReport | null>();
    // A second opinion on the cloud (S3): where two models split, the day says Unsure.
    let models: ModelCloud[] | null = null;
    await Promise.all([
      fetchModelCloud(at.lat, at.lon).then((m) => { models = m; }, () => { models = null; }),
      ...bearingsFor(days).map(async (bearing) => {
        try {
          const pair = STATIC
            ? await fetchHorizonPairDirect(at.lat, at.lon, bearing, distanceM)
            : await fetch(
                `/api/scout/weather?${new URLSearchParams({
                  lat: String(at.lat),
                  lon: String(at.lon),
                  bearing: bearing.toFixed(2),
                  gateKm: (distanceM / 1000).toFixed(0),
                })}`,
              )
                .then((response) => response.json())
                .then((data) => (data.ok ? { pin: data.report as WeatherReport, gate: (data.gate ?? null) as WeatherReport | null } : null));
          pin ??= pair?.pin ?? null;
          gates.set(bearing, pair?.gate ?? null);
        } catch {
          gates.set(bearing, null);
        }
      }),
    ]);
    if (skyWeekLoading !== key) return;
    skyWeekLoading = '';
    if (centre?.lat !== at.lat || centre?.lon !== at.lon) return;
    const marks = skyMarks(days, pin, gates, distanceM, event, models);
    skyWeek = { key, event, marks: new Map(marks.map((m) => [m.iso, m])) };
    const whenOf = new Map(days.map((d) => [d.iso, +d.when]));
    recordSkyReadings(marks.map((m) => ({ iso: m.iso, event, when: whenOf.get(m.iso) ?? 0, verdict: m.verdict, note: m.note })));
    if (!$<HTMLElement>('datesheet').hidden) renderCalendar();
  }

  function renderCalendar() {
    if (!calMonth) calMonth = isoDate.slice(0, 7);
    $('cal-title').textContent = monthTitle(calMonth);
    const today = centre ? todayHere() : '';
    $('cal-grid').replaceChildren(
      ...monthGrid(calMonth).map((week) => {
        const row = document.createElement('div');
        row.className = 'cal-week';
        for (const iso of week) {
          if (!iso) {
            row.append(document.createElement('span'));
            continue;
          }
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'cal-day';
          button.textContent = String(Number(iso.slice(8)));
          button.setAttribute('aria-label', formatDayLabel(iso, timeZone));
          button.setAttribute('aria-pressed', String(iso === isoDate));
          if (iso === today) button.setAttribute('aria-current', 'date');
          const sky = skyWeek?.marks.get(iso);
          const what = skyWeek?.event === 'sunrise' ? 'Sunrise' : 'Sunset';
          const said: string[] = [];
          const titled: string[] = [];
          if (sky?.unsure) {
            // Two models far apart: no verdict worth a mark of confidence.
            button.dataset.sky = 'unsure';
            said.push(`${what.toLowerCase()} unsure, the forecasts disagree`);
            titled.push(`${what}: unsure, the forecasts disagree about the cloud`);
          } else if (sky && sky.verdict !== 'blocked') {
            button.dataset.sky = sky.verdict;
            said.push(`${what.toLowerCase()} ${sky.verdict === 'lit' ? 'sky may colour' : 'clear, little cloud to catch it'}`);
            titled.push(`${what}: ${sky.note}`);
          }
          if (sky?.mist) {
            button.dataset.mist = '';
            said.push('mist likely');
            titled.push('Mist likely');
          }
          if (said.length) {
            button.title = titled.join(' · ');
            button.setAttribute('aria-label', `${formatDayLabel(iso, timeZone)}, ${said.join(', ')}`);
          }
          button.addEventListener('click', () => {
            setDate(iso);
            closeCalendar();
          });
          row.append(button);
        }
        return row;
      }),
    );
    const key = $<HTMLElement>('cal-sky');
    const inMonth = skyWeek ? [...skyWeek.marks.values()].filter((m) => m.iso.startsWith(calMonth)) : [];
    const shown = inMonth.some((m) => m.verdict !== 'blocked' || m.unsure || m.mist);
    key.hidden = !shown;
    if (shown) $('cal-sky-what').textContent = skyWeek!.event === 'sunrise' ? 'Sunrise' : 'Sunset';
    // Only the marks this month uses are in the key.
    $('cal-sky-unsure').hidden = !inMonth.some((m) => m.unsure);
    $('cal-sky-mist').hidden = !inMonth.some((m) => m.mist);
  }

  /** Hang the calendar off the chip: below it if it fits, else above. */
  function placeCalendar() {
    const pop = $<HTMLElement>('datesheet');
    const chip = $('chip-date').getBoundingClientRect();
    const margin = 8;
    const width = pop.offsetWidth;
    const height = pop.offsetHeight;
    const left = Math.min(Math.max(margin, chip.right - width), innerWidth - width - margin);
    const below = chip.bottom + 6;
    const top =
      below + height <= innerHeight - margin ? below : Math.max(margin, chip.top - height - 6);
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  function openCalendar() {
    calMonth = isoDate.slice(0, 7);
    renderCalendar();
    void loadSkyWeek();
    const pop = $<HTMLElement>('datesheet');
    pop.hidden = false;
    placeCalendar();
    $('chip-date').setAttribute('aria-expanded', 'true');
    pop.querySelector<HTMLButtonElement>('.cal-day[aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  function closeCalendar() {
    const pop = $<HTMLElement>('datesheet');
    if (pop.hidden) return;
    pop.hidden = true;
    $('chip-date').setAttribute('aria-expanded', 'false');
  }

  function setDate(next: string) {
    if (!next || next === isoDate) return;
    isoDate = next;
    rebuildDay();
    void loadWeather();
    // Unlike `gapPanel` (a year-ahead search the date on the slider does not
    // change), the tide fold shows one specific day's extremes, so it has to
    // restate here as well as on every centre change below.
    tidePanel.restate();
    meteorPanel.restate();
    save();
  }

  /* ── Centre ──────────────────────────────────────────────────────────── */

  function redrawEverything() {
    drawRing();
    drawSun();
    drawMoon();
    drawSlab();
    placeTarget();
    drawFrame();
    // The sightline is only *drawn* here — solving it needs a height field that
    // `refreshTerrain` below has not fetched yet, so the answer arrives with the
    // next settle rather than being computed against whatever field is stale.
    drawSight();
    renderSight();
    applySunLight();
    domeStatic = null;
    updateDome();
    collectBuildings();
    refreshTerrain();
    // Photographs belong here too, and their absence was a real bug: restoring
    // a session or opening a link calls `loadPhotos` *before* the style has
    // loaded, where it returns early — and nothing called it again, so a
    // restored spot showed "nothing found" no matter how much was there.
    // The dedupe guard makes the extra calls from a basemap switch free.
    void loadPhotos();
    void loadSeeing();
    void loadDemUploads();
    // Deduped internally on both the coordinate and the space-weather
    // reading's own short TTL — see `aurora-panel.ts`'s `restate`, the same
    // shape `loadSeeing`'s `seeingKey` guard keeps.
    auroraPanel.restate();
    meteorPanel.restate();
  }

  function setCentre(place: Place, { refit = true } = {}) {
    centre = { lat: place.lat, lon: place.lon };
    // After this function has set the new `label`, so the new place is kept.
    queueMicrotask(rememberRecent);
    // Drawn from the old coordinate — issue #60 — so it would misdescribe
    // wherever the pin is going next.
    ghostFrame = null;
    label = { name: place.name, detail: place.detail };
    timeZone = place.timeZone || 'UTC';
    if (!isoDate) isoDate = isoDateIn(new Date(), timeZone);
    if (!shown.monolith || (slab.lat === 0 && slab.lon === 0)) {
      // Put the slab a little way off the pin, so it does not land on top of it.
      const spot = destination(centre, 45, 60);
      slab.lat = spot.lat;
      slab.lon = spot.lon;
    }

    firstVisit.dismiss();
    $<HTMLElement>('tools').hidden = false;
    $<HTMLElement>('sheet').hidden = false;

    rebuildDay();
    renderPanel();
    redrawEverything();
    // The missing-colours search runs against `centre`, which just moved —
    // same reasoning as the alignment finder restating when its own inputs
    // move, just triggered by a different one.
    gapPanel.restate();
    tidePanel.restate();
    void loadWeather();
    void loadPhotos();
    save();
    // A searched place carries its own zone; a tapped point waits for its name.
    if (place.kind !== 'point') afterPlaceKnown();
    // Last, so a camera that can't move never strands the place (R13-30).
    if (refit) frameRing();
  }

  /** The pin was dragged: keep everything, ask what the new spot is called. */
  let reverseToken = 0;
  function setCentreCoordinates(next: LatLon) {
    reverseToken++;
    centre = next;
    // A first spot placed by a tap or by Locate has no date yet, the same as
    // one chosen from search (see setCentre). Without this the date chip
    // stayed blank.
    if (!isoDate) isoDate = isoDateIn(new Date(), timeZone);
    ghostFrame = null;
    label = { name: 'Naming that spot…', detail: formatCoords(next) };
    nearby = [];
    renderPanel();
    rebuildDay({ keepMinute: true });
    redrawEverything();
    gapPanel.restate();
    tidePanel.restate();
    void loadWeather();
    void loadPhotos();
    nameSpot(next, reverseToken);
  }

  /**
   * Ask the server what a coordinate is called, and take the answer if it comes.
   *
   * Shared by the two ways a spot arrives without a name — a dragged or tapped
   * pin, and a first spot placed by tapping. The coordinate is what matters and
   * is already set by the time this runs; a name is a courtesy, so failing to
   * get one costs the label and nothing else. That is also what makes the whole
   * page work with no server behind it.
   */
  function nameSpot(next: LatLon, token: number) {
    void (async () => {
      try {
        const data = await getScoutJson(`/api/scout/reverse?lat=${next.lat}&lon=${next.lon}`);
        if (token !== reverseToken) return;
        if (data.ok) {
          const place = data.place as Place;
          label = { name: place.name, detail: place.detail };
          timeZone = place.timeZone || timeZone;
          $<HTMLInputElement>('place').value = place.name;
          rebuildDay({ keepMinute: true });
          renderPanel();
        }
      } catch {
        if (token === reverseToken) {
          label = { name: formatCoords(next), detail: '' };
          renderPanel();
        }
      }
      save();
      // Named (or not) with the best zone there is: a waiting plan can go.
      if (token === reverseToken) afterPlaceKnown();
    })();
  }

  /**
   * How far in the map has to be before a tap counts as choosing a place.
   *
   * At the world view a fingertip covers most of a country, and a coordinate
   * guessed to within several hundred kilometres would make a nonsense of a
   * radius measured in ones. At zoom 10 a fingertip is about a kilometre and a
   * half — coarse, but a coordinate somebody actually chose, and one the pin can
   * then be dragged to refine.
   */
  const TAP_TO_PLACE_ZOOM = 10;

  /**
   * Pick the *first* spot by tapping the map.
   *
   * Tapping has always refused to fire with nowhere chosen, on the reasoning
   * that a first spot is picked by name rather than by guessing at a point on a
   * world map. That is right about the world map and wrong about everything
   * else, and the case it forgot is the one that strands people: where there is
   * no server there is no place search either, and the advice left behind —
   * drag the pin — named something that does not exist yet, because the pin
   * arrives *with* the first spot. On a phone, with the keyboard route closed,
   * that was a dead end with no way out of it.
   *
   * So the gate is the zoom rather than the server. Below it the page says so
   * instead of doing nothing, because a gesture that silently fails reads as a
   * broken map.
   */
  function placeFirstSpotAt(next: LatLon) {
    setCentre(
      {
        name: formatCoords(next),
        detail: '',
        lat: next.lat,
        lon: next.lon,
        kind: 'point',
        // The browser's zone until a reverse lookup can better it. Falling back
        // to UTC instead would put every time on the page an hour out at these
        // latitudes, which is worse than an approximate name.
        timeZone: browserTimeZone(),
      },
      // The camera is already where it is because somebody put it there. Framing
      // the ring would move the map out from under the tap that just chose it.
      { refit: false },
    );
    nameSpot(next, ++reverseToken);
  }

  /* ── Notes ─────────────────────────────────────────────────────────────
     A short line over the map for things that did not happen: a save the
     browser refused, a tap from too far out. A tap that moves the pin says
     nothing; the pin and the sheet's new name show it. */

  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  function notify(text: string) {
    $('toast-text').textContent = text;
    $<HTMLElement>('toast').hidden = false;
    clearTimeout(toastTimer);
    // Long enough to read, short enough not to sit over the map.
    toastTimer = setTimeout(() => ($<HTMLElement>('toast').hidden = true), 6000);
  }

  /* ── Photo hotspots ────────────────────────────────────────────────────
     What Scout could never say before: whether anyone has ever found this
     coordinate worth photographing. Two hundred pictures of one bridge are
     one spot, not two hundred pins — see `cluster.ts` — and every photograph
     shown carries its author and its licence.

     Deliberately an addition and never a dependency: if this fails, the sun
     and the shadows beside it are unaffected and say nothing about it. */

  interface Hotspot {
    id: string;
    at: LatLon;
    count: number;
    spanM: number;
    photos: Array<{
      id: string;
      source: string;
      title: string;
      author: string;
      licence: { name: string; url?: string };
      originUrl: string;
      thumbUrl: string;
      accolade?: 'featured' | 'quality' | 'valued' | 'contest';
      notable?: { name: string; wikipediaUrl?: string };
      megapixels?: number;
    }>;
  }

  /** Whether one source's own request answered, apart from what it found.
   *  `needsKey` marks the one honest reason a source can be unreachable
   *  without being broken: no API key configured for this deployment. */
  interface TierStatus {
    accolade: 'featured' | 'quality' | 'valued' | 'contest' | 'flickr' | 'notable' | 'favourites';
    ok: boolean;
    needsKey?: boolean;
  }

  /**
   * What each standing is called on the picture, and what it actually means.
   *
   * The wording is the whole job here. Three of these are judgements other
   * photographers made; the fourth is a competition entry and is worded so that
   * nobody can mistake it for the first three.
   */
  const ACCOLADE_BADGE: Record<string, { text: string; hint: string }> = {
    featured: { text: 'Featured', hint: 'A Featured picture on Commons, voted in by the community.' },
    quality: { text: 'Quality', hint: 'A Quality image on Commons, reviewed for technical quality.' },
    valued: { text: 'Valued', hint: 'A Valued image on Commons: the most useful picture of its subject.' },
    contest: {
      text: 'Entered',
      hint: 'Entered in Wiki Loves Earth. Somebody went there to photograph it; nobody has reviewed it.',
    },
  };

  let hotspots: Hotspot[] = [];
  let photoToken = 0;
  /** The query the pins on screen already answer. */
  let photoKey = '';
  let photoSearching = false;
  /** Per-accolade answer/failure from the last search, so a broken tier does not read as an empty place. */
  let photoTiers: TierStatus[] = [];
  /** The whole search failed — a route or network error, not a tier going quiet. */
  let photoFailed = false;

  /* ── The join ──────────────────────────────────────────────────────────
     Until now the light was only ever computed for the pin. Everything the
     page could say about a hotspot was where it is and how many people
     stopped there — which is a map of the past, not a plan for this evening.

     The whole of the machinery already existed and was pointed at one
     coordinate: `buildSkyline` + `mergeHorizon` + `lightWindows` answers
     "when does the sun reach here" for an arbitrary point in about a
     millisecond. Running it per hotspot is what turns the photograph layer
     into a decision. See `lighting.ts` for the direction half. */

  /** What the light does at one hotspot, across the whole day. */
  interface SpotLight {
    windows: LightWindow[];
    /**
     * Whether the buildings around *this* spot were loaded, as opposed to the
     * buildings around the pin.
     *
     * Never assumed. `castable` is bounded by the viewport and the hotspots
     * run to 2 km from the pin, so a spot can easily sit outside the gathered
     * box — and a skyline built there from an empty set reports a shaded
     * courtyard as lit from dawn to dusk. False means the answer is terrain
     * and horizon only, and the row says so.
     */
    buildingsKnown: boolean;
    /** Buildings that actually contributed, for the same reason. */
    considered: number;
  }

  let spotLights: SpotLight[] = [];
  /** What `spotLights` was computed from, so it is not recomputed unchanged. */
  let spotLightKey = '';

  /**
   * Is every building that could shade `at` inside the box we collected from?
   *
   * The skyline reaches 1.5 km, so the honest test is whether that whole disc
   * was covered — not whether the point itself happens to fall inside.
   */
  function buildingsCover(at: LatLon): boolean {
    if (!castableBox) return false;
    const [west, south, east, north] = boundingBox(at, SKYLINE_RADIUS_M);
    return (
      west >= castableBox.west &&
      east <= castableBox.east &&
      south >= castableBox.south &&
      north <= castableBox.north
    );
  }

  /**
   * The day's light at an arbitrary point.
   *
   * The one implementation behind three answers — the pin's own timeline, the
   * photograph hotspots, and the day plan's stops — so none of them can end up
   * describing the same coordinate differently. Costs about a millisecond.
   */
  function dayLightAt(at: LatLon, samples: SunSample[], aroundGiven?: ReturnType<typeof nearbyBuildings>): SpotLight {
    // From `buildingGrid` rather than `nearby`: `nearby` is filtered to
    // 1.5 km of the *pin*, and a spot 2 km away needs its own neighbours, not
    // the pin's. The grid turns that per-hotspot lookup into a handful of
    // cells instead of a scan of every building `castable` holds — see
    // `buildingGrid`'s own comment.
    const around = aroundGiven ?? (buildingGrid ? nearbyBuildings(buildingGrid, at, SKYLINE_RADIUS_M) : []);
    let profile = buildSkyline(at, around);
    const field = terrainShadows?.state().field;
    if (field) {
      const horizon = terrainHorizon(field, at.lon, at.lat, { stepDeg: 1 });
      if (horizon.elevationM != null) profile = mergeHorizon(profile, horizon);
    }
    return {
      windows: lightWindows(profile, samples),
      buildingsKnown: buildingsCover(at),
      considered: profile.considered,
    };
  }

  /**
   * Work out the day's light at every hotspot.
   *
   * Off the slider's path entirely — this depends on the place, the buildings
   * and the date, none of which the slider moves. What the slider does with
   * the result is an array lookup.
   */
  function rebuildHotspotLight() {
    if (!day || !centre || !hotspots.length) {
      spotLights = [];
      spotLightKey = '';
      return;
    }

    const field = terrainShadows?.state().field;
    // The date matters because the sun samples do; the building signature
    // because a pan can bring a whole street into range of a hotspot.
    const key = `${isoDate}|${castableSignature}|${field ? 'terrain' : 'flat'}|${hotspots.map((s) => s.id).join(',')}`;
    if (key === spotLightKey) return;
    spotLightKey = key;

    const samples = day.samples.slice(0, 1440);
    // Each hotspot is remembered by the buildings actually around it. A pan
    // that changes the gathered set used to recompute every hotspot's whole
    // day — 1.2 s on the main thread at the end of a pan across the City —
    // when the new street was within reach of only a few of them.
    const fieldId = field ? (fieldIds.get(field) ?? fieldIds.set(field, ++fieldCount).get(field)!) : 0;
    if (spotLightMemoDate !== isoDate) {
      spotLightMemo.clear();
      spotLightMemoDate = isoDate;
    }
    spotLights = hotspots.map((spot) => {
      const around = buildingGrid ? nearbyBuildings(buildingGrid, spot.at, SKYLINE_RADIUS_M) : [];
      let sig = around.length;
      for (const b of around) sig = (sig * 31 + Math.round(b.ring[0][0] * 1e6) + Math.round(b.ring[0][1] * 1e6) + Math.round(b.height * 10)) % 2_147_483_647;
      const memoKey = `${spot.id}|${fieldId}|${sig}|${buildingsCover(spot.at)}`;
      const known = spotLightMemo.get(memoKey);
      if (known) return known;
      const light = dayLightAt(spot.at, samples, around);
      spotLightMemo.set(memoKey, light);
      return light;
    });
    if (spotLightMemo.size > 2000) spotLightMemo.clear();
  }
  const spotLightMemo = new Map<string, SpotLight>();
  let spotLightMemoDate = '';
  const fieldIds = new WeakMap<object, number>();
  let fieldCount = 0;

  /* ── Shared from the archive ────────────────────────────────────────────
     Photos shared from the lightbox, as a hotspot source: baked into the
     published site as /scout-shared.json, live from the API on the Mac.
     Read fresh each visit (past the service worker's cache), since a new
     publish can add to it; any failure just means none. */
  let sharedFeed: Promise<SharedFeed> | null = null;
  function loadSharedFeed(): Promise<SharedFeed> {
    sharedFeed ??= (STATIC
      ? fetch(`/scout-shared.json?t=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null))
      : fetch('/api/scout/shared', { cache: 'no-store' }).then((r) => r.json()).then((d) => (d?.ok ? d.feed : null))
    )
      .then(parseSharedFeed)
      .catch(() => parseSharedFeed(null));
    return sharedFeed;
  }
  // Shared or unshared from a pin's card on this page: read the feed again.
  document.addEventListener('scout:shared', () => {
    sharedFeed = null;
    photoKey = '';
    void loadPhotos();
  });
  async function sharedPhotosNear(at: LatLon): Promise<RawPhoto[]> {
    return sharedNear(await loadSharedFeed(), at, PHOTO_SEARCH_RADIUS_M);
  }

  async function loadPhotos() {
    if (!map || !styleReady) return;
    const source = map.getSource(PHOTO_SOURCE) as GeoJSONSource | undefined;
    if (!source) return;
    if (!centre || !shown.photos) {
      hotspots = [];
      photoTiers = [];
      photoFailed = false;
      spotLights = [];
      spotLightKey = '';
      hotspotPaint = '';
      photoKey = '';
      source.setData({ type: 'FeatureCollection', features: [] });
      renderBest();
      return;
    }

    // Several paths legitimately end in "the spot may have changed" — a search,
    // a pin drag, a tap, a restore — and some of them run together. Asking
    // Commons the same question four times in a second is rude to a free API
    // and gains nothing, so a query that is already answered is dropped here
    // rather than deduplicated four call sites away.
    const at = centre;
    // The scouting radius is not part of this: photographs are always looked
    // for within walking distance of the pin, so changing the ring does not
    // invalidate them.
    const key = `${at.lat.toFixed(5)},${at.lon.toFixed(5)},${shown.commons}`;
    if (key === photoKey) return;
    photoKey = key;

    const token = ++photoToken;
    photoSearching = true;
    renderFacts();
    try {
      const found = STATIC
        ? shown.commons
          ? await fetchPhotosDirect(at, PHOTO_SEARCH_RADIUS_M)
          // The published site has no private favourites to read, and Commons
          // is opt-in: only the archive's shared photos are left.
          : { hotspots: [], tiers: [] }
        : await fetch(
            `/api/scout/photos?lat=${at.lat}&lon=${at.lon}&radius=${PHOTO_SEARCH_RADIUS_M}${shown.commons ? '&commons=1' : ''}`,
          )
            .then((response) => response.json())
            .then((data) =>
              data.ok
                ? { hotspots: data.hotspots as Hotspot[], tiers: data.tiers as TierStatus[] }
                : null,
            );
      // A slower earlier search must not overwrite a faster later one, and a
      // result for a spot you have already left is not a result.
      if (token !== photoToken) return;
      // The archive's own shared photos join everyone else's, clustered
      // together, so a place you shared from reads as one more photographer.
      const shared = await sharedPhotosNear(at);
      if (token !== photoToken) return;
      // The server sends whole RawPhotos (the `Hotspot` type here names only
      // what the sheet reads); clustering needs their `at`, which they carry.
      const theirs = (found?.hotspots ?? []).flatMap((h) => h.photos) as unknown as RawPhoto[];
      hotspots = shared.length ? toHotspots([...theirs, ...shared]) : (found?.hotspots ?? []);
      photoTiers = found?.tiers ?? [];
      photoFailed = !found;
      // A failed answer is not an answer: let the next attempt through rather
      // than caching the failure as though the place had no photographs.
      if (!found) photoKey = '';
    } catch {
      if (token !== photoToken) return;
      hotspots = [];
      photoTiers = [];
      photoFailed = true;
      photoKey = '';
    }
    photoSearching = false;
    spotNames.clear();
    nameSpots(false);
    // The light before the pins, so they are painted from it rather than
    // painted neutral and corrected a frame later.
    rebuildHotspotLight();
    drawHotspots();
    renderBest();
    renderSheetLight();
    renderFacts();
  }

  /**
   * Is this hotspot in direct sun at the minute the slider is on?
   *
   * Read off the windows rather than recomputed, so a pin's colour, its row in
   * the list and the sentence in its sheet cannot disagree with each other.
   * Null when there is nothing to say — no light computed for it yet.
   */
  function spotLitAt(index: number, atMinute: number): boolean | null {
    const light = spotLights[index];
    if (!light || !light.windows.length) return null;
    const window = light.windows.find(
      (w) => atMinute >= w.startMinute && atMinute < w.endMinute,
    );
    return window ? window.lit : null;
  }

  /**
   * What the pins are currently painted as, so the slider does not re-upload
   * a source that would come out identical.
   *
   * Scrubbing runs this 240 times over a drag. The set is small — tens of
   * points, not the four thousand polygons that made this matter for shadows —
   * but the guard is one string compare and MapLibre re-tessellates on every
   * `setData` regardless of whether anything moved.
   */
  let hotspotPaint = '';

  function drawHotspots() {
    const source = map?.getSource(PHOTO_SOURCE) as GeoJSONSource | undefined;
    if (!source) return;
    const now = current();
    const sunUp = Boolean(now && now.altitude > 0);
    const at = Math.min(Math.max(minute, 0), 1439);

    const features = hotspots.map((spot, index) => {
      const lit = spotLitAt(index, at);
      return {
        type: 'Feature' as const,
        properties: {
          index,
          count: spot.count,
          // Three states, not two. "Shaded" and "the sun is down" look the same
          // in a boolean and are completely different answers to stand in.
          lit: Boolean(sunUp && lit),
          sunUp,
          // A spot whose light was never computed must not be painted as though
          // it had been found to be in shade.
          known: lit !== null,
        },
        geometry: { type: 'Point' as const, coordinates: [spot.at.lon, spot.at.lat] },
      };
    });

    // The identity of the spots is in the signature, not just their colours: a
    // moved pin can return a different set of hotspots that happen to be lit in
    // the same pattern, and skipping that would leave the old pins on the map.
    const paint = features
      .map((f) => `${f.properties.lit ? 1 : 0}${f.properties.known ? 1 : 0}`)
      .join('');
    const signature = `${paint}|${sunUp}|${hotspots.map((s) => s.id).join(',')}`;
    if (signature === hotspotPaint) return;
    hotspotPaint = signature;

    source.setData({ type: 'FeatureCollection', features });
  }

  /* ── Saying it ─────────────────────────────────────────────────────────── */

  /**
   * A hotspot's light at the current minute, as a phrase and a state.
   *
   * One function behind the pin colour, the list row and the sheet, so those
   * three cannot end up describing the same place differently.
   */
  function spotLightPhrase(index: number): { text: string; state: 'lit' | 'shaded' | 'down' } {
    const now = current();
    const at = Math.min(Math.max(minute, 0), 1439);
    const light = spotLights[index];
    if (!now || !day || !light || !light.windows.length) {
      return { text: 'light not computed', state: 'down' };
    }
    if (!(now.altitude > 0)) return { text: 'sun down', state: 'down' };

    const lit = spotLitAt(index, at);
    if (lit === null) return { text: 'light not computed', state: 'down' };

    const change = nextChange(light.windows, at);
    const until = change ? formatMinute(day.dayStart, change.atMinute, timeZone) : null;
    if (lit) {
      // "Lit until 20:14" is the number you act on; "lit" alone is not, because
      // the whole question is whether it will still be lit when you get there.
      // Under a heavy sky it is open to the sun rather than in it.
      const word = overcastNow() ? 'open to sun' : 'lit';
      return { text: until ? `${word} until ${until}` : word, state: 'lit' };
    }
    return { text: until ? `shaded, lit ${until}` : 'in shadow', state: 'shaded' };
  }

  /** A Commons filename, made readable enough to identify a place by. */
  /** "3 photographers, 12 photos", or "12 photos by one person" — the count that matters first. */
  function whoShot(spot: Hotspot): string {
    const people = photographerCount(spot.photos);
    const photos = `${spot.count} photo${spot.count === 1 ? '' : 's'}`;
    if (people <= 1) return spot.count === 1 ? '1 photo' : `${photos} by one person`;
    return `${people} photographers, ${photos}`;
  }

  /**
   * Place names for the hotspots, from the landmarks and parks in the loaded
   * tiles — see `place-names.ts`. Only the unnamed are looked up, and only
   * when tiles arrive or the set changes, never on a slider minute: the
   * list is rebuilt every minute and a tile walk per rebuild is not cheap.
   */
  const spotNames = new Map<string, string>();

  function nameSpots(redraw = true) {
    if (!map || !styleReady || !hotspots.length) return;
    const unnamed = hotspots.filter((spot) => !spotNames.has(spot.id));
    if (!unnamed.length) return;

    const places: NamedPlace[] = [];
    const nameOf = (p: Record<string, unknown> | null) => String(p?.name_en || p?.name || '');
    try {
      for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'poi' })) {
        const p = f.properties;
        if (f.geometry.type !== 'Point' || !isLandmark(String(p?.class ?? ''), p?.subclass as string | undefined)) continue;
        const [lon, lat] = f.geometry.coordinates;
        places.push({ kind: 'poi', name: nameOf(p), at: { lat, lon }, class: String(p?.class), subclass: p?.subclass as string | undefined });
      }
      for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'park' })) {
        const name = nameOf(f.properties);
        if (!name) continue;
        const polygons =
          f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
        for (const rings of polygons) places.push({ kind: 'park', name, rings: rings as Ring[] });
      }
    } catch {
      return;
    }

    let found = false;
    for (const spot of unnamed) {
      const name = placeNameFor(spot.at, places);
      if (name) {
        spotNames.set(spot.id, name);
        found = true;
      }
    }
    if (found && redraw) {
      renderBest();
      if (openSpotIndex !== null && hotspots[openSpotIndex]) {
        $('photos-title').textContent = spotLabel(hotspots[openSpotIndex]);
      }
    }
  }

  function spotLabel(spot: Hotspot): string {
    // The landmark or park it is at, when the map knows one.
    const place = spotNames.get(spot.id);
    if (place) return place;
    // Then the first photo with a real title; camera and upload file names
    // ("IMG_4021", "13-08-hongkong-Ralf-10") are not names.
    for (const photo of spot.photos) {
      const title = readableTitle(photo.title, photo.author);
      if (title) return title;
    }
    return 'Photo spot';
  }

  /**
   * The ranked list. Rebuilt on every slider minute, so it stays cheap: the
   * expensive part is `rebuildHotspotLight`, and this is a sort of tens of
   * rows over numbers that are already computed.
   */
  function renderBest() {
    const box = $<HTMLElement>('best');
    const list = $('best-list');
    if (!centre || !day || !shown.photos || !hotspots.length || !spotLights.length) {
      box.hidden = true;
      list.replaceChildren();
      return;
    }
    box.hidden = false;

    // Captured because every callback below outlives the narrowing above, and
    // the pin can move under an async redraw.
    const from = centre;
    const at = Math.min(Math.max(minute, 0), 1439);
    const now = current();
    const sunUp = Boolean(now && now.altitude > 0);

    const rows = hotspots
      .map((spot, index) => {
        const light = spotLights[index];
        const lit = spotLitAt(index, at);
        return {
          spot,
          index,
          distanceM: distance(from, spot.at),
          buildingsKnown: light?.buildingsKnown ?? false,
          rank: {
            lit: Boolean(sunUp && lit),
            buildingsKnown: light?.buildingsKnown ?? false,
            litMinutesAhead: light ? litMinutesAhead(light.windows, at) : 0,
            photographers: photographerCount(spot.photos),
            count: spot.count,
            distanceM: distance(from, spot.at),
          },
        };
      })
      .sort((a, b) => compareSpots(a.rank, b.rank))
      .slice(0, bestAll ? 8 : 3);

    list.replaceChildren(
      ...rows.map((row, position) => {
        const li = document.createElement('li');
        li.tabIndex = 0;
        li.setAttribute('role', 'button');

        const rank = document.createElement('span');
        rank.className = 'best-rank';
        rank.textContent = String(position + 1);

        const name = document.createElement('span');
        name.className = 'best-name';
        name.textContent = spotLabel(row.spot);
        const where = document.createElement('span');
        where.className = 'best-where';
        // The bearing here is from the pin to the spot — where to walk. It is
        // not the direction anyone pointed a camera, and does not pretend to be.
        where.textContent = `${compassPoint(initialBearing(from, row.spot.at))} ${formatDistance(row.distanceM)} · ${whoShot(row.spot)}${row.buildingsKnown ? '' : ' · terrain only'}`;
        name.append(where);

        const phrase = spotLightPhrase(row.index);
        const light = document.createElement('span');
        light.className = `best-light is-${phrase.state}`;
        light.textContent = phrase.text;

        li.append(rank, name, light);
        // The row is the same action as the pin: open this spot's photographs.
        const open = () => openHotspot(row.index);
        li.addEventListener('click', open);
        li.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            open();
          }
        });
        return li;
      }),
    );

    // Say what the order is, once and briefly, rather than implying a score
    // by hiding it. Rows outside the loaded buildings already say "terrain
    // only" on themselves.
    $('best-note').textContent = 'By light now, light left, photographers, photos, then distance.';
    const more = $<HTMLButtonElement>('best-more');
    more.hidden = hotspots.length <= 3;
    more.textContent = bestAll ? 'Fewer' : `All ${Math.min(hotspots.length, 8)}`;
  }

  /** Which hotspot's sheet is open, so the slider can keep its light current. */
  let openSpotIndex: number | null = null;

  function renderSheetLight() {
    const cell = $('photos-light');
    if (openSpotIndex === null || !spotLights.length) {
      cell.textContent = '';
      return;
    }
    const light = spotLights[openSpotIndex];
    const phrase = spotLightPhrase(openSpotIndex);
    cell.textContent = light?.buildingsKnown
      ? `Here now: ${phrase.text}.`
      : `Here now: ${phrase.text}. Terrain and horizon only; no buildings are loaded this far out.`;
  }

  function openHotspot(index: number) {
    const spot = hotspots[index];
    if (!spot) return;
    openSpotIndex = index;
    $('photos-title').textContent = spotLabel(spot);
    // The span is the honest part: a spot 8 m across is a doorway, one 200 m
    // across is a stretch of riverbank, and they are not the same claim.
    $('photos-sub').textContent =
      `${whoShot(spot)} · ${formatDistance(distance(centre!, spot.at))} away · about ${spot.spanM} m across`;

    $('photo-grid').replaceChildren(
      ...spot.photos.slice(0, 60).map((photo, index) => {
        const li = document.createElement('li');
        const link = document.createElement('a');
        link.href = photo.originUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.title = photo.title;

        const img = document.createElement('img');
        img.src = photo.thumbUrl;
        img.alt = photo.title;
        // The first screenful is fetched at once and the rest deferred. All
        // lazy meant a sheet that could open completely blank — the browser
        // will not start a deferred image until it decides one is near enough
        // to the viewport, and in a background tab that can be never.
        img.loading = index < 8 ? 'eager' : 'lazy';
        img.decoding = 'async';
        // A thumbnail that will not load leaves the credit and the licence
        // standing, because those are the part that must not disappear.
        img.addEventListener('error', () => img.classList.add('missing'), { once: true });
        link.append(img);

        // What the reviewers said, on the picture. It is the reason this one
        // is here at all and the reason it is above the others.
        //
        // `contest` is not that, and must not be allowed to read as if it were:
        // it means the photograph was entered in Wiki Loves Earth, which says
        // somebody went there meaning to make a picture and says nothing about
        // whether it is any good. It gets its own wording and an outlined chip
        // rather than a filled one — see the styles in `scout.astro`.
        // A named photographer outranks the accolade badge below, the same way
        // it outranks it in `byStanding` — "shot by X" is a stronger claim
        // than "the community rated it well," so it gets its own, higher-
        // emphasis badge rather than sharing the accolade one. A `<span>`, not
        // a link: this sits inside `link`, itself an `<a>`, and a nested
        // anchor is invalid HTML.
        if (photo.notable) {
          const badge = document.createElement('span');
          badge.className = 'acc acc-notable';
          badge.textContent = photo.notable.name;
          badge.title = `On the curated list of named photographers${photo.notable.wikipediaUrl ? ' (' + photo.notable.wikipediaUrl + ')' : ''}.`;
          link.append(badge);
        } else if (photo.accolade) {
          const badge = document.createElement('span');
          badge.className = `acc acc-${photo.accolade}`;
          badge.textContent = ACCOLADE_BADGE[photo.accolade].text;
          badge.title = ACCOLADE_BADGE[photo.accolade].hint;
          link.append(badge);
        }

        const by = document.createElement('span');
        by.className = 'by';
        by.textContent = photo.author;
        link.append(by);

        const licence = document.createElement('span');
        licence.className = 'lic';
        licence.textContent = photo.licence.name;
        link.append(licence);

        li.append(link);
        li.dataset.photo = `${photo.source}:${photo.id}`;
        return li;
      }),
    );
    void loadExposure(spot);
    renderSheetLight();
    // On a phone the photographs and an open search field cannot both fit
    // above the sheet; the photographs are what was just asked for.
    if (matchMedia('(max-width: 820px)').matches && searchBox.isOpen()) {
      searchBox.hide();
      $('search-button').setAttribute('aria-expanded', 'false');
    }
    $<HTMLElement>('photos').hidden = false;
  }

  /**
   * How each photograph on the open sheet was made, under its credit — see
   * `sources/exif.ts`. Asked for once the sheet is up, and dropped if the
   * sheet has moved on to another spot by the time it answers.
   */
  let exposureToken = 0;
  async function loadExposure(spot: Hotspot) {
    const token = ++exposureToken;
    // The archive's own shared photos aren't on Commons or Flickr to ask.
    const requests = spot.photos.filter((p) => p.source !== ARCHIVE_SOURCE).slice(0, 24).map((p) => ({ source: p.source, id: p.id }));
    let settings: Record<string, ExposureSettings>;
    try {
      settings = STATIC
        ? await fetchExposureDirect(requests)
        : await fetch(`/api/scout/exif?ids=${encodeURIComponent(requests.map((r) => `${r.source}:${r.id}`).join(','))}`)
            .then((response) => response.json())
            .then((data) => (data.ok ? (data.settings as Record<string, ExposureSettings>) : {}));
    } catch {
      return; // Settings are an extra; a sheet without them is still the sheet.
    }
    if (token !== exposureToken) return;
    for (const li of $('photo-grid').querySelectorAll<HTMLElement>('li[data-photo]')) {
      const s = settings[li.dataset.photo ?? ''];
      const line = s ? formatSettings(s) : '';
      if (!line || li.querySelector('.exif')) continue;
      const exif = document.createElement('span');
      exif.className = 'exif';
      exif.textContent = line;
      if (s.camera) exif.title = s.camera;
      li.querySelector('a')?.append(exif);
    }
  }

  /** Closing the sheet takes its spot with it — a closed sheet has no light. */
  function closePhotoSheet() {
    openSpotIndex = null;
    $<HTMLElement>('photos').hidden = true;
  }

  on('photos-close', 'click', closePhotoSheet);
  $('photos').addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closePhotoSheet();
  });

  /**
   * A date already gone, in the pin's own zone — issue #58. `lighting.ts`,
   * the moon and the shadows are all pure maths and already work on any
   * date; the live forecast is the one part of this page that only ever
   * knew "now through a week out". Below this branch the cloud read for a
   * pinned photograph's own capture date comes from Open-Meteo's historical
   * archive instead, through the same `WeatherReport` shape and the same
   * `renderWeather()` — the panel does not need to know which source it read.
   */
  async function loadHistoricalWeather(at: LatLon) {
    try {
      const report = STATIC
        ? await fetchHistoricalWeatherDirect(at.lat, at.lon, isoDate)
        : await fetch(
            `/api/scout/weather?${new URLSearchParams({
              lat: String(at.lat),
              lon: String(at.lon),
              date: isoDate,
              tz: timeZone,
            })}`,
          )
            .then((response) => response.json())
            .then((data) => (data.ok ? (data.report as WeatherReport) : null));
      if (centre?.lat !== at.lat || centre?.lon !== at.lon) return;
      weather = report;
      // A gate/horizon sample is a forecast of what stands between here and
      // the horizon *today* — not a question a past date can be asked.
      horizonGate = null;
      gateEvent = null;
      gateBearing = 0;
    } catch {
      weather = null;
      horizonGate = null;
      gateEvent = null;
    }
    renderWeather();
    applySunLight();
  }

  async function loadWeather() {
    if (!centre) return;
    const at = centre;
    if (isoDate && isoDate < todayHere()) return loadHistoricalWeather(at);
    // Two forecasts in one request: here, and the sky the low light has to come
    // through. The second is optional — if it fails the horizon reading says it
    // does not know, and everything else on the row is unaffected.
    const event = chosenSkyEvent();
    const bearing = event ? skyEventBearing(event) : null;
    const query = new URLSearchParams({ lat: String(at.lat), lon: String(at.lon) });
    if (bearing != null) {
      query.set('bearing', bearing.toFixed(2));
      query.set('gateKm', (horizonSampleDistanceM() / 1000).toFixed(0));
    }
    try {
      const pair = STATIC
        ? await fetchHorizonPairDirect(
            at.lat,
            at.lon,
            bearing ?? 0,
            horizonSampleDistanceM(),
          )
        : await fetch(`/api/scout/weather?${query}`)
            .then((response) => response.json())
            .then((data) =>
              data.ok
                ? { pin: data.report as WeatherReport, gate: (data.gate ?? null) as WeatherReport | null }
                : null,
            );
      if (centre !== at && (centre?.lat !== at.lat || centre?.lon !== at.lon)) return;
      weather = pair?.pin ?? null;
      // Only claim a gate when one was actually asked for. Without a bearing the
      // far sample is the pin's own sky under another name, and reading a
      // horizon off it would be a confident answer to a question not asked.
      horizonGate = bearing == null ? null : (pair?.gate ?? null);
      gateEvent = horizonGate ? event : null;
      gateBearing = bearing ?? 0;
    } catch {
      weather = null;
      horizonGate = null;
      gateEvent = null;
    }
    renderWeather();
    // Cloud cover scales how hard the shadows are drawn, so a forecast arriving
    // is a reason to repaint them.
    applySunLight();
    paintTerrain();
    void loadAir();
  }

  /**
   * The aerosol column, which is the measured half of the light's colour.
   *
   * Fetched after the forecast rather than beside it, and never awaited by
   * anything: it is one input to one row, its host is not the forecast's, and
   * the geometry the page exists for needs none of it. A failure leaves
   * `air` null, `aerosolFor` falls back to the table it used before this
   * existed, and the provenance line says which it used.
   */
  async function loadAir() {
    if (!centre) return;
    const at = centre;
    try {
      const report = STATIC
        ? await fetchAirQualityDirect(at.lat, at.lon)
        : await fetch(`/api/scout/air?lat=${at.lat}&lon=${at.lon}`)
            .then((response) => response.json())
            .then((data) => (data.ok ? (data.report as AirReport) : null));
      if (centre?.lat !== at.lat || centre?.lon !== at.lon) return;
      air = report;
    } catch {
      air = null;
    }
    renderFacts();
  }

  /**
   * Seeing and transparency, three days out — issue #47.
   *
   * 7Timer sends no CORS header (checked against the live host, not assumed),
   * so unlike the weather and the aerosol column there is no direct path for
   * the published static build: `STATIC` skips the fetch entirely rather than
   * making a request that can only fail. Every other failure — no server
   * reachable, 7Timer down, the coordinate outside its coverage — leaves
   * `seeingForecast` at whatever it already was and `renderSeeing` hides the
   * line, exactly like a missing aerosol column falls back silently rather
   * than blocking the row it sits in.
   */
  async function loadSeeing() {
    if (STATIC || !centre) return;
    const key = `${centre.lat.toFixed(3)},${centre.lon.toFixed(3)}`;
    if (key === seeingKey) return;
    seeingKey = key;
    const at = centre;
    try {
      const forecast = await fetch(`/api/scout/seeing?lat=${at.lat}&lon=${at.lon}`)
        .then((response) => response.json())
        .then((data) => (data.ok ? (data.forecast as SeeingForecast) : null));
      if (centre?.lat !== at.lat || centre?.lon !== at.lon) return;
      seeingForecast = forecast;
    } catch {
      if (centre?.lat === at.lat && centre?.lon === at.lon) seeingForecast = null;
    }
    refreshCoreLens();
  }

  /**
   * Refetch the far sample when the slider crosses noon.
   *
   * The gate lies in the sun's direction, which is opposite for the two events,
   * so one fetch cannot answer both. Guarded on the event actually changing —
   * a scrub across midday would otherwise fire a request per minute.
   */
  function refreshHorizonGate() {
    const event = chosenSkyEvent();
    if (!event || event === gateEvent || !weather) return;
    gateEvent = event; // claim it now, so a scrub does not queue a second fetch
    void loadWeather();
  }

  /* ── Controls ────────────────────────────────────────────────────────── */

  /**
   * Terrain on or off, never while a style is half-loaded.
   *
   * MapLibre's terrain depth pass reads `style.projection.shaderPreludeCode`
   * unguarded, and between two styles there is no projection. Any frame or
   * marker move in that window throws from inside the renderer — and an
   * exception there leaves its task queue marked as running, so every frame
   * after it throws too and the map simply stops drawing for the session.
   * Turning terrain *off* is always safe; turning it on waits for
   * `style.load`, whose handler calls `applyView` again.
   */
  function setTerrainSafely(on: boolean) {
    if (!map) return;
    // The exact thing the depth pass dereferences, rather than `isStyleLoaded`,
    // which also waits for every GeoJSON source and so is still false inside
    // the very `style.load` handler that wants terrain back.
    const projection = (map as unknown as { style?: { projection?: unknown } }).style?.projection;
    if (on && (!styleReady || !projection)) return;
    try {
      // True height while standing: the 3D view's 1.15 makes every slope
      // steeper than it looks from the ground.
      map.setTerrain(on ? { source: TERRAIN_SOURCE, exaggeration: eyeView ? 1 : 1.15 } : null);
    } catch {
      /* terrain unsupported — the rest still works */
    }
  }

  /** True while a tilt gesture is turning 2D into 3D. */
  let tiltPromoting = false;

  function applyView() {
    if (!map || !styleReady) return;
    const three = view === '3d';
    // Free-look owns terrain and pitch for as long as night mode is active
    // (see `enableFreeLook`/`lookMapAtSky`) — terrain is deliberately off
    // there regardless of `view`, and pitch is free-look's own to set, not
    // the everyday 55°/0° this function would otherwise reassert. This
    // function can still run while free-look is on: the 2D/3D buttons stay
    // clickable, and `style.load` fires again on a delayed initial load or a
    // basemap swap. Without this guard, any of those silently snapped the
    // camera and terrain back to the everyday view out from under free-look
    // — the button stayed pressed, but the map looked like night mode had
    // never turned on.
    if (!freeLookCleanup) {
      setTerrainSafely(three);
      // A tilt gesture that promoted 2D to 3D is already choosing its own
      // pitch; easing to 55° under the person's fingers would fight them.
      // Standing owns the pitch too, and keeps it through a basemap swap.
      if (!tiltPromoting && !eyeCleanup) map.easeTo({ pitch: three ? 55 : 0, duration: prefersReducedMotion() ? 0 : 700 });
    }
    // Turning terrain on and off moves the ground the dome stands on — in 2D
    // the ground *is* the plane at zero, in 3D it is the exaggerated DEM — so
    // the day's geometry has to be rebuilt against the new base.
    domeStatic = null;
    // Wall curtains exist in 3D only, which is decided inside the cast, so it
    // has to run again.
    lastCast = null;
    invalidate({ dome: true, shadows: true });
    try {
      map.setLayoutProperty('scout-buildings', 'visibility', three ? 'visible' : 'none');
      if (map.getLayer('scout-windows')) {
        map.setLayoutProperty('scout-windows', 'visibility', three ? 'visible' : 'none');
      }
      if (map.getLayer('scout-building-edges')) {
        map.setLayoutProperty('scout-building-edges', 'visibility', three ? 'visible' : 'none');
      }
    } catch {
      /* layer not installed yet — the next style.load will apply the view */
    }
  }

  function applyVisibility() {
    if (!map || !styleReady) return;
    const set = (layer: string, visible: boolean) => {
      // Not installed yet. Checked, not caught: MapLibre reports a missing
      // layer as an `error` event rather than by throwing.
      if (!map!.getLayer(layer)) return;
      map!.setLayoutProperty(layer, 'visibility', visible ? 'visible' : 'none');
    };
    set('scout-hillshade', shown.hillshade);
    // Only ever one of these two is up: the custom layer when the context can
    // run it, the flat fill when it cannot.
    set('scout-shadows', shown.buildings && !glShadows);
    // Trees cast only through the GL layer, so it stays up for them alone.
    set('scout-shadows-gl', (shown.buildings || shown.trees) && glShadows);
    set('scout-tree-trunks', shown.trees);
    set('scout-tree-crowns', shown.trees);
    set('scout-sun-events', shown.sunPath);
    for (const id of ['scout-photos', 'scout-photos-halo', 'scout-photos-count', 'scout-photos-cluster', 'scout-photos-cluster-count']) {
      set(id, shown.photos);
    }
    set('scout-moon-ray', shown.moonPath);
    set('scout-moon-dot', shown.moonPath);
    terrainShadows?.setVisible(shown.landform);
    for (const id of ['scout-frame-fill', 'scout-frame-edge', 'scout-frame-axis']) set(id, shown.frame);
    for (const id of ['scout-sight-clear', 'scout-sight-blocked']) set(id, shown.sight);
    $<HTMLElement>('slab').hidden = !shown.monolith;
    $<HTMLElement>('framebox').hidden = !shown.frame;
    $<HTMLElement>('sightbox').hidden = !shown.sight;
  }

  on('viewseg', 'click', (event) => {
    const button = (event.target as HTMLElement).closest('button');
    const next = button?.dataset.view as '2d' | '3d' | undefined;
    if (!next || next === view) return;
    // Choosing 2D or 3D leaves eye level for that view, not the one before it.
    if (eyeView) leaveEyeLevel();
    view = next;
    for (const b of $('viewseg').querySelectorAll('button')) b.classList.toggle('on', b.dataset.view === view);
    applyView();
    save();
  });

  // Tilting the flat map is asking for 3D, as two-finger tilt is in Maps. Left
  // as a bare pitch it showed 2D's ground-only shadows standing up with no
  // buildings in them. Only a person's gesture promotes; a camera move made by
  // the page itself (a fly-in, free-look) carries no original event.
  map?.on('pitchstart', (event: { originalEvent?: Event }) => {
    if (view !== '2d' || !event.originalEvent || freeLookCleanup || eyeView) return;
    view = '3d';
    for (const b of $('viewseg').querySelectorAll('button')) b.classList.toggle('on', b.dataset.view === view);
    tiltPromoting = true;
    try {
      applyView();
    } finally {
      tiltPromoting = false;
    }
    save();
  });

  on('baseseg', 'click', (event) => {
    const button = (event.target as HTMLElement).closest('button');
    const next = button?.dataset.base as Basemap | undefined;
    if (!next || next === basemap || !map) return;
    basemap = next;
    for (const b of $('baseseg').querySelectorAll('button')) b.classList.toggle('on', b.dataset.base === basemap);
    // Swapping the style discards every source and layer, so everything gets
    // rebuilt by the `style.load` handler that fires straight after.
    swapStyle();
    save();
  });

  for (const [id, key] of LAYER_TOGGLES) {
    on(id, 'change', (event) => {
      shown[key] = (event.target as HTMLInputElement).checked;
      // A handful of keys have a second box — see `LAYER_TOGGLES` — so
      // ticking one under Night's "On the map" has to be reflected in its
      // twin in the Layers panel, and the other way round, or the two
      // would silently disagree the next time either is looked at.
      for (const [otherId, otherKey] of LAYER_TOGGLES) {
        if (otherKey === key && otherId !== id) {
          const other = document.getElementById(otherId) as HTMLInputElement | null;
          if (other) other.checked = shown[key];
        }
      }
      applyVisibility();
      if (key === 'moonPath') drawMoon();
      if (key === 'corePath') rebuildCore();
      if (key === 'solstice' && !solsticeDays) rebuildSolstices();
      if (key === 'monolith') drawSlab();
      if (key === 'buildings') collectBuildings();
      if (key === 'trees') {
        treeSignature = '';
        collectTrees();
        invalidate({ shadows: true });
      }
      if (key === 'landform') refreshTerrain();
      if (key === 'stars' && shown.stars) void ensureStarsLoaded();
      if (key === 'frame') {
        drawFrame();
        // The core's framing is gated on this toggle, so it appears and
        // disappears with it.
        refreshCoreLens();
      }
      if (key === 'sight') {
        placeTarget();
        solveSight();
        drawSight();
        renderSight();
        // The alignment finder's bearing *is* this ring, so turning the layer on
        // is what takes it from having no question to ask to having one.
        alignPanel.restate();
      }
      if (key === 'photos') {
        // Turned off, the sheet goes with the pins — it is about a hotspot
        // that is no longer on the map. So does the ranked list, which is the
        // same finding in a different shape.
        if (!shown.photos) {
          closePhotoSheet();
          renderBest();
        }
        mineLayer?.syncHotspots();
        void loadPhotos();
      }
      if (key === 'commons') void loadPhotos();
      domeStatic = null;
      invalidate({ dome: true });
      save();
    });
  }

  /** Whole metres from the slider; the person's 1.75 m keeps its decimal. */
  const slabLabel = (m: number) => (Number.isInteger(m) ? formatHeight(m) : formatLength(m));
  on('slab-person', 'click', () => {
    slab.heightM = PERSON_HEIGHT_M;
    slab.sizeM = 0.5;
    $<HTMLInputElement>('slab-height').value = String(Math.round(PERSON_HEIGHT_M));
    $('slab-out').textContent = slabLabel(slab.heightM);
    drawSlab();
    save();
  });
  on('slab-height', 'input', (event) => {
    // Back from the person to a slab of the usual footprint.
    slab.sizeM = defaultSlab().sizeM;
    slab.heightM = Number((event.target as HTMLInputElement).value);
    $('slab-out').textContent = slabLabel(slab.heightM);
    drawSlab();
  });
  on('slab-height', 'change', () => save());

  /* ── The frame's controls ──────────────────────────────────────────────── */

  // Built from the module's own lists rather than written out in the markup, so
  // adding a sensor or a focal length in one place adds it here too.
  {
    const sensorSelect = $<HTMLSelectElement>('frame-sensor');
    for (const sensor of SENSORS) {
      sensorSelect.append(new Option(sensor.label, sensor.key));
    }
    const pixelSelect = $<HTMLSelectElement>('frame-mp');
    for (const mp of RESOLUTIONS) pixelSelect.append(new Option(`${mp} MP`, String(mp)));
  }

  /* ── Your kit ─────────────────────────────────────────────────────────────
     Issue #153. The body and lens pairings the archive was actually shot
     with, baked into the page at build time (`kit-data`). One tap loads the
     sensor, resolution, focal length and aperture; a zoom then offers only
     its own range, and a lens only the apertures it opens to. */
  const kit: KitEntry[] = (() => {
    try {
      return readKit(JSON.parse(document.getElementById('kit-data')?.textContent || '[]'));
    } catch {
      return [];
    }
  })();
  const KIT_KEY = 'scout.kit';
  const kitEntry = () => (lens.kit ? kit.find((k) => k.id === lens.kit) : undefined);

  /** The focal lengths and apertures the loaded lens can do, or all of them. */
  function fillLensOptions() {
    const entry = kitEntry();
    const focals = entry ? kitFocalLengths(entry) : FOCAL_LENGTHS;
    const focalSelect = $<HTMLSelectElement>('frame-focal');
    const withCurrent = [...new Set([...focals, ...(entry ? [] : [lens.focalLengthMm])])].sort((a, b) => a - b);
    focalSelect.replaceChildren(...withCurrent.map((f) => new Option(`${f}mm`, String(f))));
    focalSelect.value = String(lens.focalLengthMm);

    const widest = entry?.maxAperture ?? 0;
    const apertures = [...new Set([...(widest && !APERTURES.includes(widest) ? [widest] : []), ...APERTURES.filter((a) => a >= widest), lens.aperture])]
      .filter((a) => a >= widest)
      .sort((a, b) => a - b);
    const apertureSelect = $<HTMLSelectElement>('frame-aperture');
    apertureSelect.replaceChildren(...apertures.map((a) => new Option(`ƒ/${a}`, String(a))));
    apertureSelect.value = String(lens.aperture);
  }

  function renderKit() {
    const box = $<HTMLElement>('kit');
    box.hidden = kit.length === 0;
    $<HTMLElement>('kit-cards').hidden = kit.length === 0;
    box.replaceChildren(
      ...kit.map((entry) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'kit-chip';
        b.textContent = entry.label;
        const sensor = sensorByKey(entry.sensor);
        b.title = `${entry.body}, ${entry.lens} · ${sensor?.label ?? entry.sensor}, ${entry.megapixels} MP · ${entry.count} photo${entry.count === 1 ? '' : 's'}`;
        b.setAttribute('aria-pressed', String(entry.id === lens.kit));
        b.classList.toggle('on', entry.id === lens.kit);
        b.addEventListener('click', () => loadKit(entry));
        return b;
      }),
    );
  }

  function loadKit(entry: KitEntry) {
    lens.kit = entry.id;
    lens.sensor = entry.sensor;
    lens.megapixels = entry.megapixels;
    // A zoom keeps a focal length it can reach; anything else goes to the
    // one this lens is usually shot at.
    lens.focalLengthMm =
      lens.focalLengthMm >= entry.focalMin && lens.focalLengthMm <= entry.focalMax ? lens.focalLengthMm : entry.focalUsual;
    // Only as wide as the lens opens; a narrower setting is kept.
    if (lens.aperture < entry.maxAperture) lens.aperture = entry.maxAperture;
    try {
      localStorage.setItem(KIT_KEY, entry.id);
    } catch {
      /* this visit only */
    }
    syncLensControls();
    frameChanged();
  }

  /** Every lens control, set from `lens`. */
  function syncLensControls() {
    $<HTMLSelectElement>('frame-sensor').value = lens.sensor;
    $<HTMLSelectElement>('frame-mp').value = String(lens.megapixels);
    fillLensOptions();
    renderKit();
  }

  /** `loadKit` without the redraw, for the restore before anything is drawn. */
  function loadKitQuietly(entry: KitEntry) {
    lens.kit = entry.id;
    lens.sensor = entry.sensor;
    lens.megapixels = entry.megapixels;
    lens.focalLengthMm = entry.focalUsual;
    if (lens.aperture < entry.maxAperture) lens.aperture = entry.maxAperture;
  }

  /** Changing the body by hand means it is no longer the kit entry. */
  function leaveKit() {
    if (!lens.kit) return;
    lens.kit = undefined;
    try {
      localStorage.removeItem(KIT_KEY);
    } catch {
      /* nothing kept */
    }
    fillLensOptions();
    renderKit();
  }
  fillLensOptions();
  renderKit();

  on('frame-lens-more', 'click', () => openCameraGroup());

  /** Open the sheet's Camera group and bring it into view. */
  function openCameraGroup(fold?: string) {
    const group = $<HTMLDetailsElement>('group-camera');
    group.open = true;
    if (fold) $<HTMLDetailsElement>(fold).open = true;
    openSheetTo('full');
    requestAnimationFrame(() => (fold ? $(fold) : group).scrollIntoView({ block: 'start', behavior: reducedMotion?.matches ? 'auto' : 'smooth' }));
  }

  // Depth of field, field of view, the stack, long exposure and time-lapse
  // share one Tools fold, one tool at a time.
  initToolTabs({ reveal: (el) => openCameraGroup(el.id) });
  // Day, Night, Plan, Camera and Yours: one row of tabs over the groups.
  initSections({
    // From ⌘K the sheet may be folded or the sidebar put away: open it to the tabs.
    reveal: () => {
      openSheetTo('half');
      requestAnimationFrame(() => $('sections').scrollIntoView({ block: 'nearest', behavior: reducedMotion?.matches ? 'auto' : 'smooth' }));
    },
  });

  /* ── Depth of field, drawn ──────────────────────────────────────────────
     Issue #150. The answer first ("3.4 m to ∞"), the real split either side
     of the focus, and a side view on a log axis. Only the focus moves this
     on its own, so the slider redraws just this, not the frame on the map. */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const svgEl = (name: string, attrs: Record<string, string | number>) => {
    const el = document.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  };
  let tickUnits = '';

  /** The distance scale under a side view: ticks and labels below the ground,
   *  and faint grid lines above it at the labelled marks. */
  function drawAxis(ticksId: string, gridId: string) {
    const ticks = axisTicks(distanceUnits());
    $(ticksId).replaceChildren(
      ...ticks.flatMap((t) => [
        svgEl('line', { class: 'dof-tick', x1: t.x, x2: t.x, y1: 84, y2: t.label ? 89 : 87 }),
        ...(t.label ? [Object.assign(svgEl('text', { class: 'dof-tick-label', x: t.x, y: 101 }), { textContent: t.label })] : []),
      ]),
    );
    $(gridId).replaceChildren(
      ...ticks.filter((t) => t.label).map((t) => svgEl('line', { class: 'dof-grid', x1: t.x, x2: t.x, y1: 22, y2: 84 })),
    );
  }

  /** The side views' optical axis, and the front of the lens drawn on it. */
  const AXIS_Y = 48;
  const LENS_X = 28.3;

  /** The lens's depth of field at its focus, in the chosen standard. */
  function currentDof() {
    const sensor = sensorByKey(lens.sensor) ?? SENSORS[0];
    const standard = readSharpness(lens.sharpness);
    return {
      standard,
      dof: depthOfField(
        lens.focalLengthMm,
        lens.aperture,
        circleOfConfusionMm(standard, sensor, lens.megapixels),
        lens.focusDistanceM,
        sharpWhere(standard),
      ),
    };
  }

  const focusLabel = (m: number) => (m >= FOCUS_INFINITY_M ? '∞' : formatLength(m));

  function renderDof() {
    const { standard, dof } = currentDof();
    const focus = lens.focusDistanceM;
    $('dof-lead').textContent = sharpWhere(standard);
    const far = Number.isFinite(dof.farM) ? formatLength(dof.farM) : '∞';
    const range = $('dof-range');
    range.textContent = `${formatLength(dof.nearM)} to ${far}`;
    range.setAttribute('aria-label', `${sharpWhere(standard)} from ${formatLength(dof.nearM)} to ${Number.isFinite(dof.farM) ? far : 'infinity'}`);
    $('dof-split').textContent = describeSplit(dofSplit(dof, focus));
    $('dof-more').dataset.tip = dof.note;
    $('frame-focus-out').textContent = focusLabel(focus);
    const slider = $<HTMLInputElement>('frame-focus');
    if (document.activeElement !== slider) slider.value = String(focusToSlider(focus));
    slider.setAttribute('aria-valuetext', focusLabel(focus));

    // Ticks follow the units, so they are only rebuilt when those change.
    if (tickUnits !== distanceUnits()) {
      tickUnits = distanceUnits();
      drawAxis('dof-ticks', 'dof-grid');
    }
    const zone = zoneX(dof.nearM, dof.farM);
    const zoneRect = $('dof-zone');
    zoneRect.setAttribute('x', String(zone.x));
    zoneRect.setAttribute('width', String(zone.width));
    const nearX = zone.x;
    const farX = zone.x + zone.width;
    // Brackets at the two limits, opening onto the sharp band.
    $('dof-near').setAttribute('d', `M${nearX + 3.5} 30H${nearX}V66H${nearX + 3.5}`);
    $('dof-far').setAttribute('d', `M${farX - 3.5} 30H${farX}V66H${farX - 3.5}`);
    const nearText = formatLength(dof.nearM);
    const farText = Number.isFinite(dof.farM) ? formatLength(dof.farM) : '∞';
    const clampX = (x: number) => Math.min(304, Math.max(16, x));
    const nearLabel = $('dof-near-label');
    const farLabel = $('dof-far-label');
    // Too close to label apart: one label, both numbers, over the middle.
    if (farX - nearX < 52) {
      nearLabel.textContent = `${nearText} – ${farText}`;
      nearLabel.setAttribute('x', String(clampX((nearX + farX) / 2)));
      farLabel.textContent = '';
    } else {
      nearLabel.textContent = nearText;
      nearLabel.setAttribute('x', String(clampX(nearX)));
      farLabel.textContent = farText;
      farLabel.setAttribute('x', String(clampX(farX)));
    }

    const fxNum = Math.max(LENS_X + 6, distanceX(focus));
    const fx = String(fxNum);
    // The cone: the lens's opening closing to a point at the focus and opening
    // again past it. Schematic on the log axis, but the blur grows the right way.
    const aperture = 5.2;
    const spread = Math.min(26, (aperture * (312 - fxNum)) / (fxNum - LENS_X));
    $('dof-cone').setAttribute(
      'd',
      `M${LENS_X} ${AXIS_Y - aperture}L${fx} ${AXIS_Y}L312 ${AXIS_Y - spread}V${AXIS_Y + spread}L${fx} ${AXIS_Y}L${LENS_X} ${AXIS_Y + aperture}Z`,
    );
    $('dof-focus').setAttribute('x1', fx);
    $('dof-focus').setAttribute('x2', fx);
    $('dof-focus-dot').setAttribute('cx', fx);
    const hx = String(distanceX(dof.hyperfocalM));
    $('dof-h').setAttribute('x1', hx);
    $('dof-h').setAttribute('x2', hx);
    $('dof-h-label').setAttribute('x', String(Number(hx) + 3));
    // Beside the focus line the H would sit on its dot; the line marks it then.
    $('dof-h-label').toggleAttribute('hidden', Math.abs(Number(hx) - fxNum) < 9);

    const hyper = $<HTMLButtonElement>('dof-hyper');
    const atHyper = dofSplit(dof, focus).situation === 'at-hyperfocal';
    hyper.textContent = atHyper ? `At hyperfocal · ${formatLength(dof.hyperfocalM)}` : `Focus at hyperfocal · ${formatLength(dof.hyperfocalM)}`;
    hyper.setAttribute('aria-pressed', String(atHyper));

    for (const b of $('dof-standard').querySelectorAll<HTMLButtonElement>('button')) {
      const on = b.dataset.standard === standard;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    renderFov();
    renderStack();
  }

  /* ── Field of view to scale ─────────────────────────────────────────────
     Issue #156. The frame's width and height where the subject stands, and a
     1.75 m person drawn in it to scale, seen from a level camera on a tripod
     at chest height: the horizon through the middle, the ground 1.5 m below
     it. The focus stack (#152) stands the camera at the same height. */
  const CAMERA_HEIGHT_M = 1.5;
  const subjectDistance = () => (lens.subjectM && lens.subjectM > 0 ? lens.subjectM : 10);

  function renderFov() {
    const d = subjectDistance();
    const size = frameSizeAt(currentFov(), d);
    $('fov-text').textContent = describeFrameSize(size, d);
    $('fov-subject-out').textContent = formatLength(d);
    const slider = $<HTMLInputElement>('fov-subject');
    if (document.activeElement !== slider) slider.value = String(Math.min(999, focusToSlider(d)));
    slider.setAttribute('aria-valuetext', formatLength(d));

    // Fit the frame's own shape into the drawing, leaving room on the right
    // for its height and underneath for its width.
    const box = { w: 248, h: 128 };
    const aspect = size.widthM / size.heightM;
    const w = Math.min(box.w, box.h * aspect);
    const h = w / aspect;
    const x = (320 - w - 44) / 2 + 4;
    const y = 6;
    const setRect = (id: string, rx: number, ry: number, rw: number, rh: number) => {
      const r = $(id);
      r.setAttribute('x', String(rx));
      r.setAttribute('y', String(ry));
      r.setAttribute('width', String(Math.max(0, rw)));
      r.setAttribute('height', String(Math.max(0, rh)));
    };
    setRect('fov-frame', x, y, w, h);
    setRect('fov-clip-rect', x, y, w, h);
    const perM = h / size.heightM;
    const cx = x + w / 2;
    const horizonY = y + h / 2;
    const groundY = horizonY + CAMERA_HEIGHT_M * perM;
    setRect('fov-sky', x, y, w, horizonY - y);
    setRect('fov-earth', x, horizonY, w, y + h - horizonY);
    const line = (id: string, ly: number) => {
      const el = $(id);
      el.setAttribute('x1', String(x));
      el.setAttribute('x2', String(x + w));
      el.setAttribute('y1', String(ly));
      el.setAttribute('y2', String(ly));
    };
    line('fov-horizon', horizonY);
    line('fov-ground', groundY);

    // The ground in perspective. Lines a fixed step apart sideways run to the
    // vanishing point; rows sit at fractions and multiples of the subject's
    // distance, each where a level camera 1.5 m up would see it.
    const raw = 30 / perM;
    const p10 = 10 ** Math.floor(Math.log10(raw));
    const step = (raw / p10 < 1.5 ? 1 : raw / p10 < 3.5 ? 2 : raw / p10 < 7.5 ? 5 : 10) * p10;
    const near = 0.05; // the closest row drawn, as a fraction of the distance
    const runs: string[] = [];
    for (let k = -14; k <= 14; k++) {
      const farX = cx + (k * step * perM) / near;
      runs.push(`M${cx} ${horizonY}L${farX} ${horizonY + (CAMERA_HEIGHT_M * perM) / near}`);
    }
    for (const f of [0.25, 0.5, 2, 4, 8]) {
      const ry = horizonY + (CAMERA_HEIGHT_M * perM) / f;
      if (ry < y + h) runs.push(`M${x} ${ry}H${x + w}`);
    }
    $('fov-grid').replaceChildren(svgEl('path', { d: runs.join('') }));
    $('fov-thirds').replaceChildren(
      svgEl('path', { d: `M${x + w / 3} ${y}v${h}M${x + (2 * w) / 3} ${y}v${h}M${x} ${y + h / 3}h${w}M${x} ${y + (2 * h) / 3}h${w}` }),
    );
    // Viewfinder corners just outside the frame, and its centre point.
    const c = 9;
    const o = 4;
    const [l, t, r, b] = [x - o, y - o, x + w + o, y + h + o];
    $('fov-corners').setAttribute(
      'd',
      `M${l} ${t + c}V${t}H${l + c}M${r - c} ${t}H${r}V${t + c}M${r} ${b - c}V${b}H${r - c}M${l + c} ${b}H${l}V${b - c}`,
    );
    $('fov-centre').setAttribute('d', `M${cx - 4} ${horizonY}h8M${cx} ${horizonY - 4}v8`);

    const personPx = PERSON_HEIGHT_M * perM;
    const tiny = personPx < 4;
    $('fov-person').setAttribute('transform', tiny ? 'scale(0)' : `translate(${cx} ${groundY}) scale(${personPx})`);
    const speck = $('fov-speck');
    speck.setAttribute('cx', tiny ? String(cx) : '-10');
    speck.setAttribute('cy', tiny ? String(Math.min(groundY, y + h) - 2) : '-10');

    // The person's height beside them, when there is room to read it.
    const headY = groundY - personPx;
    const scaleFits = personPx >= 26 && groundY <= y + h && headY >= y;
    const sx = cx + personPx * 0.2 + 6;
    $('fov-scale-line').setAttribute('d', scaleFits ? `M${sx - 2.5} ${groundY}h5M${sx} ${groundY}V${headY}M${sx - 2.5} ${headY}h5` : '');
    const scaleLabel = $('fov-scale-label');
    scaleLabel.textContent = scaleFits ? formatLength(PERSON_HEIGHT_M) : '';
    scaleLabel.setAttribute('x', String(sx + 4));
    scaleLabel.setAttribute('y', String((groundY + headY) / 2 + 3.5));

    // The frame's own size, dimensioned like a drawing.
    const wy = y + h + 12;
    $('fov-w-line').setAttribute('d', `M${x} ${wy - 3}v6M${x} ${wy}H${x + w}M${x + w} ${wy - 3}v6`);
    const wLabel = $('fov-w-label');
    wLabel.textContent = formatLength(size.widthM);
    wLabel.setAttribute('x', String(cx));
    wLabel.setAttribute('y', String(wy + 14));
    const hx = x + w + 12;
    $('fov-h-line').setAttribute('d', `M${hx - 3} ${y}h6M${hx} ${y}V${y + h}M${hx - 3} ${y + h}h6`);
    const hLabel = $('fov-h-label');
    hLabel.textContent = formatLength(size.heightM);
    hLabel.setAttribute('x', String(hx + 6));
    hLabel.setAttribute('y', String(y + h / 2 + 4));
    $<HTMLButtonElement>('fov-use-focus').hidden = Math.abs(lens.focusDistanceM - d) / d < 0.02 || lens.focusDistanceM >= FOCUS_INFINITY_M;
  }

  on('fov-subject', 'input', (event) => {
    lens.subjectM = sliderToFocus(Number((event.target as HTMLInputElement).value));
    renderFov();
  });
  on('fov-subject', 'change', () => save());
  on('fov-use-focus', 'click', () => {
    lens.subjectM = lens.focusDistanceM;
    renderFov();
    save();
  });

  /* ── Focus stack ───────────────────────────────────────────────────────
     Issue #152. The fewest frames covering near to far, each zone drawn on
     the same log axis as depth of field, and a shot list ticked off on
     site. Pixel-sharp by default: a stack is judged at 100%. The ticks are
     kept on this device for the place and the plan, so leaving the page
     between frames loses nothing, and a changed plan starts clean. */
  const STACK_TICKS_KEY = 'scout.stack-ticks';
  let stackTickUnits = '';
  let stackPlan: StackPlan | null = null;

  const stackStandard = () => (lens.stackSharpness === 'print' ? 'print' : 'pixel');

  /** Where the bottom of the frame meets the ground, from the terrain under the aim. */
  function stackGround(): GroundNear | null {
    const field = terrainShadows?.state().field;
    if (!field || !centre) return null;
    const here = elevationAt(field, centre.lon, centre.lat);
    if (here == null) return null;
    const at = centre;
    return groundNearPoint(CAMERA_HEIGHT_M, lens.tiltDeg, currentFov().verticalDeg, (d) => {
      const p = destination(at, lens.bearing, d);
      const h = elevationAt(field, p.lon, p.lat);
      return h == null ? null : h - here;
    });
  }

  const stackKey = (plan: StackPlan) =>
    centre ? `${centre.lat.toFixed(4)},${centre.lon.toFixed(4)}|${plan.frames.map((f) => f.focusM.toFixed(3)).join(',')}` : '';

  function readTicks(): Record<string, boolean[]> {
    try {
      const raw = JSON.parse(localStorage.getItem(STACK_TICKS_KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {};
    }
  }
  function writeTicks(key: string, ticks: boolean[]) {
    const all = readTicks();
    if (ticks.some(Boolean)) all[key] = ticks;
    else delete all[key];
    // Only the latest few plans: this is a field checklist, not an archive.
    const keys = Object.keys(all);
    for (const old of keys.slice(0, Math.max(0, keys.length - 12))) delete all[old];
    try {
      localStorage.setItem(STACK_TICKS_KEY, JSON.stringify(all));
    } catch {
      /* ticks last this visit */
    }
  }

  function renderStack() {
    if (!$<HTMLDetailsElement>('fold-stack').open) return;
    const sensor = sensorByKey(lens.sensor) ?? SENSORS[0];
    const standard = stackStandard();
    const ground = stackGround();
    const groundBtn = $<HTMLButtonElement>('stack-ground');
    const groundNote = $('stack-ground-note');
    if (ground?.kind === 'ground') {
      // First time here: start from the ground, as the issue asks.
      if (!(lens.stackNearM && lens.stackNearM > 0)) lens.stackNearM = roundFocus(ground.distanceM);
      groundBtn.hidden = false;
      groundBtn.textContent = `The ground at the bottom of the frame is ${formatLength(ground.distanceM)} away`;
      groundBtn.dataset.distance = String(ground.distanceM);
      groundNote.textContent = '';
    } else {
      groundBtn.hidden = true;
      groundNote.textContent =
        ground?.kind === 'sky'
          ? 'The bottom of the frame is above level at this tilt, so it never meets the ground.'
          : '';
    }
    const nearM = lens.stackNearM && lens.stackNearM > 0 ? lens.stackNearM : 1;
    const farRaw = lens.stackFarM && lens.stackFarM > 0 ? lens.stackFarM : FOCUS_INFINITY_M;
    const farM = farRaw >= FOCUS_INFINITY_M ? Infinity : Math.max(farRaw, nearM);

    $('stack-near-out').textContent = formatLength(nearM);
    $('stack-far-out').textContent = Number.isFinite(farM) ? formatLength(farM) : '∞';
    const nearSlider = $<HTMLInputElement>('stack-near');
    const farSlider = $<HTMLInputElement>('stack-far');
    if (document.activeElement !== nearSlider) nearSlider.value = String(Math.min(999, focusToSlider(nearM)));
    if (document.activeElement !== farSlider) farSlider.value = String(focusToSlider(Number.isFinite(farM) ? farM : FOCUS_INFINITY_M));
    nearSlider.setAttribute('aria-valuetext', formatLength(nearM));
    farSlider.setAttribute('aria-valuetext', Number.isFinite(farM) ? formatLength(farM) : 'infinity');
    for (const b of $('stack-standard').querySelectorAll<HTMLButtonElement>('button')) {
      const on = b.dataset.standard === standard;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }

    const plan = planStack({
      focalLengthMm: lens.focalLengthMm,
      aperture: lens.aperture,
      circleOfConfusionMm: circleOfConfusionMm(standard, sensor, lens.megapixels),
      nearM,
      farM,
    });
    stackPlan = plan;
    const n = plan.frames.length;
    $('stack-count').textContent = plan.single ? 'One frame' : `${n} frames`;
    $('stack-line').textContent = describeStack(plan);

    if (stackTickUnits !== distanceUnits()) {
      stackTickUnits = distanceUnits();
      drawAxis('stack-ticks', 'stack-grid');
    }
    // Two lanes either side of the axis, alternating, so neighbouring zones and
    // their overlaps read apart. Each frame's focus is a dot in its zone,
    // carrying its number from the shot list while the numbers have room.
    const lastLabel = [-Infinity, -Infinity];
    $('stack-zones').replaceChildren(
      ...plan.frames.flatMap((fr, i) => {
        const z = zoneX(fr.nearM, fr.farM);
        const top = i % 2 ? 50 : 30;
        const fx = distanceX(fr.focusM);
        const numbered = n <= 12 && fx - lastLabel[i % 2] >= 13;
        if (numbered) lastLabel[i % 2] = fx;
        return [
          svgEl('rect', { class: `dof-stack-zone ${i % 2 ? 'even' : 'odd'}`, x: z.x, y: top, width: z.width, height: 16, rx: 2 }),
          svgEl('circle', { class: 'dof-stack-dot', cx: fx, cy: top + 8, r: numbered ? 5.5 : 2.4 }),
          ...(numbered ? [Object.assign(svgEl('text', { class: 'dof-stack-n', x: fx, y: top + 10.8 }), { textContent: String(i + 1) })] : []),
        ];
      }),
    );
    const coverA = distanceX(plan.frames[0]?.nearM ?? nearM);
    const coverB = distanceX(plan.frames[n - 1]?.farM ?? farM);
    $('stack-cover').setAttribute('d', `M${coverA} 71v6M${coverA} 74H${coverB}M${coverB} 71v6`);

    const key = stackKey(plan);
    const ticks = (readTicks()[key] ?? []).slice(0, n);
    const list = $('stack-list');
    list.replaceChildren(
      ...plan.frames.map((fr, i) => {
        const li = document.createElement('li');
        li.classList.toggle('done', Boolean(ticks[i]));
        const label = document.createElement('label');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = Boolean(ticks[i]);
        box.addEventListener('change', () => {
          ticks[i] = box.checked;
          li.classList.toggle('done', box.checked);
          writeTicks(key, Array.from({ length: n }, (_, j) => Boolean(ticks[j])));
          $<HTMLButtonElement>('stack-clear').hidden = !ticks.some(Boolean);
        });
        const num = Object.assign(document.createElement('span'), { className: 'stack-n', textContent: String(i + 1) });
        const focus = Object.assign(document.createElement('span'), { className: 'stack-focus', textContent: `Focus ${formatLength(fr.focusM)}` });
        const far = Number.isFinite(fr.farM) ? formatLength(fr.farM) : '∞';
        const range = Object.assign(document.createElement('span'), { className: 'stack-range', textContent: `${formatLength(fr.nearM)}–${far}` });
        label.append(box, num, focus, range);
        li.append(label);
        return li;
      }),
    );
    $<HTMLButtonElement>('stack-clear').hidden = !ticks.some(Boolean);
  }

  $<HTMLDetailsElement>('fold-stack').addEventListener('toggle', () => renderStack());
  on('stack-standard', 'click', (event) => {
    const next = (event.target as HTMLElement).closest('button')?.dataset.standard;
    if (!next) return;
    lens.stackSharpness = readSharpness(next);
    renderStack();
    save();
  });
  on('stack-near', 'input', (event) => {
    lens.stackNearM = sliderToFocus(Number((event.target as HTMLInputElement).value));
    renderStack();
  });
  on('stack-far', 'input', (event) => {
    lens.stackFarM = sliderToFocus(Number((event.target as HTMLInputElement).value));
    renderStack();
  });
  on('stack-near', 'change', () => save());
  on('stack-far', 'change', () => save());
  on('stack-ground', 'click', () => {
    const d = Number($('stack-ground').dataset.distance);
    if (!(d > 0)) return;
    lens.stackNearM = roundFocus(d);
    renderStack();
    save();
  });
  on('stack-clear', 'click', () => {
    if (stackPlan) writeTicks(stackKey(stackPlan), []);
    renderStack();
  });
  on('stack-copy', 'click', async () => {
    if (!stackPlan) return;
    const settings = `${lens.focalLengthMm}mm ƒ/${lens.aperture}, ${SHARPNESS_LABEL[stackStandard()].toLowerCase()}`;
    const button = $<HTMLButtonElement>('stack-copy');
    try {
      await navigator.clipboard.writeText(stackText(stackPlan, settings, label.name || undefined));
      button.textContent = 'Copied';
    } catch {
      button.textContent = 'Couldn’t copy here';
    }
    setTimeout(() => (button.textContent = 'Copy the shot list'), 1600);
  });

  on('dof-hyper', 'click', () => {
    lens.focusDistanceM = currentDof().dof.hyperfocalM;
    renderDof();
    save();
  });

  /** Everything the frame draws and says, after any of its controls moves. */
  function frameChanged({ persist = true } = {}) {
    const sensor = sensorByKey(lens.sensor) ?? SENSORS[0];
    $('frame-bearing-out').textContent = `${lens.bearing}° ${compassPoint(lens.bearing)}`;
    $('frame-tilt-out').textContent = `${lens.tiltDeg > 0 ? '+' : ''}${lens.tiltDeg}°`;
    $('frame-lens').textContent = describeLens(sensor, lens.focalLengthMm, currentFov());
    renderDof();
    drawFrame();
    // The core fold prints two answers about this lens, and both go stale the
    // moment it is turned or changed.
    refreshCoreLens();
    // Issue #48: the dome's own frame rectangle, which changes with every one
    // of this function's inputs and belongs to the "moving" half of the dome
    // geometry rather than the day's static half — see updateDome.
    updateDome();
    // The AR view reads the sensor and focal length through `currentFov()`,
    // not the aim — see `ar-camera.ts` for why — but a changed lens still has
    // to reach a marker already on screen without waiting for the next
    // compass reading or the five-second tick. Null until the camera has
    // been opened once — see `ensureArView` — in which case there is no
    // marker on screen to refresh anyway.
    arViewLoaded?.refresh();
    if (persist) save();
  }

  on('frame-sensor', 'change', (event) => {
    lens.sensor = (event.target as HTMLSelectElement).value;
    leaveKit();
    frameChanged();
  });
  on('frame-focal', 'change', (event) => {
    lens.focalLengthMm = Number((event.target as HTMLSelectElement).value);
    frameChanged();
  });
  on('frame-mp', 'change', (event) => {
    lens.megapixels = Number((event.target as HTMLSelectElement).value);
    leaveKit();
    frameChanged();
  });
  on('frame-aperture', 'change', (event) => {
    lens.aperture = Number((event.target as HTMLSelectElement).value);
    frameChanged();
  });
  on('dof-standard', 'click', (event) => {
    const next = (event.target as HTMLElement).closest('button')?.dataset.standard;
    if (!next) return;
    lens.sharpness = readSharpness(next);
    frameChanged();
  });
  on('frame-focus', 'input', (event) => {
    lens.focusDistanceM = sliderToFocus(Number((event.target as HTMLInputElement).value));
    renderDof();
  });
  on('frame-focus', 'change', () => save());
  on('frameorient', 'click', (event) => {
    const button = (event.target as HTMLElement).closest('button');
    const next = button?.dataset.orient as Orientation | undefined;
    if (!next || next === lens.orientation) return;
    lens.orientation = next;
    for (const b of $('frameorient').querySelectorAll('button')) {
      b.classList.toggle('on', b.dataset.orient === lens.orientation);
    }
    frameChanged();
  });
  on('frame-bearing', 'input', (event) => {
    lens.bearing = Number((event.target as HTMLInputElement).value);
    frameChanged({ persist: false });
  });
  on('frame-bearing', 'change', () => save());
  on('frame-tilt', 'input', (event) => {
    lens.tiltDeg = Number((event.target as HTMLInputElement).value);
    frameChanged({ persist: false });
  });
  on('frame-tilt', 'change', () => save());

  /* ── Long exposure calculator, and its countdown ─────────────────────────
     Issue #43. Self-contained on purpose — no coordinate, no sun, nothing
     saved to the session — just a base shutter speed and a filter, and the
     arithmetic and the clock that follow from them. */
  {
    const baseSelect = $<HTMLSelectElement>('nd-base');
    for (const s of BASE_SHUTTER_SPEEDS_S) baseSelect.append(new Option(formatShutterSpeed(s), String(s)));
    baseSelect.value = String(1 / 60);
    // Each filter in all three of its markings (issue #155).
    const filterSelect = $<HTMLSelectElement>('nd-filter');
    FILTER_STOPS.forEach((stops, i) => filterSelect.append(new Option(describeFilter(stops), String(i))));
    filterSelect.value = String(FILTER_STOPS.indexOf(6));
    const ring = $<HTMLInputElement>('nd-ring');
    const filmSelect = $<HTMLSelectElement>('nd-film');
    filmSelect.append(new Option('Digital', ''));
    for (const stock of FILM_STOCKS) filmSelect.append(new Option(stock.name, stock.id));
    try {
      filmSelect.value = filmStock(localStorage.getItem('scout.film') ?? '')?.id ?? '';
    } catch {
      /* digital */
    }

    /** The filter's stops: what's typed, when it reads as a filter, else the list's. */
    const currentStops = () => parseFilter(ring.value) ?? FILTER_STOPS[Number(filterSelect.value)] ?? 6;
    const meteredSeconds = () => ndExposureSeconds(Number(baseSelect.value), currentStops());
    let exposureSeconds = meteredSeconds();
    const currentExposureSeconds = () => exposureSeconds;

    function ndChanged() {
      const typed = ring.value.trim();
      const parsed = typed ? parseFilter(typed) : null;
      ring.setAttribute('aria-invalid', String(Boolean(typed) && parsed == null));
      const stops = currentStops();
      const metered = meteredSeconds();
      const stock = filmStock(filmSelect.value);
      const film = stock ? correctExposure(stock, metered) : null;
      exposureSeconds = film && !film.refusal ? film.seconds : metered;
      $('nd-time').textContent = formatExposureDuration(exposureSeconds);
      $('nd-result').textContent =
        `${formatShutterSpeed(Number(baseSelect.value))} through ${describeFilter(stops)}` +
        (typed && parsed == null ? '. That marking isn’t one I can read, so the list’s filter is used.' : '.');
      let filmLine = '';
      if (stock && film) {
        if (film.refusal) filmLine = film.refusal;
        else if (film.stops > 0.05) {
          filmLine =
            `Metered ${formatExposureDuration(metered)} → ${formatExposureDuration(film.seconds)} on ${stock.name} (${formatStops(film.stops)} stop${film.stops > 1.1 ? 's' : ''}` +
            `${film.filter ? `, and a ${film.filter} filter` : ''}).` +
            (film.extrapolated ? ' Past the maker’s table, so carried on from it: bracket.' : '') +
            (stock.rule.kind === 'stops' ? ' Opening up instead of adding time is closer to the sheet.' : '');
        } else filmLine = `No correction needed on ${stock.name} at this time.`;
      }
      const filmEl = $('nd-film-line');
      filmEl.textContent = filmLine;
      filmEl.title = stock ? stock.source : '';
      $('nd-notes').replaceChildren(
        ...longExposureNotes(exposureSeconds).map((n) => Object.assign(document.createElement('li'), { textContent: n })),
      );
    }
    ndChanged();
    on('nd-base', 'change', ndChanged);
    on('nd-filter', 'change', () => {
      ring.value = '';
      ndChanged();
    });
    on('nd-ring', 'input', ndChanged);
    on('nd-film', 'change', () => {
      try {
        localStorage.setItem('scout.film', filmSelect.value);
      } catch {
        /* this visit only */
      }
      ndChanged();
    });

    let countdown: Countdown | null = null;
    let countdownStartedAt = 0;
    let countdownTimer: ReturnType<typeof setInterval> | null = null;
    const countdownEl = $('nd-countdown');

    function stopCountdown() {
      if (countdownTimer != null) clearInterval(countdownTimer);
      countdownTimer = null;
    }

    // Reads the *total* time since the button was pressed on every tick,
    // rather than trusting that a tick fired every second — see `exposure.ts`
    // for why a background tab makes that assumption wrong.
    function tickCountdown() {
      if (!countdown) return;
      countdown = countdownAfter(countdown, (performance.now() - countdownStartedAt) / 1000);
      countdownEl.textContent = countdown.done ? 'Done' : formatCountdown(countdown.remainingSeconds);
      countdownEl.classList.toggle('done', countdown.done);
      if (countdown.done) stopCountdown();
    }

    on('nd-start', 'click', () => {
      stopCountdown();
      countdown = startCountdown(currentExposureSeconds());
      countdownStartedAt = performance.now();
      countdownEl.hidden = false;
      countdownEl.classList.remove('done');
      countdownEl.textContent = formatCountdown(countdown.remainingSeconds);
      countdownTimer = setInterval(tickCountdown, 1000);
    });
  }

  /* ── Time-lapse calculator ────────────────────────────────────────────────
     Issue #44. Also self-contained: clip length, frame rate and shooting
     interval in, photo count and storage estimate out. */
  {
    const fpsSelect = $<HTMLSelectElement>('tl-fps');
    for (const fps of TIMELAPSE_FRAME_RATES) fpsSelect.append(new Option(`${fps} fps`, String(fps)));
    fpsSelect.value = '24';
    const intervalSelect = $<HTMLSelectElement>('tl-interval');
    for (const s of TIMELAPSE_INTERVALS_S) {
      intervalSelect.append(new Option(s < 1 ? `${s * 1000} ms` : `${s} s`, String(s)));
    }
    intervalSelect.value = '5';

    function timelapseChanged() {
      const clipLengthSeconds = Number($<HTMLInputElement>('tl-length').value);
      $('tl-length-out').textContent = `${clipLengthSeconds} s`;
      const fileSizeMb = Number($<HTMLInputElement>('tl-photosize').value);
      $('tl-photosize-out').textContent = `${fileSizeMb} MB`;
      $('tl-result').textContent = timelapse({
        clipLengthSeconds,
        frameRateFps: Number(fpsSelect.value),
        intervalSeconds: Number(intervalSelect.value),
        fileSizeMb,
      }).note;
    }
    timelapseChanged();
    on('tl-length', 'input', timelapseChanged);
    on('tl-fps', 'change', timelapseChanged);
    on('tl-interval', 'change', timelapseChanged);
    on('tl-photosize', 'input', timelapseChanged);
  }

  /**
   * Point the camera at something in the sky.
   *
   * Sets the tilt as well as the bearing, which is the whole point: aiming at a
   * sun sixty degrees up and leaving the camera level would put it out of frame
   * on every lens here, and the button would appear not to work.
   */
  function aimAt(body: { azimuth: number; altitude: number } | null) {
    if (!body) return;
    lens.bearing = Math.round(((body.azimuth % 360) + 360) % 360);
    lens.tiltDeg = Math.round(Math.min(80, Math.max(-60, body.altitude)));
    $<HTMLInputElement>('frame-bearing').value = String(lens.bearing);
    $<HTMLInputElement>('frame-tilt').value = String(lens.tiltDeg);
    frameChanged();
  }

  on('aim-sun', 'click', () => aimAt(current()));
  on('aim-moon', 'click', () =>
    aimAt(moonSamples[Math.min(moonSamples.length - 1, Math.max(0, minute))] ?? null),
  );
  // Not at the core *now* — at where it will be when the night is at its best.
  // The other two aim at the slider's minute because the sun and the moon are
  // what the slider is for; the core is a question about the whole night.
  on('aim-core', 'click', () => aimAt(coreAim));

  /* ── The sightline's controls ──────────────────────────────────────────── */

  /**
   * Put the target somewhere sensible the first time the layer is turned on.
   *
   * Half the radius due north, which is far enough for the terrain between to be
   * worth asking about and near enough to be on screen. Dropping it on the pin
   * would give a zero-length sightline and an empty chart, which reads as broken.
   */
  function placeTarget() {
    if (!centre || (target.lat !== 0 && target.lon !== 0)) return;
    const spot = destination(centre, 0, radiusKm * 500);
    target.lat = spot.lat;
    target.lon = spot.lon;
  }

  on('sight-height', 'input', (event) => {
    target.heightM = Number((event.target as HTMLInputElement).value);
    $('sight-out').textContent = formatHeight(target.heightM);
    solveSight();
    renderSight();
    alignPanel.restate();
  });
  on('sight-height', 'change', () => save());

  on('layers-button', 'click', () => {
    const panel = $<HTMLElement>('layers');
    const open = panel.hidden;
    panel.hidden = !open;
    $('layers-button').setAttribute('aria-expanded', String(open));
    // It grows from its button (Round 20, L3), above it or below.
    if (open) growFrom(panel, $('layers-button'));
    // Below 820px the info panel goes full width (see the .panel media rule)
    // and would sit directly under this one — .panel × .layers in the overlap
    // audit. Above that width the two never touch, so only a narrow layout
    // needs the exclusion.
    if (open && window.innerWidth <= 820) {
      const info = $<HTMLElement>('panel');
      info.dataset.open = 'false';
      const head = $<HTMLButtonElement>('panel-head');
      head.setAttribute('aria-expanded', 'false');
      // On a device with a mouse, `data-open` is not the only thing keeping
      // the body open — the CSS also opens it on `:focus-within`, and this
      // button just had focus from the click that opened it. Without the
      // blur, the panel stayed open under the layers panel it was just told
      // to make room for.
      if (document.activeElement === head || head.contains(document.activeElement)) head.blur();
    }
  });

  /* ── Share (R13-34) ─────────────────────────────────────────────────────
     The five ways to take this view with you, off the sheet head instead of
     the foot of Layers. Non-modal like Layers: a click outside or Escape
     closes it. It lives outside the sheet, which clips, so it is placed
     beside the button and follows it while the sheet changes height. */

  function placeShare() {
    const menu = $<HTMLElement>('share-menu');
    if (menu.hidden) return;
    const stage = (menu.parentElement ?? document.body).getBoundingClientRect();
    const at = $('share-button').getBoundingClientRect();
    const gap = 8;
    // Below the button when it sits high (the desk sidebar, a full sheet),
    // above it when it sits low (the phone's sheet at peek or half).
    const below = at.top - stage.top < stage.bottom - at.bottom;
    // Opening upwards, it clears the top of the sheet so the grabber stays
    // in sight, not only the button.
    const dock = $('dock').getBoundingClientRect();
    const above = dock.top < at.top && dock.bottom > at.top ? dock.top : at.top;
    menu.style.right = `${Math.max(gap, stage.right - at.right)}px`;
    menu.style.top = below ? `${at.bottom - stage.top + gap}px` : '';
    menu.style.bottom = below ? '' : `${stage.bottom - above + gap}px`;
    const room = below ? stage.bottom - at.bottom : above - stage.top;
    menu.style.maxHeight = `${Math.max(120, room - 2 * gap)}px`;
    growFrom(menu, $('share-button'));
  }

  function closeShare({ refocus = false } = {}) {
    const menu = $<HTMLElement>('share-menu');
    if (menu.hidden) return;
    menu.hidden = true;
    $('share-button').setAttribute('aria-expanded', 'false');
    if (refocus) $<HTMLButtonElement>('share-button').focus({ preventScroll: true });
  }

  on('share-button', 'click', () => {
    const menu = $<HTMLElement>('share-menu');
    if (!menu.hidden) {
      closeShare();
      return;
    }
    menu.hidden = false;
    $('share-button').setAttribute('aria-expanded', 'true');
    placeShare();
  });
  new ResizeObserver(placeShare).observe($('dock'));
  addEventListener('resize', placeShare);

  // Escape puts Layers or Share away and hands focus back to its button.
  // Stopped here so the same press doesn't also drop the phone's sheet or
  // leave night mode.
  document.addEventListener('keydown', (event) => {
    const layers = $<HTMLElement>('layers');
    const share = $<HTMLElement>('share-menu');
    if (event.key !== 'Escape' || event.defaultPrevented || (layers.hidden && share.hidden)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!share.hidden) closeShare({ refocus: true });
    if (!layers.hidden) {
      layers.hidden = true;
      $('layers-button').setAttribute('aria-expanded', 'false');
      $<HTMLButtonElement>('layers-button').focus({ preventScroll: true });
    }
  });

  /**
   * Which of the night's layers this button switched on, so that switching it
   * off puts back what was there rather than what it assumes was there.
   *
   * Somebody who already had the frame up to compose a sunset should not lose
   * it because they glanced at the Milky Way. A mode that cannot be left
   * cleanly is worse than one that is fiddly to enter.
   */
  let nightTurnedOn: Array<keyof typeof shown> = [];

  /**
   * The map view's own bearing, pitch, zoom, centre and 2D/3D mode from just
   * before Milky Way mode moved the camera to face the core, so leaving the
   * mode puts the view back rather than snapping it to some default. Null
   * while the mode is off, which also doubles as "nothing to restore".
   */
  let preNightView: {
    bearing: number;
    pitch: number;
    zoom: number;
    center: MapLibre.LngLatLike;
    view: ViewMode;
  } | null = null;

  /**
   * How far toward the horizon the view leans on entering Milky Way mode —
   * past the everyday 3D pitch (55°), because this is the one view on the
   * page meant to evoke looking *up*, not looking *across* a townscape.
   *
   * Deliberately not started at `NIGHT_PITCH_MAX`: the first version opened
   * at 82 against an 85° ceiling, three degrees of headroom on a control
   * whose whole point is "look around" — bearing had the full circle to
   * explore and pitch had almost nothing, which is not free-look, it is a
   * view that is already nearly where it is going. 68 leaves real room
   * either side of it, down toward the ground and up toward the ceiling, so
   * a drag actually goes somewhere.
   */
  const NIGHT_PITCH = 68;

  /**
   * The zoom floor and free-look pivot elevation Milky Way mode needs for
   * whatever dome is currently on screen — solved fresh from the live
   * scouting radius rather than tuned once against a fixed 4000m dome. See
   * `night-camera.ts`'s own header for the geometry (`cameraToCenterDistance`
   * pull-back, and why it has to stay a small fraction of the dome's radius).
   *
   * Read at mode entry (`enableFreeLook`, `lookMapAtSky`) and again whenever
   * the radius changes while the mode is already active (`setRadius`) — the
   * dome's own geometry already gets rebuilt on a radius change via
   * `invalidate({ dome: true })`, and the camera constraints have to track it
   * the same way or a radius dragged larger mid-session could pull the
   * pivot's old, now-too-low elevation back underground.
   */
  function nightConstraints() {
    return nightCameraConstraintsFor(domeRadiusFor(radiusKm * 1000), centre?.lat ?? 0);
  }

  /**
   * Turn the map view itself to face where the core will be — bearing at its
   * azimuth, pitched toward the horizon rather than the everyday top-down-ish
   * 3D angle, zoomed and recentred in on the pin — so the screen shows
   * roughly what the photograph will, instead of an unrelated angle on
   * whatever the terrain happened to be showing.
   *
   * A courtesy on top of `aimAt`, not a replacement for it: `aimAt` sets the
   * simulated lens the framing maths and the wedge on the ground are drawn
   * from, which is a different "camera" from the one this function turns.
   */
  /** A camera sweep is functional here, not decorative — it is what shows a
   *  reader *where* the new view is relative to the old one — but someone
   *  who has told their system to reduce motion still should not be swept
   *  through 82° of pitch and however many degrees of bearing against their
   *  own preference. Cut to the destination instead of easing to it. */
  const prefersReducedMotion = () =>
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function lookMapAtSky(body: { azimuth: number; altitude: number } | null) {
    if (!map || !body || !centre) return;
    if (view !== '3d') {
      view = '3d';
      for (const b of $('viewseg').querySelectorAll('button')) b.classList.toggle('on', b.dataset.view === view);
      applyView();
    }
    const bearing = ((body.azimuth % 360) + 360) % 360;
    const zoom = Math.max(nightConstraints().zoom, map.getZoom());
    map.easeTo({
      bearing,
      pitch: NIGHT_PITCH,
      zoom,
      center: [centre.lon, centre.lat],
      duration: prefersReducedMotion() ? 0 : 900,
    });
  }

  /** Cleans up the free-look pointer listeners and puts MapLibre's own
   *  gesture handlers back — set only while Milky Way mode's free-look is
   *  active, which doubles as the "is it active" flag. */
  let freeLookCleanup: (() => void) | null = null;

  /** Every basemap paint/layout property Milky Way mode has changed, so it
   *  can be put back to exactly what it was rather than to a guessed
   *  default — the same reasoning `preNightView` already follows for the
   *  camera. Null (not merely empty) doubles as "nothing is dimmed". */
  let dimmedLayers: Array<{ id: string; prop: string; value: unknown }> | null = null;

  /** How much of a basemap layer's own opacity survives while the sky is
   *  the subject — low enough that the ground still plainly recedes for the
   *  stars, high enough that roads, water and the city's own shape stay
   *  legible enough to orient by at a glance. 0.15 (the original figure)
   *  read as *too* low once free-look could tilt the camera down toward the
   *  ground on purpose (see `enableFreeLook`'s unrestricted pitch) rather
   *  than only glimpse it at the screen's bottom edge — close to black felt
   *  like missing tiles more than like night. */
  const NIGHT_GROUND_OPACITY = 0.3;
  /** The background layer's own colour swap — opacity alone leaves whatever
   *  is *behind* the canvas showing through (the page, not a dark ground),
   *  so this is set directly rather than dimmed like everything else. Lifted
   *  slightly off true black alongside `NIGHT_GROUND_OPACITY`, for the same
   *  reason: still unmistakably night, but with enough of a base tone left
   *  that open water or an unloaded tile reads as ground rather than as a
   *  hole in the page. */
  const NIGHT_GROUND_COLOUR = '#0a0e15';

  /**
   * How long the basemap takes to wash down to `NIGHT_GROUND_OPACITY` /
   * `NIGHT_GROUND_COLOUR` and back — set as each paint property's own
   * `-transition` immediately before the property itself, matching
   * `lookMapAtSky`'s entrance ease and `preNightView`'s exit ease so the
   * ground fades in step with the camera turning to face the sky rather
   * than snapping dark under it. `prefersReducedMotion` still gets the cut,
   * same as the camera.
   */
  const NIGHT_DIM_MS = 900;
  const NIGHT_UNDIM_MS = 700;

  /**
   * Turn every basemap layer down for the duration of Milky Way mode —
   * every fill, line, extrusion and raster the *current* style happens to
   * have to a shared low opacity, and every label hidden outright. Left to
   * a per-layer sweep of whatever `map.getStyle()` actually reports rather
   * than a hard-coded list of layer ids and types: this project's basemaps
   * come from a style server it does not control, and a list copied out of
   * today's stylesheet is a silent no-op the day that stylesheet changes.
   *
   * Not a `swapStyle()` to the dark basemap, which was tried first: that
   * reloads the style asynchronously, and the `style.load` handler's own
   * `applyView()` — reached for the ordinary reason, putting terrain back
   * after a reload — calls `easeTo({ pitch: 55 })` on however the reload
   * happens to land, racing the pitch this mode had just set to 82 and
   * usually winning. Not a CSS filter on the canvas either, which was tried
   * second: the custom WebGL dome layer paints to that same canvas, so
   * dimming it dims the stars along with the ground. A paint-property sweep
   * touches neither the camera nor a pixel of the canvas — only what the
   * basemap itself draws — so it can race nothing and dim nothing it did
   * not mean to.
   */
  function dimBasemap() {
    if (!map || dimmedLayers) return;
    const layers = map.getStyle()?.layers;
    if (!layers) return;
    const saved: Array<{ id: string; prop: string; value: unknown }> = [];
    const remember = (id: string, prop: string, value: unknown) => saved.push({ id, prop, value });

    for (const layer of layers) {
      // Everything this page draws itself, live at exactly the brightness
      // it chose — the frame wedge, the shadows, the photo pins. Only the
      // basemap underneath them is what has to recede.
      if (layer.id.startsWith('scout-')) continue;

      if (layer.type === 'symbol') {
        remember(layer.id, 'visibility', map.getLayoutProperty(layer.id, 'visibility') ?? 'visible');
        map.setLayoutProperty(layer.id, 'visibility', 'none');
        continue;
      }

      const prop =
        layer.type === 'fill' ? 'fill-opacity' :
        layer.type === 'line' ? 'line-opacity' :
        layer.type === 'fill-extrusion' ? 'fill-extrusion-opacity' :
        layer.type === 'raster' ? 'raster-opacity' :
        layer.type === 'background' ? 'background-opacity' :
        null;
      if (!prop) continue; // heatmap, hillshade, circle — none of this style's basemaps use them
      const duration = prefersReducedMotion() ? 0 : NIGHT_DIM_MS;
      remember(layer.id, prop, map.getPaintProperty(layer.id, prop) ?? null);
      map.setPaintProperty(layer.id, `${prop}-transition`, { duration });
      map.setPaintProperty(layer.id, prop, NIGHT_GROUND_OPACITY);

      if (layer.type === 'background') {
        remember(layer.id, 'background-color', map.getPaintProperty(layer.id, 'background-color') ?? null);
        map.setPaintProperty(layer.id, 'background-color-transition', { duration });
        map.setPaintProperty(layer.id, 'background-color', NIGHT_GROUND_COLOUR);
      }
    }
    dimmedLayers = saved;
  }

  function undimBasemap() {
    if (!map || !dimmedLayers) return;
    const duration = prefersReducedMotion() ? 0 : NIGHT_UNDIM_MS;
    for (const { id, prop, value } of dimmedLayers) {
      try {
        if (prop === 'visibility') map.setLayoutProperty(id, prop, value as MapLibre.LayerSpecification['layout']);
        else {
          map.setPaintProperty(id, `${prop}-transition`, { duration });
          map.setPaintProperty(id, prop, value);
        }
      } catch {
        // The layer is gone — the basemap was switched (light/dark/
        // satellite) while Milky Way mode was on, which replaces the whole
        // style. Nothing to put back on a layer that no longer exists.
      }
    }
    dimmedLayers = null;
  }

  /**
   * Where a dome point — real altitude, not draped on the ground — actually
   * lands on screen, for tap-to-identify. `map.project()` cannot answer this:
   * it only knows sea level.
   *
   * Reimplements the mercator half of `scoutProject` (see `dome-layer.ts`)
   * by hand rather than calling into MapLibre for it, because nothing in its
   * public API exposes an elevation-aware projection — only the shader gets
   * one. Deliberately *not* the globe half: `domeLayer.getProjection()`
   * hands back whatever matrix the dome's own last frame actually used, and
   * free-look only ever runs at `nightConstraints().zoom` or above — city
   * scale or tighter across the whole range that solves to (see
   * `night-camera.ts`), well past the point MapLibre has already swapped
   * every custom layer's shader over to its flat-mercator variant (see the
   * "two projections" note atop `dome-layer.ts`) — the same swap this file's
   * own `variant` cache exists to track. A tap offered at a globe-scale zoom
   * would have no dome to tap on in the first place.
   */
  function projectToScreen(lon: number, lat: number, altitudeM: number): { x: number; y: number } | null {
    const projection = domeLayer.getProjection();
    if (!projection) return null;
    const m = Array.from(projection.mainMatrix);
    if (m.length !== 16) return null;
    // `altitudeM` arrives measured from the ground under the pin — the same
    // convention `DomePoint.altitudeM` uses everywhere else in this file —
    // but `MercatorCoordinate` wants height above sea level. `domeBaseM` is
    // that difference; see `projectToMercator`, which every dome vertex
    // this is meant to match the screen position of already goes through.
    const merc = maplibregl.MercatorCoordinate.fromLngLat({ lng: lon, lat }, altitudeM + domeBaseM);
    const x = merc.x;
    const y = merc.y;
    const z = merc.z;
    const apply = (mat: number[], vx: number, vy: number, vz: number) => [
      mat[0] * vx + mat[4] * vy + mat[8] * vz + mat[12],
      mat[1] * vx + mat[5] * vy + mat[9] * vz + mat[13],
      mat[3] * vx + mat[7] * vy + mat[11] * vz + mat[15],
    ];
    // Column-major 4×4, the layout `gl.uniformMatrix4fv(..., false, m)`
    // already assumes. On mercator the main matrix is the whole answer.
    let [cx, cy, cw] = apply(m, x, y, z);
    // Mid-way between globe and mercator (roughly zooms 9–12, which is where
    // a freshly chosen place lands), the shader blends the two — see
    // `scoutProject` in projection.ts — and the main matrix is the *globe's*,
    // taking a point on the unit sphere. Leaving that out put the sun some
    // 600px off-screen at zoom 11. Same sphere as MapLibre's
    // `projectToSphere`, same lift as ours.
    const t = projection.projectionTransition;
    const fallback = projection.fallbackMatrix ? Array.from(projection.fallbackMatrix) : null;
    if (t !== undefined && fallback?.length === 16) {
      const lonR = x * Math.PI * 2 + Math.PI;
      const latR = 2 * Math.atan(Math.exp(Math.PI - y * Math.PI * 2)) - Math.PI / 2;
      const lift = 1 + (altitudeM + domeBaseM) / 6371008.8;
      const len = Math.cos(latR);
      const globe = apply(m, Math.sin(lonR) * len * lift, Math.sin(latR) * lift, Math.cos(lonR) * len * lift);
      const flat = apply(fallback, x, y, z);
      const mix = (a: number, b: number) => a + (b - a) * Math.min(1, t);
      cx = mix(flat[0], globe[0]);
      cy = mix(flat[1], globe[1]);
      cw = mix(flat[2], globe[2]);
    }
    // Behind the camera — the same test the vertex shader makes before it
    // discards a point outright rather than projecting it through infinity.
    if (cw <= 0) return null;
    const canvas = map?.getCanvas();
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (cx / cw * 0.5 + 0.5) * rect.width,
      y: (1 - (cy / cw * 0.5 + 0.5)) * rect.height,
    };
  }

  /** How close a tap has to land to a star's projected position to count as
   *  hitting it, in CSS pixels — generous enough for a fingertip, which is
   *  thirty-some pixels wide, to find a point sprite that is drawn at a
   *  handful. */
  const STAR_TAP_RADIUS_PX = 22;

  /**
   * The nearest catalogue star to a tap, within `STAR_TAP_RADIUS_PX` — or
   * null when nothing on screen is close enough, which is most taps, since
   * a naked-eye sky is mostly empty space between the points worth naming.
   */
  function findTappedStar(clientX: number, clientY: number): Star | null {
    let best: Star | null = null;
    let bestDistSq = STAR_TAP_RADIUS_PX * STAR_TAP_RADIUS_PX;
    for (const { star, point } of visibleStars) {
      const screen = projectToScreen(point.lon, point.lat, point.altitudeM);
      if (!screen) continue;
      const dx = screen.x - clientX;
      const dy = screen.y - clientY;
      const distSq = dx * dx + dy * dy;
      if (distSq <= bestDistSq) {
        best = star;
        bestDistSq = distSq;
      }
    }
    return best;
  }

  /** However a star is actually identified in the catalogue — a proper
   *  name first, then a Bayer letter, then a Flamsteed number, and only
   *  once none of those exist a magnitude-and-constellation description —
   *  most of the catalogue has no name at all, and "unnamed star" on its
   *  own is not an answer to "what is that". */
  function starHeadline(star: Star): string {
    if (star.name) return star.name;
    if (star.bayer) return star.con ? `${star.bayer} ${star.con}` : star.bayer;
    if (star.flam) return star.con ? `${star.flam} ${star.con}` : star.flam;
    return star.con ? `An unnamed star in ${CONSTELLATION_NAME[star.con] ?? star.con}` : 'An unnamed star';
  }

  function hideStarInfo() {
    $<HTMLElement>('star-info').hidden = true;
  }

  /** A tapped star's name, constellation and brightness, in a small card at
   *  the tap itself — near enough to read as an answer to that specific
   *  point, not a general panel that happens to have opened. */
  function showStarInfo(star: Star, clientX: number, clientY: number) {
    const panel = $<HTMLElement>('star-info');
    const conName = star.con ? CONSTELLATION_NAME[star.con] ?? star.con : null;
    const detail = [conName, `mag ${star.mag.toFixed(1)}`].filter(Boolean).join(' · ');
    const headline = starHeadline(star);
    $('star-info-name').textContent = headline;
    $('star-info-detail').textContent = detail;
    // The card is positioned at the tap, which a screen reader has no way to
    // have followed — `#say`, the page's one shared live region (see
    // `announce`), says the same thing in words instead of relying on where
    // the card happened to land.
    $('say').textContent = detail ? `${headline}. ${detail}.` : `${headline}.`;
    panel.hidden = false;
    // Clamped to the viewport rather than just the canvas: a tap near the
    // right or bottom edge would otherwise open a card that runs straight
    // off the screen, which on a phone is most of the useful screen.
    const cardWidth = panel.offsetWidth || 200;
    const cardHeight = panel.offsetHeight || 60;
    const margin = 12;
    const left = Math.min(Math.max(clientX + 14, margin), window.innerWidth - cardWidth - margin);
    const top = Math.min(Math.max(clientY - cardHeight - 14, margin), window.innerHeight - cardHeight - margin);
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }

  /**
   * Milky Way mode's own gesture: the pin stays exactly where it is — no
   * handler here ever touches `center` — and a drag instead orbits the
   * camera around it, the way turning your own head does. Ordinary MapLibre
   * dragging pans, which is exactly wrong once the whole point of the view is
   * to stay planted on the pin and look around from it.
   *
   * Built by hand rather than reached for `dragRotate` (MapLibre's own
   * look-around handler) because that one is bound to the right mouse button
   * or Ctrl+drag — discoverable to nobody — and there is no supported way to
   * rebind it to a plain drag. Every gesture that could otherwise carry the
   * pin away (pan, box-zoom, double-click-zoom, the keyboard's arrow-pan,
   * touch pan and the rotate half of touch pinch) is disabled for the same
   * reason: leaving even one of them live is one way back to "wait, where
   * did the pin go". Zoom itself is the one exception — see below.
   */
  function enableFreeLook() {
    if (!map || freeLookCleanup) return;
    const m = map;
    m.dragPan.disable();
    m.dragRotate.disable();
    m.doubleClickZoom.disable();
    m.boxZoom.disable();
    // Zoom itself stays live — wheel, pinch and the +/- keys below all still
    // work, see `nightConstraints()`. Only the *rotate* half of a two-finger
    // touch gesture is switched off: that is bearing control by another
    // name, and would fight the drag handlers below for it exactly the way
    // `dragRotate` would.
    //
    // Both are also pinned to zoom around the map's *centre* rather than
    // MapLibre's default of the cursor or the pinch midpoint — the whole
    // reason the pivot is fixed and elevated (see `nightConstraints()`
    // below) is so the dome's centre and the camera's centre are the same
    // point; zooming toward wherever a finger happens to land would walk
    // them apart again, one scroll or pinch at a time.
    m.scrollZoom.enable({ around: 'center' });
    m.touchZoomRotate.enable({ around: 'center' });
    m.touchZoomRotate.disableRotation();
    m.keyboard.disable();
    // The map-wide ceiling (see `maxPitch` at the map's own construction) is
    // there for the everyday terrain-on 3D view, which can still reach this
    // steep via dragRotate and would z-fight its own DEM past it. Free-look
    // has already taken terrain off above, so that reason is gone for as
    // long as this mode is — lifted to MapLibre's actual ceiling (180°, a
    // full look-around including straight up and past it) rather than left
    // at a limit that belonged to a different view. Restored in cleanup to
    // whatever it was, not hard-coded back to the everyday value, in case
    // something else has its own opinion on the ceiling by the time this
    // mode ends.
    const prevMaxPitch = m.getMaxPitch();
    m.setMaxPitch(180);
    // A pitch that can now pass 90° looks *behind* the pivot rather than
    // down at it, which pulls the camera below the pivot's own elevation by
    // up to roughly `cameraToCenterDistance` — MapLibre's real camera never
    // actually sits at `center`, only ever some distance from it. With the
    // pivot sitting at ground level (elevation 0, the default with terrain
    // off) that puts the camera underground for a good stretch of the newly
    // opened-up tilt range. `centerClampedToGround` has to come off first —
    // while it is on, MapLibre keeps snapping the pivot's elevation back to
    // the terrain (or sea level with none loaded), which is exactly the
    // behaviour this is working around. See `night-camera.ts` for where the
    // clearance number and the zoom floor it assumes both come from — solved
    // fresh here for the dome currently on screen, not a fixed pair tuned
    // once against a 4000m dome.
    const prevCenterClampedToGround = m.getCenterClampedToGround();
    const prevMinZoom = m.getMinZoom();
    m.setCenterClampedToGround(false);
    const { zoom: nightZoomFloor, pivotElevationM } = nightConstraints();
    m.setCenterElevation(pivotElevationM);
    m.setMinZoom(nightZoomFloor);
    dimBasemap();

    // Measured at ~40-90ms a call in this app's own 3D terrain mode —
    // MapLibre re-solves the camera against the exaggerated DEM on every
    // bearing/pitch change, and a look-around drag asks for that dozens of
    // times a second. The ground is dimmed to a fifth of its opacity for
    // this mode besides (see `dimBasemap`), so its relief was buying nothing
    // visible for that cost. Turned back on in `disableFreeLook` via
    // `applyView`, which is the only thing that gets to decide whether
    // terrain belongs on — not this function guessing at a prior state.
    try {
      m.setTerrain(null);
    } catch {
      /* no terrain to take off, which is the same as having taken it off */
    }

    // The pin sits dead centre once `lookMapAtSky` has recentred on it, which
    // made it the single most likely place for a look-around drag to begin
    // back when pitch was floored at 50° and the marker stayed on screen.
    // Now that a drag can swing pitch all the way down to 0, the marker
    // would track across the frame with the ground it is anchored to —
    // exactly the kind of thing "look wherever you like" should not be
    // fighting. Hidden outright rather than left dim and undraggable: a
    // marker is a DOM element layered over the canvas, not a child of it, so
    // even non-draggable it would still swallow a pointerdown meant for the
    // canvas beneath it. `display: none` sidesteps that along with the
    // visual clutter in one move. The monolith and sightline markers get the
    // same treatment for the same reason, on the chance either happens to be
    // up at the same time.
    for (const marker of [pin, slabMarker, sightMarker]) {
      marker.setDraggable(false);
      marker.getElement().style.display = 'none';
    }

    const canvas = m.getCanvas();
    // Degrees of pitch per pixel dragged; bearing shares this base rate,
    // scaled by cos(pitch) below. Lower than a first pass at 0.25 — a
    // trackpad's pointer events arrive in large, fast-moving bursts, and at
    // that rate a small hand motion swung the view much further than it
    // looked like it should. This trades some reach (a full look-around
    // takes more than one drag to cover) for a rate that tracks the hand
    // rather than outrunning it.
    const LOOK_SENSITIVITY = 0.15;
    const RAD = Math.PI / 180;
    let dragging = false;
    // Position as of the last *applied* frame, not the last pointer event —
    // deltas are measured from here so a drag is a running sum of small
    // per-frame steps rather than one offset from wherever the pointer
    // happened to go down. That is what lets bearing's cos(pitch) scaling
    // (below) track pitch as it changes mid-drag instead of only at the
    // start of one.
    let lastX = 0;
    let lastY = 0;
    // A pointer can report movement faster than the map can usefully act on
    // it — `jumpTo` is not free even with terrain off — so each move only
    // records where the pointer is *now* and a single rAF callback applies
    // the latest one once a frame. Without this a fast drag queues jumpTo
    // calls faster than they drain and the view keeps sliding for a moment
    // after the hand has already stopped.
    let pendingFrame = 0;
    let pendingClientX = 0;
    let pendingClientY = 0;

    const applyPending = () => {
      pendingFrame = 0;
      if (!dragging) return;
      const dx = pendingClientX - lastX;
      const dy = pendingClientY - lastY;
      lastX = pendingClientX;
      lastY = pendingClientY;
      const pitch = m.getPitch();
      m.jumpTo({
        // Bearing is a compass heading, not a roll around the view axis —
        // past 90° of pitch the camera is looking back over its own
        // shoulder, so the same rightward drag that used to turn the view
        // clockwise now turns it anticlockwise on screen: a real reversal,
        // not a feeling. cos(pitch) crosses zero exactly at 90° and goes
        // negative beyond it, so scaling by it keeps "drag right, view
        // turns right" true across the whole 0–180° range this mode now
        // allows, rather than only the first 90° of it. It also tapers
        // bearing to nothing right at 90°, where a horizontal drag has no
        // meaningful compass direction to give it anyway — a pause there
        // reads as a pole, not a stall.
        bearing: m.getBearing() - dx * LOOK_SENSITIVITY * Math.cos(pitch * RAD),
        // `jumpTo` clamps both ends on its own — the ceiling to the map's
        // own maxPitch, the floor to 0 — so a drag can walk pitch across the
        // whole range, straight overhead to straight down, for a full look
        // around rather than a lean confined to the horizon.
        pitch: pitch - dy * LOOK_SENSITIVITY,
      });
    };

    // A tap that hits a star shows what it is — see `findTappedStar` and
    // `showStarInfo` — without that swallowing every plain look-around drag.
    // The distinction is the same one a browser's own click makes: down and
    // up close enough together, in both time and place, that nothing in
    // between could have been a drag.
    const TAP_MAX_MOVE_PX = 8;
    const TAP_MAX_MS = 400;
    let downX = 0;
    let downY = 0;
    let downTime = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      downX = e.clientX;
      downY = e.clientY;
      downTime = performance.now();
      // A card left open from the last tap has no business surviving the
      // next gesture, drag or tap alike.
      hideStarInfo();
      canvas.setPointerCapture(e.pointerId);
      // grab → grabbing on press is the standard pannable-canvas affordance
      // (Google Maps, Figma) — the open hand becomes a closed one for
      // exactly as long as something is actually being held.
      canvas.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      pendingClientX = e.clientX;
      pendingClientY = e.clientY;
      if (!pendingFrame) pendingFrame = requestAnimationFrame(applyPending);
    };
    const onUp = (e: PointerEvent) => {
      dragging = false;
      canvas.style.cursor = 'grab';
      if (pendingFrame) {
        cancelAnimationFrame(pendingFrame);
        pendingFrame = 0;
      }
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        /* already released — Safari does this on its own past a certain gesture length */
      }
      if (e.type === 'pointerup') {
        const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
        if (moved <= TAP_MAX_MOVE_PX && performance.now() - downTime <= TAP_MAX_MS) {
          const hit = findTappedStar(e.clientX, e.clientY);
          if (hit) showStarInfo(hit, e.clientX, e.clientY);
          else hideStarInfo();
        }
      }
    };

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.style.cursor = 'grab';
    // MapLibre only sets touch-action: none on the canvas while its own
    // dragPan/touchZoomRotate handlers are enabled — it toggles that via a
    // CSS class on enable/disable, not something free-look's pointer
    // handlers inherit. With those handlers disabled above, the canvas
    // falls back to the browser's default touch-action: auto, so a
    // look-around drag on a touchscreen fights native scroll/pull-to-refresh
    // instead of driving the camera. Set explicitly here; cleared in cleanup
    // so MapLibre's own class-based rule takes back over once its handlers
    // are re-enabled.
    const prevTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'none';

    // The drag above has no keyboard equivalent otherwise — this mode turns
    // off the map's own arrow-key panning along with everything else that
    // could carry the pin away (see the disabled handlers above), which
    // would leave a keyboard user with no way to look around at all, not
    // even the ordinary panning they lost. Arrow keys orbit the same way a
    // drag would, +/- zoom the same way a wheel or pinch would (see
    // `nightConstraints()` — `jumpTo` clamps at whatever `setMinZoom` was
    // last called with on its own, same as it does for pitch); Escape leaves
    // the mode entirely, since a gesture that replaces normal map interaction
    // needs an equally normal way out.
    const KEY_STEP_DEG = 5;
    const ZOOM_KEY_STEP = 0.5;
    const onKeyDown = (e: KeyboardEvent) => {
      // Whatever has focus gets the arrow keys and Escape first — a date
      // input or a search box being typed into is not asking to orbit the
      // sky. Free-look disables the map's own gestures but has no business
      // reaching past an unrelated focused control to do it.
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target as HTMLElement | null)?.isContentEditable) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setNightMode(false);
        return;
      }
      const step = e.shiftKey ? KEY_STEP_DEG * 3 : KEY_STEP_DEG;
      let bearing: number | null = null;
      let pitch: number | null = null;
      let zoom: number | null = null;
      // Same reversal the drag handler corrects for (see its own comment) —
      // past 90° of pitch, "left" and "right" on the compass swap which way
      // they turn the view on screen. A flat sign flip rather than the
      // drag's continuous cos(pitch) scale: a keypress is already a fixed
      // step, not a distance to taper, so it only needs to know which of
      // the two directions is currently correct.
      const bearingSign = Math.cos(m.getPitch() * RAD) >= 0 ? 1 : -1;
      if (e.key === 'ArrowLeft') bearing = m.getBearing() - step * bearingSign;
      else if (e.key === 'ArrowRight') bearing = m.getBearing() + step * bearingSign;
      else if (e.key === 'ArrowUp') pitch = m.getPitch() + step;
      else if (e.key === 'ArrowDown') pitch = m.getPitch() - step;
      else if (e.key === '+' || e.key === '=') zoom = m.getZoom() + ZOOM_KEY_STEP;
      else if (e.key === '-' || e.key === '_') zoom = m.getZoom() - ZOOM_KEY_STEP;
      else return;
      e.preventDefault();
      // Caught first (capture phase) and kept: the same arrows step the time,
      // so a look round the sky also scrubbed the evening away under it.
      e.stopImmediatePropagation();
      m.jumpTo({
        ...(bearing !== null && { bearing }),
        ...(pitch !== null && { pitch }),
        ...(zoom !== null && { zoom }),
      });
    };
    document.addEventListener('keydown', onKeyDown, true);

    freeLookCleanup = () => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      document.removeEventListener('keydown', onKeyDown, true);
      canvas.style.cursor = '';
      canvas.style.touchAction = prevTouchAction;
      m.touchZoomRotate.enableRotation();
      m.setMaxPitch(prevMaxPitch);
      m.setMinZoom(prevMinZoom);
      m.setCenterClampedToGround(prevCenterClampedToGround);
      // Not left for `centerClampedToGround` to catch up on its own next
      // move: that only re-snaps elevation to the terrain (or sea level)
      // the moment something else nudges the camera, which could be a
      // visible beat after this runs rather than in the same frame.
      if (prevCenterClampedToGround) m.setCenterElevation(0);
      if (pendingFrame) cancelAnimationFrame(pendingFrame);
    };
  }

  function disableFreeLook() {
    freeLookCleanup?.();
    freeLookCleanup = null;
    hideStarInfo();
    undimBasemap();
    for (const marker of [pin, slabMarker, sightMarker]) {
      marker.setDraggable(true);
      marker.getElement().style.display = '';
    }
    if (!map) return;
    // Not the whole of `applyView()`: that also eases pitch to the everyday
    // 3D angle (55°), which would only be immediately overridden by
    // `setNightMode`'s own camera restore a moment later and shows up as a
    // visible stutter in between. `view` is still '3d' here regardless of
    // what it is about to be restored to — that happens after this returns
    // — so putting terrain back to match it is correct either way: it is
    // either the final state, or `applyView()` turns it off again once the
    // view itself reverts to 2D.
    setTerrainSafely(view === '3d');
    map.dragPan.enable();
    map.dragRotate.enable();
    map.scrollZoom.enable();
    map.doubleClickZoom.enable();
    map.boxZoom.enable();
    map.touchZoomRotate.enable();
    map.keyboard.enable();
  }

  /**
   * The slider's own position from just before Milky Way mode jumped it to a
   * dark moment, restored on the way back out — the same give-back-only-what-
   * it-borrowed principle `preNightView` already follows for the camera. Null
   * whenever the mode did not need to move the slider (it was already dark).
   */
  let preNightTime: { isoDate: string; minute: number } | null = null;

  /**
   * Whether the clock was following the real minute (see `setFollowing`)
   * just before Milky Way mode took hold of it, restored on the way back
   * out — same reasoning as `preNightTime`, for the mechanism that would
   * otherwise fight it. `goToInstant` below picks a specific dark moment on
   * purpose; left alone, `tickToNow`'s ten-second timer has no idea free-look
   * exists and would drag the slider straight back toward the real,
   * probably-daylight `now` — the button stays pressed and the camera stays
   * turned to the sky, but the moment it is looking at quietly stops being
   * night. `handsOnTheClock()` is the same "you are not driving the clock
   * right now" used wherever a person reaches for the slider themselves;
   * this is night mode reaching for it on their behalf.
   */
  let preNightFollowing = false;

  /**
   * The middle of the longest astronomically-dark stretch of the coming
   * night — not the core's own best moment, which needs the core above 10°
   * *and* the moon down *and* fails outright from most of Europe, and this
   * is asking a plainer question: is the sky itself dark enough for
   * anything at all to show. Null when it never gets astronomically dark in
   * the window at all (a high-latitude summer night), in which case there
   * is nothing to jump to and saying so is `starVisibility`'s job once the
   * slider gets there, not this function's to fake.
   */
  function bestStargazingMoment(night: CoreNight): Date | null {
    if (!night.darkness.length) return null;
    const longest = night.darkness.reduce((a, b) =>
      b.to.getTime() - b.from.getTime() > a.to.getTime() - a.from.getTime() ? b : a,
    );
    return new Date((longest.from.getTime() + longest.to.getTime()) / 2);
  }

  /**
   * The whole Milky Way answer, in one press.
   *
   * It sets six things that had to be found separately before: the arc on the
   * sky dome, the frame layer (which is what the *framing* half of the answer is
   * gated on), the panel section opened, the simulated lens pointed at where
   * the core will be at its best, the map view itself turned to face that same
   * direction and tilted toward the horizon, and — new — the slider itself,
   * moved to the darkest stretch of the coming night when the sky on screen
   * would otherwise still be daylight. A camera turned to face the sky and a
   * star layer that has nothing to draw because the sun is still up is a
   * button that looks broken; the slider is the one thing standing between
   * "turned the camera" and "can actually see the galaxy".
   *
   * Left alone when the sky is already dark enough — jumping a scrubbed
   * evening shot out from under someone was the reason this used to leave
   * the slider untouched at all, and that reason still holds whenever it is
   * not the thing stopping the view from working.
   */
  function setNightMode(on: boolean) {
    const button = $('night-button');
    button.setAttribute('aria-pressed', String(on));
    // Plural: `stars`, `corePath` and `frame` each have two boxes now (see
    // `LAYER_TOGGLES`), and this mode turning them on or off has to be
    // reflected in both, not just whichever one `.find` happened to see
    // first.
    const toggleIds = (key: keyof Shown) => LAYER_TOGGLES.filter(([, k]) => k === key).map(([id]) => id);

    if (on) {
      // Stop the clock driving itself before anything below reads or moves
      // it — `goToInstant` a few lines down, and any scrub while the mode
      // stays open, are both meant to stick. See `preNightFollowing`.
      preNightFollowing = following;
      handsOnTheClock();
      // Before anything else reads the date or the minute: everything below
      // (rebuildCore, coreAim, the dome) is about to be built for whichever
      // one is current, and jumping later would mean doing that work twice.
      const sunNow = current();
      if (coreNightCache && (!sunNow || starVisibility(sunNow.altitude) < 1)) {
        const target = bestStargazingMoment(coreNightCache.night);
        if (target) {
          preNightTime = { isoDate, minute };
          goToInstant(target);
        }
      }

      nightTurnedOn = (['corePath', 'frame', 'stars'] as const).filter((key) => !shown[key]);
      for (const key of nightTurnedOn) {
        shown[key] = true;
        for (const id of toggleIds(key)) $<HTMLInputElement>(id).checked = true;
      }
      void ensureStarsLoaded();
    } else {
      for (const key of nightTurnedOn) {
        shown[key] = false;
        for (const id of toggleIds(key)) $<HTMLInputElement>(id).checked = false;
      }
      nightTurnedOn = [];
    }

    applyVisibility();
    rebuildCore();
    drawFrame();
    // The static half of the dome (the horizon ring, the sun/moon/core arcs,
    // the hour beads) is cached and does not itself depend on `shown.stars`
    // any more — the radius is `domeRadiusFor(radiusKm * 1000)` either way.
    // What still depends on it is the star field and halos `rebuildDomeStatic`
    // only draws while `shown.stars` is on. Toggling `stars` through the
    // layers panel already forces a rebuild; this path sets `shown.stars`
    // directly rather than dispatching that checkbox's own change event, so
    // it has to ask for the rebuild itself or the stars stay off (or on)
    // regardless of what the mode just switched to.
    domeStatic = null;
    invalidate({ dome: true });

    const fold = $<HTMLDetailsElement>('fold-core');
    // Opening the core's fold opens the Night section round it, where the
    // mode's own switches ("On the map") sit at the top. Layers closes: the
    // same switches are in both, and one place to change them is enough.
    fold.open = on;
    if (on) {
      $<HTMLElement>('layers').hidden = true;
      $('layers-button').setAttribute('aria-expanded', 'false');
      // Aim before the fold is read, so the framing lines are already the
      // answer for a lens pointed at the core rather than for whatever it
      // happened to be doing.
      aimAt(coreAim);
      if (map && !preNightView) {
        preNightView = {
          bearing: map.getBearing(),
          pitch: map.getPitch(),
          zoom: map.getZoom(),
          center: map.getCenter(),
          view,
        };
      }
      // `enableFreeLook` first, `lookMapAtSky` second — not the more natural
      // "frame the sky, then hand off to free-look" order. Several of the
      // constraints `enableFreeLook` sets (`setMaxPitch`, `setMinZoom`,
      // `setCenterElevation`) are immediate, non-eased camera mutations
      // under the hood — MapLibre implements each as roughly `setPitch/
      // setZoom(currentValue)`, which cancels whatever camera animation is
      // in flight. Called after `lookMapAtSky`'s own `easeTo`, they were
      // landing mid-flight and snapping the camera straight back to
      // whatever it was *before* night mode, using the pre-transition pitch
      // as "current" — night mode looked like it had turned on (the button
      // stayed pressed, the dome and dimming were correct) but the camera
      // never actually turned to face the sky. Doing the constraint setup
      // first means `lookMapAtSky`'s ease is the last camera call in this
      // sequence, so nothing after it can cut it off.
      enableFreeLook();
      lookMapAtSky(coreAim);
      fold.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else {
      disableFreeLook();
      if (preNightTime) {
        const backTime = preNightTime;
        preNightTime = null;
        setDate(backTime.isoDate);
        setMinute(backTime.minute);
      }
      if (preNightFollowing) {
        preNightFollowing = false;
        setFollowing(true);
      }
      refreshCoreLens();
      if (preNightView) {
        const back = preNightView;
        preNightView = null;
        if (back.view !== view) {
          view = back.view;
          for (const b of $('viewseg').querySelectorAll('button')) b.classList.toggle('on', b.dataset.view === view);
          applyView();
        }
        map?.easeTo({
          bearing: back.bearing,
          pitch: back.pitch,
          zoom: back.zoom,
          center: back.center,
          duration: prefersReducedMotion() ? 0 : 700,
        });
      }
    }
    save();
  }

  on('night-button', 'click', () => {
    if (eyeView) setEyeLevel(false);
    setNightMode($('night-button').getAttribute('aria-pressed') !== 'true');
    maybeOfferNightVision();
  });

  /* ── Stand here ────────────────────────────────────────────────────────
     Stand at the pin and look: the camera exactly at head height over it,
     facing the frame's aim when there is one, else the sun, with the terrain
     at its true height. A drag turns the head; the eye stays put. Everything
     the 3D view draws (terrain, buildings, trees, their shadows, the sun's
     path) is in the scene, so this is the same light seen from where you
     would stand. The geometry is in `eye-camera.ts`. */

  /** Where the eye is and which way it looks, while standing. */
  let eyePose: EyePose | null = null;
  /** The canvas size at the last placement, to tell a resize from a camera move. */
  let eyeCanvasSize = '';
  /** How much coarser than distance asks the terrain is drawn (see `nextTerrainBias`). */
  let eyeTerrainBias = EYE_TERRAIN_BIAS;

  function eyeBearing(): number {
    if (shown.frame) return lens.bearing;
    // Toward the sun even in twilight: that's where the light is coming from.
    return current()?.azimuth ?? map?.getBearing() ?? 0;
  }

  const canvasSize = (): string => {
    const canvas = map?.getCanvas();
    return canvas ? `${canvas.clientWidth}x${canvas.clientHeight}` : '';
  };

  /** The ground under the pin as drawn, or null while its terrain tile loads. */
  function eyeGround(): number | null {
    if (!map || !centre) return null;
    try {
      return map.queryTerrainElevation([centre.lon, centre.lat]);
    } catch {
      return null;
    }
  }

  /**
   * What standing changes in the style, and what puts it back. Run again on
   * a basemap swap, which brings a fresh style. (One run of draped layers,
   * which standing needed first, is kept for every view: `keepDrapedTogether`.)
   */
  function dressForStanding(m: MapLibre.Map): () => void {
    const undo: Array<() => void> = [];

    // Tile detail by distance from the eye: see `eyeTileZoom`. Never past a
    // source's own maxzoom: a vector tile stretched past its zoom 14 over
    // terrain coarser than 14 is placed by MapLibre as if the terrain were at
    // 14 (`getTerrainData`), so buildings took their height from elsewhere on
    // the mountain and hung in the sky above Zermatt. The tile has no more
    // detail to give past its maxzoom anyway.
    const terrainZoom = eyeTileZoom({ bias: () => eyeTerrainBias, maxZoom: EYE_TERRAIN_MAX_ZOOM });
    for (const id of Object.keys(m.getStyle().sources)) {
      const source = m.getSource(id) as { calculateTileZoom?: TileZoomFunction; maxzoom?: number } | undefined;
      if (!source) continue;
      const before = source.calculateTileZoom;
      source.calculateTileZoom = id === TERRAIN_SOURCE ? terrainZoom : eyeTileZoom({ maxZoom: source.maxzoom ?? 22 });
      undo.push(() => {
        source.calculateTileZoom = before;
      });
    }

    // Lit windows are drawn in a pass of their own that nearer walls don't
    // hide, so from the street every window behind a house shows through it.
    // Names laid flat on the map, along roads and rivers or not, smear into
    // streaks seen edge-on.
    for (const id of m.getLayersOrder()) {
      const type = m.getLayer(id)?.type;
      const flat =
        type === 'symbol' &&
        ((m.getLayoutProperty(id, 'symbol-placement') ?? 'point') !== 'point' || m.getLayoutProperty(id, 'text-pitch-alignment') === 'map');
      if (id !== 'scout-windows' && !flat) continue;
      const visibility = m.getLayoutProperty(id, 'visibility') ?? 'visible';
      if (visibility === 'none') continue;
      m.setLayoutProperty(id, 'visibility', 'none');
      undo.push(() => {
        if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', visibility);
      });
    }

    // Solid walls: at the 3D view's 0.94 the hill behind shows through the
    // house in front.
    if (m.getLayer('scout-buildings')) {
      const opacity = m.getPaintProperty('scout-buildings', 'fill-extrusion-opacity');
      m.setPaintProperty('scout-buildings', 'fill-extrusion-opacity', 1);
      undo.push(() => {
        if (m.getLayer('scout-buildings')) m.setPaintProperty('scout-buildings', 'fill-extrusion-opacity', opacity);
      });
    }

    m.triggerRepaint();
    return () => {
      for (const step of undo.reverse()) step();
    };
  }

  /** The camera at the eye, looking along the pose. */
  function placeEye() {
    if (!map || !eyePose) return;
    const target = lookTarget(eyePose, eyePose.bearing, eyePose.pitch);
    const options = map.calculateCameraOptionsFromTo(
      new maplibregl.LngLat(eyePose.lon, eyePose.lat),
      eyePose.altM,
      new maplibregl.LngLat(target.lon, target.lat),
      target.altM,
    );
    eyeCanvasSize = canvasSize();
    map.jumpTo(options, { eyeLevel: true });
    // The far plane, when MapLibre's own falls short: see `EYE_FAR_PLANE_M`.
    const tr = map.transform;
    tr.clearNearFarZOverride();
    const farPx = EYE_FAR_PLANE_M * pixelsPerMetre(tr.worldSize, tr.center.lat);
    if (tr.farZ < farPx) tr.overrideNearFarZ(tr.nearZ, farPx);
  }

  /** Undoes standing without moving the camera; the caller decides where it goes. */
  function leaveEyeLevel() {
    eyeCleanup?.();
    eyeCleanup = null;
    eyePose = null;
    eyeView = null;
    eyeDragging = false;
    $('eye-button').setAttribute('aria-pressed', 'false');
    // Back to the 3D view's exaggeration.
    if (view === '3d') setTerrainSafely(true);
  }

  function standHere() {
    if (!map || !centre || freeLookCleanup || eyeCleanup) return;
    const m = map;
    const terrainWasOn = !!m.getTerrain();
    eyeView = { bearing: m.getBearing(), pitch: m.getPitch(), zoom: m.getZoom(), center: m.getCenter(), view };
    $('eye-button').setAttribute('aria-pressed', 'true');
    if (view !== '3d') {
      view = '3d';
      for (const b of $('viewseg').querySelectorAll('button')) b.classList.toggle('on', b.dataset.view === view);
      applyView();
    } else {
      setTerrainSafely(true); // the same terrain at true height
    }

    // Nothing may carry the eye away: no panning, zooming or orbiting, and
    // the pin under your feet can't be dragged or tapped somewhere else.
    const handlers = [m.dragPan, m.dragRotate, m.scrollZoom, m.touchZoomRotate, m.touchPitch, m.doubleClickZoom, m.boxZoom, m.keyboard];
    const wasEnabled = handlers.map((h) => h.isEnabled());
    for (const h of handlers) h.disable();
    for (const marker of [pin, slabMarker, sightMarker]) {
      marker.setDraggable(false);
      marker.getElement().style.display = 'none';
    }
    // Looking above the horizon needs pitch past 90. The 3D view stops at 88
    // because its terrain z-fights from up high; from head height it doesn't.
    const prevMaxPitch = m.getMaxPitch();
    m.setMaxPitch(EYE_PITCH_MAX);
    // The camera's centre floats on the line of sight (see `lookTarget`);
    // clamped to the ground it would drag the eye up or down with it.
    const prevClamped = m.getCenterClampedToGround();
    m.setCenterClampedToGround(false);
    // The style is dressed for standing at the first placement: before it
    // the camera is still the 3D view's. Again on a basemap swap.
    let undress: (() => void) | null = null;
    const onStyleLoad = () => {
      if (undress) undress = dressForStanding(m);
    };
    // The scale bar measures the ground across the middle of the view, which
    // standing is the horizon, and to do it reads a pixel back from the GPU
    // on every move: 185 ms a turn, nine tenths of a look-around drag.
    const scale = scaleControl && m.hasControl(scaleControl) ? scaleControl : null;
    if (scale) m.removeControl(scale);

    const canvas = m.getCanvas();
    let pointer: number | null = null;
    let lastX = 0;
    let lastY = 0;
    let nextX = 0;
    let nextY = 0;
    let frame = 0;
    // One turn per frame however fast the pointer reports, as in free-look.
    const applyTurn = () => {
      frame = 0;
      if (!eyePose) return;
      const turned = turnHead(eyePose, nextX - lastX, nextY - lastY, degreesPerPixel(m.getVerticalFieldOfView(), canvas.clientHeight));
      lastX = nextX;
      lastY = nextY;
      eyePose = { ...eyePose, ...turned };
      placeEye();
    };
    const onDown = (e: PointerEvent) => {
      if (pointer !== null) return; // one finger looks; a second is ignored
      pointer = e.pointerId;
      eyeDragging = true;
      lastX = nextX = e.clientX;
      lastY = nextY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      nextX = e.clientX;
      nextY = e.clientY;
      if (!frame) frame = requestAnimationFrame(applyTurn);
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      if (frame) {
        cancelAnimationFrame(frame);
        applyTurn();
      }
      pointer = null;
      eyeDragging = false;
      canvas.style.cursor = 'grab';
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
      // The refresh moveend skipped during the drag.
      collectBuildings();
      collectTrees();
      refreshTerrain();
    };
    // Arrow keys look around as a drag does; Escape steps back.
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (/^(input|textarea|select)$/i.test(target.tagName) || target.isContentEditable)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setEyeLevel(false);
        return;
      }
      const step = e.shiftKey ? 15 : 5;
      const turns: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, step],
        ArrowDown: [0, -step],
      };
      const turn = turns[e.key];
      if (!turn || !eyePose) return;
      e.preventDefault();
      // Caught first (capture phase) and kept: the same arrows step the time.
      e.stopImmediatePropagation();
      eyePose = { ...eyePose, bearing: eyePose.bearing + turn[0], pitch: clampEyePitch(eyePose.pitch + turn[1]) };
      placeEye();
    };
    // A resize changes the camera's distance from its centre, so the eye is
    // put back; finer terrain arriving under the pin moves the ground, so the
    // eye follows it; anything else moving the camera (a search, a fly-to)
    // means it is time to stop standing and let it.
    const onResize = () => placeEye();
    const reground = () => {
      const ground = eyeGround();
      if (ground === null || !eyePose) return;
      const altM = ground + EYE_HEIGHT_M;
      if (Math.abs(altM - eyePose.altM) < 0.05) return;
      eyePose = { ...eyePose, altM };
      placeEye();
    };
    // As each terrain tile lands, not only once all have: finer ground under
    // the pin can be metres higher, and until the eye follows it is inside the
    // hill. A frame's worth of tiles is one check.
    // Twice a second: the eye back on the ground if the terrain under it has
    // sharpened since, and the terrain fitted to the texture cache.
    eyeTerrainBias = EYE_TERRAIN_BIAS;
    const tick = window.setInterval(() => {
      if (!eyePose || eyeDragging) return;
      reground();
      const tiles = m.terrain?.tileManager.getRenderableTiles().length ?? 0;
      const bias = nextTerrainBias(eyeTerrainBias, tiles);
      if (bias === eyeTerrainBias) return;
      eyeTerrainBias = bias;
      placeEye(); // a camera move is what makes MapLibre choose tiles again
    }, 500);
    let regroundFrame = 0;
    const onSourceData = (e: { sourceId?: string; tile?: unknown }) => {
      if (e.sourceId !== TERRAIN_SOURCE || !e.tile || regroundFrame) return;
      regroundFrame = requestAnimationFrame(() => {
        regroundFrame = 0;
        reground();
      });
    };
    const onMoveStart = (e: { eyeLevel?: boolean }) => {
      if (e.eyeLevel || canvasSize() !== eyeCanvasSize) return;
      leaveEyeLevel();
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    document.addEventListener('keydown', onKey, true);
    canvas.style.cursor = 'grab';
    // MapLibre sets touch-action only while its own handlers are on.
    const prevTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'none';
    m.on('resize', onResize);
    m.on('idle', reground);
    m.on('sourcedata', onSourceData);
    m.on('movestart', onMoveStart);
    m.on('style.load', onStyleLoad);

    eyeCleanup = () => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      document.removeEventListener('keydown', onKey, true);
      m.off('resize', onResize);
      m.off('style.load', onStyleLoad);
      m.off('idle', reground);
      m.off('sourcedata', onSourceData);
      if (regroundFrame) cancelAnimationFrame(regroundFrame);
      window.clearInterval(tick);
      m.off('movestart', onMoveStart);
      if (frame) cancelAnimationFrame(frame);
      canvas.style.cursor = '';
      canvas.style.touchAction = prevTouchAction;
      handlers.forEach((h, i) => {
        if (wasEnabled[i]) h.enable();
      });
      for (const marker of [pin, slabMarker, sightMarker]) {
        marker.setDraggable(true);
        marker.getElement().style.display = '';
      }
      undress?.();
      undress = null;
      m.transform.clearNearFarZOverride();
      if (scale && !m.hasControl(scale)) m.addControl(scale, 'bottom-right');
      m.setCenterClampedToGround(prevClamped);
      m.setMaxPitch(prevMaxPitch);
    };

    // The eye goes on the ground once the terrain under the pin is in. Just
    // switched on, MapLibre answers 0 for terrain it hasn't loaded rather
    // than null, so the first answer is only trusted once the map has been
    // idle (every tile in) or three seconds have passed.
    const at = centre;
    const session = eyeCleanup;
    const ground = () => {
      // Once per stand, and never into a later one.
      if (!map || eyeCleanup !== session || eyePose) return;
      eyePose = { lon: at.lon, lat: at.lat, altM: (eyeGround() ?? 0) + EYE_HEIGHT_M, bearing: eyeBearing(), pitch: EYE_PITCH_LEVEL };
      undress = dressForStanding(m);
      try {
        placeEye();
      } catch (err) {
        console.warn('[scout] stand here', err);
      }
    };
    if (terrainWasOn && eyeGround() !== null) {
      ground();
    } else {
      m.once('idle', ground);
      window.setTimeout(ground, 3000);
    }
  }

  function setEyeLevel(onNow: boolean) {
    if (!map || !centre) return;
    if (onNow) {
      standHere();
      return;
    }
    const back = eyeView;
    leaveEyeLevel();
    if (!back) return;
    if (back.view !== view) {
      view = back.view;
      for (const b of $('viewseg').querySelectorAll('button')) b.classList.toggle('on', b.dataset.view === view);
      applyView();
    }
    map.easeTo({ bearing: back.bearing, pitch: back.pitch, zoom: back.zoom, center: back.center, duration: prefersReducedMotion() ? 0 : 700 });
  }

  on('eye-button', 'click', () => {
    setEyeLevel($('eye-button').getAttribute('aria-pressed') !== 'true');
  });

  on('compass', 'click', () => {
    map?.easeTo({ bearing: 0, duration: 500 });
  });

  /**
   * The view as a PNG.
   *
   * This is what `preserveDrawingBuffer` has been costing performance for since
   * it was added to prove the map had drawn at all. Now it buys something: the
   * frame can be read back after the fact.
   */
  on('export', 'click', () => {
    if (!map) return;
    map.once('idle', () => {
      try {
        const url = map!.getCanvas().toDataURL('image/png');
        const link = $<HTMLAnchorElement>('download');
        link.href = url;
        link.download = `scout-${(label.name || 'view').replace(/[^\w-]+/g, '-').toLowerCase()}-${isoDate}.png`;
        link.click();
        doneOn($<HTMLButtonElement>('export'), 'Saved');
      } catch (err) {
        console.warn('[scout] could not export the view', err);
      }
    });
    map.triggerRepaint();
  });

  /* ── Taking it with you ────────────────────────────────────────────────
     Everything the page knows has, until now, been trapped on the page. A plan
     made here had to be copied out by hand into whatever the shoot is actually
     organised in. These two put it on the clipboard: the times as text, and
     the spot as a link. */

  /**
   * Say something on the button itself and then put it back.
   *
   * A copy has no visible result anywhere — the clipboard is invisible — so
   * without this you press it and cannot tell whether anything happened.
   */
  function flash(id: string, message: string) {
    const button = $<HTMLButtonElement>(id);
    if (button.dataset.said) return;
    button.dataset.said = button.textContent ?? '';
    button.textContent = message;
    setTimeout(() => {
      button.textContent = button.dataset.said ?? '';
      delete button.dataset.said;
    }, 1600);
  }

  async function toClipboard(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      // The button says so itself: a tick that draws, and "Copied" (Round 20 D7).
      doneOn($<HTMLButtonElement>(id), 'Copied');
    } catch {
      // Denied permission, or an insecure origin. Saying so is better than a
      // button that appears to do nothing.
      flash(id, 'Could not copy');
    }
  }

  on('copy-plan', 'click', () => {
    if (!centre || !day) return;
    const spot = $('spot-windows').textContent?.trim();
    const moon = $('moon-phase').textContent?.trim();
    const weather = $('wx-note').textContent?.trim();
    void toClipboard(
      'copy-plan',
      shootPlan({
        name: label.name || formatCoords(centre),
        centre,
        dayLabel: formatDayLabel(isoDate, timeZone),
        timeZone,
        events: sunEventRows(day.times),
        light: spot && spot !== '—' ? spot : undefined,
        moon: moon && moon !== '—' ? `Moon: ${moon}` : undefined,
        // Stamped with the time it is true of — see `moment` in report.ts.
        moment: weather ? `Light at ${$('chip-clock').textContent}: ${weather}` : undefined,
        caveat: shadowCaveat({
          showing: shown.buildings,
          cast: shadowStats.cast,
          estimated: shadowStats.estimated,
        }),
      }),
    );
  });

  on('copy-link', 'click', () => {
    if (!centre) return;
    writeLink();
    void toClipboard('copy-link', location.href);
  });

  /* ── Panel open/close on touch ───────────────────────────────────────── */

  on('panel-head', 'click', () => {
    const panel = $<HTMLElement>('panel');
    const open = panel.dataset.open !== 'true';
    panel.dataset.open = String(open);
    $('panel-head').setAttribute('aria-expanded', String(open));
    // Mirrors the layers-button handler above: the same narrow-width collision,
    // approached from the other side.
    if (open && window.innerWidth <= 820) {
      const layers = $<HTMLElement>('layers');
      layers.hidden = true;
      $('layers-button').setAttribute('aria-expanded', 'false');
    }
  });

  /**
   * Defer a panel's own module and construction until its `<details class="fold">`
   * is first opened — the click that would reveal it anyway. Every panel this
   * wraps exposes exactly one thing afterwards: `restate()`, called whenever
   * page state it depends on changes. Before the fold has ever been opened
   * there is nothing on screen to update, so the returned stub's `restate()`
   * is a no-op; the real panel, built the moment the fold first opens, calls
   * its own `restate()` once immediately, to catch up on whatever changed
   * while it was still unbuilt.
   *
   * Safe specifically because every panel wrapped this way owns its fold
   * outright (each panel's own doc says so) — nothing in it is visible and
   * nothing outside it reads from the panel until the fold is open. A panel
   * that can open its *own* fold — `gapPanel`'s deep link, `tidePanel`'s
   * coastal-only reveal, `planPanel`'s kept-spot threshold — cannot be
   * wrapped this way: it would have to be built already to know whether to
   * open the fold in the first place, which defeats the deferral.
   */
  /* ── Tiles, times and groups ─────────────────────────────────────────── */

  // One tile open at a time; a second tap on the open one shuts it.
  const tiles = [...document.querySelectorAll<HTMLButtonElement>('#tiles .tile')];
  for (const tile of tiles) {
    tile.addEventListener('click', () => {
      const opening = tile.getAttribute('aria-expanded') !== 'true';
      for (const other of tiles) {
        const on = opening && other === tile;
        other.setAttribute('aria-expanded', String(on));
        $<HTMLElement>(other.getAttribute('aria-controls') ?? '').hidden = !on;
      }
    });
  }

  const allTimesButton = $<HTMLButtonElement>('events-all');
  allTimesButton.addEventListener('click', () => {
    allTimes = !allTimes;
    allTimesButton.setAttribute('aria-pressed', String(allTimes));
    allTimesButton.textContent = allTimes ? 'Fewer times' : 'All times';
    filterEvents();
  });

  $('best-more').addEventListener('click', () => {
    bestAll = !bestAll;
    renderBest();
  });

  // A fold opened from elsewhere (the Milky Way button, a gap link) has to
  // bring its group open with it, or it opens out of sight.
  for (const fold of document.querySelectorAll<HTMLDetailsElement>('.group .fold')) {
    fold.addEventListener('toggle', () => {
      const group = fold.parentElement?.closest<HTMLDetailsElement>('details.group');
      if (fold.open && group && !group.open) group.open = true;
    });
  }

  function lazyFoldPanel(foldId: string, build: () => Promise<{ restate(): void }>): { restate(): void } {
    let panel: { restate(): void } | null = null;
    let started = false;
    const fold = $<HTMLDetailsElement>(foldId);
    fold.addEventListener('toggle', () => {
      if (started || !fold.open) return;
      started = true;
      void build().then((built) => {
        panel = built;
        panel.restate();
      });
    });
    return {
      restate() {
        panel?.restate();
      },
    };
  }

  const searchBox = createSearchBox({
    onChoose: (place) => setCentre(place),
    onQueryChanged: () => renderKept(),
  });

  const glossary = createGlossary();
  createInfoTips(glossary.open);

  /* ── Metres or feet ──────────────────────────────────────────────────────
     Issue #159. One setting for every length on the page, remembered on this
     device. Changing it redraws everything that prints a distance. */
  const UNITS_KEY = 'scout.units';
  function showUnits() {
    scaleControl?.setUnit(distanceUnits() === 'ft' ? 'imperial' : 'metric');
    for (const b of $('unitseg').querySelectorAll<HTMLButtonElement>('button')) {
      const on = b.dataset.units === distanceUnits();
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
  }
  try {
    setDistanceUnits(readDistanceUnits(localStorage.getItem(UNITS_KEY)));
  } catch {
    /* storage blocked: metres */
  }
  showUnits();
  on('unitseg', 'click', (event) => {
    const next = readDistanceUnits((event.target as HTMLElement).closest('button')?.dataset.units);
    if (next === distanceUnits()) return;
    setDistanceUnits(next);
    try {
      localStorage.setItem(UNITS_KEY, next);
    } catch {
      /* remembered for this visit only */
    }
    showUnits();
    unitsChanged();
  });

  /** Everything that prints a length, printed again. */
  function unitsChanged() {
    $('slab-out').textContent = slabLabel(slab.heightM);
    $('sight-out').textContent = formatHeight(target.heightM);
    $('radius-out').textContent = formatDistance(radiusKm * 1000);
    frameChanged({ persist: false });
    renderSight();
    alignPanel.restate();
    renderPanel();
  }

  /* ── Night vision ──────────────────────────────────────────────────────
     Issue #157. Toggle in Layers and ⌘K; offered, once a visit, when it is
     astronomically dark at the pin right now and a night fold is open or
     the Milky Way mode is on. */
  bindNightVisionPeek();
  const nvBox = $<HTMLInputElement>('t-nightvision');
  function showNightVision() {
    const on = nightVisionOn();
    nvBox.checked = on;
    nvBox.dataset.cmdk = on ? 'Night vision off' : 'Night vision';
    applyGlass();
    if (on) $<HTMLElement>('nv-offer').hidden = true;
  }
  showNightVision();
  nvBox.addEventListener('change', () => {
    setNightVision(nvBox.checked);
    showNightVision();
  });
  let nvOffered = false;
  try {
    nvOffered = sessionStorage.getItem('scout.nv-offered') === '1';
  } catch {
    /* offered at most once anyway */
  }
  const nightContext = () =>
    $('night-button').getAttribute('aria-pressed') === 'true' ||
    ['fold-core', 'fold-aurora', 'fold-meteor', 'fold-twilight'].some((id) => $<HTMLDetailsElement>(id).open && $<HTMLDetailsElement>('group-night').open);
  function maybeOfferNightVision() {
    // The offer belongs to the night view it was made in: once that's put
    // away (Milky Way off, the night folds shut) it goes too, rather than
    // sitting over a daytime map saying it's dark.
    const offer = $<HTMLElement>('nv-offer');
    if (!offer.hidden && !nightContext()) offer.hidden = true;
    if (nvOffered || nightVisionOn() || !centre) return;
    if (!nightContext()) return;
    if (sunPosition(centre.lat, centre.lon, new Date()).altitude > SUN_ALTITUDE.astronomical) return;
    nvOffered = true;
    try {
      sessionStorage.setItem('scout.nv-offered', '1');
    } catch {
      /* this visit */
    }
    $<HTMLElement>('nv-offer').hidden = false;
  }
  for (const id of ['fold-core', 'fold-aurora', 'fold-meteor', 'fold-twilight', 'group-night']) {
    $<HTMLDetailsElement>(id).addEventListener('toggle', maybeOfferNightVision);
  }
  setInterval(maybeOfferNightVision, 60_000);
  new MutationObserver(maybeOfferNightVision).observe($('night-button'), { attributes: true, attributeFilter: ['aria-pressed'] });
  on('nv-offer-on', 'click', () => {
    setNightVision(true);
    showNightVision();
  });
  on('nv-offer-close', 'click', () => ($<HTMLElement>('nv-offer').hidden = true));

  const firstVisit = createFirstVisitOrientation();

  /* ── Kept spots ────────────────────────────────────────────────────────
     Scouting is repetitive in a particular way: you find somewhere, check it
     across a few dates, leave, and come back to it next week. The only ways
     back were to retype the name and hope the geocoder agreed with itself, or
     to have kept the link.

     `localStorage`, deliberately, where the rest of the view state is in
     `sessionStorage` — surviving the tab is the entire point. */

  let keptSpots: SavedSpot[] = [];

  /** Issue #173: each kept spot's next good light, by spot key, as the Mac's
   *  cache last answered; and whether this open of the list has asked yet. */
  let keptLights: Record<string, NextLight | null> = {};
  let keptAsked = false;
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  /** The last few places opened, for the empty search: newest first. Names
   *  and coordinates only, in this browser. */
  interface RecentPlace { name: string; lat: number; lon: number; timeZone: string }
  const RECENT_KEY = 'scout.recent';
  const RECENT_KEPT = 8;
  const RECENT_SHOWN = 5;
  let recentPlaces: RecentPlace[] = [];
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    if (Array.isArray(raw)) {
      recentPlaces = raw
        .filter((r) => r && typeof r.name === 'string' && Number.isFinite(r.lat) && Number.isFinite(r.lon))
        .slice(0, RECENT_KEPT);
    }
  } catch {
    /* storage blocked or garbled: start empty */
  }
  function rememberRecent() {
    if (!centre || !label.name) return;
    const here = { name: label.name, lat: centre.lat, lon: centre.lon, timeZone };
    const first = recentPlaces[0];
    if (first && first.name === here.name && Math.abs(first.lat - here.lat) < 1e-4 && Math.abs(first.lon - here.lon) < 1e-4) return;
    recentPlaces = [here, ...recentPlaces.filter((r) => r.name !== here.name)].slice(0, RECENT_KEPT);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(recentPlaces));
    } catch {
      /* private mode */
    }
  }

  /**
   * Proof photos that arrived on a link, waiting for somewhere to live.
   *
   * Issue #66: a link can carry proofs for a spot the person opening it has
   * never kept. `restore()` merges them in immediately when the spot is
   * already kept, but when it is not there is no notebook yet to hold them —
   * so they wait here and are folded into the very `addSpot` call that
   * keeps the place for the first time, rather than being silently dropped.
   */
  let pendingProofs: LightProof[] = [];

  /**
   * A past visit's own frame, overlaid on the current one as a second, dimmed
   * wedge — issue #60. "Shoot it again, better light" only means something if
   * the original composition is a thing you can actually line the camera back
   * up against, not something held in memory.
   *
   * Session-only, deliberately: it is a visual aid for the return trip you are
   * on right now, not a fact about the spot worth persisting into `localStorage`
   * — the next time this spot is opened it starts un-ghosted, same as the
   * Colour Grading wheel cluster's own `showGlobal` in Style Match does for the
   * same reason. Cleared whenever the pin moves, since it was drawn from this
   * spot's own coordinate and would misdescribe wherever it moved to.
   */
  let ghostFrame: SpotFrame | null = null;

  /**
   * A spot's own surveys — issue #50. Held separately from `SavedSpot` itself
   * rather than as one more field on it: a raster can run to `MAX_UPLOAD_BYTES`
   * and `keptSpots` is serialised into `localStorage` on every edit, which a
   * megapixel-scale array has no business being part of. IndexedDB holds the
   * bytes; this is just this session's copy of whichever spot the pin is on.
   */
  let demUploads: StoredDem[] = [];
  let demUploadsKey = '';

  /**
   * Fetch the current spot's surveys from IndexedDB.
   *
   * Keyed on the coordinate itself, not on `keptHere()`: an upload made
   * before a spot was starred should still show up the moment the pin lands
   * back on it, the same way `loadSeeing` and `loadWeather` key on the raw
   * centre rather than on whether the place happens to be kept.
   */
  async function loadDemUploads() {
    if (!centre) {
      demUploads = [];
      demUploadsKey = '';
      return;
    }
    const key = `${centre.lat.toFixed(6)},${centre.lon.toFixed(6)}`;
    if (key === demUploadsKey) return;
    demUploadsKey = key;
    const at = centre;
    try {
      const uploads = await uploadsFor(at);
      if (centre?.lat !== at.lat || centre?.lon !== at.lon) return;
      demUploads = uploads;
    } catch {
      // Most likely private browsing, where IndexedDB either does not open or
      // is wiped on close — the global DEM still answers, so this fails quiet.
      if (centre?.lat === at.lat && centre?.lon === at.lon) demUploads = [];
    }
    // A new array reference is exactly what `ensureBlockers`' dedupe watches
    // for; the shadow cast itself is keyed on the sun's own position, which an
    // upload arriving does not move, so it needs telling directly.
    lastCast = null;
    invalidate({ shadows: true });
    renderNotebook();
  }

  function loadSpots() {
    try {
      keptSpots = readSpots(localStorage.getItem(SPOTS_KEY));
    } catch {
      keptSpots = []; // private mode: the list is simply never kept
    }
  }

  /**
   * Write the list back, and say whether it landed.
   *
   * It used to swallow the failure, which was fine while a spot was five
   * numbers. A notebook is not: someone who has just typed a paragraph and
   * linked three photographs has to be told when none of it was kept, or they
   * will find out by coming back to an empty spot next week. The list in memory
   * is left as it is either way — refusing the edit as well would lose the work
   * twice over.
   */
  function storeSpots(): boolean {
    try {
      localStorage.setItem(SPOTS_KEY, JSON.stringify(keptSpots));
      if (pushReady) syncPush(keptSpots);
      return true;
    } catch {
      return false; // out of quota, or private mode, where nothing is ever kept
    }
  }

  /** Store, and complain in the open if the browser would not have it. */
  function storeSpotsOrSay(): boolean {
    if (storeSpots()) return true;
    notify('Couldn’t keep that. This browser’s storage is full.');
    return false;
  }

  /** Reflect whether *this* spot is one of the kept ones. */
  function renderStar() {
    const star = $<HTMLButtonElement>('star');
    star.hidden = !centre;
    // Share sits beside it and needs a place for the same reason.
    $<HTMLButtonElement>('share-button').hidden = !centre;
    if (!centre) {
      closeShare();
      return;
    }
    const kept = indexOfSpot(keptSpots, centre) !== -1;
    star.setAttribute('aria-pressed', String(kept));
    star.title = kept ? 'Kept. Press to forget' : 'Keep this spot';
  }

  // Issue #142: kept-spot notifications. `pushReady` once this device has
  // said whether it's subscribed.
  if (PUSH) void pushOn().then((on) => { pushEnabled = on; pushReady = true; if (on) syncPush(keptSpots); renderKept(); });
  function renderPush() {
    const row = $<HTMLElement>('kept-push');
    row.hidden = !PUSH || !pushReady || keptSpots.length === 0;
    const btn = $<HTMLButtonElement>('kept-push-btn');
    btn.textContent = pushEnabled ? 'Telling you when one reads lit' : 'Tell me when one reads lit';
    btn.setAttribute('aria-pressed', String(pushEnabled));
    $<HTMLElement>('kept-push-test').hidden = !pushEnabled;
  }
  const bellIcon = '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>';
  on('kept-push-btn', 'click', async () => {
    const say = $('kept-push-say');
    say.textContent = '';
    try {
      if (pushEnabled) { await disablePush(); pushEnabled = false; }
      else {
        const problem = await enablePush(keptSpots);
        pushEnabled = !problem;
        say.textContent = problem ?? 'About two hours before golden hour, when the sky reads lit. Never more than once a day a spot.';
      }
    } catch (err) {
      console.warn('[scout] notifications', err);
      say.textContent = 'This browser wouldn’t turn them on.';
    }
    renderKept();
  });
  on('kept-push-test', 'click', async () => {
    $('kept-push-say').textContent = (await testPush()) ? 'Sent. It should arrive in a moment.' : 'The Mac couldn’t send it.';
  });

  /** One request for every kept spot's next good light, from the Mac's cache,
   *  which never calls the forecast for a spot read in the last three hours.
   *  The published build has no Mac to ask (#171). Quiet when it fails. */
  function askKeptLights() {
    if (STATIC) return;
    fetch('/api/scout/next-light', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ spots: lightSpots(keptSpots, deviceZone) }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`next light ${r.status}`))))
      .then((answer: { lights?: Record<string, NextLight | null> }) => {
        if (!answer?.lights || typeof answer.lights !== 'object') return;
        keptLights = { ...keptLights, ...answer.lights };
        renderKept();
      })
      .catch((err) => console.warn('[scout] next light', err));
  }

  /** The 40 px picture at a kept row's leading edge: its first reference
   *  photo, or a satellite crop at the pin. The box holds its size, so the
   *  row doesn't move when the picture arrives; a failed one stays the box. */
  function keptPicture(spot: SavedSpot, key: string): HTMLElement {
    const box = document.createElement('span');
    box.className = 'kept-pic';
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.addEventListener('error', () => img.remove());
    const show = (url: string | null | undefined) => {
      if (!url) return;
      img.src = url;
      box.append(img);
    };
    const photo = spot.photos?.[0]?.url;
    if (photo) show(photo);
    else if (knownPicture(key) !== undefined) show(knownPicture(key));
    else void satellitePicture(key, spot.lat, spot.lon).then(show);
    return box;
  }

  function renderKept() {
    renderPush();
    const box = $<HTMLElement>('kept');
    const list = $<HTMLElement>('kept-list');
    // Only while the field is empty: with a query typed, the results below are
    // what you asked for and this would be arguing with them.
    // Places opened lately, less any already kept: kept wins, being the one
    // you chose to keep.
    const recents = recentPlaces.filter((r) => indexOfSpot(keptSpots, r) === -1).slice(0, RECENT_SHOWN);
    const empty = !searchBox.query() && searchBox.isOpen();
    const canLocate = 'geolocation' in navigator;
    $<HTMLElement>('locate-row').hidden = !empty || !canLocate;
    // With a place in the field, the row folds into an icon at its end.
    $<HTMLElement>('locate-icon').hidden = empty || !searchBox.isOpen() || !canLocate;
    const wanted = (keptSpots.length > 0 || recents.length > 0) && empty;
    box.hidden = !wanted;
    // Once per open of the list, not on every render.
    if (!wanted || keptSpots.length === 0) keptAsked = false;
    else if (!keptAsked) {
      keptAsked = true;
      askKeptLights();
    }
    if (!wanted) return;
    $<HTMLElement>('kept-head').hidden = keptSpots.length === 0;
    list.hidden = keptSpots.length === 0;
    $<HTMLElement>('recent-head').hidden = recents.length === 0;
    const recentList = $<HTMLElement>('recent-list');
    recentList.hidden = recents.length === 0;
    recentList.replaceChildren(
      ...recents.map((place) => {
        const li = document.createElement('li');
        li.dataset.recent = String(recentPlaces.indexOf(place));
        const body = document.createElement('span');
        body.className = 'result-body';
        const name = document.createElement('span');
        name.className = 'nm';
        name.textContent = place.name;
        body.append(name);
        li.append(body);
        return li;
      }),
    );

    // Spots with a lit sunrise or sunset to come first, soonest at the top;
    // the rest in kept order. `data-spot` stays the index into keptSpots.
    const now = Date.now();
    const keys = keptSpots.map((spot) => spotKey(spot.lat, spot.lon));
    const lights = keys.map((key) => {
      const light = keptLights[key];
      return light && light.when > now ? light : null;
    });
    list.replaceChildren(
      ...keptOrder(lights).map((index) => {
        const spot = keptSpots[index];
        const light = lights[index];
        const li = document.createElement('li');
        li.dataset.spot = String(index);
        li.append(keptPicture(spot, keys[index]));

        const body = document.createElement('span');
        body.className = 'result-body';

        const name = document.createElement('span');
        name.className = 'nm';
        name.textContent = spot.name;
        body.append(name);

        const detail = document.createElement('span');
        detail.className = 'dt';
        // The lens and the note are why you kept it. Reading the coordinate
        // back tells you nothing you did not know from the name. With a next
        // good light, it leads, and the coordinate goes.
        detail.textContent = [
          light ? lightWords(light, spot.timeZone || deviceZone, now) : '',
          spot.frame ? describeFrame(spot.frame) : light ? '' : formatCoords({ lat: spot.lat, lon: spot.lon }),
          spot.note?.split('\n')[0],
        ]
          .filter(Boolean)
          .join(' · ');
        body.append(detail);
        li.append(body);

        // S8: the way there, in this device's own maps (lib/scout/directions.ts).
        const go = document.createElement('a');
        go.className = 'dir-spot';
        go.href = directionsUrl(spot, onApple(navigator.userAgent));
        go.target = '_blank';
        go.rel = 'noopener';
        go.textContent = 'Directions';
        go.setAttribute('aria-label', `Directions to ${spot.name}`);
        li.append(go);

        if (PUSH && pushEnabled) {
          const bell = document.createElement('button');
          bell.type = 'button';
          bell.className = 'bell-spot';
          bell.dataset.bell = String(index);
          const on = !isMuted(spot);
          bell.setAttribute('aria-pressed', String(on));
          bell.title = on ? `Notifications on for ${spot.name}. Press to mute` : `Muted. Press to hear about ${spot.name}`;
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('viewBox', '0 0 24 24');
          svg.setAttribute('aria-hidden', 'true');
          for (const d of bellIcon.match(/d="[^"]+"/g) ?? []) {
            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            path.setAttribute('d', d.slice(3, -1));
            svg.append(path);
          }
          bell.append(svg);
          li.append(bell);
        }

        const drop = document.createElement('button');
        drop.type = 'button';
        drop.className = 'drop-spot';
        drop.dataset.drop = String(index);
        drop.textContent = '×';
        drop.title = `Forget ${spot.name}`;
        li.append(drop);
        return li;
      }),
    );
  }

  /* ── The month, hour by hour ─────────────────────────────────────────── */

  /**
   * Put the page on a given instant.
   *
   * Two scales meet here and they do not agree. The grid's columns are the
   * local clock; the slider counts minutes from **solar** midnight, which at
   * Edinburgh in August is about 01:19 — so clicking 19:00 and calling
   * `setMinute(1140)` landed the page on 20:15. Worse, the two scales disagree
   * about which *day* an instant belongs to: local 00:30 falls in the solar day
   * that began the previous afternoon. So the date is corrected from the
   * instant rather than taken from the row, which is why this can step a day.
   */
  function goToInstant(instant: Date) {
    // A jump is a hand on the clock: left following, the ten-second tick
    // pulled the page straight back to now (and to today).
    handsOnTheClock();
    let iso = isoDateIn(instant, timeZone);
    setDate(iso);
    for (let pass = 0; pass < 3; pass++) {
      if (!day) return;
      const delta = Math.round((instant.getTime() - day.dayStart.getTime()) / 60_000);
      if (delta >= 0 && delta <= MINUTES_PER_DAY) {
        setMinute(delta);
        // So the address bar names the moment jumped to, not the one before.
        save();
        return;
      }
      iso = shiftIsoDate(iso, delta < 0 ? -1 : 1);
      setDate(iso);
    }
  }

  // Built on first open rather than at page load — see `on('open-month', …)`
  // below, its only caller. Memoized on the promise itself so a second click
  // while the module is still loading does not start a second import.
  let monthSheetPromise: Promise<MonthGridView> | null = null;
  function ensureMonthSheet(): Promise<MonthGridView> {
    monthSheetPromise ??= import('./month-grid').then(({ createMonthGrid }) =>
      createMonthGrid({
        centre: () => centre,
        isoDate: () => isoDate,
        timeZone: () => timeZone,
        lightAt: (instant) => {
          if (!weather) return null;
          const hour = hourAt(weather, instant);
          return hour ? directLightFractionFor(hour) : null;
        },
        currentInstant,
        goTo: goToInstant,
      }),
    );
    return monthSheetPromise;
  }

  /* ── The alignment finder ───────────────────────────────────────────────
     "On what dates does the sun go behind that?" — the sightline ring picks
     the bearing, and the height it has to reach is the same merged profile the
     pin's own day is built from rather than the flat horizon every other
     planner matches against. */

  /**
   * What stands on a bearing, and what that reading rests on.
   *
   * The number is `obstructionAt` over the merged skyline, which is the one
   * thing on this page that owns "what blocks the sun in that direction" — the
   * spot's own day is computed from the same profile, so the two cannot
   * disagree about a ridge.
   *
   * Where the ring's own target sits at a different height from the profile,
   * that difference is *reported* rather than resolved. It means something
   * nearer or taller hides the sun first, which is exactly what the person who
   * dropped the ring on a summit needs to be told.
   */
  function alignHorizon(bearing: number): HorizonReading | null {
    if (!skyline) return null;
    const deg = obstructionAt(skyline, bearing);
    const field = terrainShadows?.state().field;
    const from = [
      skyline.considered
        ? `${skyline.considered} building${skyline.considered === 1 ? '' : 's'}`
        : 'no buildings',
      field ? 'the terrain' : 'no terrain loaded',
    ];
    const parts = [`the skyline stands ${deg.toFixed(1)}° up, from ${from.join(' and ')}.`];

    const targetDeg = sight?.targetAltitudeDeg;
    if (targetDeg != null) {
      if (deg - targetDeg > 0.2) {
        parts.push(
          `The ring’s own target reads ${targetDeg.toFixed(1)}° up, so something nearer or taller hides it first.`,
        );
      } else if (targetDeg - deg > 0.2) {
        parts.push(
          `The ring’s own target reads ${targetDeg.toFixed(1)}° up, but it’s past the end of the profile, so the sun may have to clear more than this.`,
        );
      }
    }
    return { deg, basis: parts.join(' ') };
  }

  const alignPanel: AlignmentPanel = lazyFoldPanel('fold-align', () =>
    import('./alignment-panel').then(({ createAlignmentPanel }) =>
      createAlignmentPanel({
        centre: () => centre,
        // Gated on the layer, not merely on the coordinate. `redrawEverything`
        // parks the ring half a radius due north the moment a place is chosen, so
        // the coordinate is almost never the sentinel — and due north is a
        // placeholder, not a thing anyone pointed at. Once the layer is on the ring
        // is visible on the map and draggable, which is what makes its bearing a
        // choice rather than a default.
        target: () =>
          shown.sight && !(target.lat === 0 && target.lon === 0)
            ? { lat: target.lat, lon: target.lon }
            : null,
        horizon: alignHorizon,
        timeZone: () => timeZone,
        from: () => day?.dayStart ?? new Date(),
        goTo: goToInstant,
        // Same fallback the "keep this spot" star already uses — a name if one
        // was found, otherwise the coordinates, never a blank LOCATION field.
        locationLabel: () => (centre ? label.name || formatCoords(centre) : ''),
      }),
    ),
  );

  /** The `#gap-data` script tag `scout.astro`'s frontmatter bakes — see the
   *  comment over it. Absent or malformed reads as no gaps, not an error:
   *  the panel then just says every colour is covered, which is wrong only
   *  in the sense that the true answer is unknown, and there is no page
   *  state that distinguishes "none missing" from "couldn't tell" worth
   *  building for a script tag that ships with every page. */
  function readGapData(): ColourGap[] {
    const raw = document.getElementById('gap-data')?.textContent;
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  const gapPanel = createGapPanel(readGapData(), {
    centre: () => centre,
    timeZone: () => timeZone,
    from: () => day?.dayStart ?? new Date(),
    goTo: goToInstant,
    // No bearing: a gap shoot has no target to look past, only the sky
    // overhead — the same reason `directLightFractionFor` alone (not
    // `horizonReading`) is what #67 checks against.
    fetchWeather: async () => {
      if (!centre) return null;
      if (STATIC) return fetchForecastDirect(centre.lat, centre.lon).catch(() => null);
      const query = new URLSearchParams({ lat: String(centre.lat), lon: String(centre.lon) });
      const data = await fetch(`/api/scout/weather?${query}`).then((response) => response.json());
      return data.ok ? (data.report ?? null) : null;
    },
  });

  // Issue #71. No `STATIC` fallback the way weather/gaps get one:
  // `tide-client.ts` needs a paid key that must never reach the browser, so a
  // published build with no server behind it has no honest way to ask at
  // all, and `fetchTide` returning null there is what tells the panel to
  // stay quiet rather than fail loudly — the same shape `loadSeeing` already
  // uses for a different network dependency this build cannot reach.
  // Follows the page's date, like the Milky Way core; built on first open.
  const meteorPanel: MeteorPanel = lazyFoldPanel('fold-meteor', () =>
    import('./meteor-panel').then(({ createMeteorPanel }) =>
      createMeteorPanel({
        centre: () => centre,
        lightPollutionZone: () =>
          centre && lightPollutionField ? lightPollutionZoneAt(lightPollutionField, centre.lon, centre.lat) : null,
        day: () => day?.dayStart ?? new Date(),
        timeZone: () => timeZone,
        goTo: goToInstant,
      }),
    ),
  );

  const tidePanel = createTidePanel({
    centre: () => centre,
    isoDate: () => isoDate,
    dayStart: () => day?.dayStart ?? null,
    timeZone: () => timeZone,
    goTo: goToInstant,
    fetchTide: async (lat, lon, date) => {
      if (STATIC) return null;
      const query = new URLSearchParams({ lat: String(lat), lon: String(lon), date });
      const response = await fetch(`/api/scout/tide?${query}`);
      return (await response.json()) as TideApiResponse;
    },
  });

  /** The forecast pair for a kept spot's own bearing — same branch
   *  `loadWeather` takes for the pin on screen, just addressed to a spot
   *  that may not be the one currently centred. */
  async function fetchGoTonightPair(spot: SavedSpot): Promise<GoTonightPair> {
    if (!spot.frame) return { pin: null, gate: null };
    const distanceM = horizonSampleDistanceM();
    if (STATIC) {
      const pair = await fetchHorizonPairDirect(spot.lat, spot.lon, spot.frame.bearing, distanceM);
      return { pin: pair.pin, gate: pair.gate };
    }
    const query = new URLSearchParams({
      lat: String(spot.lat),
      lon: String(spot.lon),
      bearing: spot.frame.bearing.toFixed(2),
      gateKm: (distanceM / 1000).toFixed(0),
    });
    const data = await fetch(`/api/scout/weather?${query}`).then((response) => response.json());
    if (!data.ok) return { pin: null, gate: null };
    return { pin: data.report ?? null, gate: data.gate ?? null };
  }

  const goTonightPanel: GoTonightPanel = lazyFoldPanel('fold-tonight', () =>
    import('./go-tonight-panel').then(({ createGoTonightPanel }) =>
      createGoTonightPanel({
        keptSpots: () => keptSpots,
        from: () => day?.dayStart ?? new Date(),
        fetchPair: fetchGoTonightPair,
        // The same path a `kept-list` row takes, so a spot reached from "go
        // tonight" behaves exactly like one reached by picking it directly.
        goToSpot: (spot) => {
          setCentre(
            { name: spot.name, detail: '', lat: spot.lat, lon: spot.lon, kind: 'kept', timeZone: spot.timeZone || timeZone },
            { refit: true },
          );
          if (spot.radiusKm) setRadius(spot.radiusKm, { refit: true });
        },
        goToInstant,
      }),
    ),
  );

  const auroraPanel: AuroraPanel = lazyFoldPanel('fold-aurora', () =>
    import('./aurora-panel').then(({ createAuroraPanel }) =>
      createAuroraPanel({
        centre: () => centre,
        lightPollutionZone: () =>
          centre && lightPollutionField ? lightPollutionZoneAt(lightPollutionField, centre.lon, centre.lat) : null,
        // Always the live forecast, never the historical read `weather` on the
        // page can hold for a past date — see the panel's own note on why this
        // reading is only ever about right now, regardless of the date picker.
        fetchWeather: async () => {
          const at = centre;
          if (!at) return null;
          if (STATIC) return fetchForecastDirect(at.lat, at.lon).catch(() => null);
          const query = new URLSearchParams({ lat: String(at.lat), lon: String(at.lon) });
          const data = await fetch(`/api/scout/weather?${query}`).then((response) => response.json());
          return data.ok ? (data.report ?? null) : null;
        },
        fetchSpaceWeather: async () => {
          if (STATIC) return fetchSpaceWeatherDirect().catch(() => null);
          const data = await fetch('/api/scout/aurora').then((response) => response.json());
          return data.ok ? (data.reading ?? null) : null;
        },
      }),
    ),
  );

  // No external methods at all — sweep-export owns `#fold-sweep` outright and
  // wires its own buttons once built, so deferral needs nothing more than
  // waiting for the fold's first open.
  {
    const fold = $<HTMLDetailsElement>('fold-sweep');
    let started = false;
    fold.addEventListener('toggle', () => {
      if (started || !fold.open) return;
      started = true;
      void import('./sweep-export').then(({ createSweepExport }) => {
        createSweepExport({
          canvas: () => map?.getCanvas() ?? null,
          // Same signal the PNG export already trusts for a complete, not
          // half-drawn, frame.
          waitForFrame: () =>
            new Promise<void>((resolve) => {
              if (!map) {
                resolve();
                return;
              }
              map.once('idle', () => resolve());
              map.triggerRepaint();
            }),
          goToInstant,
          dayStart: () => day?.dayStart ?? new Date(),
          now: () => currentInstant() ?? new Date(),
          locationLabel: () => (centre ? label.name || formatCoords(centre) : ''),
        });
      });
    });
  }

  createOfflineWarm({
    centre: () => centre,
    radiusKm: () => radiusKm,
  });

  const planPanel = createPlanPanel({
    day: () => day,
    keptSpots: () => keptSpots,
    isoDate: () => isoDate,
    timeZone: () => timeZone,
    buildingsShown: () => shown.buildings,
    shadowStats: () => shadowStats,
    dayLightAt,
    planSource: () => map?.getSource(PLAN_SOURCE) as GeoJSONSource | undefined,
    toClipboard,
  });

  on('open-month', 'click', () => {
    // The share menu is where the button lives, and leaving it standing under
    // a full-screen sheet means finding it still open on the way back out.
    // The button goes with the menu, so focus waits on the share button:
    // that's where the grid (data-modal) hands it back.
    closeShare({ refocus: true });
    void ensureMonthSheet().then((sheet) => sheet.open());
  });

  /* ── The live camera AR overlay ───────────────────────────────────────
     Issue #72. Sun, moon and core positions here are computed for the real
     "now" rather than read off `day.samples[minute]` or `coreAim` — a phone
     held up to the sky is asking what is really out there, not what the
     slider is simulating, and those two are the same instant only when
     nobody has touched the date picker. See `ar-camera.ts` for why the aim
     itself comes from the device's live compass rather than `lens.bearing`. */
  // Built on first open — `ar-camera.ts` is the single largest secondary
  // panel, and unlike the fold-gated panels above it is a full-screen
  // overlay behind a plain button, not a `<details>`. `arViewLoaded` is read
  // directly by `frameChanged()`'s `.refresh()` call below: before the
  // camera has ever been opened there is no marker on screen to refresh, so
  // a null there is exactly the right no-op.
  let arViewPromise: Promise<ArCameraView> | null = null;
  let arViewLoaded: ArCameraView | null = null;
  function ensureArView(): Promise<ArCameraView> {
    arViewPromise ??= import('./ar-camera').then(({ createArCamera }) => {
      const view = createArCamera({
        fov: currentFov,
        sun: () => {
          if (!centre) return null;
          const s = sunPosition(centre.lat, centre.lon, new Date());
          return s.altitude > SUN_ALTITUDE.sunrise ? s : null;
        },
        moon: () => {
          if (!centre) return null;
          const m = moonPosition(centre.lat, centre.lon, new Date());
          return m.altitude > MOONRISE_ALTITUDE ? m : null;
        },
        core: () => {
          if (!centre) return null;
          const c = corePosition(centre.lat, centre.lon, new Date());
          return c.altitude > CORE_RISE_ALTITUDE ? c : null;
        },
      });
      arViewLoaded = view;
      return view;
    });
    return arViewPromise;
  }
  on('ar-open', 'click', () => void ensureArView().then((view) => view.open()));
  // It needs a compass and a rear camera, which a Mac has neither of: offer it
  // only on touch devices, where it can work.
  $<HTMLElement>('ar-open').hidden = navigator.maxTouchPoints === 0;

  /* ── The notebook ───────────────────────────────────────────────────────
     Everything you worked out at a spot that the arithmetic cannot: the note,
     the lens it was kept with, and the photographs that sent you there. Only
     for a kept spot, because there is nowhere else to put it. */

  function keptHere(): SavedSpot | null {
    if (!centre) return null;
    const index = indexOfSpot(keptSpots, centre);
    return index === -1 ? null : keptSpots[index];
  }

  function renderNotebook() {
    const fold = $<HTMLDetailsElement>('fold-note');
    const spot = keptHere();
    fold.hidden = !spot;
    if (!spot) return;

    const text = $<HTMLTextAreaElement>('note-text');
    // Never while it is being typed in: replacing the value under the cursor
    // moves the caret to the end mid-sentence.
    if (document.activeElement !== text) text.value = spot.note ?? '';

    $('note-kept').textContent = spot.frame
      ? `Kept with ${describeFrame(spot.frame)}${spot.slabHeightM ? ` · ${spot.slabHeightM} m monolith` : ''}`
      : 'No lens kept here yet. Press the star again to keep this frame.';

    const photos = spot.photos ?? [];
    $('note-photos').replaceChildren(
      ...photos.map((photo, index) => {
        const li = document.createElement('li');

        const img = document.createElement('img');
        img.src = photo.url;
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        li.append(img);

        const credit = document.createElement('span');
        credit.className = 'cr';
        const link = document.createElement('a');
        link.href = photo.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        // A photograph with no credit says so. It is still a link you saved,
        // and calling it "Untitled" would be inventing an attribution.
        link.textContent = photo.credit ?? 'Uncredited link';
        credit.append(link);
        if (photo.licence) credit.append(document.createTextNode(` · ${photo.licence}`));
        li.append(credit);

        const drop = document.createElement('button');
        drop.type = 'button';
        drop.className = 'drop-photo';
        drop.dataset.photo = String(index);
        drop.textContent = '×';
        drop.title = 'Remove this reference';
        li.append(drop);
        return li;
      }),
    );

    $<HTMLInputElement>('note-url').disabled = photos.length >= MAX_PHOTOS;
    $('note-say').textContent =
      photos.length >= MAX_PHOTOS ? `That’s ${MAX_PHOTOS} references. Remove one to add another.` : '';

    renderProofs(spot);
    renderVisits(spot);
    renderDemUploads();
    void renderSkyCheck(spot);
  }

  /* Issue #143: was Scout right here? Readings it gave for this kept spot,
     checked against the archive's photos from within a kilometre, near that
     sunrise or sunset. Mac-only: the photos' places are private. */
  let skyCheckFor = '';
  async function renderSkyCheck(spot: SavedSpot) {
    if (STATIC) return;
    const key = `${spot.lat},${spot.lon}`;
    if (skyCheckFor === key) return;
    skyCheckFor = key;
    const box = $<HTMLElement>('note-check');
    try {
      const data = await fetch(`/api/scout/sky-check?lat=${spot.lat}&lon=${spot.lon}`).then((r) => r.json());
      if (skyCheckFor !== key) return;
      box.hidden = !data.ok || !data.evenings?.length;
      if (box.hidden) return;
      $('note-check-lines').textContent = (data.lines as string[]).join('\n');
      $('note-check-list').replaceChildren(...(data.evenings as { reading: { iso: string; event: string; verdict: string; note: string }; sky: string; right: boolean; thumbs: string[] }[]).map((e) => {
        const li = document.createElement('li');
        const img = document.createElement('img');
        img.src = e.thumbs[0] ?? '';
        img.alt = '';
        img.loading = 'lazy';
        const said = document.createElement('span');
        said.className = e.right ? 'nc-said' : 'nc-said nc-miss';
        const day = new Date(`${e.reading.iso}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
        const b = document.createElement('b');
        b.textContent = `${day} ${e.reading.event}: said ${e.reading.verdict}, ${e.sky === 'colour' ? 'the sky had colour' : 'the sky was plain'}.`;
        said.append(b, ` ${e.reading.note}`);
        li.append(img, said);
        return li;
      }));
    } catch {
      box.hidden = true;
    }
  }

  /** Issue #143: keep what Scout says about a kept spot's coming sky. */
  function recordSkyReadings(readings: { iso: string; event: SkyEvent; when: number; verdict: string; note: string }[]) {
    const spot = keptHere();
    if (STATIC || !spot) return;
    const coming = readings.filter((r) => r.verdict !== 'unknown' && r.when > Date.now());
    if (!coming.length) return;
    void fetch('/api/scout/sky-check', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lat: spot.lat, lon: spot.lon, readings: coming }),
    }).catch(() => {});
  }

  /**
   * Crowd-verified light — issue #66. Each proof is shown beside Scout's
   * own computed geometry for the instant it claims, a cross-check rather
   * than a verification (see `proof-check.ts` for why that distinction is
   * the whole point).
   */
  function renderProofs(spot: SavedSpot) {
    const proofs = spot.proofs ?? [];
    $('proof-list').replaceChildren(
      ...proofs.map((proof, index) => {
        const li = document.createElement('li');

        const img = document.createElement('img');
        img.src = proof.url;
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        li.append(img);

        const body = document.createElement('span');
        body.className = 'cr';
        const claim = document.createElement('span');
        claim.className = 'proof-claim';
        claim.textContent = `“${proof.claim}” · ${new Date(proof.capturedAt).toLocaleString()}`;
        body.append(claim);
        const check = document.createElement('span');
        check.className = 'proof-check';
        check.textContent = crossCheckProof(spot, proof).note;
        body.append(document.createElement('br'), check);
        li.append(body);

        const drop = document.createElement('button');
        drop.type = 'button';
        drop.className = 'drop-photo';
        drop.dataset.proof = String(index);
        drop.textContent = '×';
        drop.title = 'Remove this proof';
        li.append(drop);
        return li;
      }),
    );

    $<HTMLButtonElement>('proof-add').disabled = proofs.length >= MAX_PROOFS;
    $('proof-say').textContent =
      proofs.length >= MAX_PROOFS ? `That’s ${MAX_PROOFS} proofs. Remove one to add another.` : '';
    $<HTMLButtonElement>('proof-copy-link').disabled = proofs.length === 0;
  }

  /**
   * The visit log and, if the current plan has anything to compare against,
   * which past trip it most resembles.
   *
   * Issue #45. Split from `renderNotebook` because it has its own question
   * to answer — not "what does this spot's notebook say" but "has this
   * exact light happened here before, and how did it go".
   */
  function renderVisits(spot: SavedSpot) {
    const matchEl = $<HTMLElement>('visit-match');
    const sun = current();
    const match = sun ? closestVisit(spot.visits, sun.altitude, sun.azimuth) : null;
    matchEl.hidden = !match;
    if (match) matchEl.textContent = match.note;

    $('visit-list').replaceChildren(
      ...(spot.visits ?? []).map((visit, index) => {
        const li = document.createElement('li');

        const date = document.createElement('span');
        date.className = 'visit-date';
        date.textContent = formatVisitDate(visit.at);
        li.append(date);

        const detail = document.createElement('span');
        detail.className = 'visit-detail';
        const conditions = [visit.weather, visit.cloud].filter(Boolean).join(', ');
        detail.textContent =
          `Sun ${visit.sunAltitude.toFixed(0)}° ${bearingLabel(visit.sunAzimuth)}` +
          (conditions ? ` · ${conditions}` : '') +
          (visit.outcome ? ` · ${visit.outcome}` : '');
        li.append(detail);

        // Issue #60. Only offered where there is a frame to show — a visit
        // logged before this change carries none, and ghosting nothing would
        // be a button that quietly did nothing when pressed.
        if (visit.frame) {
          const ghost = document.createElement('button');
          ghost.type = 'button';
          ghost.className = 'ghost-visit';
          ghost.dataset.ghost = String(index);
          ghost.textContent = '◫';
          const isGhosted = ghostFrame === visit.frame;
          ghost.setAttribute('aria-pressed', String(isGhosted));
          ghost.title = isGhosted
            ? 'Stop overlaying this frame'
            : `Show this frame on the map (${describeFrame(visit.frame)})`;
          li.append(ghost);
        }

        // The photo this visit reconstructed, if it was logged that way —
        // issue #75. `/#photo=` is the same deep-link hash the lightbox
        // already opens itself to (`index.astro`'s own load-time check).
        if (visit.archivePhotoId) {
          const link = document.createElement('a');
          link.className = 'visit-photo-link';
          link.href = `/#photo=${visit.archivePhotoId}`;
          link.target = '_blank';
          link.title = 'Open the photo this visit reconstructs';
          link.textContent = '▣';
          li.append(link);
        }

        const drop = document.createElement('button');
        drop.type = 'button';
        drop.className = 'drop-visit';
        drop.dataset.visit = String(index);
        drop.textContent = '×';
        drop.title = 'Remove this visit';
        li.append(drop);
        return li;
      }),
    );
  }

  /**
   * The surveys uploaded for this spot — issue #50.
   *
   * Listed the same shape as the visit log beside it: a line describing what
   * it covers, a button to drop it. There is nothing here to mark as "the
   * active one", because `elevationWithOverride` does not choose between
   * uploads — every survey for this spot is checked, in the order they were
   * added, and the first that covers the point being sampled answers.
   */
  function renderDemUploads() {
    $('dem-kept').textContent = demUploads.length
      ? `${demUploads.length} survey${demUploads.length === 1 ? '' : 's'} on record here, sharper than the free terrain wherever they reach.`
      : 'No survey uploaded here, so shadows and the dome use the free global terrain.';

    $('dem-list').replaceChildren(
      ...demUploads.map((upload) => {
        const li = document.createElement('li');

        const name = document.createElement('span');
        name.className = 'visit-date';
        name.textContent = upload.filename;
        li.append(name);

        const detail = document.createElement('span');
        detail.className = 'visit-detail';
        const megabytes = (upload.width * upload.height * 4) / (1024 * 1024);
        detail.textContent = `${upload.width}×${upload.height} · ${formatStorage(megabytes)}`;
        li.append(detail);

        const drop = document.createElement('button');
        drop.type = 'button';
        drop.className = 'drop-visit';
        drop.dataset.dem = upload.id;
        drop.textContent = '×';
        drop.title = 'Remove this survey';
        li.append(drop);
        return li;
      }),
    );
  }

  /** Patch the kept spot under the pin, keeping the list's order. */
  function editSpot(patch: Partial<Omit<SavedSpot, 'lat' | 'lon'>>): boolean {
    if (!centre || !keptHere()) return false;
    keptSpots = updateSpot(keptSpots, centre, patch);
    return storeSpotsOrSay();
  }

  // Written on a pause rather than on a keystroke: `localStorage` is
  // synchronous, and serialising two dozen spots on every letter typed is work
  // done on the main thread between the key and the glyph.
  let noteTimer = 0;
  on('note-text', 'input', () => {
    clearTimeout(noteTimer);
    noteTimer = window.setTimeout(() => {
      const note = $<HTMLTextAreaElement>('note-text').value.trim();
      editSpot({ note: note || undefined });
      renderKept();
    }, 400);
  });
  on('note-text', 'blur', () => {
    clearTimeout(noteTimer);
    const note = $<HTMLTextAreaElement>('note-text').value.trim();
    editSpot({ note: note || undefined });
    renderKept();
  });

  function addReference() {
    const spot = keptHere();
    const field = $<HTMLInputElement>('note-url');
    const raw = field.value.trim();
    if (!spot || !raw) return;

    // Validated by the same reader that guards the stored list, so a link that
    // would be dropped on the way back in is refused on the way out — with a
    // reason, rather than by silently doing nothing.
    const photo = readPhoto({ url: raw, source: 'manual' });
    if (!photo) {
      $('note-say').textContent = 'That needs to be a full http or https link.';
      return;
    }

    const photos: SpotPhoto[] = spot.photos ?? [];
    if (photos.some((existing) => existing.url === photo.url)) {
      $('note-say').textContent = 'That one is already here.';
      return;
    }
    if (photos.length >= MAX_PHOTOS) return;

    if (editSpot({ photos: [...photos, photo] })) field.value = '';
    renderNotebook();
  }

  on('note-add', 'click', addReference);
  on('note-url', 'keydown', (event) => {
    if ((event as KeyboardEvent).key === 'Enter') {
      event.preventDefault();
      addReference();
    }
  });

  on('note-photos', 'click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-photo]');
    const spot = keptHere();
    if (!target || !spot?.photos) return;
    const index = Number(target.dataset.photo);
    const photos = spot.photos.filter((_, i) => i !== index);
    editSpot({ photos: photos.length ? photos : undefined });
    renderNotebook();
  });

  /**
   * A proof photo, from the form — issue #66.
   *
   * `readProof` is the same reader that guards a stored or shared proof, so
   * a claim that would be dropped on the way back in is refused here with a
   * reason instead of silently vanishing later.
   */
  function addProofFromForm() {
    const spot = keptHere();
    if (!spot || !centre) return;
    const urlField = $<HTMLInputElement>('proof-url');
    const whenField = $<HTMLInputElement>('proof-when');
    const claimField = $<HTMLInputElement>('proof-claim');

    const url = urlField.value.trim();
    const claim = claimField.value.trim();
    if (!url || !whenField.value || !claim) {
      $('proof-say').textContent = 'A photo link, when it was taken, and what it shows are all needed.';
      return;
    }
    // `datetime-local` carries no zone of its own — read as whichever the
    // browser is in, which is the submitter's own understanding of "when",
    // exactly as honest as anything a stranger's own claim can be.
    const capturedAt = new Date(whenField.value).getTime();
    if (!Number.isFinite(capturedAt)) {
      $('proof-say').textContent = 'That date and time did not parse.';
      return;
    }

    const proof = readProof({ url, capturedAt, claim });
    if (!proof) {
      $('proof-say').textContent = 'That needs to be a full http or https link, with a claim under 200 characters.';
      return;
    }
    if ((spot.proofs?.length ?? 0) >= MAX_PROOFS && !spot.proofs?.some((p) => p.url === proof.url)) return;

    keptSpots = addProof(keptSpots, centre, proof);
    if (storeSpotsOrSay()) {
      urlField.value = '';
      whenField.value = '';
      claimField.value = '';
    }
    renderNotebook();
  }

  on('proof-add', 'click', addProofFromForm);

  on('proof-list', 'click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-proof]');
    const spot = keptHere();
    if (!target || !spot?.proofs) return;
    const index = Number(target.dataset.proof);
    const proofs = spot.proofs.filter((_, i) => i !== index);
    editSpot({ proofs: proofs.length ? proofs : undefined });
    renderNotebook();
  });

  /**
   * A link carrying this spot's proofs — separate from the address bar's
   * own live-synced link (`writeLink`), which stays short for the common
   * case of just sending someone a place. This one is asked for.
   */
  on('proof-copy-link', 'click', () => {
    const spot = keptHere();
    if (!centre || !spot?.proofs?.length) return;
    const query = encodeScoutLink({
      centre,
      name: label.name || undefined,
      timeZone,
      radiusKm,
      isoDate,
      minute,
      proofs: spot.proofs,
    });
    void toClipboard('proof-copy-link', `${location.origin}${location.pathname}?${query}`);
  });

  /**
   * Attach an archive photo when reconstructing a past visit — issue #75,
   * follow-up to #58. Rather than typing a past photo's date (and, on the
   * rare frame that carries one, coordinate) by hand, pick it here: its own
   * EXIF timestamp drives the slider straight to it via `goToInstant`, the
   * same "put the page on a given instant" primitive the month grid uses.
   * Same picker shape as Style Match's own reference strip
   * (`inspiration.astro`'s `renderAddRefStrip`).
   */
  interface ArchivePhotoChoice {
    id: string;
    avif: string;
    filename: string;
    capturedAt: string;
    location: LatLon | null;
  }
  let archivePhotoChoices: ArchivePhotoChoice[] = [];
  let pickedVisitPhoto: ArchivePhotoChoice | null = null;

  async function loadArchivePhotoChoices() {
    try {
      const res = await fetch('/api/photos');
      // Same "a static host's 404 page is a 200" trap `scout-api.ts` guards
      // against — this endpoint lives outside `/api/scout/`, so it is not
      // wrapped by `getScoutJson`, but the failure mode is identical.
      if (!(res.headers.get('content-type') || '').includes('json')) return;
      const data = await res.json();
      if (data.ok) archivePhotoChoices = data.photos ?? [];
    } catch {
      // No server, or offline — the picker simply stays unavailable.
    }
    $<HTMLButtonElement>('visit-photo-toggle').hidden = archivePhotoChoices.length === 0;
  }
  void loadArchivePhotoChoices();

  function renderVisitPhotoStrip() {
    $('visit-photo-strip').replaceChildren(
      ...archivePhotoChoices
        .filter((p) => p.id !== pickedVisitPhoto?.id)
        .map((p) => {
          const li = document.createElement('li');
          const pick = document.createElement('button');
          pick.type = 'button';
          pick.className = 'mx-addref-pick';
          pick.dataset.pick = p.id;
          pick.title = p.filename;
          const img = document.createElement('img');
          img.src = p.avif;
          img.alt = '';
          img.loading = 'lazy';
          pick.append(img);
          li.append(pick);
          return li;
        }),
    );
  }

  function renderVisitPhotoPicked() {
    const el = $<HTMLElement>('visit-photo-picked');
    if (!pickedVisitPhoto) {
      el.hidden = true;
      el.replaceChildren();
      return;
    }
    el.hidden = false;
    const img = document.createElement('img');
    img.src = pickedVisitPhoto.avif;
    img.alt = '';
    const label = document.createElement('span');
    label.textContent = `Reconstructing from ${pickedVisitPhoto.filename}`;
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'visit-photo-clear';
    clear.textContent = '×';
    clear.title = 'Detach this photo';
    el.replaceChildren(img, label, clear);
  }

  /** The manual half of `visit-log`'s own title text — "set it to a past
   *  photo's own capture time" — automated. */
  function applyVisitPhotoTime(choice: ArchivePhotoChoice) {
    const instant = new Date(choice.capturedAt);
    if (Number.isNaN(instant.getTime())) return;
    if (choice.location) setCentreCoordinates(choice.location);
    goToInstant(instant);
  }

  on('visit-photo-toggle', 'click', () => {
    const strip = $<HTMLElement>('visit-photo-strip');
    const open = strip.hidden;
    if (open) renderVisitPhotoStrip();
    strip.hidden = !open;
    $<HTMLButtonElement>('visit-photo-toggle').setAttribute('aria-expanded', String(open));
  });
  on('visit-photo-strip', 'click', (event) => {
    const btn = (event.target as HTMLElement).closest<HTMLElement>('[data-pick]');
    if (!btn) return;
    const choice = archivePhotoChoices.find((p) => p.id === btn.dataset.pick);
    if (!choice) return;
    pickedVisitPhoto = choice;
    applyVisitPhotoTime(choice);
    $<HTMLElement>('visit-photo-strip').hidden = true;
    $<HTMLButtonElement>('visit-photo-toggle').setAttribute('aria-expanded', 'false');
    renderVisitPhotoPicked();
  });
  on('visit-photo-picked', 'click', (event) => {
    if (!(event.target as HTMLElement).closest('.visit-photo-clear')) return;
    pickedVisitPhoto = null;
    renderVisitPhotoPicked();
  });

  /**
   * Snapshot the plan's own numbers for the date and hour on the slider, as
   * a logged visit.
   *
   * Everything but the outcome is read off state this page already computed
   * for the panel a moment ago — this is not a second measurement, it is the
   * first one written down. Sun position is the one thing a visit cannot be
   * logged without; the rest enriches it the way a photo or a frame enriches
   * the notebook, and is simply left off when it was not available.
   */
  on('visit-log', 'click', () => {
    const spot = keptHere();
    const sun = current();
    const instant = currentInstant();
    if (!centre || !spot || !sun || !instant) return;

    // The slider's own instant, not the moment the button was pressed — the
    // doc comment above has always said so, and issue #58 is the case where
    // the two genuinely differ: reconstructing a pinned photo means driving
    // the whole page to that photo's own past date first, then logging what
    // Scout now says about it. `Date.now()` here would have stamped a
    // reconstructed 2019 evening with today's date and silently discarded
    // the one fact that made the entry worth keeping.
    const visit: SpotVisit = { at: +instant, sunAltitude: sun.altitude, sunAzimuth: sun.azimuth };
    visit.moonFraction = moonIllumination(instant).fraction;

    if (weather) {
      const hour = hourAt(weather, instant);
      if (hour) {
        visit.weather = weatherCondition(hour.weatherCode).label;
        visit.cloud = cloudStructure(hour).note;
      }
    }

    const outcomeField = $<HTMLInputElement>('visit-outcome');
    const outcome = outcomeField.value.trim();
    if (outcome) visit.outcome = outcome.slice(0, MAX_OUTCOME);

    // The lens as it stands right now — issue #60. `spot.frame` only ever
    // holds the *current* aim, which a later visit can turn away from; a
    // visit that keeps its own frame is what lets a return trip overlay this
    // exact composition as a ghost even after the live frame has moved on.
    visit.frame = {
      sensor: lens.sensor,
      focalLengthMm: lens.focalLengthMm,
      orientation: lens.orientation,
      bearing: lens.bearing,
      tiltDeg: lens.tiltDeg,
    };

    if (pickedVisitPhoto) visit.archivePhotoId = pickedVisitPhoto.id;

    keptSpots = addVisit(keptSpots, centre, visit);
    if (storeSpotsOrSay()) {
      outcomeField.value = '';
      $('visit-say').textContent = '';
      pickedVisitPhoto = null;
      renderVisitPhotoPicked();
    }
    renderNotebook();
  });

  on('visit-list', 'click', (event) => {
    const el = event.target as HTMLElement;
    const spot = keptHere();
    if (!spot?.visits) return;

    const ghostBtn = el.closest<HTMLElement>('[data-ghost]');
    if (ghostBtn) {
      const visit = spot.visits[Number(ghostBtn.dataset.ghost)];
      // A second press of the same row's button switches it off — the map
      // reading no differently from turning the frame layer off any other way.
      ghostFrame = visit?.frame && ghostFrame !== visit.frame ? visit.frame : null;
      renderVisits(spot);
      drawFrame();
      return;
    }

    const target = el.closest<HTMLElement>('[data-visit]');
    if (!target) return;
    const index = Number(target.dataset.visit);
    if (ghostFrame && ghostFrame === spot.visits[index]?.frame) ghostFrame = null;
    const visits = spot.visits.filter((_, i) => i !== index);
    editSpot({ visits: visits.length ? visits : undefined });
    renderNotebook();
    drawFrame();
  });

  /**
   * Parse and store the chosen file — issue #50.
   *
   * The same refuse-rather-than-guess posture `dem-upload.ts` itself keeps:
   * every way this can fail (too large, not a GeoTIFF, not longitude and
   * latitude) already carries a stated reason as a `DemUploadError`, so this
   * has nothing to add beyond showing it.
   */
  async function addSurvey() {
    const say = $('dem-say');
    if (!centre || !keptHere()) return;
    const input = $<HTMLInputElement>('dem-file');
    const file = input.files?.[0];
    if (!file) {
      say.textContent = 'Choose a GeoTIFF file first.';
      return;
    }

    say.textContent = 'Reading…';
    const at = centre;
    try {
      const dem = await parseGeoTiffDem(await file.arrayBuffer());
      await saveUpload(at, file.name, dem, Date.now());
      if (centre?.lat !== at.lat || centre?.lon !== at.lon) return; // the pin moved while this was reading
      demUploads = await uploadsFor(at);
      demUploadsKey = `${at.lat.toFixed(6)},${at.lon.toFixed(6)}`;
      lastCast = null;
      invalidate({ shadows: true });
      input.value = '';
      say.textContent = '';
      renderDemUploads();
    } catch (err) {
      say.textContent = err instanceof DemUploadError ? err.message : 'Could not read that file.';
    }
  }

  on('dem-add', 'click', () => void addSurvey());

  on('dem-list', 'click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-dem]');
    if (!target?.dataset.dem || !centre) return;
    const id = target.dataset.dem;
    const at = centre;
    void removeUpload(id).then(() => {
      if (centre?.lat !== at.lat || centre?.lon !== at.lon) return;
      demUploads = demUploads.filter((upload) => upload.id !== id);
      lastCast = null;
      invalidate({ shadows: true });
      renderDemUploads();
    });
  });

  on('star', 'click', () => {
    if (!centre) return;
    if (indexOfSpot(keptSpots, centre) !== -1) {
      keptSpots = removeSpot(keptSpots, centre);
    } else {
      keptSpots = addSpot(keptSpots, {
        name: label.name || formatCoords(centre),
        lat: centre.lat,
        lon: centre.lon,
        timeZone,
        radiusKm,
        savedAt: Date.now(),
        // The lens goes in with the place. Half of what you worked out standing
        // here is where to point the camera, and that half used to be thrown
        // away the moment the pin moved. `addSpot` keeps an existing note and
        // photographs across this, so re-keeping a spot updates the aim without
        // costing the writing.
        frame: {
          sensor: lens.sensor,
          focalLengthMm: lens.focalLengthMm,
          orientation: lens.orientation,
          bearing: lens.bearing,
          tiltDeg: lens.tiltDeg,
        },
        // Only when there is a monolith to speak of: a height nobody set is a
        // default, and storing a default as a measurement is how a guess ends
        // up looking like a decision.
        slabHeightM: shown.monolith ? slab.heightM : undefined,
        // Issue #66 — a proof that arrived on this link before there was
        // anywhere to put it.
        proofs: pendingProofs.length ? pendingProofs : undefined,
      });
      pendingProofs = [];
    }
    storeSpotsOrSay();
    renderStar();
    renderKept();
    renderNotebook();
    planPanel.forgetUnkept();
    goTonightPanel.restate();
  });

  // Use my location: one fix, then the same path as a tapped first spot.
  // The row says how it is going in its own words; the icon has none, so a
  // failure there goes to the corner note.
  on('locate-row', 'click', () => locate());
  on('locate-icon', 'click', () => locate());
  function locate() {
    const row = $<HTMLButtonElement>('locate-row');
    const icon = $<HTMLButtonElement>('locate-icon');
    const say = $('locate-say');
    const fromRow = !row.hidden;
    row.disabled = icon.disabled = true;
    say.textContent = 'Finding you…';
    navigator.geolocation.getCurrentPosition(
      (position) => {
        row.disabled = icon.disabled = false;
        say.textContent = 'Use my location';
        const at = { lat: position.coords.latitude, lon: position.coords.longitude };
        searchBox.closeResults();
        searchBox.hide();
        setCentreCoordinates(at);
        map?.flyTo({ center: [at.lon, at.lat], zoom: Math.max(map.getZoom(), 14) });
      },
      () => {
        // Quiet, in place: the row says why, then goes back to normal.
        row.disabled = icon.disabled = false;
        if (!fromRow) {
          say.textContent = 'Use my location';
          notify('Location isn’t available');
          return;
        }
        say.textContent = 'Location isn’t available';
        setTimeout(() => (say.textContent = 'Use my location'), 4000);
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  }

  on('recent-list', 'click', (event) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-recent]');
    const place = row && recentPlaces[Number(row.dataset.recent)];
    if (!place) return;
    searchBox.setQuery(place.name);
    searchBox.closeResults();
    searchBox.hide();
    renderKept();
    setCentre(
      { name: place.name, detail: '', lat: place.lat, lon: place.lon, kind: 'kept', timeZone: place.timeZone || timeZone },
      { refit: true },
    );
  });

  on('kept-list', 'click', (event) => {
    const target = event.target as HTMLElement;
    // Directions opens the maps; the row stays where it is.
    if (target.closest('.dir-spot')) return;
    const bell = target.closest<HTMLElement>('[data-bell]');
    if (bell) {
      const spot = keptSpots[Number(bell.dataset.bell)];
      if (spot) toggleMuted(spot, keptSpots);
      renderKept();
      return;
    }
    const dropped = target.closest<HTMLElement>('[data-drop]');
    if (dropped) {
      const spot = keptSpots[Number(dropped.dataset.drop)];
      if (spot) {
        keptSpots = removeSpot(keptSpots, spot);
        storeSpots();
        renderStar();
        renderKept();
        planPanel.forgetUnkept();
        goTonightPanel.restate();
      }
      return;
    }
    const row = target.closest<HTMLElement>('[data-spot]');
    const spot = row && keptSpots[Number(row.dataset.spot)];
    if (!spot) return;
    searchBox.setQuery(spot.name);
    searchBox.closeResults();
    searchBox.hide();
    renderKept();
    // Straight down the same path a search result takes, so a kept spot and a
    // found one cannot behave differently.
    setCentre(
      {
        name: spot.name,
        detail: '',
        lat: spot.lat,
        lon: spot.lon,
        kind: 'kept',
        timeZone: spot.timeZone || timeZone,
      },
      { refit: true },
    );
    if (spot.radiusKm) setRadius(spot.radiusKm, { refit: true });
    restoreNotebook(spot);
  });

  /**
   * Put the camera back the way it was left.
   *
   * A spot restored to the right coordinate with the wrong lens is a worse
   * answer than one restored with none, because the wedge on the map looks
   * exactly as authoritative either way. The tilt is clamped to what the slider
   * can express so the control and the state cannot disagree — a stored +85°
   * with an input that stops at +80° would draw one frame and report another.
   */
  function restoreNotebook(spot: SavedSpot) {
    if (spot.frame) {
      const tiltInput = $<HTMLInputElement>('frame-tilt');
      const limit = { low: Number(tiltInput.min), high: Number(tiltInput.max) };
      lens.sensor = spot.frame.sensor;
      lens.focalLengthMm = spot.frame.focalLengthMm;
      lens.orientation = spot.frame.orientation;
      lens.bearing = Math.round(spot.frame.bearing);
      lens.tiltDeg = Math.round(Math.min(limit.high, Math.max(limit.low, spot.frame.tiltDeg)));

      $<HTMLSelectElement>('frame-sensor').value = lens.sensor;
      $<HTMLSelectElement>('frame-focal').value = String(lens.focalLengthMm);
      $<HTMLInputElement>('frame-bearing').value = String(lens.bearing);
      tiltInput.value = String(lens.tiltDeg);
      for (const button of $('frameorient').querySelectorAll('button')) {
        button.classList.toggle('on', button.dataset.orient === lens.orientation);
      }
      frameChanged();
    }

    if (spot.slabHeightM) {
      slab.heightM = spot.slabHeightM;
      $<HTMLInputElement>('slab-height').value = String(slab.heightM);
      $('slab-out').textContent = slabLabel(slab.heightM);
      drawSlab();
    }

    renderNotebook();
  }

  on('radius-button', 'click', () => {
    const box = $<HTMLElement>('radiusbox');
    box.hidden = !box.hidden;
    $('radius-button').setAttribute('aria-expanded', String(!box.hidden));
  });

  /* ── Radius ──────────────────────────────────────────────────────────── */

  const radiusInput = $<HTMLInputElement>('radius');

  function setRadius(km: number, { refit = false } = {}) {
    radiusKm = km;
    $('radius-out').textContent = formatDistance(km * 1000);
    drawRing();
    drawSun();
    drawMoon();
    domeStatic = null;
    invalidate({ dome: true });
    renderFacts();
    // The dome itself picks up the new radius through the invalidation
    // above, but Milky Way mode's zoom floor and pivot elevation were solved
    // for the *previous* radius and only get read again at mode entry — a
    // radius dragged larger while already inside the mode would otherwise
    // leave the pivot too low for the now-bigger dome's real pull-back,
    // which is exactly the underground-camera failure `nightConstraints()`
    // exists to prevent. Only worth doing while free-look is actually live.
    if (map && freeLookCleanup) {
      const { zoom: nightZoomFloor, pivotElevationM } = nightConstraints();
      map.setMinZoom(nightZoomFloor);
      map.setCenterElevation(pivotElevationM);
    }
    if (refit) frameRing();
    save();
  }

  // Live while dragging, reframed only on release: refitting the viewport on
  // every tick of the slider makes the map lurch under your thumb.
  radiusInput.addEventListener('input', () => setRadius(Number(radiusInput.value)));
  radiusInput.addEventListener('change', () => setRadius(Number(radiusInput.value), { refit: true }));

  /* ── Time controls ───────────────────────────────────────────────────── */

  /* A finger on the bar feels sunrise, golden hour's start and end, noon and
     sunset, and the bar holds on each from 7 minutes either side (Round 20,
     D8). Touch only: the mouse and the arrows go where they are sent. */
  let finger: Scrub | null = null;
  let moments: number[] = [];
  const dayMoments = (): number[] => {
    if (!day) return [];
    const at: number[] = [];
    for (const row of sunEventRows(day.times)) {
      if (row.key === 'sunrise' || row.key === 'solarNoon' || row.key === 'sunset') at.push(eventMinute(row.start) ?? NaN);
      if (row.key === 'goldenMorning' || row.key === 'goldenEvening') at.push(eventMinute(row.start) ?? NaN, eventMinute(row.end) ?? NaN);
    }
    return [...new Set(at.filter(Number.isFinite))].sort((a, b) => a - b);
  };
  timeInput.addEventListener('pointerdown', (event) => {
    finger = event.pointerType === 'touch' ? { minute, held: null } : null;
    if (finger) moments = dayMoments();
  });
  for (const type of ['pointerup', 'change', 'keydown']) timeInput.addEventListener(type, () => { finger = null; });

  timeInput.addEventListener('input', () => {
    scrubbing = true;
    handsOnTheClock();
    let next = Number(timeInput.value);
    if (finger) {
      const at = scrubTo(finger, next, moments);
      finger = at;
      if (at.minute !== next) timeInput.value = String(at.minute);
      if (at.tick) tick('moment');
      next = at.minute;
    }
    setMinute(next, { fromSlider: true });
  });


  /* ── Dragging the sun ──────────────────────────────────────────────────
     The second way to move time, and the direct one: put a finger on the sun
     where it is drawn and carry it round its own path. The strip in the sheet
     stays the precise instrument and the single-pointer alternative (WCAG 2.2
     2.5.7); this is the one that makes the ring feel like an object.

     Hit-testing uses `projectToScreen`, the same elevation-aware projection
     the star taps use, so the grab lands on the disc as drawn — lifted on the
     dome in 3D — and not on its shadow on the ground. While dragging, time
     follows the nearest point of the day's path to the finger, searched near
     the current minute first so the pre-dawn and post-dusk halves of the ring,
     which pass close to each other, cannot make the sun jump across the day. */
  const SUN_GRAB_RADIUS_PX = 34;
  let sunDrag: { id: number; path: Array<{ x: number; y: number } | null> } | null = null;

  const canvasPoint = (event: PointerEvent) => {
    const rect = map!.getCanvas().getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  function sunScreenPath(): Array<{ x: number; y: number } | null> {
    if (!day || !centre) return [];
    const radius = domeRadiusFor(radiusKm * 1000);
    return day.samples.map((sample) => {
      const at = domePosition(centre!, sample.azimuth, sample.altitude, radius);
      return projectToScreen(at.lon, at.lat, at.altitudeM);
    });
  }

  function nearestMinute(path: Array<{ x: number; y: number } | null>, x: number, y: number, from: number, to: number) {
    let best = -1;
    let bestSq = Infinity;
    for (let i = Math.max(0, from); i <= Math.min(path.length - 1, to); i++) {
      const p = path[i];
      if (!p) continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bestSq) { bestSq = d; best = i; }
    }
    return { minute: best, distance: Math.sqrt(bestSq) };
  }

  const mapEl = document.getElementById('map');
  mapEl?.addEventListener(
    'pointerdown',
    (event) => {
      if (!map || !day || !shown.sunPath || event.button > 0) return;
      const sun = current();
      if (!sun || sun.altitude <= -1) return;
      const here = canvasPoint(event);
      const path = sunScreenPath();
      const disc = path[minute];
      if (!disc || Math.hypot(disc.x - here.x, disc.y - here.y) > SUN_GRAB_RADIUS_PX) return;
      // Ours now: the map must not also start panning under the same finger.
      event.stopPropagation();
      event.preventDefault();
      map.dragPan.disable();
      map.touchZoomRotate.disable();
      mapEl.setPointerCapture(event.pointerId);
      mapEl.classList.add('sun-dragging');
      sunDrag = { id: event.pointerId, path };
      scrubbing = true;
      handsOnTheClock();
    },
    { capture: true },
  );
  mapEl?.addEventListener(
    'pointermove',
    (event) => {
      if (!sunDrag || event.pointerId !== sunDrag.id) {
        // With a mouse, hovering the disc says it can be picked up.
        if (!sunDrag && map && centre && event.pointerType === 'mouse') {
          const sun = current();
          const at = sun && sun.altitude > -1
            ? domePosition(centre, sun.azimuth, sun.altitude, domeRadiusFor(radiusKm * 1000))
            : null;
          const disc = at && projectToScreen(at.lon, at.lat, at.altitudeM);
          const here = canvasPoint(event);
          const grabbable = !!disc && shown.sunPath && Math.hypot(disc.x - here.x, disc.y - here.y) <= SUN_GRAB_RADIUS_PX;
          mapEl.classList.toggle('sun-grabbable', grabbable);
          // The circle cursor swells over the sun, the same "you can take
          // hold of this" it gives a button.
          document.getElementById('cursor-ring')?.classList.toggle('hover', grabbable);
        }
        return;
      }
      event.stopPropagation();
      const here = canvasPoint(event);
      const near = nearestMinute(sunDrag.path, here.x, here.y, minute - 90, minute + 90);
      const pick = near.distance < 90 ? near : nearestMinute(sunDrag.path, here.x, here.y, 0, sunDrag.path.length - 1);
      if (pick.minute >= 0) {
        scrubbing = true;
        setMinute(pick.minute);
      }
    },
    { capture: true },
  );
  const dropSun = (event: PointerEvent) => {
    if (!sunDrag || event.pointerId !== sunDrag.id || !map) return;
    sunDrag = null;
    map.dragPan.enable();
    map.touchZoomRotate.enable();
    mapEl?.classList.remove('sun-dragging');
    scheduleSettle();
  };
  mapEl?.addEventListener('pointerup', dropSun, { capture: true });
  mapEl?.addEventListener('pointercancel', dropSun, { capture: true });

  /* ── The keyboard ──────────────────────────────────────────────────────
     A time slider is a pointer instrument, and scrubbing to an exact minute
     with one is fiddly on a trackpad and worse on a touchscreen with a stylus.
     The arrows give the day a step you can count in, which is what you want
     when you are checking whether the sun clears a roofline at 18:12 or 18:13.

     Bound on the document rather than the slider so they work wherever you are
     on the page — except while typing, where an arrow key means something else
     entirely. */

  /**
   * Where a plain arrow takes the time: one step, stopping on sunrise, sunset,
   * the golden and blue hour edges and the pin's first and last sun, and a
   * minute at a time within twenty minutes of sunrise and sunset.
   */
  function arrowMinute(direction: number): number {
    if (!day) return minute + direction;
    const { stops, fineAround } = keyMoments(day.times, sunSpans);
    return stepTime(minute, direction, { stops, fineAround, coarse: ARROW_STEP_MINUTES });
  }

  /** An arrow's step away from sunrise and sunset: a minute, as it was. */
  const ARROW_STEP_MINUTES = 1;
  const ARROW_DIRECTION: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };

  const TIME_KEYS: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowDown: -1,
    ArrowUp: 1,
    PageDown: -60,
    PageUp: 60,
  };

  document.addEventListener('keydown', (event) => {
    if (!centre || !day) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    // Never steal a key from a field, and never from the slider itself, which
    // already moves on arrows and would otherwise move twice.
    //
    // `instanceof Element` rather than a cast: with nothing focused the target
    // is `document`, which has no `closest` and would throw here — taking the
    // whole handler down silently, so every shortcut simply stopped working.
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]')) {
      return;
    }

    const step = TIME_KEYS[event.key];
    if (step != null) {
      event.preventDefault();
      handsOnTheClock();
      // Shift makes the small step an hour and the big step four, so the whole
      // day is a few presses away without losing the minute underneath. The
      // small step stops on the day's key moments rather than passing them.
      setMinute(
        event.shiftKey || Math.abs(step) !== 1 ? minute + step * (event.shiftKey ? 60 : 1) : arrowMinute(step),
      );
      return;
    }

    if (event.key === 'Home' || event.key === 'End') {
      const times = day.times;
      const edge = eventMinute(event.key === 'Home' ? times.sunrise : times.sunset);
      if (edge != null) {
        event.preventDefault();
        handsOnTheClock();
        setMinute(edge);
      }
      return;
    }

    if (event.key === 'n' || event.key === 'N') {
      event.preventDefault();
      $<HTMLButtonElement>('chip-now').click();
      return;
    }

    // Space runs the day — but only when nothing is focused that space already
    // means something to. On a focused button space *is* the press, so binding
    // it here as well would toggle twice and land back where it started.
    if (event.key === ' ' || event.key === 'Spacebar') {
      if (target instanceof Element && target.closest('button, a, [role="button"]')) return;
      event.preventDefault();
      $<HTMLButtonElement>('chip-play').click();
    }
  });

  /* ── Following the clock ───────────────────────────────────────────────
     "Now" was a jump, not a state: it moved the slider once and then the page
     sat at a time that quietly became the past. For a tool you hold while
     standing in the street waiting for the light, that is the wrong shape —
     the thing you most want it to do is keep up.

     So Now is a mode. It follows the real minute until you touch the time
     yourself, and touching the time is exactly what leaves it: any scrub, jump
     or arrow key is a statement that you want to look at some *other* moment,
     and having the page drag you back would be maddening. */

  let following = false;
  let followTimer: ReturnType<typeof setInterval> | undefined;

  /**
   * You have taken hold of the time yourself.
   *
   * Both automatic claims on the clock — following the real minute, and playing
   * the day — mean the page is choosing the moment. Any scrub, jump or arrow
   * key says you want some *other* moment, and one that kept dragging you back
   * would be unusable. One helper, so a new time control cannot forget half of
   * it.
   */
  function handsOnTheClock() {
    setFollowing(false);
    setPlaying(false);
  }

  function setFollowing(next: boolean) {
    if (following === next) return;
    following = next;
    $('chip-now').classList.toggle('on', following);
    $('chip-now').setAttribute('aria-pressed', String(following));
    clearInterval(followTimer);
    // Every ten seconds, not every minute: a wall clock that turns over up to
    // fifty seconds late looks broken, and this costs nothing.
    if (following) followTimer = setInterval(tickToNow, 10_000);
  }

  function tickToNow() {
    if (!following || !centre) return;
    const today = todayHere();
    if (today !== isoDate) {
      // Midnight passed while we were watching.
      isoDate = today;
      rebuildDay();
      void loadWeather();
      return;
    }
    const target = minuteFor(new Date());
    if (target != null && target !== minute) setMinute(target);
  }

  /* ── Playing the day ───────────────────────────────────────────────────
     The one thing a sun tool should obviously do and this one could not: run
     the day and watch the shadows swing. Everything needed was already here —
     the frame-batched pipeline makes a minute cost about 0.2 ms — so this is a
     clock, not a rendering feature.

     A whole day in twenty-four seconds. Slower and you lose interest before
     noon; faster and the shadows stop reading as motion and start reading as
     flicker. */

  const PLAY_MINUTES_PER_SECOND = 60;
  /**
   * Longest step one frame may take, in real seconds.
   *
   * A backgrounded tab stops firing frames and then delivers one enormous
   * delta, which would fling the day forward by hours the moment you looked
   * back at it. Better to lose the time than to jump.
   */
  const PLAY_MAX_STEP_S = 0.25;

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  /** Someone who asked for less motion gets the day in steps, not a sweep. */
  const playStepMinutes = () => (reducedMotion?.matches ? 10 : 0);

  let playFrame = 0;
  let playLast = 0;
  /** Fractional minutes carried between frames, so slow steps are not lost. */
  let playCarry = 0;

  function setPlaying(next: boolean) {
    if (playing === next) return;
    playing = next;
    $('chip-play').classList.toggle('on', playing);
    $('chip-play').setAttribute('aria-pressed', String(playing));
    $('play-label').textContent = playing ? 'Pause' : 'Play';
    if (playing) {
      // Playing and following are both claims on the clock and only one can
      // hold — but *not* via `handsOnTheClock`, which would stop the playback
      // being started here.
      setFollowing(false);
      playLast = 0;
      playCarry = 0;
      playFrame = requestAnimationFrame(playTick);
    } else {
      cancelAnimationFrame(playFrame);
      playFrame = 0;
      scheduleSettle();
    }
  }

  function playTick(stamp: number) {
    if (!playing) return;
    playFrame = requestAnimationFrame(playTick);
    if (!day) return;

    if (!playLast) {
      playLast = stamp;
      return;
    }
    const elapsed = Math.min((stamp - playLast) / 1000, PLAY_MAX_STEP_S);
    playLast = stamp;

    playCarry += elapsed * PLAY_MINUTES_PER_SECOND;
    const step = playStepMinutes();
    // Below the step size nothing moves yet, so the carry keeps accumulating.
    if (playCarry < Math.max(1, step)) return;

    const advance = step ? Math.floor(playCarry / step) * step : Math.floor(playCarry);
    playCarry -= advance;

    // Round the day rather than stopping at midnight: the interesting part of
    // a summer day at 57°N is the two ends, and a loop shows them repeatedly.
    const next = minute + advance;
    setMinute(next > MINUTES_PER_DAY ? next - MINUTES_PER_DAY : next);
  }

  on('chip-play', 'click', () => {
    if (!centre || !day) return;
    setPlaying(!playing);
  });

  on('chip-now', 'click', () => {
    if (!centre) return;
    const today = todayHere();
    if (today !== isoDate) {
      isoDate = today;
      rebuildDay();
      void loadWeather();
      save();
      setFollowing(true);
      return;
    }
    const target = minuteFor(new Date());
    if (target != null) setMinute(target);
    // After `setMinute`, which stops following — this is the one caller that means it.
    setFollowing(true);
  });

  on('chip-today', 'click', () => setDate(todayHere()));
  on('day-back', 'click', () => setDate(shiftIsoDate(isoDate, -1)));
  on('day-forward', 'click', () => setDate(shiftIsoDate(isoDate, 1)));
  on('chip-date', 'click', () => {
    if ($<HTMLElement>('datesheet').hidden) openCalendar();
    else closeCalendar();
  });
  on('cal-back', 'click', () => {
    calMonth = shiftMonth(calMonth, -1);
    renderCalendar();
  });
  on('cal-forward', 'click', () => {
    calMonth = shiftMonth(calMonth, 1);
    renderCalendar();
  });
  $('datesheet').addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeCalendar();
      $('chip-date').focus();
    }
  });
  addEventListener('resize', closeCalendar);
  $('dock-body').addEventListener('scroll', closeCalendar, { passive: true });

  // A slider step is a minute, which is the right grain for golden hour but a
  // tedious way to cross a day. Shift jumps an hour. A plain arrow takes the
  // same path as the document's arrows, so both stop on the key moments.
  timeInput.addEventListener('keydown', (event) => {
    const plain = ARROW_DIRECTION[event.key];
    if (plain != null && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      scrubbing = true;
      handsOnTheClock();
      setMinute(arrowMinute(plain));
      return;
    }
    if (!event.shiftKey) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setMinute(minute - 60);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setMinute(minute + 60);
    }
  });

  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    // Save as an image clicks the hidden download link; that isn't a click
    // outside, so the share menu stays open to say Saved (Round 20 D7).
    if (target.id === 'download') return;
    if (!target.closest('.searchbox') && !target.closest('#search-button')) searchBox.closeResults();
    if (!target.closest('#layers') && !target.closest('#layers-button')) {
      $<HTMLElement>('layers').hidden = true;
      $('layers-button').setAttribute('aria-expanded', 'false');
    }
    if (!target.closest('#share-menu') && !target.closest('#share-button')) closeShare();
    // composedPath, not closest: paging the month rebuilds the grid, so the
    // clicked day can already be detached by the time this runs.
    const path = event.composedPath();
    if (!path.includes($('datesheet')) && !path.includes($('chip-date'))) closeCalendar();
  });

  /* ── Remembering where you were ──────────────────────────────────────── */

  function save() {
    if (!centre) return;
    rememberRecent();
    try {
      sessionStorage.setItem(
        STORE_KEY,
        writeSession({ centre, label, radiusKm, timeZone, view, basemap, shown, slab, lens, target, isoDate }),
      );
    } catch {
      /* private mode — the map simply forgets */
    }
    writeLink();
  }

  /**
   * Keep the address bar pointing at what is on screen.
   *
   * `replaceState`, not `pushState`: the slider fires this constantly and a
   * history entry per minute would make the back button useless. What the URL
   * carries is *the spot* — where, when, how wide — and not how the map is
   * dressed; see `share.ts` for why the two are split.
   */
  function writeLink() {
    if (!centre) return;
    const query = encodeScoutLink({
      centre,
      name: label.name || undefined,
      timeZone,
      radiusKm,
      isoDate,
      minute,
    });
    try {
      history.replaceState(null, '', `${location.pathname}?${query}`);
    } catch {
      /* nothing here is worth failing a render over */
    }
  }

  // Before restore, so a spot recovered from storage or a link can already tell
  // whether it is one of the kept ones.
  loadSpots();
  // The picker is built from that list, so it cannot be drawn before it.
  planPanel.render();
  // Constructed before `loadSpots` ran, so its idle message was drawn
  // against an empty list.
  goTonightPanel.restate();

  (function restore() {
    let saved: SavedView;
    try {
      saved = readSession(sessionStorage.getItem(STORE_KEY));
    } catch {
      // Unreadable, or a browser that will not hand storage over at all. Give
      // up on the whole restore rather than half-applying one.
      return;
    }

    if (saved.shown) Object.assign(shown, saved.shown);
    if (saved.slab) Object.assign(slab, saved.slab);
    if (saved.lens) Object.assign(lens, saved.lens);
    // Storage is the one input written by an older build of this page, so the
    // pixel count is checked rather than trusted: `pixelPitchMm` throws on a
    // number that is not one, and a session with `megapixels: 0` in it would
    // take the whole panel down on restore.
    if (!(lens.megapixels > 0)) lens.megapixels = defaultLens().megapixels;
    if (!(lens.aperture > 0)) lens.aperture = defaultLens().aperture;
    if (!(lens.focusDistanceM > 0)) lens.focusDistanceM = defaultLens().focusDistanceM;
    if (saved.target) Object.assign(target, saved.target);
    view = saved.view;
    basemap = saved.basemap;

    for (const b of $('viewseg').querySelectorAll('button')) b.classList.toggle('on', b.dataset.view === view);
    for (const b of $('baseseg').querySelectorAll('button')) b.classList.toggle('on', b.dataset.base === basemap);
    for (const [id, key] of LAYER_TOGGLES) {
      $<HTMLInputElement>(id).checked = shown[key];
    }
    $<HTMLInputElement>('slab-height').value = String(slab.heightM);
    $('slab-out').textContent = slabLabel(slab.heightM);

    // A fresh tab starts on the kit entry last chosen on this device; a
    // session that already has a lens keeps its own.
    if (!saved.lens) {
      try {
        const last = kit.find((k) => k.id === localStorage.getItem(KIT_KEY));
        if (last) loadKitQuietly(last);
      } catch {
        /* no storage */
      }
    }
    if (lens.kit && !kitEntry()) lens.kit = undefined;
    syncLensControls();
    $<HTMLInputElement>('frame-bearing').value = String(lens.bearing);
    $<HTMLInputElement>('frame-tilt').value = String(lens.tiltDeg);
    for (const b of $('frameorient').querySelectorAll('button')) {
      b.classList.toggle('on', b.dataset.orient === lens.orientation);
    }
    $<HTMLInputElement>('sight-height').value = String(target.heightM);
    $('sight-out').textContent = formatHeight(target.heightM);
    // Labels and the lens line only — nothing is drawn yet, and `save()` here
    // would write a session back before the restore that is reading it finishes.
    frameChanged({ persist: false });

    // A link beats the last session: following one is a deliberate act, and
    // arriving at somebody's spot only to be shown your own would be absurd.
    const link = decodeScoutLink(location.search);
    if (!link && !saved.centre) return;

    if (link) {
      centre = link.centre;
      label = { name: link.name ?? '', detail: '' };
      // A link with no zone is not assumed into one. UTC would print a London
      // sunset on a Tokyo clock, which is the exact bug `STORE_KEY` was
      // versioned for; the browser's own zone is at least a zone somebody is
      // actually in, and the panel names whichever it used.
      timeZone = link.timeZone ?? browserTimeZone();
      radiusKm = link.radiusKm ?? 10;
      isoDate = link.isoDate || isoDateIn(new Date(), timeZone);

      // Issue #66. A spot already kept gets the proofs right away; one not
      // yet kept holds them in `pendingProofs` until the star does.
      if (link.proofs?.length) {
        if (indexOfSpot(keptSpots, centre) !== -1) {
          keptSpots = mergeProofs(keptSpots, centre, link.proofs);
          storeSpots();
        } else {
          pendingProofs = link.proofs;
        }
      }
    } else {
      centre = saved.centre!;
      label = saved.label ?? { name: '', detail: '' };
      radiusKm = saved.radiusKm ?? 10;
      timeZone = saved.timeZone ?? 'UTC';
      isoDate = saved.isoDate || isoDateIn(new Date(), timeZone);
    }

    radiusInput.value = String(radiusKm);
    $('radius-out').textContent = formatDistance(radiusKm * 1000);
    searchBox.setQuery(label.name);
    firstVisit.dismiss();
    $<HTMLElement>('tools').hidden = false;

    if (map && basemap !== 'light') swapStyle();
    rebuildDay({ keepMinute: false });
    // The link's own minute, applied after the day exists to be indexed into.
    // A link that names a time is a request to look at *that* moment, so the
    // clock is not followed; anything else opens on now and keeps up.
    if (link?.minute != null) setMinute(link.minute);
    else if (isToday()) setFollowing(true);
    renderPanel();
    map?.jumpTo({ center: [centre.lon, centre.lat], zoom: 11 });
    map?.once('idle', frameRing);
    void loadWeather();
    void loadPhotos();
    void loadSeeing();

    // A link that arrived without a name gets one, so the panel is not blank.
    if (link && !link.name) void nameTheSpot();
    rememberRecent();
  })();

  /* ── Plan this shot again ───────────────────────────────────────────────
     Issue #160. From the lightbox (or a placed photo's pin): the photo's lens
     goes into the Camera group, its place becomes the pin (asked for when the
     link doesn't carry one, or found among your located photos on the Mac),
     and the date moves to the next time the sun stands where it stood. */
  let pendingPlan: PlanAgain | null = decodePlanAgain(location.search);
  const planHasPlace = Boolean(decodeScoutLink(location.search));

  function applyPlanLens(l: LinkLens) {
    lens.sensor = sensorByKey(l.sensor) ? l.sensor : lens.sensor;
    lens.focalLengthMm = l.focalLengthMm;
    if (l.aperture) lens.aperture = l.aperture;
    if (l.megapixels) lens.megapixels = l.megapixels;
    const match = kit.find(
      (k) => k.sensor === lens.sensor && k.megapixels === lens.megapixels && l.focalLengthMm >= k.focalMin && l.focalLengthMm <= k.focalMax,
    );
    lens.kit = match?.id;
    syncLensControls();
    frameChanged();
  }

  function describePlanLens(l: LinkLens): string {
    const sensor = sensorByKey(l.sensor);
    return [`${l.focalLengthMm}mm`, l.aperture ? `ƒ/${l.aperture}` : '', sensor ? `${sensorShortName(sensor.key)}${l.megapixels ? `, ${l.megapixels} MP` : ''}` : '']
      .filter(Boolean)
      .join(' · ');
  }

  function startPlanAgain(plan: PlanAgain) {
    if (plan.lens) {
      applyPlanLens(plan.lens);
      $('replan-lens').textContent = `Lens set to ${describePlanLens(plan.lens)}.`;
    }
    $('replan-when').textContent = '';
    $<HTMLElement>('replan').hidden = false;
    if (planHasPlace && centre) {
      // A link with no zone gets one from `nameTheSpot`, which finishes this;
      // the camera's own offset makes the zone unnecessary.
      if (plan.offset || decodeScoutLink(location.search)?.timeZone || !plan.taken) finishPlanAgain();
      return;
    }
    void (async () => {
      // On the Mac the photo may already have a place: GPS, the iPhone, or
      // placed by hand.
      if (!STATIC && plan.photo) {
        try {
          const data = await fetch('/api/scout/mine').then((r) => r.json());
          const hit = data.ok ? (data.photos as { id: string; lat?: number; lon?: number }[]).find((p) => p.id === plan.photo) : null;
          if (hit && hit.lat !== undefined && hit.lon !== undefined) {
            placeForPlan({ lat: hit.lat, lon: hit.lon });
            return;
          }
        } catch {
          /* ask instead */
        }
      }
      $<HTMLElement>('replan-ask').hidden = false;
      searchBox.show();
      searchBox.focus();
    })();
  }

  /** A known place for the photo: named and zoned first, so its clock is right. */
  async function placeForPlan(at: LatLon) {
    try {
      const data = await getScoutJson(`/api/scout/reverse?lat=${at.lat}&lon=${at.lon}`);
      if (data.ok) {
        setCentre({ ...(data.place as Place), lat: at.lat, lon: at.lon });
        map?.flyTo({ center: [at.lon, at.lat], zoom: 13 });
        return;
      }
    } catch {
      /* the browser's zone, then */
    }
    if (!centre) placeFirstSpotAt(at);
    else setCentreCoordinates(at);
  }

  /** Called whenever a place and its zone become known; finishes a waiting plan. */
  function afterPlaceKnown() {
    if (!pendingPlan || !centre) return;
    if ($<HTMLElement>('replan').hidden) return;
    finishPlanAgain();
  }

  function finishPlanAgain() {
    const plan = pendingPlan;
    if (!plan || !centre) return;
    pendingPlan = null;
    $<HTMLElement>('replan-ask').hidden = true;
    const when = $('replan-when');
    if (!plan.taken) {
      when.textContent = 'No capture time on the photo, so the date is left as it was.';
      return;
    }
    const taken = wallClockToInstant(plan.taken, plan.offset, timeZone);
    // Issue #222: with the bearing to the subject, the next time the light falls on it the same way.
    const found = sameLightAhead(centre.lat, centre.lon, taken, new Date(), undefined, plan.bearing != null ? { bearing: plan.bearing } : undefined);
    const day = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone });
    if (found.kind === 'dark') {
      // The same date and wall-clock time, in the next year it's still ahead.
      const thisYear = Number(isoDateIn(new Date(), timeZone).slice(0, 4));
      let next = taken;
      for (let year = thisYear; year <= thisYear + 1 && next.getTime() < Date.now(); year++) {
        next = wallClockToInstant(`${year}${plan.taken.slice(4)}`, plan.offset, timeZone);
      }
      goToInstant(next);
      const landed = currentInstant() ?? next;
      when.textContent = `${found.refusal} ${day(landed)}, ${formatClock(landed, timeZone)}.`;
      return;
    }
    if (found.kind === 'light') {
      goToInstant(found.at);
      const landed = currentInstant() ?? found.at;
      when.textContent = `${found.words} on ${day(landed)} at ${formatClock(landed, timeZone)}: ${found.azimuth.toFixed(0)}°, ${found.altitude.toFixed(0)}° up.`;
      return;
    }
    const why = found.kind === 'anniversary' ? 'its anniversary' : 'the date mirrored about the solstice';
    goToInstant(found.at);
    // Quoted at the minute the clock landed on, so the two never differ.
    const landed = currentInstant() ?? found.at;
    when.textContent = `The sun stands where it did on ${day(landed)} at ${formatClock(landed, timeZone)}, ${why}: ${found.azimuth.toFixed(0)}°, ${found.altitude.toFixed(0)}° up.`;
  }

  on('replan-close', 'click', () => {
    $<HTMLElement>('replan').hidden = true;
    $<HTMLElement>('replan-ask').hidden = true;
    pendingPlan = null;
  });
  on('replan-ask-close', 'click', () => ($<HTMLElement>('replan-ask').hidden = true));
  if (pendingPlan) startPlanAgain(pendingPlan);

  /**
   * Put a name — and the *right* zone — on a spot that arrived as bare
   * coordinates.
   *
   * The zone matters more than the name here. A link built by this page always
   * carries one, but one typed by hand or trimmed by a chat client may not, and
   * every clock time on the page is wrong until it is corrected.
   */
  async function nameTheSpot(): Promise<void> {
    if (!centre) return;
    const token = ++reverseToken;
    try {
      const data = await getScoutJson(`/api/scout/reverse?lat=${centre.lat}&lon=${centre.lon}`);
      if (token !== reverseToken || !data.ok) return;
      const place = data.place as Place;
      label = { name: place.name, detail: place.detail };
      if (place.timeZone && place.timeZone !== timeZone) {
        timeZone = place.timeZone;
        rebuildDay({ keepMinute: true });
      }
      searchBox.setQuery(place.name);
      renderPanel();
      save();
    } catch {
      // The coordinate is what matters and it is already set.
      if (token === reverseToken) {
        label = { name: formatCoords(centre), detail: '' };
        renderPanel();
      }
    } finally {
      // With whatever zone there now is, a waiting plan can go.
      if (token === reverseToken) afterPlaceKnown();
    }
  }

  /** The zone this browser thinks it is in, or UTC if it will not say. */
  function browserTimeZone(): string {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }

  /* ── The sheet's four heights ──────────────────────────────────────────────
     Place, time and the whole information stack share one bottom sheet that
     rests at min (the head row alone), peek, half or full — Apple Maps'
     card, and HIG `sheets.md`: a medium detent for progressive disclosure,
     and a grabber that cycles the detents on a tap so the sheet can be
     resized without dragging at all (which is also the WCAG 2.2
     single-pointer alternative to the drag).

     Peek is *measured*, never counted: it ends a little under the day's strip,
     or under the place row before there is a day. Whatever the place row does
     — the search field opening, results arriving, a long name — the peek
     follows it, because the anchor is a live element and not a number.

     The visible height is published as `--dock-now`, which everything else
     that floats (the map controls, toasts, the date and layers panels) stacks
     on. On a wide screen the sheet is a sidebar, has no detents, and
     publishes nothing. */
  const stage = document.querySelector<HTMLElement>('.scout-stage');
  const dock = document.getElementById('dock');
  /** Raise the sheet (or show the sidebar) so a section opened from
   *  elsewhere — the Layers panel, ⌘K, a link — can actually be seen. */
  let openSheetTo: (height: 'half' | 'full') => void = () => {};
  if (stage && dock) {
    type Detent = 'min' | 'peek' | 'half' | 'full';
    const order: Detent[] = ['min', 'peek', 'half', 'full'];
    const spoken: Record<Detent, string> = { min: 'Minimised', peek: 'Collapsed', half: 'Half height', full: 'Full height' };
    const wideQuery = window.matchMedia('(min-width: 821px)');
    let detent: Detent = 'peek';

    const peekHeight = () => {
      const timebar = document.getElementById('timebar');
      const anchor = timebar && !timebar.hidden ? document.getElementById('time') : document.getElementById('sheet');
      if (!anchor) return 120;
      return Math.ceil(anchor.getBoundingClientRect().bottom - dock.getBoundingClientRect().top + 14);
    };
    // Min is the grabber and the head row (search, the place, star, share),
    // measured the same way: it follows the row, whatever the row holds.
    const minHeight = () => {
      const row = document.querySelector('#sheet .sheet-row');
      if (!row) return 72;
      return Math.ceil(row.getBoundingClientRect().bottom - dock.getBoundingClientRect().top + 10);
    };
    const fullHeight = () => {
      const top = parseFloat(getComputedStyle(stage).getPropertyValue('--safe-top')) || 0;
      const bottom = stage.clientHeight - (dock.offsetTop + dock.offsetHeight);
      return Math.max(0, stage.clientHeight - bottom - top - 12);
    };
    const heightOf = (d: Detent) => {
      const peek = peekHeight();
      const full = Math.max(peek, fullHeight());
      if (d === 'full') return full;
      if (d === 'half') return Math.min(full, Math.max(peek + 140, Math.round(stage.clientHeight * 0.5)));
      if (d === 'min') return Math.min(peek, minHeight());
      return peek;
    };

    const publish = (px: number) => {
      stage.style.setProperty('--dock-now', `${Math.round(px)}px`);
    };

    /* The pin stays in the part of the map you can still see: the camera is
       padded by whatever the sheet covers. Never mid-flight — `easeTo` would
       cancel the `flyTo` that brings a new place in, stranding the camera on
       the globe — so a padding asked for while the map is moving waits for
       it to land. */
    let lastPadding = '';
    let pendingPadding: { left: number; bottom: number } | null = null;
    let wantedPadding = { left: 0, bottom: 0 };
    const padMap = (left: number, bottom: number) => {
      if (!map) return;
      const key = `${left}/${bottom}`;
      if (key === lastPadding) return;
      if (map.isMoving()) {
        if (!pendingPadding) map.once('moveend', () => {
          const next = pendingPadding;
          pendingPadding = null;
          if (next) padMap(next.left, next.bottom);
        });
        pendingPadding = { left, bottom };
        return;
      }
      lastPadding = key;
      wantedPadding = { left, bottom };
      map.easeTo({ padding: { top: 0, right: 0, left, bottom }, duration: reducedMotion?.matches ? 0 : 380 });
      // A place's fly-in can cancel this ease part-way (it measured 1.9 px of
      // 398 on one load), and with `lastPadding` already set nothing asked
      // again: the ring stayed centred on the whole map, half under the panel.
      // So check where it landed, and finish the job if it didn't.
      const m = map;
      m.once('moveend', () => {
        const now = m.getPadding();
        const want = wantedPadding;
        if (Math.abs((now.left ?? 0) - want.left) > 1 || Math.abs((now.bottom ?? 0) - want.bottom) > 1) {
          lastPadding = '';
          padMap(want.left, want.bottom);
        }
      });
    };

    /* The sidebar can be put away on a wide screen, for the whole map.
       Remembered per browser — a preference about this screen, not state
       anyone else needs. */
    let sidebarHidden = false;
    try {
      sidebarHidden = localStorage.getItem('scout.sidebar') === 'hidden';
    } catch {
      /* storage blocked: start shown */
    }
    const sidebarToggle = document.getElementById('dock-toggle');

    const setDetent = (next: Detent) => {
      detent = next;
      dock.dataset.detent = next;
      document.getElementById('dock-detent-say')!.textContent = spoken[next];
      if (wideQuery.matches) {
        dock.style.height = '';
        publish(0);
        padMap(sidebarHidden ? 0 : Math.round(dock.offsetLeft + dock.offsetWidth), 0);
        return;
      }
      // Min is a small tab as wide as the short name. Measured off the text,
      // not the box, which is still full width on the way down from peek.
      if (next === 'min') {
        const short = document.getElementById('sheet-short');
        const range = document.createRange();
        if (short) range.selectNodeContents(short);
        const text = short ? range.getBoundingClientRect().width : 0;
        const width = Math.min(stage.clientWidth - 16, Math.max(128, Math.ceil(text) + 48));
        dock.style.setProperty('--tab-inset', `${Math.max(8, Math.floor((stage.clientWidth - width) / 2))}px`);
      }
      const px = heightOf(next);
      dock.style.height = `${px}px`;
      publish(px);
      // Only up to half: a full sheet is for reading, and pushing the camera
      // up off the top of the screen behind it would be motion for nothing.
      padMap(0, Math.round(Math.min(px, heightOf('half'))));
    };

    const applySidebar = () => {
      const hidden = sidebarHidden && wideQuery.matches;
      stage.dataset.sidebar = hidden ? 'hidden' : 'shown';
      // Hidden means out of reach for focus and screen readers too, not only
      // out of sight.
      dock.inert = hidden;
      const say = hidden ? 'Show sidebar' : 'Hide sidebar';
      sidebarToggle?.setAttribute('aria-expanded', String(!hidden));
      sidebarToggle?.setAttribute('title', `${say} (⌃⌘S)`);
      const label = document.getElementById('dock-toggle-say');
      if (label) label.textContent = say;
      setDetent(detent);
    };
    const toggleSidebar = () => {
      sidebarHidden = !sidebarHidden;
      try {
        localStorage.setItem('scout.sidebar', sidebarHidden ? 'hidden' : 'shown');
      } catch {
        /* not remembered, still toggled */
      }
      applySidebar();
    };
    sidebarToggle?.addEventListener('click', toggleSidebar);
    // ⌃⌘S — the Mac's own shortcut for showing and hiding a sidebar.
    window.addEventListener('keydown', (event) => {
      if (!wideQuery.matches || !event.ctrlKey || !event.metaKey || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      toggleSidebar();
    });

    // Tap cycles, as a grabber does on iOS: up through the heights, then home.
    // Settling at a height ticks on touch (Round 20, D8).
    const cycle = () => {
      setDetent(order[(order.indexOf(detent) + 1) % order.length]);
      tick('detent');
    };

    /* Drag from the grabber or the place row. A move of under 6px is a tap;
       otherwise the sheet follows the finger and, on release, settles on the
       nearest height — or the next one along, if it was flicked. */
    let drag: { y: number; h: number; t: number; lastY: number; lastT: number; id: number; moved: boolean } | null = null;
    const draggable = (target: EventTarget | null) => {
      const el = target instanceof Element ? target : null;
      if (!el || wideQuery.matches) return false;
      if (el.closest('#dock-grabber')) return true;
      return !!el.closest('.sheet-row') && !el.closest('button, input, a, select, label');
    };
    dock.addEventListener('pointerdown', (event) => {
      if (!draggable(event.target)) return;
      const now = performance.now();
      drag = { y: event.clientY, h: dock.offsetHeight, t: now, lastY: event.clientY, lastT: now, id: event.pointerId, moved: false };
    });
    dock.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.abs(dy) < 6) return;
      if (!drag.moved) {
        drag.moved = true;
        dock.setPointerCapture(event.pointerId);
        stage.classList.add('dock-dragging');
      }
      const h = Math.min(heightOf('full'), Math.max(heightOf('min') - 24, drag.h - dy));
      dock.style.height = `${h}px`;
      publish(h);
      drag.lastY = event.clientY;
      drag.lastT = performance.now();
    });
    const release = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const was = drag;
      drag = null;
      stage.classList.remove('dock-dragging');
      if (!was.moved) return;
      const h = dock.offsetHeight;
      const velocity = (event.clientY - was.lastY) / Math.max(1, performance.now() - was.lastT);
      // Pulled down past peek, the sheet goes all the way down to min.
      const byDistance = h < was.h && h < heightOf('peek') ? 'min' : order.reduce((best, d) =>
        Math.abs(heightOf(d) - h) < Math.abs(heightOf(best) - h) ? d : best, detent);
      const i = order.indexOf(byDistance);
      // Flicks overrule distance: down is a step lower, up a step higher.
      const flicked = velocity > 0.45 ? order[Math.max(0, i - (heightOf(byDistance) < h ? 0 : 1))]
        : velocity < -0.45 ? order[Math.min(order.length - 1, i + (heightOf(byDistance) > h ? 0 : 1))]
        : byDistance;
      setDetent(flicked);
      tick('detent');
    };
    dock.addEventListener('pointerup', release);
    dock.addEventListener('pointercancel', release);
    // A drag that ends on the grabber also produces a click; only a real tap cycles.
    let suppressClick = false;
    dock.addEventListener('pointerup', () => { suppressClick = stage.classList.contains('dock-dragging'); }, { capture: true });
    on('dock-grabber', 'click', () => {
      if (suppressClick) { suppressClick = false; return; }
      cycle();
    });

    // Opening search wants room for its results; so does picking a place
    // the first time, which is when there is suddenly a sheet worth reading.
    on('search-button', 'click', () => {
      if (!document.getElementById('searchbox')!.hidden && (detent === 'min' || detent === 'peek')) setDetent('half');
    });
    // Min shows only the head row; what opens under it needs the room.
    on('radius-button', 'click', () => {
      if (!document.getElementById('radiusbox')!.hidden && detent === 'min') setDetent('peek');
    });
    // In min the place's name is the way back up.
    document.querySelector('#sheet .sheet-place')?.addEventListener('click', () => {
      if (wideQuery.matches || detent !== 'min' || suppressClick) return;
      setDetent('peek');
    });

    /* Content that changes the peek — the search field, a place arriving and
       the strip appearing with it — re-settles the sheet at the height it is
       already at, without animating a height nobody asked to change. */
    const resettle = () => { if (!drag) setDetent(detent); };
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(resettle);
      for (const id of ['sheet', 'timebar']) {
        const el = document.getElementById(id);
        if (el) ro.observe(el);
      }
      ro.observe(stage);
    }
    // Only what can change the peek: the sheet and the time bar, or the dock's
    // own children. Readouts deeper in the body toggle `hidden` on every
    // minute of a scrub, and each one cost a layout measuring a sheet whose
    // height they cannot move. One re-settle a frame at most.
    const peekParts = ['sheet', 'timebar'].map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    let resettleQueued = 0;
    new MutationObserver((records) => {
      const relevant = records.some((r) => r.target.parentElement === dock || peekParts.some((part) => part.contains(r.target)));
      if (!relevant || resettleQueued) return;
      resettleQueued = requestAnimationFrame(() => {
        resettleQueued = 0;
        resettle();
      });
    }).observe(dock, { attributes: true, attributeFilter: ['hidden'], subtree: true });
    // A name arriving while the sheet is a tab (a reverse lookup) resizes the tab.
    const shortName = document.getElementById('sheet-short');
    if (shortName) new MutationObserver(() => { if (detent === 'min') resettle(); }).observe(shortName, { childList: true, characterData: true, subtree: true });
    wideQuery.addEventListener('change', () => applySidebar());
    // The sheet clips rather than scrolls (its body is the scroller), but a
    // clipped box can still be scrolled by focus — a control below the fold
    // taking focus slid the place row up out of sight. Hold it at the top.
    dock.addEventListener('scroll', () => { if (dock.scrollTop) dock.scrollTop = 0; });
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || wideQuery.matches || detent === 'peek' || detent === 'min') return;
      const typing = event.target instanceof HTMLElement && event.target.closest('input, select, textarea');
      if (!typing) setDetent('peek');
    });
    setDetent('peek');
    applySidebar();
    openSheetTo = (height) => {
      if (wideQuery.matches) {
        if (sidebarHidden) toggleSidebar();
      } else if (order.indexOf(detent) < order.indexOf(height)) {
        setDetent(height);
      }
    };
  }

  if (!centre) {
    searchBox.show();
    searchBox.focus();
  }
  // Opening on an empty field with spots already kept is the clearest case for
  // showing them: you have arrived with nowhere set and somewhere in mind.
  renderKept();
}
