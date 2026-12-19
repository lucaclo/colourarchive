import type { OKLCH } from './color';

export interface Exif {
  capturedAt?: string; // ISO date, from EXIF DateTimeOriginal
  camera?: string;
  lens?: string;
  focalLength?: string;
  aperture?: string;
  shutter?: string;
  iso?: number;
  software?: string; // used to spot film scanners (Noritsu, Frontier, VueScan…)
  // Decimal degrees, from GPS EXIF. Only ever set in memory during ingest:
  // it is moved to the private photos.gps.json before the photo is stored,
  // because photos.json and manifest.json are public (issue #139).
  location?: { lat: number; lon: number; heading?: number }; // heading: GPSImgDirection, degrees
  offset?: string; // the camera's own UTC offset, from OffsetTimeOriginal ("+01:00")
}

export type Medium = 'film' | 'digital';

// Photographic genre — auto-detected (CLIP), user-overridable. A closed set of
// four; every photo is forced to its nearest one, and can be relabelled.
export type Genre = 'street' | 'portrait' | 'landscape' | 'architecture';
export const GENRES: Genre[] = ['street', 'portrait', 'landscape', 'architecture'];
export const GENRE_LABEL: Record<Genre, string> = {
  street: 'Street',
  portrait: 'Portrait',
  landscape: 'Landscape',
  architecture: 'Architecture',
};

export interface Derivative {
  width: number;
  avif: string; // /img/... path
  webp?: string; // legacy; AVIF is universal now, no longer generated
}

// A moving photo: the still is the photo, and these loop part of it (src/lib/motion/).
export interface Motion {
  loops: { width: number; mp4: string }[]; // narrowest first; mp4 is a /img/... path
  duration: number; // seconds, one pass of the loop
  /** The loops' frame rate: 60 once macOS has made the frames in between (motion/smooth.ts).
   *  Absent: made before the rate was kept, at the clip's own (30 at most). */
  fps?: number;
  /** For the cover (motion/cover.ts): the widest loop at 60 fps, and with a subject,
   *  its mask stacked underneath (twice the height). Absent: not made yet. `gop`: a
   *  keyframe every this many frames, for a cover that plays as you scroll; absent, x264's own. */
  cover?: {
    width: number; height: number; mp4: string; fps: number; subject: boolean; gop?: number;
    /** With a subject: it stands still (motion/stillness.ts), so the cover reveals its title
     *  rather than drawing the subject in front. Absent: not measured yet. */
    still?: boolean;
    /** The steady subject the title slides out from behind (`<id>-cover-solid.png`). */
    solid?: string;
  };
  /** The subject brushed by hand for the title to slide out from behind (`<id>-cover-brush.png`,
   *  white, its alpha the subject, the whole frame); it wins over `cover.solid`. */
  coverBrush?: { png: string; width: number; height: number };
  /** The first cover cut-outs (Dec 2026, at the loop's rate): replaced by `cover`. */
  cutout?: { width: number; height: number; mp4: string } | null;
}

export interface Photo {
  id: string; // content hash (stable ID + derivative basename)
  filename: string; // original filename, preserved for book export
  ext: string;
  width: number;
  height: number;
  bytes: number;
  oklch: OKLCH; // dominant colour
  // Up to six main colours, area share each — colour search and the lightbox
  // palette strip. Small, so it stays in the client manifest. Optional: older
  // records get it from `npm run backfill:palette`.
  palette?: import('./colour-search').Swatch[];
  autoChapter: string; // computed chapter key (before overrides)
  chapter: string; // effective chapter key (after overrides)
  // Issue #109: absent when there was nothing to guess from (no camera EXIF,
  // no scanner hint: a screenshot or a paste), until it is set by hand.
  autoMedium?: Medium; // guessed film|digital (before overrides)
  medium?: Medium; // effective film|digital (after overrides)
  autoGenre?: Genre; // CLIP-guessed genre (before overrides); optional for legacy records
  genre?: Genre; // effective genre (after overrides)
  placeholder: string; // tiny blurred data URI
  derivatives: Derivative[];
  exif: Exif;
  addedAt: string; // when ingested
  source?: string; // attribution for inspiration items (photographer / URL)
  motion?: Motion; // a moving photo's loops; kept in the client manifest
  /** A still's subject for the cover (motion/cover-mask.ts): a white PNG whose alpha is
   *  the subject, drawn over the title. null: checked, nothing worth cutting, not asked
   *  again. Absent: not checked yet. A moving photo never has one (its cover video does it). */
  coverMask?: { png: string; width: number; height: number } | null;
  /** Legacy: a chapter opener's cut-out figure (#220, removed 2026-12-19), `<id>-figure.avif`.
   *  Nothing makes or shows it now; still owned by its photo so an archive that has one
   *  doesn't call it an orphan, until `npm run check:photos -- --fix` takes it away. */
  figure?: { avif: string; width: number; height: number };
  // --- Similarity features (stored, stripped from the client manifest) ------
  embedding?: number[];  // 384-d DINOv2 visual fingerprint (subject + composition)
  colourGrid?: number[]; // 4x4 grid of OKLab [L,a,b] per cell — colour & tonal layout
  clipEmbedding?: number[]; // 512-d CLIP image embedding, shared space with a text query — text search
}

export interface Chapter {
  key: string; // stable machine key, e.g. "hue-210" | "achromatic"
  name: string; // display name (override or default)
  oklch: OKLCH; // representative colour (mean of photos), paints the gap bg
  photos: Photo[]; // ordered within chapter
}

export interface Manifest {
  generatedAt: string;
  count: number;
  chapters: Chapter[]; // ordered around the hue wheel
}

export interface Overrides {
  chapters?: Record<string, string>; // key -> display name
  photos?: Record<string, { chapter?: string; medium?: Medium; genre?: Genre }>; // hash -> reassignment
}
