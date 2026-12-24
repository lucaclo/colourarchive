# Recolour: internal audit and the plan past Huedini (24 Dec 2026)

Filed as GitHub issue #231, which is the brief; this is the background.

Scope: Recolour as it stands on branch `recolour-video` (uncommitted). That covers photos and
clips, the light-and-shade layer, Image, Preset and the LUT.

Measured on:
- the throwaway archive copy: 6 photos and Luca's 2 clips (a snowy range, a bay) under all 14
  boards;
- Huedini's 24 public pairs.

Error is OKLab ΔE × 100 throughout; about 1 is just visible. The scripts are listed at the end,
all local in `node_modules/.cache/recolour/`. Huedini was researched from public sources only,
as its terms require.

## Verdict

- **Ahead of Huedini.** We export for Luca's own tools: a Resolve LUT and a Lightroom preset
  (Huedini makes no LUT). We read S-Log3, import RAWs, and take your own colours. Everything
  stays on the Mac, and the full-size Image is 16-bit from end to end.
- **Level with Huedini.** The kind of transform: one smooth colour map per photo. That is
  what Huedini's own grade is, measured on its promo (recon.md).
- **Behind, or no better.**
  - Our grade, like Huedini's, cannot tell one object from another. It treats the sky, a sea,
    a face, a shadow and a dark coat by their colour and light alone.
  - Skin is not protected.
  - Distinct colours merge.
  - Skies go grey or amber.
  - Nothing tells Luca where a colour went, or lets him steer it.
  - The Lightroom preset is a slider fit that has never been opened in Lightroom on the iPad.
  - The LUT has never been opened in Resolve.
  - For a clip we hand back a LUT, where Huedini hands back the recoloured clip.
- **The way past.** The competitors that beat a palette grade do it with masks: Lightroom's
  adaptive presets, Resolve's Magic Mask, Apple's skin-aware styles. Colour Archive already
  makes those masks on the Mac:
  - Style Match's `lib/match/regions.ts` runs SegFormer scene classes (sky, foliage, water,
    buildings, ground), human parsing (skin, hair, clothing) and a soft subject matte
    (RMBG-1.4), all offline, in about 5–6 s a photo here.
  - Match's `xmp.ts` already writes Lightroom AI masks (Subject, Sky, Background), which
    Lightroom remakes on each photo.
  - The moving covers already run Apple Vision's subject mask on every video frame, smoothed
    by a 5-frame median (`lib/motion/cover.ts`).
  
  Recolour uses none of it. Wiring it in is the single biggest step, and most of it is
  already built.

## Part 1: the audit

Severity:
- **Critical:** visible on Luca's photos, and it stops Recolour beating Huedini.
- **Major:** visible, or a risk to what is already built.
- **Minor:** a polish point.

### A. The colour model

**A1. Critical. One colour function for the whole frame, so objects can't be told apart.**
Every pixel of the same colour and light gets the same answer, whatever it belongs to.

Evidence:
- Measured inside Match's real sky masks, the grade mostly drains the sky instead of giving it
  the board's colour:

  | Photo | Sky as shot | Under most warm boards | Exceptions |
  |---|---|---|---|
  | Blue-sky photo 1 | C 0.112 | C 0.011–0.037, still blue | board 4 turns it amber (h 67), board 7 pink (h 358) |
  | Blue-sky photo 2 | C 0.115 | C 0.017–0.04 | board 8 turns it amber (h 67) |

- progress.md's Next already concedes it: "skies that Huedini keeps cool … turn amber here too,
  since no colour rule tells them apart".
- The brown-sea fix had to weight colours by the share-out because light alone picked the
  wrong object.
- The light layer cannot tell a dark coat in the sun from a white wall in shade at the same
  lightness. To it, both are "shade".

Theory: colour constancy. A viewer separates a surface's own colour (its albedo) from the
light falling on it. A grade that moves material and illumination together reads as a filter.
That is Luca's own word: "instead of throwing on a blank filters, different colours should
interact with different lighting and objects".

**A2. Critical. Skin is not protected.**

