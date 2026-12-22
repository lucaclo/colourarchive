# Palette grades in Colour Archive: the plan

Filed 21 Dec as GitHub issues: #227 Recolour (image) and #228 LUTs for DaVinci
Resolve and S-Log3 clips (depends on #227). The issues are the brief; this is the
background.

From `recon.md`. Huedini's useful half is a global colour grade driven by a
palette: one smooth colour map per shot, lightness kept, chroma the palette lacks
removed. That half is exactly a 3D LUT, so it can be built locally with no model,
no network and no credits, and carried to stills, clips and Lightroom. Its other
half (generative re-render) is left out.

## Decisions this touches

- 2026-07-29 Style Match: local, no network, no LLM; output is evidence, slider
  numbers, `.xmp` and a live WebGL preview. Palette grades stay inside that: they
  are a mode of Match. **New:** two output kinds, a `.cube` and a rendered image or
  clip. Record that as a decision when built.
- 2026-12-01 Moving photos: the still is the photo; loops render from the clip.
  **New:** a grade in the maker applies one LUT to the still and the loops together.
- 2026-10-02 minimal copy; 2026-10-13 quiet errors; round 17 nothing over the photo;
  2026-11-04 design system (`.btn`, `[data-seg]`, `.switch`); darkroom-notebook labels.
- Round 15: Lightroom on the iPad imports presets, not LUTs or profiles. So a
  `.cube` alone doesn't reach Luca's own editing.

## The engine (`src/lib/match/palette/`)

1. **Palettes.** `lib/palette.ts` already gives 6 OKLCH clusters with shares. A clip
   pools frames every 0.5 s into one palette, so the grade can't flicker.
2. **Roles.** Our definition, built to fit what was measured:
   - *Dominant*: neutrals and near-greys lean toward it (the cast), and hues within
     about ±40° move to it at its chroma.
   - *Accent*: only hues within about ±15° move to it; no cast.
   - Hues no swatch reaches lose chroma (the "drain"), they don't jump hue.
3. **The grade.** Over a 33³ (preview) or 65³ (export) lattice, in OKLCH:
   lightness kept, with an optional *Light* amount toward the palette's tonal span;
   hue and chroma moved by the role windows; skin protected when *Keep skin* is on
   (Match's skin mask and the skin hue band). Pulled toward doing nothing, as Match's
   solver is (round 6). Out-of-gamut colours lose chroma at constant L and hue.
4. **Amount.** 0–100%, a blend with identity (Huedini has none). *Separate sliders*
   split it into Colour and Light, as Match already does for its groups.
5. **Rendering, one LUT, three places.**
   - Preview: a LUT stage in `match/preview-render.ts`, the 33³ table tiled into a
     2D texture (works on WebGL1), sharing the existing wipe.
   - Full-size stills and clips: ffmpeg `lut3d` (tetrahedral), stills in 16-bit, so
     the image and the clip come from the same code. In the motion chain it goes
     after the colour step (`motion/render.ts:57`, same on `main`), before the 60 fps
     frames macOS makes (`lib/motion/smooth.ts`, on `main` since 8 Dec), so those
     frames are made from graded ones.
   - *Keep skin* can also use the Mac's Vision subject mask (`POST /api/motion/subject`,
     on `main`), as #221 treats Match's subject and the rest apart.
   - `.cube` writer (33 and 65).

## Getting it into Lightroom (three tiers)

| tier | what | exact? | works on the iPad today |
| --- | --- | --- | --- |
| 1 | Preset of ordinary sliders: Point Color (up to 8 swatches, Lightroom's own "move this colour"), Colour Mixer, Colour Grading for the cast, Vibrance for the drain. Solved by Match's existing `refine.ts` with the LUT render as an exact, pixel-aligned target | as close as the sliders reach; the sheet says how close ("distance", as Match already shows) | yes |
| 2 | Preset that carries the LUT itself (an embedded Look table, with Lightroom's 0–200 Amount) | yes | **unknown: test one file first.** Make one, import on the iPad, apply, export, run Match's Check tab on it |
| 3 | `.cube` | yes | no; for Resolve, Final Cut, Photoshop, Camera Raw 19's three-LUT stack, phone video apps |

## Recolour: Luca's flow (21 Dec, his answers)

Replaces the earlier "Palette mode in Match" idea. Match stays as it is, for the
whole Lightroom look; Recolour is colours only, like Huedini.

1. **Any picture, ⓘ.** In the Archive viewer, the ⓘ ("Photo details", `#lb-info`)
   already shows the caption and the colour bar (`index.astro` ~1866,
   `.lb-palette-row`, widths by share, a tap searches that colour, "Copy"). The
   Inspiration viewer gets the same ⓘ and the same bar under the picture (frames gain
   `data-swatches`; their palettes already exist). Nothing over the photo.
2. **Recolour**, a button after Copy.
3. **Pick the photo to change:** one from the archive (a picker), or **Import** one
   from the Mac or the phone. An imported photo is **preview only**: never added to
   the archive, gone when the sheet closes.
4. **Preview:** the chosen photo in the bar's colours, its own light kept; the
   Before / after wipe and a Strength slider (both reused from Match's renderer).
5. **Export**, three buttons:
   - **LUT** (`.cube` for DaVinci Resolve, made for **S-Log3** clips; Rec.709 as the
     second choice);
   - **Preset** (Lightroom `.xmp` from Lightroom's own sliders, with how close it gets);
   - **Image** (the recoloured photo, full-size JPEG).

Roles come from the bar: the two largest colourful swatches are Dominant, the rest
Accent; greys only set how much colour is left (all greys gives black and white, as
in Huedini's own grey example). Not in this round: editing swatches, saving
palettes ("Keep the colours" wasn't picked), several photos at once.

## LUTs for DaVinci Resolve

Huedini makes no LUT: no source mentions one and its page ends in "Recolor image".
This is beyond it.

- **Format:** `.cube` (Adobe Cube 1.0, Resolve's own), 33 points by default, 65 on
  request, red fastest, domain 0–1, `TITLE` = the palette's name.
- **Which footage it expects** (the one setting that decides whether it looks right):
  - *S-Log3* (**default; Luca shoots S-Log3**): S-Log3 in, Rec.709 gamma 2.4 out; the
    conversion is inside the LUT, so it goes straight on the clip. Sony's PP8 is
    S-Gamut3.Cine / S-Log3 and PP9 is S-Gamut3 / S-Log3; until a clip shows which,
    the LUT assumes S-Gamut3.Cine and says so in its `TITLE`.
  - *Rec.709*: Standard or S-Cinetone footage, or after a colour space transform node.
  - *DaVinci Intermediate*: DaVinci Wide Gamut / Intermediate in and out, for a
    colour-managed project.
- **Two kinds:** *For any footage* (from the palette alone: role windows, drain and
  cast are defined over all colours, so one file works on every clip) and *For this
  clip* (fitted to a clip's pooled palette; better on that shot).
- **Match's look as a LUT too:** Match's Lightroom model (`lr-model.ts`) is a
  per-pixel transform, so a Look match bakes into a `.cube` as well, minus what a
  LUT can't hold (grain, texture, clarity, vignette, masks; the sheet lists them).
- **Same pixels in three places:** the preview shader, ffmpeg `lut3d` and Resolve all
  interpolate tetrahedrally (Resolve: Project Settings › Color Management › 3D
  lookup table interpolation › Tetrahedral).
- **Checked against Resolve itself:** a chart of every lattice colour plus random
  ones, through the LUT in Resolve, exported as a 16-bit TIFF, compared with our
  own render. Done when p95 ΔE < 0.5.
- **The LUT sheet:** "LUT" title; *Footage* S-Log3 | Rec.709 | DaVinci Intermediate;
  *Size* 33 | 65; *Strength*; **Download**. In Resolve: Project Settings › Color
  Management › Lookup Tables › Open LUT Folder, drop it in, Update Lists.

## Beyond Huedini (ranked)

1. **Learn a look from a before/after.** Measured here: a LUT learned from one
   pair predicts other frames to ΔE 0.6–0.9. Grade a Moving photo's still in
   Lightroom, drop the export back, and the loop gets the same grade. The same works
   for any Sony clip. Nothing else in the app can grade a clip today.
2. **Presets that are his taste.** Chapters, board, photographers instead of 36
   stock palettes.
3. **"Already yours."** Before recolouring, the archive photos whose palette is
   nearest (colour search's multi-colour tray already does the matching).
4. **One palette across a series.** Album, Book spread or zine at a low amount,
   per-photo presets.
5. **Evidence.** Hue wheel and the result's palette against the target.
6. **No flicker by construction** on clips; any length; full resolution.

## Build order

Each phase is a brief per CLAUDE.md. Test on a throwaway `COLOUR_ARCHIVE_DATA`.

1. **The bar and Recolour, end to end, on archive photos.** ⓘ and the bar in the
   Inspiration viewer; Recolour in both viewers; pick an archive photo; preview with
   wipe and Strength; **Image** and **LUT** (S-Log3, Rec.709; 33/65) downloads.
   Done when: `npm test` passes new tests (identity at strength 0, `.cube` parses back
   to the same table, lightness unchanged within ΔE 1 on a grey ramp, an all-grey
   palette gives chroma < 0.005, S-Log3 decode matches Sony's published values,
   shader vs ffmpeg ΔE < 0.5 on 1,000 colours); `npm run check`, `npm run lint`,
   `npm run build`; headless Playwright shots of an Inspiration picture with its bar
   and of the Recolour preview with the wipe at 50%; `npm run a11y`.
2. **Import (preview only) and the Lightroom Preset** with how close it gets. Done
   when an imported photo leaves no file in the data folder after the sheet closes,
   and `npm run match:bench` reports the preset's distance on a palette set.
3. **The Resolve check** (needs Resolve: a chart through the LUT, p95 ΔE < 0.5) and
   the right S-Gamut3 read from one of Luca's clips.
4. **Beyond:** a learned look for Moving photos and clips; several photos at once.
5. **Lightroom exact look** (LUT inside a preset or profile), only if the one-file
   tests pass.

## Luca's answers (21 Dec)

Colours only; imported photos are preview only; exports LUT, Preset and Image; video
is S-Log3. True Tone and Night Shift are off on his Mac and iPad. Still open (Luca:
later, once he has a clip): which S-Gamut3, Resolve free or Studio and on which
computer; and the two one-file Lightroom tests.

## What Luca can provide (most accuracy first)

1. **Taste.** Pick between 2–3 variants on about 10 board pictures and photos. There
   is no ground truth for a palette grade, so this sets the role windows, drain and
   cast. An in-app Better / Worse mark, like Notes' Useful / Not useful.
2. **Before/after pairs.** 10–20 photos: a Lightroom export with every slider at
   default and the finished export, both full size sRGB JPEG, no crop between them.
   Plus 2–3 Sony clips with their still edited. They calibrate the learned look and
   say how close the Lightroom preset gets.
3. **Two one-file tests** (about 10 minutes): a preset carrying a LUT on the iPad, and
   a creative profile imported in Lightroom on the Mac (File › Import Profiles &
   Presets) to see whether it syncs to the iPad. Apply each to one named photo,
   export full size, drop the exports into Match's Check.
4. **DaVinci Resolve on this Mac** (not installed now), with 3D LUT interpolation set
   to Tetrahedral. With Studio, External scripting set to Local lets the Resolve
   check run by itself; without it, the check is one 16-bit TIFF export by hand.
5. **Video facts:** picture profile, Resolve version, colour management (question 5).
6. **A colour chart: not needed** (Luca asked, 21 Dec). The S-Log3 maths comes from
   Sony's published formulas; the free check is Resolve's own Color Space Transform
   (S-Gamut3.Cine/S-Log3 → Rec.709) against our LUT at strength 0, plus test images
   the app makes itself. A downloaded chart can't stand in for a real one: filmed off
   a screen or printed at home, its true colours are unknown. A real chart would only
   add a check of the camera's own colour, optional.
7. **Viewing:** True Tone and Night Shift off on the Mac and iPad when judging colour,
   one display preset, fixed brightness.
8. **Board pictures at full quality:** saved originals with their link, not
   screenshots (a screenshot moves colours and compresses them).

Not wanted: outputs from Huedini made with an account. Its Use Policy §12 bars
using its output to research competing products, and uploads give ElevenLabs a
permanent licence.
