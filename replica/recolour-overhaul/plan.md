# Recolour overhaul (25 Dec 2026)

Luca, after the audit of 25 Dec: "do all of these and completely overhaul the feature's design
and UI to fit the rest of the app's more refined and sophisticated look." On branch
`recolour-231`, on top of #231's uncommitted work. Nothing committed until he says.

The audit's findings and what answers each:

| # | Finding | Work |
|---|---|---|
| 1 | The grade grows by patches; Phase 1's 1.3, 1.4, 1.7 add more | Masks next (W8); 1.5 Light switch (W0) and 1.6 P3 (W9) kept; 1.3, 1.4, 1.7 dropped |
| 2 | The audit checks live in `node_modules/.cache` | W1: `npm run recolour:audit`, scripts in git, data in the data folder |
| 3 | A colour change holds the page ~90 ms | W3: grading worker, a coarse table while dragging |
| 4 | Preset fit known only after download; no exact route | W2: the word before download; a Profile kind with the table itself |
| 5 | No zoom | W6: zoom to true 100%, full-size crops from the Mac |
| 6 | Colours only from the automatic bar | W5: tap the picture to take a colour |
| 7 | Desk layout spread over three places; Save looks pressed when off | W4: the redesign |
| 8 | Nothing kept; no undo | W5: undo/redo, the session kept |
| new | Your photo under every board | W7: the strip |

## W0 · The Light switch (done, main session)
`GradeParams.ownLight` (0 default; 1 keeps OKLab L exactly, at the end of `gradeOklabRaw`).
Requests carry `ownLight: true` (`readRequest`, `paramsOf` in `source.ts`, `requestGrade`).
Tests in `grade.test.ts` › "the Light switch".

## W1 · The audit, in git
`scripts/recolour-audit/` (TypeScript, run with tsx) and `npm run recolour:audit -- <check> [args]`:
`steps` (every 8-bit neighbour pair the old `steps.mts` graded), `smooth` (table against grade
per board, old `smooth-boards.mts`), `skin`, `halo`, `lime`, `bench` (Huedini's pairs). Photos
come from `COLOUR_ARCHIVE_DATA` (or the archive the app uses), the boards from its
inspiration manifest; Huedini's pairs from `<data>/.archive/recolour-bench/hd/` (copied there
once from `node_modules/.cache/recolour/hd/` by `npm run recolour:audit -- keep-bench`). No
photos, names or ids in git. Exit non-zero when a limit is broken (steps ≤ 2.5, table ≤ 2.5).

## W2 · Lightroom: the word first, and the Profile
- `POST /api/recolour/preset` takes `kind: 'sliders' | 'profile'` (default sliders, as today)
  and `dry: true` (fit only: `{ ok, word }`, no file). The sheet asks `dry` when the Lightroom
  sheet opens and after each change there (debounced), so the word stands before Download.
- `kind: 'profile'`: a Normal preset whose `crs:Look` carries the grade's table in full
  (`crs:Parameters` with `crs:RGBTable` and `crs:Table_<md5>`), 32 points, display space
  (sRGB primaries and gamma, meta `(1, 3, 0, 0.0, 1.0)`, base `Adobe Standard`), baked at the
  sheet's Strength, Look Amount 1. Format in `lib/recolour/rgbtable.ts`, reverse-engineered
  publicly (film-sim-delivery's `references/rgb-table-format.md`: u32 LE length + zlib(level 9)
  of [u32 1, 1, 3, N][u16 LE deltas from the ramp, r outer, b inner][u32 1, 3, 0][f64 0, 1],
  padded with zeros to 4-byte words, Adobe's base85 (`0-9a-zA-Z.-:+=^!/*?\`'|()[]{}@%$#`, 5 chars
  → 4 bytes little-endian), id = upper-case MD5 of the uncompressed table; `'` stays literal).
  Unverified in Lightroom until Luca imports one.

## W3 · The grading worker
`lib/recolour/grade-worker.ts` (module worker) and `grade-client.ts`. The client sends
`{ palette, params, sample, size }`; the worker makes the grade and its table parts
(`partsFor`) and sends back the grade's numbers (bias, light, centres, hueRoom, cast…) and
the parts, transferred. Latest wins: a job superseded before it starts is dropped. While a
control is being dragged the sheet asks for 17 points, then 33 once it rests (150 ms). The
LUT's 65³ bake runs there too. Strength stays a blend on the main thread (cheap).

## W4 · The design
The app's own language (Archive openers, Inspiration, the viewer): ground, hairlines, Fraunces
italic for titles and section labels, the data face for numbers, captions under pictures,
nothing over the photo, labels and counts only.

**Desk (≥ 1024 px).** Head as today (title, sub, Close). Below it two columns on one hairline:
the stage (your photo, as large as fits) and the panel (`clamp(320px, 26vw, 400px)`), which
scrolls on its own, its exports pinned at its foot.

Stage, top to bottom:
- your photo (zoomable, W6), or the empty frame (crop marks, "From your archive", "Import",
  drop anywhere);
- its caption: "Yours · Change" left; right, "Hold for the original" at fit, the zoom in the
  data face when zoomed ("100%");
- the strip (W7), labelled "From Inspiration".

Panel, top to bottom, sections on hairlines:
1. The picture whose colours they are, at the panel's width (at most 34vh tall), crosshair:
   a tap sets the picked colour (W5). Your own colours: the paint-chip square, as today.