Evidence: 84 grids of skin tones put through every photo × board grade (OKLCh L 0.45–0.8,
C 0.04–0.11, h 40–70).
- The hue moves a median 18°, and 68° at p90.
- In 12 of 84 grades, most skin leaves skin hues altogether. Under the green and teal boards
  (10 and 11), 81–93% of skin comes out green or teal.
- On average 26% of skin goes grey (C < 0.02). Under the grey boards that is all of it, which
  is by design.

Colourists hold skin within about 10° of the skin line. Skin is the most-judged memory
colour; a teal face reads as an error, not a look. Huedini drains or moves skin too (the man
clip: C 0.04 → 0.005), so matching Huedini here means matching its weakness. The audit set
has no photo with people in it, so this had never been measured before today.

**A3. Major. Distinct colours merge.**

Method: the photo's own k-means colours (8 clusters, those covering at least 3% of the frame),
on the 12 boards with any colour.
- 18% of the pairs that start clearly apart (an a/b gap of 8 or more) end within 3 of each
  other.
- The median colour spread falls to 0.67 of the original, and mean chroma to 0.65.

That is where subject-against-background separation goes: two hues given the same swatch
become one. Separation is what makes a grade look designed, not washed. It is the whole
point of teal and orange.

**A4. Major. The board is cut down to 6 area-weighted swatches.**
- The light layer rebuilds "the board's colour at this light" from those 6 points through a
  0.12-wide bell. It never looks at the board's own pixels, so it can't know that the board's
  shadows are blue and its highlights cream unless two swatches happen to say so.
- A small salient accent (a red coat, a sign) is weighted by its area, not by how much it
  shapes the look.
- When the colours come from a picture, the picture itself should be used. Your own colours
  (no picture) still need the swatch path.

**A5. Major. The light falling on the scene isn't modelled.**
- A tungsten interior or a blue shade is treated as colour content. Its cast is shared out
  over the swatches like any other colour.
- Relight is the only light model. It is built, off by default, and cut down to hue only.
- Theory: adapting to the light comes first (CAT16 or von Kries in linear light, after
  estimating the light), then the palette. See research B4.

**A6. Major. sRGB only, and an 8-bit JPEG out.**
- `fitGamut` cuts chroma to fit sRGB, and the Image is an sRGB JPEG.
- The A7C II's RAWs and the Mac and iPad's P3 screens hold saturated colours that sRGB can't.
  A Recolour of a RAW loses them twice: in the decode and in the grade.
- The 16-bit path inside `render.ts` ends at 8 bits.

**A7. Minor. Perception effects aren't handled.**
- **Simultaneous contrast:** a pale yellow glow beside a pink sky reads green though it
  measures yellow (board 11, known-issues). The grade works pixel by pixel.
- **Bezold–Brücke:** a hue shifts as its light changes, and the light layer moves lightness by
  0.3.
- **Helmholtz–Kohlrausch** is half-handled: keeping the mean of R, G and B as chroma rises.

**A8. Minor. One Strength moves colour and light together.**
Luca has called light both ways: "colours only" on 21 Dec, Huedini's light on 22 Dec, light
and shade on 23 Dec. A Light control of its own would let each photo choose.

**A9. Major. Process: a step got past our own smoothness check.**
- With relight on, the hue limit swapped sides at half a turn, stepping 3.5 ΔE between
  neighbouring 8-bit levels.
- `smooth-boards.mts` samples 3,000 random colours and printed "worst 2.32". The reviewer
  found the step.
- Fixed today. The new `steps.mts` grades 840,000 pairs of 8-bit neighbours (worst 2.49, as
  with relight off), and a test pins it.
- The reviewer also showed that six safety details of the halo work were pinned by no test;
  all six are pinned now. Lesson: check that a new test fails on a broken copy.

### B. Rotoscoping and video

**B1. Critical. Recolour has no masks.**
Everything A1 needs already runs in the app, for other features: Match's regions, the
covers' per-frame Vision mask, and the hand brush (`lib/ui/brush-subject.ts`).

**B2. Major. No graded clip comes out.**
- Huedini returns the recoloured clip. We return a `.cube`, which needs Resolve.
- Resolve isn't installed on this Mac, and the LUT has never been opened in it: `lut:check`
  compares against ffmpeg's reading of it.
