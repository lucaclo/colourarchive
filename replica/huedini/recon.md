# Recon map: Huedini (ElevenLabs ElevenCreative, web and mobile)

Scope: Huedini's palette recolour of an image or a short clip, and the colour
features behind it (palette extraction, presets, swatch roles, compare, saved
palettes), to bring into Colour Archive.
For: Luca's own archive. Single user, local-first.
Date: 2026-12-21

## How this was done, and what wasn't

- The app (`elevenlabs.io/app/apps/huedini`) is behind sign-in: a headless load
  redirects to `/app/sign-in`.
- ElevenLabs' Prohibited Use Policy §12 bans using the Services or Output to
  research or develop competing products, and the ToS §4(d) takes a perpetual,
  irrevocable licence over uploads. So: **public sources only.** No sign-in to
  Luca's account, none of his photos uploaded, no network capture, no bundles read.
- Pixel tests were run on frames of ElevenLabs' own public promo videos. Scripts
  are in `node_modules/.cache/huedini/` (git-ignored); reference frames in
  `replica/huedini/screens/` (PNG, git-ignored). Neither ships.

## Sources

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | ElevenCreative's how-to article (X, reposted) | https://youmind.com/landing/x-viral-articles/ai-color-grading-huedini-guide | Official article, 25 Nov 2026. The five steps, the dominant/accent role, the 36 presets, 2–30 s video, bookmark to save. Original: https://x.com/ElevenCreative/status/2125669137045471359 (402 to the fetcher) |
| 2 | Official launch video | https://www.youtube.com/watch?v=xEeTA9I8W4k | 36 s, captions. Preset list UI (compact rows), three presets switched on one shot |
| 3 | Promo cut (reposted) | https://www.youtube.com/watch?v=akZFpmtRRAU | 40 s. The Presets panel, selection, result pill, compare wipe, "Original vs Huedini" side-by-sides (used for the pixel tests) |
| 4 | Impractical launch entry | https://impractical.ai/launch-videos/elevenlabs-huedini | Third party: every frame recoloured, 36 presets |
| 5 | MyKreaTool news | https://mykreatool.com/en/news/huedini-elevenlabs-ai-color-palette-generator | Third party: "public alpha", free tier credits claim, advice |
| 6 | Creators Toolbox | https://creatorstoolbox.com/@scout/post/n_0f3w20nuadnei | Third party: reuse a palette across a campaign |
| 7 | Creativity AI #103 | https://geekycuriosity.substack.com/p/creativity-ai-103-claude-apps-land | Third party: web and mobile, commercial use on paid plans, four-step flow |
| 8 | ElevenLabs ToS, Use Policy, ElevenCreative Terms | https://elevenlabs.io/terms-of-use, /use-policy, /creative-terms | PUP §12 (competing products, scraping), ToS §5(c) look and feel, §4(d) licence, Creative §1.3 third-party model providers |
| 9 | Prior Colour Archive research | `replica/round-15/ideas.md:218`, `replica/round-15/market.md:39`, round 18 `research/inspiration.md` | Lightroom on the iPad imports presets, not LUTs or profiles; Camera Raw 19 stacks three LUTs; Retouch4me/Image2LUT controls |
| 10 | LUT inside Lightroom XMP | https://github.com/ImDeokyong/pf3-converter, https://github.com/Macaron-Lawrence/film-sim-delivery | Open-source writers of creative profiles with an RGB table (Adobe base85 + zlib, 16-bit offsets from identity) |

Not found: any public help page, changelog, pricing line or tutorial that shows
the upload, palette editor or saved-palette screens.

## Core loop

Give it a photo or a 2–30 s clip and a palette (from a reference image or one of
36 presets), press Recolor, get the same shot in the new colours.

## Screens