2. "Colours" (Fraunces italic) and the count in the data face. The band: one proportional
   band, segments 2 px apart, square ends, 28 px tall (`--hit` on the phone); the picked one
   marked by a 2 px rule under it. Then the picked colour's row: its well (square, 28 px), its
   hex (data face, no box until focused), Amount and its percent in the data face. Then text
   buttons: "Add", "Remove", "Undo" (once there is something to undo), "Reset" (once changed).
3. "Strength": None–Full, as Match.
4. Rows, label left, switch right: "Light" (on: the board's light; off: `ownLight`),
   "Masks" (W8; shown once the photo's masks exist, busy while they're made), "Before / after".
5. Foot: "Save" (primary), "Lightroom", "LUT". Disabled buttons read as off (no fill).

**iPad portrait (641–1023 px).** The stage over the panel; the panel's sections in two
columns; the foot pinned to the bottom.

**Phone (≤ 640 px).** The stage on top, the strip under it, then the panel's sections stacked
and scrolling, the picture as a 64 px thumbnail beside the band; the foot pinned (safe area).

**Lightroom sheet** (`#rc-lr`, the LUT sheet's sibling and look): title "Lightroom"; "As":
"Sliders" | "Profile"; "Strength" None–Full (starting at the sheet's); "Download" (primary),
then the word in the foot ("Same grade", "Near it", Match's words, for Sliders), "Without
masks" when Masks is on. Strings: "Lightroom", "As", "Sliders", "Profile", "Strength",
"None", "Full", "Download", "Without masks".

**LUT sheet**: as today, restyled with the Lightroom sheet; "Without masks" in its foot when
Masks is on.

## W5 · Colours: the picture's own, undo, the session
- A tap (click) on the picture sets the picked colour to the picture's colour there (a 5 × 5
  px mean of the full picture under the tap). On touch a press shows the colour in a ring
  under the finger and sets it on release. Undoable.
- Undo and redo: ⌘Z, ⇧⌘Z (Ctrl on others), and "Undo" in the colours' text buttons. Every
  change of the colours is a step, Reset too; 50 kept while the sheet is open.
- Kept in this browser (`recolour.session`): your last archive photo, Strength, Light, Masks.
  Recolour opens on that photo (if it's still in the archive) instead of the empty frame;
  imports never come back (D1).

## W6 · Zoom
On your photo: double-click or double-tap toggles fit and true 100% at that point; a pinch,
⌘ + wheel or a trackpad pinch zooms about the fingers, up to true 100% of the original;
dragged when zoomed, it pans (rubber-banded at the edges, `photo-view-math.ts`). At fit, a
press still holds for the original; zoomed, `\` does. Past the preview's own pixels, the Mac
sends the part on screen at full size (`/api/recolour/source?…&crop=x,y,w,h`, fractions, at
most 2048 px), drawn through the same table on a second canvas over the first, again 150 ms
after a pan or zoom stops. Keys: `+`, `-`, `0` (fit). Reduce Motion: no glide.

## W7 · From Inspiration
Under your photo, one row of small pictures (64 px tall, 56 on the phone): your photo under
each Inspiration picture's colours, each with that picture's band under it (3 px). Graded in
the worker at 17 points as they scroll into view. A tap uses that picture's colours (the
picture in the panel changes; Reset goes to its colours; undoable). The one in use is marked
by a 1 px rule. Hidden with no photo, or with no Inspiration picture with colours. Both pages
pass the list (`boards` prop: id, name, swatches, thumbnail).

## W8 · Masks
A Swift helper (as `motion/cover.ts` builds its own) runs on the preview-size picture:
Vision's person segmentation (accurate) for people, Apple's DETR semantic segmentation (Core
ML, Apache-2.0, from Hugging Face on first use, compiled with `MLModel.compileModel`, kept in
~/Library/Caches/Colour Archive/models) for sky, refined to the picture's edges with Core
Image's guided filter. Out: a two-channel matte (sky, people), cached per photo in
~/Library/Caches/Colour Archive/recolour-masks/. `GET /api/recolour/masks?id|token`.

The region grade: three tables made from the same swatches.
- Rest: today's grade, from the photo's colours outside the sky, skin keeper off (masks say
  where people are).
- People: the rest's grade with the skin keeper on.
- Sky: from the sky's own colours, given the board's sky colours (the board picture's own sky,
  by its masks, else its lightest colours), committing to their hue.
Blended per pixel by the soft mattes, in the preview shader (three tables, one matte texture)
and in the Image (ffmpeg: three `lut3d` and two `maskedmerge`, 16 bits). Preset and LUT
carry one grade: their sheets say "Without masks" when Masks is on.

## W9 · Display P3
For a source with a P3 profile (a RAW, a P3 file): the preview in `display-p3`, the table
baked over P3, the Image tagged Display P3. sRGB sources (39 of 40 archive photos) as today.

## Order
W0 (done) → W1, W2, W3 in parallel (no shared files) → W4–W7 (the sheet, one builder at a
time) → W8 → W9. Every step: its unit tests, the Recolour e2e three runs in a row on a
throwaway archive, shots at desk, iPad and phone, `npm run a11y`, check, lint, build.

## Decisions this touches
- 2026-12-22 layout (Match's sibling): the controls move into a panel; the exports gain
  "Lightroom" (the sheet) in place of "Download preset".
- 2026-12-22 the bar: Add keeps its complement; the picture is now a colour source too.
- 2026-12-21 Preset is colours only: Sliders stays so; Profile carries the table.
- #231: 1.3, 1.4, 1.7 dropped; Phase 2 begins with Apple's models (Luca, 24 Dec).