- A "Save clip" (ffmpeg `lut3d`, audio kept) is a small build; recon.md already listed it as
  "100%, more".

**B3. Major. Display-referred only.**
- S-Log3 goes to Rec.709 with a shoulder from 0.8, so the look is baked to SDR Rec.709.
- There is no log-to-log or DaVinci Wide Gamut LUT to sit before Resolve's output transform,
  and no HDR.
- As the last node in Resolve that is acceptable. It is not how a colourist would want a look
  delivered (research B6).

**B4. Keep. One grade for a whole clip means no flicker.**
Up to 24 keyframes are pooled into one sample. Any mask work must keep that property. Masks
flicker from frame to frame; the grade inside them must not.

**B6. Major. Licences on the masks Match already runs.**
- SegFormer's weights (the scene model and the clothes model) are under NVIDIA's
  non-commercial, research-only licence.
- They are fetched at run time, not shipped in the repo, and the use is personal. Still, a
  feature built on them inherits that licence.
- Apple's DETR semantic model is Apache-2.0 and 30–40 ms a frame (against ~3 s), and covers sky,
  tree, grass, sea, river, water and building. That is the clean route (plan 2.1).

**B5. Opportunity. Shooting in the look.**
The A7C II takes user LUTs for S-Log3 monitoring (research A4). The same grade could ride on
the camera.

Luca's clips are 4K 10-bit 4:2:2 H.264 (yuv422p10le), so steep curves have the bits to
avoid banding. The light map's slope limit of 2.5 stays the guard.

### C. Exports and parity

**C1. Major. The Lightroom preset is a slider fit, and has never been tried for real.**
- In Match's Lightroom model, 71 of 84 photo × board fits reach "Same grade" (0.75 or less).
  The median is 0.53, p90 0.81, and the worst 1.70, 2.3 times the word's limit.
- It has never been opened in Lightroom on the iPad (open since 21 Dec).
- Sliders can't hold a 3D colour map, so the fit is the ceiling. A creative profile with a
  LUT inside it could match exactly (research A1).

**C2. Major. The preset carries no masks.**
Match's `xmp.ts` writes AI-mask corrections for Subject, Sky and Background, with Lightroom
remaking the mask on each photo. Recolour's preset could carry the sky's and the subject's
own grade the same way. Huedini can't follow there.

**C3. Major. The LUT is unverified in Resolve, and Resolve reads LUTs another way by default.**
- The LUT has never been opened in Resolve (B2).
- Resolve's 3D LUT interpolation defaults to trilinear. Ours is tetrahedral everywhere: the
  preview, ffmpeg and `lut:check`.
- Read both ways on the S-Log3 LUT under all 14 boards:

  | Size | Trilinear against tetrahedral, p99 | Worst |
  |---|---|---|
  | 65³ (default) | 0.81 ΔE | 4.57 ΔE |
  | 33³ | 2.30 ΔE | 12.9 ΔE |

- The LUT sheet should say to set Project Settings › Color Management › 3D Lookup Table
  Interpolation to Tetrahedral. `lut:check -- cst` should test both.

### D. The sheet

**D1. Major. You can't see or steer where a colour goes.**
- There is no map from the photo's colours to the swatches each one took.
- There is no "this colour to that one" pin, and no way to keep a colour as it is.
- Huedini has none of this either. That makes it an easy lead.

**D2. Major. No regions control: Sky, People, Rest.**
This follows from B1.

**D3. Minor. On the phone the preview is small.**
- About 40% of the screen sits empty below the swatches (`sheet-light-phone.png`).
- The preview could take that space, or Strength and Before / after could sit nearer the thumb.

**D4. Minor. One photo at a time.**
This was settled for the first round (21 Dec: "Not this round: … several photos at once").
A set graded to one board, an album or a zine spread, is where a palette tool earns its keep.
That is Luca's call (see the plan).

**D5. Minor. No named palettes.**
Settled on 22 Dec: only the last colours of your own are kept. It is listed here only as an
input to D4.

### E. How we judge it

**E1. Critical. Our yardstick measures likeness to Huedini, not quality.**
- On Huedini's 24 pairs, the light layer Luca asked for moved us further from Huedini: whole
  5.47 → 5.83, colour 2.61 → 3.02.