| ID | screen | route / how to reach | purpose | key components | states seen |
| --- | --- | --- | --- | --- | --- |
| S01 | Entry | More Tools › Templates › Huedini, or the direct link | open the app | menu | (source 1 only) |
| S02 | Huedini panel, Presets | panel over the creative | pick a palette | title "Huedini" + "Alpha" badge, one-line subtitle, "Presets" heading, 2-column cards (sample photo, swatch strip of 5–6, name), check mark on the chosen card | filled, selected (S3 frames) |
| S03 | Preset list, compact | the official video | pick a palette | rows: a 6–7 swatch strip with the name under it, chosen row outlined | filled, selected (S2 frames) |
| S04 | Upload creative | left column, top | image or video (2–30 s) | dashed drop box "Image or video"; signed out it asks you to sign up | signed out (Luca's screenshot) |
| S05 | Color palette | left column | extract a palette | "Color palette" heading, an "Extract from reference" button, then the Presets grid; the main button reads "Recolor image" | signed out (Luca's screenshot); swatches after extraction not seen |
| S06 | Swatch editor | click a swatch | change one colour | hex field, colour selector, dominant / accent choice, Apply | not seen |
| S07 | Result | after Recolor | view the output | full-bleed output; a pill with mini swatches + palette name; "Original" pill; a vertical compare wipe with a ↔ handle | filled, comparing |
| S08 | Saved palettes | bookmark icon | reuse a palette on the next creative | bookmark | not seen |
| S09 | Examples gallery | right of the panel | show results | before/after cards with a centre wipe, a 2 × 2 palette chip, the preset's name on hover and a "Try this" button; one all-grey palette gives black and white | signed out (Luca's screenshot) |

## Flows

```
F01 Recolour with a preset
    S01 -> S04 upload -> S02 pick a preset -> Recolor -> S07
    happy path clicks: about 5 (open, upload, preset, Recolor, download)
    edge: clip under 2 s or over 30 s; preset with no colour the shot has

F02 Recolour from a reference
    S04 upload -> S05 reference -> (S06 edit) -> Recolor -> S07
    happy path clicks: about 6
    edge: reference nearly monochrome; reference and creative share no hues

F03 Edit one swatch
    S05 -> S06 hex or selector -> dominant | accent -> Apply

F04 Keep a palette for a series
    S07 -> bookmark -> S08 -> next creative -> S02/S08 -> Recolor

F05 Compare
    S07 drag the wipe; Original pill left, palette pill right
```

## Components

| component | variants | states | used on |
| --- | --- | --- | --- |
| Preset card | photo + strip (S02), strip-only row (S03) | default, hover, selected (check / outline) | S02, S03 |
| Swatch strip | 5–7 colours, dark to light-ish | static | S02, S03, S07 pill |
| Palette chip | 3 × 2 squares, white rim | static | side-by-side promo |
| Pill label | "Original" (dot), palette (mini swatches + name) | static | S07 |
| Compare wipe | vertical line, round ↔ handle | dragging | S07 |
| Hex field + selector | | editing | S06 |
| Role choice | dominant, accent | | S06 |
| Bookmark | | saved / not | S07, S08 |
| Alpha badge | | | S02 |

## Inferred data model

```
Palette     id, name, swatches[{hex, role: dominant | accent}], origin
            (preset | reference | edited), saved (bool)
            evidence: source 1 steps 3 and 5; S02 strips; S07 pill
            confidence: high for swatches and name, medium for role per swatch

Preset      name, sample image, palette (5–7 swatches); 36 of them
            evidence: S02, S03, sources 1, 2, 4
            confidence: high

Creative    media (image | video), duration 2–30 s, audio (kept)
            evidence: source 1 step 2, source 7
            confidence: high

Recolour    creative, palette, output (image | video), credits
            evidence: S07; credits from source 5 only
            confidence: medium (output format and size unknown)
```

Relationships: Palette 1–n Recolour; Preset 1–1 Palette; Creative 1–n Recolour.

Preset names seen (21 of 36), ElevenLabs' own and **not to be reused**: Rose Arcade,
Amber & Olive, Blue & Mustard, Cobalt Blush, Desert Blue, Dusty Teal & Burgundy,
Sandstone & Teal, Silver Orchard, Cream & Slate, Blue Haze, Blush & Sky Blue,
Crimson & Cobalt, Faded Sage, Film Colors, Graphite Bloom, Neon Afterglow, Rose Tint,
Electric Blue & Copper, Violet Dusk, Petrol Teal, Teal Glow, Coral & Midnight Teal.

## What Huedini does to the pixels (measured)

Frames from the promo's "Original vs Huedini" side-by-sides (source 3), the two
halves aligned to the pixel. Error is OKLab ΔE × 100 (about 1 is just visible).

| test | median | p95 | reading |
| --- | --- | --- | --- |
| Man and sky clip, untouched | 5.0 | 11.0 | how far Huedini moved it |
| One 17³ LUT fitted on 2 frames, scored on held-out frames | **0.57–0.85** | 2.2–8.4 | a single global colour map explains it; leftover error is only on edges (`screens/09`) |
| Best affine transform in OKLab (12 numbers), held-out | **1.12** | 8.7 | nearly linear: L × 0.87 + 0.04 (flatter), a × 0.57, b × 0.70 (less chroma), warm pushed cool |
| Dragon clip, LUT fitted and held out | worse than untouched | | the Huedini half is a re-render: head moved, spikes and scales differ, orange eye turned pink-red (`screens/10`) |

What the man clip's map does to each colour: lightness kept (mids and lights
−0.04, blacks +0.02); warm hues the palette lacks drained to near-neutral (cream
clouds, skin, grass: C 0.04 → 0.005); neutral greys pick up the palette's one real
colour (steel blue, h 228: C 0.006 → 0.028); blues pulled to that swatch's own
chroma (0.021 → 0.047; the chip's is 0.048).

Classic palette-only recipes scored against Huedini's output on a held-out frame:

| recipe | median | p95 |
| --- | --- | --- |
| untouched | 5.02 | 11.04 |
| swatch pairs with the palette's lightness (Chang et al. 2015 style) | 18.1 | 39.4 |
| nearest-swatch a/b shift, lightness kept | 3.91 | 10.16 |
| chromaticity snap to swatches, lightness kept | 4.10 | 10.48 |
| Reinhard mean/spread in a/b | 4.19 | 10.58 |
| Monge-Kantorovich linear transfer in a/b | 4.16 | 10.75 |

**Reading.** Huedini has two behaviours in its own promo: a global colour grade
(reproducible exactly as a 3D LUT) and a structure-guided generative re-render that
changes detail. ElevenCreative's terms say inputs may be processed by third-party
model providers (§1.3), which fits the second. The recipe that turns a palette into
the grade is its own: no classic palette transfer gets more than 22% of the way.
Lightness is preserved, and chroma the palette doesn't have is removed rather than
moved.

## Per photo (measured 22 Dec)

More pairs, all from public videos: the man clip, the neon clip (wipe pairs across
frames), the dragon clip (flat areas only) and 21 tiles of the launch video's collage
under three palettes (each tile registered, NCC 0.88–0.998; the tent tile isn't graded).
Error is the mean OKLab a/b gap × 100 per colour cell, lightness left out.

| test | mean gap |
| --- | --- |
| untouched | 4.20 |
| one affine map per photo, fitted to that photo (the floor) | 0.52 |
| one map shared by every photo | 0.8–4.6 per photo |
| the second grade (tone by lightness, fitted on the man clip) | 3.01 |
| move halfway toward the palette | 2.32 |
| **shared out by optimal transport, moved 0.58 of the way (shipped)** | **2.20** |
| the same with a hue-and-chroma move in place of the a/b mix | 2.18 |
| the shipped grade with Huedini's own chroma level per photo (oracle) | 2.07 |

**Reading.** Huedini's grade is made for each photo: the same palette does different
things to different photos. Each swatch gets about its share of the photo: a blue sky
under a warm palette with no blue goes neutral or warm; greys pick up the palette; an
orange under a navy palette turns violet. It also changes lightness per photo (mean
|ΔL| 5, up to 20), darker and harder under dark palettes, with no simple rule; we keep
lightness. Most of what still looks different side by side is that light, plus skies
Huedini commits fully to a palette hue where we stop at a muted mix.

## Replication verdict

| feature | can we | how in Colour Archive |
| --- | --- | --- |
| Photo in | 100% | any archive photo, board reference or upload |
| Clip in (2–30 s), audio kept | 100%, more | ffmpeg `lut3d` in the motion chain; any length; same LUT every frame, so no flicker |
| Palette from a reference, hex codes | 100% | `lib/palette.ts` (k-means, 6 OKLCH clusters with shares) |
| 36 presets | mechanism 100%, content 0% by choice | presets from Luca's own chapters, board and favourite photographers |
| Edit a swatch (hex, selector) | 100% | colour tray picker from round 2 |
| Dominant / accent role | ~80% | meaning not public; we define ours and test it |
| Recolor, global grade | 100% of the kind of transform | measured above: one LUT, ΔE < 1 |
| Same pixels as Huedini for the same palette | no | their recipe is theirs; ours gets colour to 2.20 of 4.20 untouched (see Per photo) |
| Recolor, generative re-render | 0%, skipped | changes detail; against local-only and no generative edits |
| Compare wipe, labels | 100% | Match's "Before / after" wipe already exists (`u_split`) |
| Save a palette, use it on a series | 100% | `.archive/palettes.json`; Match's batch presets.zip |
| Web and phone | 100% | the Mac is the engine; phone through the gate |
| Credits, plans, alpha, community sharing | skip | single user, local |

## Out of scope (cannot or should not be cloned)

- ElevenLabs' preset names, palettes and sample pictures, and the look and feel
  of the panel (ToS §5(c)).
- The generative re-render path (needs a video model; alters the photograph).
- Identical output for the same palette (their recipe is unpublished).
- Credits, plans, community gallery.

## No LUT

Huedini makes no LUT or `.cube`: none of the sources mention one, and its page's
only output is the recoloured file ("Recolor image"). Resolve LUTs are beyond it.

## Unknowns (need a sign-in to see, so left open)

Number of colours extracted; what dominant and accent change; output size, format
and codec; time per run; credit cost; whether presets can be edited; the saved
palette screen; error states for too-short or too-long clips; the phone layout.

## Size

Screens 9 (7 seen), flows 5, entities 4. Hard parts: a palette-to-grade recipe
with taste; carrying it into Lightroom on the iPad; wide-gamut colour from RAW;
shader and ffmpeg giving the same pixels. Size: M. The plan is in `plan.md`.