- So "closer to Huedini" and "better to Luca" have come apart. Part of the reason: the Huedini
  he remembers may include its generative re-render path. One of its promo clips is a
  re-render (recon.md), and no colour map can match a re-render.
- The target from here is Luca's eye, measured: blind A/B choices on his own photos (plan 0.4).

**E2. Major. The audit set is narrow.**
- 6 photos and 2 clips. None has people in it, and none is night, neon, tungsten or a close
  view of foliage.
- 14 boards, two of them grey.
- Skin had never been measured until today.

**E3. Major. Two real-world checks have been open since 21–23 Dec.**
The preset in Lightroom on the iPad, and the LUT in Resolve. Everything downstream of them is
unverified.

## Part 2: what the others do, and what the research says

Three research passes, public sources only. Their source lists are in the session; the links
below are the ones the plan leans on.

### Competitors

| Tool | Objects | Skin | Video | Out | Its weak spot |
|---|---|---|---|---|---|
| **Huedini** | None described. Swatches can be dominant or accent | Nothing public | Clips 2–30 s, every frame recoloured | The file only, on credits | No independent reviews. Unchanged since its 24 Nov launch. Cloud and credits |
| **Lightroom 16 / Lr 10** (Nov 2026) | AI masks for subject, sky, background, people (skin, hair, eyes…), landscape, depth. **Colour grading inside masks.** Adaptive presets remake masks on each photo | Point Color; a **vectorscope with a skin line** | Video takes profiles and presets | XMP presets with masks, profiles | Sky halos round trees, masks that need "Update AI", the Adaptive profile turning wood floors orange |
| **Resolve 21** | Magic Mask v2 tracks people and objects; the Photo page brings it to stills; Studio AI region tracking | ColorSlice has a skin vector | The strongest tracking here | LUT, PowerGrade | Shot Match is a black box and assumes Rec.709. Magic Mask v2 is slower than v1 (6–13 fps against 20–42) and flickers on hair |
| **Evoto 8** | **Maps the reference's skin, hair, sky and background to the same parts of the photo**; per-region strength | "Skin stays natural, the background takes the mood" | **Tracks each person through occlusion** | Its own presets only | Credits expire; a match clears your edits |
| **Colourlab AI 4** | v3 had Region Match (skin, sky); v4 has none | v3 only | Match per clip, **shadows, midtones and highlights matched apart** | Rendered video only | Overwrites grades; Apple silicon only |
| **Luminar** | "**Match similar objects' colour**": sky to sky, car to car | No | Stills | Mood LUTs | Foggy results; sky mask edges |
| **Adobe Express recolor** | Segmentation into "natural" and "unnatural" regions | **Skin, hair, water and skies keep their colours** | No | Graphics | Graphics only |
| **Apple Photographic Styles** | Person, skin and sky masks for local changes | Five undertones tuned to skin | Capture only | None | One undertone for a whole group. Apple bought color.io (Jan 2026) |

**What a single colour map can't match:**
1. Region-to-region matching by meaning (Evoto, Luminar).
2. Skin and memory colours protected by masks rather than hue ranges (Adobe Express, Apple).
3. Tone that differs across the frame (Adobe Adaptive's 12,288 curves plus sky and subject
   tables; Lightroom's depth masks).
4. Masks that travel with the look (Lightroom's adaptive presets).
5. Tracking from frame to frame (Resolve, Evoto).

**The gaps their users name:**
- ragged mask edges;
- skin and neutrals going wrong;
- black boxes that don't say what they did;
- references that only work on similar shots;
- cloud, credits and lock-in;
- log footage left out.

A local tool with soft masks, an explicit map of where each colour went, and open
`.cube`/`.xmp` files answers all six.

### What the research settles

**Masks on a Mac:**
- Apple's DETR semantic model (Core ML, Apache-2.0) runs in 29–43 ms and covers sky, tree,
  grass, sea, river, water, building and person.
  https://huggingface.co/apple/coreml-detr-semantic-segmentation
- Vision adds person segmentation (with a stateful setting for video), foreground instance
  masks and per-person masks.
- MediaPipe's multiclass model gives face and body skin (Apache-2.0).
- Vision has no sky mask.
- Upsample the masks edge-aware (`CIEdgePreserveUpsample` or a guided filter), and blend the
  tables' outputs by normalised soft mattes. Tetrahedral interpolation is linear in the
  table's values, so the blend can draw no edge the mattes don't have.

**Tracking:**
- Large regions (sky, foliage, water, buildings): segment every frame and smooth over time
  with optical flow (VideoToolbox) and hysteresis.
- People: Vision person segmentation, or EdgeTAM (Core ML, Apache-2.0), seeded from the masks
  with no clicks.
- Estimate for a 4K 10 s clip: 2–6 minutes.

**Light against material:**
- Only splitting the picture into light and surface colour (intrinsic decomposition) tells a
  dark coat from a shadow.
- The best method (Careaga and Aksoy) is academic-only and patent-pending.
- Marigold-IID-Lighting (OpenRAIL++) gives colour shading but was trained on interiors.
- The cheap stand-in is an edge-aware base layer of log luminance as "lit-ness". It
  separates broad shade but still confuses dark materials.
- Either way, apply the result as smooth gains on the original. No generated pixels, so the
  no-generative-edits rule holds.

**Lightroom:**
- A creative profile can carry the exact table (`crs:RGBTable`). The encoding is
  reverse-engineered, not documented: zlib, Adobe's base85, deltas from identity, blue fastest.
  https://github.com/MariuzM/learning-archive/blob/main/lut-to-lightroom-camera-profile/docs/XMP_RGBTABLE_FORMAT.md
- At most 32³, with an Amount of 0–200, applied to display-referred pixels.
- Lightroom on iOS can't import profiles. One imported into Lightroom desktop (the cloud app,
  which is on this Mac) syncs to the iPad.
- Presets with AI masks are remade on each photo, and People masks reached the iPad in Nov 2026.
- The mask codes (`MaskSubType`, `MaskSubCategoryID`) are reverse-engineered, and the sources
  conflict. Capture them from Luca's own Lightroom before writing them.

**Resolve:**
- Trilinear interpolation by default (C3).
- `.drx` is undocumented and points to LUTs by path.
- DCTL is Studio-only.
- External matte clips work in the free version.

**Sony A7C II:**
- 16 user-LUT slots, `.cube` at 17 or 33 points (65 won't load), S-Gamut3.Cine / S-Log3 in,
  in `/Private/Sony/PRO/LUT`, names of at most 63 characters.
- Display LUT is for monitoring only.
  https://helpguide.sony.net/ilc/2360/v1/en/contents/211h_manage_lut.html

**Colour science:**
- OKLab is right for this. It is best on lightness and chroma, though blue–cyan isn't perfectly
  uniform. It has no Helmholtz–Kohlrausch term (saturated colours look brighter; Resolve's
  "density" darkens them to match) and no surround model.
- Skin: viewers reject a skin hue shift much more than a lightness shift, and preferred skin is
  a little more saturated than real skin. In OKLCh, skin sits near h 44–46°, C 0.05–0.06; a
  protection band of h 35–65°, C 0.03–0.13 is a reasonable start, weighted to hue.
- Light first: estimate the light (grey-edge, or FFCC), adapt with CAT16 in linear light, then
  transfer the rest.
- Scene-referred: colourists grade log in DaVinci Wide Gamut / Intermediate or ACEScct, with
  the display transform last.

**Judging it:**
- palette EMD;
- ΔE inside the protected regions (skin, sky, neutrals);
- CAMBI for banding;
- Hasler–Süsstrunk colourfulness;
- warping error for flicker;
- above all, two-alternative forced choice scaled with Thurstone or Bradley–Terry, with
  bootstrap intervals. https://github.com/mantiuk/pwcmp

## Part 3: the plan

**Rules for every step:**
- Local only; no generative re-render; Luca's flow and exports as settled.
- One grade everywhere: the preview, Image, Preset and LUT give the same pixels.
- Each step is checked on the audit set (0.3) and judged by Luca blind (0.4). It ships when it
  wins, not when it moves closer to Huedini.
- Steps of 8-bit neighbours stay at 2.5 or under (`steps.mts`). Each new safety rule gets a
  test that fails on a broken copy.

Sizes: S is up to a day, M a few days, L a week or more.

### Phase 0: ground truth (do first)

- **0.1 S. Commit `recolour-video`** (#228, light and shade, the relight fix, 3 new tests) and
  open a PR. *Luca's word.*
- **0.2 S. The two real checks.**
  - One Preset in Lightroom on the iPad.
  - The LUT in Resolve, set to Tetrahedral.
  - The LUT sheet's info gains one line: "In Resolve, set 3D LUT interpolation to Tetrahedral."
  - `lut:check -- cst` also reports a trilinear reading.
  - *Done when:* both are seen on Luca's own devices, and each difference is written into
    known-issues.
- **0.3 M. Audit set v2.**
  - About 40 photos from the archive copy, chosen by kind: people of several skin depths,
    night and neon, a tungsten interior, foliage, water, snow, sunset, overcast, black and
    white. Plus his two clips and the 14 boards, plus 6 palettes of his own.
  - `audit.mts` gains:
    - skin drift inside `people.skin` masks;
    - sky colour inside `scene.sky` against the board's sky;
    - merged colour pairs;
    - colourfulness;
    - steps;
    - for clips, CAMBI and warping error.
  - *Done when:* `audit.mts '<looks>'` prints every column for today's grade, and the numbers
    in this audit are reproduced.
- **0.4 M. Luca's eye as the target.**
  - A local Compare page (not in the tab bar), reached from ⌘K "Compare grades". It shows two
    versions of one photo under one board, sides random.
  - Buttons: "Left", "Right", "Same". A count: "12 of 40".
  - Keyboard ← → ↓; swipe on the phone.
  - Choices are kept in the Mac's data folder. Scores are Bradley–Terry with bootstrap
    intervals.
  - *Done when:* a 40-pair session gives a ranking with intervals, and a change is accepted
    only when it wins.

### Phase 1: a better single grade (one table still, so Preset and LUT keep parity)

- **1.1 S–M. Skin keeper** (A2).
  - Colours in the skin band (OKLCh h 35–65°, C 0.03–0.13, L 0.3–0.85, soft edges) turn at
    most 8° and keep at least 70% of their chroma.
  - They still take the board's light. Hue is weighted over chroma.
  - As a single map it also keeps wood and sand; Phase 2 narrows it to real skin.
  - *Done when:*
    - skin drift p90 is 10° or under;
    - no grade pushes over 5% of skin out of skin hues (today 12 of 84 grades do);
    - Huedini's pairs worsen by 0.2 at most;
    - steps stay at 2.5 or under;
    - it wins blind.
  - *Luca's call:* on by default.
- **1.2 M. Separation keeper** (A3).
  - Keep part of each colour's offset from the mean of the colours that took the same swatches
    (about 0.4, within the chroma cap). Two hues given one swatch then stay apart.
  - *Done when:* merged pairs fall from 18% to 8% or under, the median spread rises from 0.67
    to 0.8 or more, steps are unchanged, and it wins blind.
- **1.3 M. Light first** (A5).
  - Estimate the photo's light from the sample (grey-edge, confidence-weighted).
  - Adapt in linear light with CAT16, then share out.
  - Relight at 0.8 (*Luca's call*).
  - *Done when:* a tungsten interior and its daylight-balanced copy come out within 2 ΔE of
    each other, and Huedini's pairs are unchanged.
- **1.4 M. The board's own light** (A4).
  - When the colours come from a picture, measure its colour at each light from its pixels (a
    65-point ramp of a and b by lightness band) and feed the light layer from that.
  - Accents are weighted by saliency (Vision's attention map).
  - Your own colours keep the swatch path.
  - *Done when:* the graded photo's shadow, midtone and highlight colours sit closer to the
    board's measured ones than today.
- **1.5 S. Light, its own control** (A8).
  - Under Strength, a `.switch` "Light" (on by default). Off keeps the photo's own light:
    `zoneTone` 0, and the light map is the identity.
  - It travels with Image, Preset and LUT.
  - *Decisions touched:* 2026-12-22 and 2026-12-23 (light).
- **1.6 M. Wide gamut** (A6).
  - Fit the gamut to Display P3, not sRGB, and decode RAWs to P3.
  - The Image becomes a P3-tagged JPEG, with a 16-bit TIFF in the Save menu. The preview
    canvas is `display-p3`.
  - *Done when:* a P3-only red from a RAW keeps its chroma through Save, and the Mac shows the
    Image as the preview showed it.
- **1.7 S. Perception guards** (A7).
  - Where the grade raises chroma, darken slightly (density, against Helmholtz–Kohlrausch).
  - Check sky-blue moves for hue in ICtCp as well as OKLab.

### Phase 2: objects (rotoscoping for stills)

- **2.1 M. Masks for Recolour** (A1, B1, B6).
  - First, reuse `lib/match/regions.ts` as it is: sky, foliage, water, buildings, ground,
    subject/background, skin, hair, clothing. About 5–6 s a photo, cached per photo.
  - Then move to licence-clean, faster models through one Swift helper, compiled as `cover.ts`
    compiles its own: Apple's DETR (Core ML) for scene classes, Vision person segmentation
    (accurate), and MediaPipe multiclass for skin.
  - Masks are upsampled edge-aware and normalised.
  - The board is segmented too, so its sky and skin are known.
  - *Luca's call:* keep SegFormer while building, or switch first.
- **2.2 L. A grade per region.** Each region shares the palette out on its own:

  | Region | Its grade |
  |---|---|
  | Sky | the board's sky colours if it has one, else its lightest swatches; it commits to the hue, no grey skies |
  | Skin | the skin keeper, plus the warmth of the board's light |
  | Foliage, water | the board's colours of that class, else the nearest |
  | Rest | today's grade |

  - Each region's table is the global one plus a bounded correction, so a wrong mask can't do
    much.
  - The tables' outputs are blended by soft mattes.
  - *Done when:*
    - skies take the board's sky colour (today they are drained to C 0.01–0.04, or amber);
    - skin drift inside real skin masks is 8° or under;
    - there are no halos at mask edges (a new edge metric: ΔE across a 9 px band against
      inside);
    - it wins blind.
- **2.3 M. Lit and shaded within a region.**
  - An edge-aware base layer of log luminance weights a pair of tables per region, one for lit
    and one for shade.
  - Spike: Marigold-IID-Lighting as smooth gains on stills. Taken up only if it wins blind
    outdoors.
- **2.4 M. Preview.** The shader samples up to 4 tables and an RGBA texture of 4 mattes, and
  stays live at 2048 px.
- **2.5 M. Image.** Full-size masks, with the tables blended per pixel in 16 bits.
- **2.6 M. Preset with masks** (C2).
  - The global fit plus AI-mask corrections for Sky, Subject or Background, and People skin,
    each fitted to its region. This uses Match's `xmp.ts` mask writer, and Lightroom 16's
    colour grading inside masks.
  - The codes are taken from an XMP that Luca's own Lightroom writes.
  - *Done when:* applied in Lightroom on the iPad, the masks rebuild and the regions match the
    preview ("Same grade" per region).
- **2.7 M. The sheet: regions and pins** (D1, D2).
  - Under the colours, a `[data-seg]` row: "All", "Sky", "People", "Rest". A region chosen
    shows its mask as a soft outline on the preview (nothing over the photo when none is
    chosen).
  - Per region, a `.switch` "Keep" (keeps its own colours) and its own Amount.
  - A tap on the photo picks that colour; a tap on a swatch then sends it there.
  - "Fix mask" opens the hand brush (`lib/ui/brush-subject.ts`).
  - Errors use the corner note. Targets at least `var(--hit)`. Reduce Motion is respected.
- **2.8 S. Where the colours went** (D1). Under the bar, a thin strip of the photo's own
  colours, each joined to the swatch it took. It reads at a glance and answers "black box".

### Phase 3: video

- **3.1 S. Save clip** (B2).
  - With a clip, "Save" comes back: the whole clip through the same table (ffmpeg `lut3d`,
    tetrahedral), straight from S-Log3.
  - ProRes 422 HQ `.mov` by default, HEVC 10-bit as the other choice. Audio kept, Rec.709
    tagged.
  - That is Huedini's own output, done locally and at any length.
  - *Done when:* frames of the saved clip match the preview's frames within 1 ΔE p95.
- **3.2 L. Tracked regions.**
  - Large regions: segmented every frame, smoothed by flow-warped averaging with hysteresis.
  - People: Vision person segmentation (balanced, stateful) or EdgeTAM, seeded from the masks
    and re-seeded at keyframes. Skin inside people.
  - The region tables are bounded to the global one and blended per frame.
  - *Done when:* warping error is within 10% of the single-table render's, there are no edge
    halos, and a 4K 10 s clip finishes in 6 minutes or less on this Mac.
- **3.3 M. A scene-referred look** (B3). In the LUT sheet, "For" gains a choice for a look LUT
  in DaVinci Wide Gamut / Intermediate, to sit between Resolve's CSTs, with Resolve's own tone
  mapping. The baked S-Log3 → Rec.709 LUT stays the default.
- **3.4 S. In the camera** (B5).
  - In the LUT sheet, "Size" gains "A7C II": 33³, S-Gamut3.Cine / S-Log3 in, a name of at most
    63 characters.
  - One line of info: "Copy to /Private/Sony/PRO/LUT on the card."
  - *Done when:* the camera loads it and its Display LUT looks like the preview.
- **3.5 M. Regions to Resolve.** One `.cube` per region, plus grey matte clips (ProRes 4444)
  and a one-page node recipe (external matte into each node's key). Works in free Resolve: no
  DCTL.

### Phase 4: past everyone

- **4.1 M. The exact grade in Lightroom** (C1).
  - A creative profile with the table inside (RGBTable, 32³, sRGB or P3), Amount 0–200 for
    Strength.
  - Imported once into Lightroom desktop on the Mac, it syncs to the iPad.
  - Also test whether a preset carrying the look itself imports on the iPad directly.
  - This replaces the slider fit's ceiling (worst today 1.70).
  - *Decision touched:* Round 15's "Lightroom on the iPad imports presets, not LUTs or
    profiles". Still true for import on the iPad; the route is the sync.
- **4.2 M. A set in one board** (D4). An album or a zine spread graded from the set's pooled
  colours, so the set reads as one. *Re-opens 2026-12-21's "not this round: several photos at
  once": Luca's call.*
- **4.3 S. Keep apart.** A `.switch` "Keep apart": the subject's hue distance from the
  background stays at least as it is in the photo (teal-and-orange separation), using the
  subject matte.
- **4.4 M. Learn his taste.** His blind picks tune `DEFAULT_PARAMS` per kind of board (warm,
  cool, pastel, dark, grey).
- **4.5 S. Say what moved.** One quiet line under the preview, from the regions: "Sky to the
  board's blue · skin kept".

### Luca's calls

1. Commit `recolour-video` and open a PR.
2. Relight on at 0.8.
3. Skin keeper on by default.
4. Masks: build on SegFormer now (research licence), or switch to Apple's models first.
5. Several photos at once (4.2), which re-opens 21 Dec.
6. The Lightroom profile route (one import on the Mac's Lightroom).
7. Install free Resolve on this Mac for the checks.

### Order

0.1 → 0.2 → 0.3 → 0.4, then 1.1, 1.2, 3.1 (each small, each visible), then 1.3–1.6, then
Phase 2 (2.1 → 2.2 → 2.4 → 2.5 → 2.6 → 2.7 → 2.8), then 3.2–3.5, then Phase 4.

## Scripts behind the numbers

All in `node_modules/.cache/recolour/` (git-ignored).

| What | Script |
|---|---|
| Huedini's pairs | `bench-looks.mts` |
| The audit table | `audit.mts` |
| Skin, preset parity | `probe-audit.mts skin`, `probe-audit.mts preset` |
| Colour separation | `probe-sep.mts` |
| Sky inside real masks | `sky-probe.mts <photo>` |
| Steps of 8-bit neighbours | `steps.mts` |
| Trilinear against tetrahedral | `interp.mts` |
| Halo bands | `halo.mts` |
| Table against grade | `smooth-boards.mts` |
| Labelled sheets | `lucasheet.mts` |
| Classic transfers | `baselines.mts` |
