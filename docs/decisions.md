# Decisions

Settled calls, newest first within each section. Don't re-open one without a reason
from this session; if you do, say which line and why. Add new ones with the date.

## Product
- 2026-12-30 · Round 21 (Luca: "do everything", after the 30 Dec list; plan
  `replica/round-21/plan.md`). Calls made while building, Luca's to confirm, are marked (confirm).
- 2026-12-30 · Releases are signed with one self-signed certificate, "Colour Archive Release"
  (to 2046): `MAC_RELEASE_CERT_P12_BASE64` and `MAC_RELEASE_CERT_PASSWORD` set on 30 Dec (#167).
  The `.p12` lives in `~/Library/Application Support/Colour Archive Signing/`, its password in the
  login keychain; never in the repo. Done when two releases in a row print the same
  `certificate leaf` requirement.
- 2026-12-30 · #174 at home: photos shared from the iPad's Shortcut or brought by the inbox are
  arrivals (`.archive/arrivals.json`, git-ignored): one upload request or one inbox scan is one
  batch; the page's own uploads (`from=page`) aren't. Add & remove shows "Arrived 3" between the
  head and the toolbar, Keep all, each tile's Chapter and Remove with Undo, and Check on a tile
  whose camera name matches a Match download (only while its report is still on the Mac
  (confirm)). The strip fills on the next load, not live. The Shortcut is made and signed
  (`shortcuts sign --mode anyone`) on the Mac per request, with its own address, never in git, and
  sends `Origin` (the built server refuses a form POST with none; Astro `checkOrigin`). /get shows
  Get Shortcut only when the Mac serves it. The Mac app says "3 photos arrived." with no title when
  no window is in front. Away from home waits on #171.
- 2026-12-30 · **By shoot** (L3): contact sheets in the brand menu and ⌘K, opening in place like an
  album at `/album/by-shoot`. A digital shoot ends at a gap of 3 h; film is a roll
  (`inferRolls`); undated digital is left out; newest first, film by its first scan. A sheet: the
  date or "Roll 4 · scanned Jul 2025" (S4: every roll title says "scanned"), the place on the Mac
  only, the count in mono, a 6 px band of its frames' colours, the frames numbered on a dark
  strip (132 px desk; on a phone rows fill the strip by each frame's shape). Mac only: Zine from
  this, Plan again. Published sheets carry date and count only. Short sheets sit side by side on
  the desk; By shoot hides the album actions (confirm).
- 2026-12-31 · **2026 in colour**: `/year/<yyyy>`, prerendered for each year with dated digital
  photos (`medium` digital, by UTC year, as Insights' Year columns, which now count the same way
  and link to it), published too. The opener is the year's photos as full-height slices of their
  own colour, capture order, the year in Fraunces italic at ~34vw, and "57 photographs"; soft
  scrims only where contrast needs them (numeral 3:1, count 4.5:1). Then each month (italic name,
  mono count, By month's band, its photos in justified rows), then the year's chapters as one
  band; on the Mac **Zine from 2026** (`/book/zine?ids=`). Photos open full size in a new tab, as
  `/book/view`'s do. Its preview image is the field. ⌘K finds "<yyyy> in colour" when typing (a
  Years group). Photos with no medium yet are left out, so a month can count fewer than its By
  month row (confirm).
- 2026-12-31 · Each photo has its own page on the published site, `/p/<id>` (S11): its preview is
  1200×630, the photo whole on the viewer's own ground from its colours; its title is the photo's
  name as the viewer says it (kind, chapter, month; film "Frame 12, Roll 4, Camel", never a roll's
  given name); then it opens the Archive's viewer. Built only for the published copy and in dev
  (the Mac's own build would take 70 s longer), so `deploy:site` takes about 90 s more. The
  viewer's **Copy link** follows Save (behind More on a phone) and copies the published address.
- 2026-12-31 · **Directions** (S8): on each kept spot and under the Day plan (to its first stop,
  with "Be there by 16:20" from that stop's time). Apple Maps on Apple devices, Google Maps
  elsewhere.
- 2026-12-31 · Similar on the published site (#175): the viewer shows Similar from the build's
  `similar.json`, twelve at the Mac's default weight (60), with no slider.
- 2026-12-30 · The zine fills from a list: `/book/zine?ids=a,b,c` spreads them across the pages in
  order, once each, the rest blank; a zine that isn't empty asks "Replace these pages?" first;
  unknown ids change nothing.
- 2026-12-30 · A chapter move has Undo everywhere (#116): the Book already had it; Add & remove's
  moves use the shared bar ("Moved to Blue", "Moved 3 to Blue"); the viewer's sits in the chapter
  menu's own status line, never over the photo (confirm).
- 2026-12-25 · Recolour overhaul (Luca, 25 Dec, after the audit: "do all of these and completely
  overhaul the feature's design and UI"; plan in `replica/recolour-overhaul/plan.md`). Masks come
  next (Phase 2, Apple's models); #231's 1.3 (light first), 1.4 (the board's own light) and 1.7
  (perception guards) are dropped; 1.5 (the Light switch) and 1.6 (Display P3 for P3 sources) stay.
- 2026-12-25 · Recolour's Light switch: on (the default) the board's light, as before; off, the
  photo's own OKLab lightness exactly (`GradeParams.ownLight` 1, at the end of `gradeOklabRaw`).
  Requests carry `ownLight: true` so every export matches the preview.
- 2026-12-25 · Lightroom gets a small sheet of its own (the LUT's sibling): "As" Sliders | Profile,
  its own Strength, Download, and the word ("Same grade", "Near it", Match's words) shown before
  Download (`dry: true` on the preset route). Profile is a Normal preset whose `crs:Look` carries
  the grade's own table as an RGBTable (32 points, the display family over Adobe Standard,
  `lib/recolour/rgbtable.ts`), named "<photo> recoloured profile"; its word is empty (nothing is
  fitted). Unverified in Lightroom until Luca imports one.
- 2026-12-25 · Recolour's masks come from Apple's models only: Vision's person segmentation and
  Apple's DETR semantic segmentation (Core ML, Apache-2.0). Not SegFormer (its licence). The
  region grade is three tables from the same swatches: the rest (skin keeper off, from the
  photo's colours outside the sky), people (skin keeper on), sky (from the sky's own colours,
  toward the board's sky, else softly toward its lightest colours), blended by soft mattes. The
  Preset and LUT carry one grade, and their sheets say "Without masks" when Masks is on.
- 2026-12-25 · Recolour keeps, in this browser, your last archive photo, Strength and Light
  (`recolour.session`) and opens on that photo; imports and clips never come back. Undo and redo
  (⌘Z, ⇧⌘Z; "Undo" among the colours' actions) cover every change of the colours, 50 steps,
  while the sheet is open. A tap on the picture takes its colour there (5 × 5 px mean).
- 2026-12-25 · "From Inspiration": under your photo, your photo in each Inspiration picture's
  colours (the worker, 17 points), a tap uses those colours. The pages pass the list (`boards`).
- 2026-12-25 · The grade's audit is in git: `npm run recolour:audit -- <check>`
  (`scripts/recolour-audit/`), photos from the data folder's `.archive/recolour-bench/photos.json`
  or the most colourful ones, never names or ids in git. Limits: steps ≤ 2.5, table gap ≤ 2.5
  (exits 1 past them).
- 2026-12-24 · Recolour keeps skin (#231 1.1; Luca: on by default, no control). A colour in
  skin's hues (OKLCh h 35–70°, C 0.045–0.13, L 0.3–0.85, with wide soft edges: 30° of hue,
  chroma out to 0.22, L 0.2–0.95) turns at most 8° from its own hue and keeps at least 0.7 of its
  chroma, gaining at most 1.3 × its own + 0.02; its lightness is the grade's, so it takes the
  board's light. The floor holds only when the board has a colour of its own: a grey board still
  gives black and white. Colour only, so an orange or tan of skin's strength (a jacket, wood, sand,
  C up to about 0.15) is held too; only a vivid orange (C 0.2+) still takes the board. Telling a
  face from a jacket waits for masks (Phase 2, Apple's models first: Luca, 24 Dec). On six photos
  × 14 boards: skin's hue drift per grade p90 68° → 8.9°, grades that push over 5% of skin out of
  skin hues 12 → 0 of 84.
- 2026-12-24 · Recolour keeps colours apart (#231 1.2, `sepKeep` 0.8): after the share-out and
  the light layer, each colour is blended 0.8 of the way to its group's graded colour plus its
  own offset from the group, the group being the photo's colours given the same swatches
  (`centres`, softened by `sepTemper` 0.25). The group goes where the grade sends it; lightness
  stays the grade's. Along the group's hue the offset is kept (more or less of that colour,
  never past grey to the opposite hue); across hues only as far as the board itself spreads
  round the hue circle (`hueRoom`, from its swatches): so a sepia or one-colour board keeps its
  hue, two colours in it keep their strength, and a board of several hues keeps the photo's
  colours apart. It fades out over L 0.78–0.92 (the yellow cusp drew a step). A board with no
  colour of its own still gives black and white. Relight runs after it (separation would hand
  the light's turn back). The centres are made from the photo, so the sheet sends them with
  `bias` and `light` (empty when the preview made none). On the three of the 14 boards that
  spread round the circle, merged colour pairs 9.6% → 5.1%; on one-hue boards hues merge, as
  the board asks (all boards 18.3% → 20.0%, so the issue's "8% or under" isn't met by design).
  A sepia board on a colourful photo: mean hue 15° → 6° from the board's. Huedini's pairs 5.83 →
  5.75 ΔE; Preset "Same grade" 71 → 74 of 84.
- 2026-12-24 · Relight on at 0.8 (`zoneRelight`; Luca's call from 2026-12-23, given 24 Dec).
- 2026-12-24 · Compare grades (#231 0.4): `/compare`, from ⌘K "Compare grades", on pages the Mac
  serves. Two versions of one photo side by side, sides drawn at random; "Left", "Same",
  "Right" (in the order of the keys ← ↓ →; swipe left, down, right on the phone) and "12 of 40".
  Rounds are made with `npm run compare -- make <spec.json>` (named versions as grade params ×
  photos × boards), kept in the data folder (`.archive/compare/<round>/`, renders and picks),
  never in git; `npm run compare -- scores` gives Bradley–Terry strengths with bootstrap
  intervals ("Same" half a win each). It sits under the Inspiration tab. A step of #231 ships
  when Luca picks it here, not when it moves closer to Huedini.
- 2026-12-24 · The LUT sheet's steps end "In Resolve, set 3D LUT interpolation to Tetrahedral."
  `npm run lut:check -- compare` reads a Resolve render both ways and says which Resolve used
  (the issue put it on `cst`, which measures Resolve's own transform and reads no LUT).
- 2026-12-23 · Recolour adjusts for light and shade (Luca: it "fails to adjust for things like
  lighting and shade, this feels like a step back from huedini"; of two prototypes he picked B,
  "fix the banding and the brown sea"). On top of the share-out, a colour of little chroma of
  its own takes the palette's colour at its light: where it sits in the photo's own range of
  light, read as the same place in the palette's light (a quantile match, its slope held within
  2.5 so a palette with a gap in its light draws no band), among the swatches it is given (so a
  grey-blue sea takes the palette's blue at its light, not a brown that sits there too); its
  lightness moves 0.3 of the way there. So shade takes the palette's dark colours and light its
  light ones. Black and white stay put; a colour with a hue of its own keeps the highlight
  protections (over L 0.65–0.9 it takes up to half less of the light's colour and keeps more of
  its lightness, a sun's glow keeps its hue); a white without one (snow, cloud) takes the
  light's colour. The light map is made from the photo and goes with the
  sheet's `bias` as `light`, so Image, Preset and LUT are the preview; without a photo (the
  LUT with the frame empty) its light counts as even. Measured on his two clips and three
  photos under all 14 boards: light and shade 31% further apart than before, as smooth (the
  table against the grade: worst 2.32 against 2.5, 2.17 before the layer), 0.02% of a picture turning hue; Huedini's pairs 5.47 → 5.83 ΔE, closer
  than Lightroom-style split toning (7.09), Chang's palette recolouring (9.93), MKL (10.9),
  Reinhard (11.1) or IDT (12.7). Relighting colours with a hue of their own (`zoneRelight`, the
  palette's light as a von Kries light, so a red warms in warm light and stays red) is built
  and tested but off. Since 24 Dec it turns hue only (at most 25°, chroma kept) and fades out
  above L 0.65, so it draws no halo round a sun, and where the light is opposite a colour's hue
  it doesn't turn it (that swapped sides between neighbouring levels, 3.5 ΔE, until the
  review). At 0.8 it costs nothing measured (Huedini 5.83; steps between 8-bit neighbours as
  with it off, worst 2.49; lime 6.6% against 7.9%) and makes a yellow train look lit by a
  sunset rather than tinted. Luca's call to turn it on (`zoneRelight` 0.8).
- 2026-12-23 · Recolour's LUT (#228): a `.cube` for DaVinci Resolve, made in the browser from
  the preview's own grade (`lib/recolour/footage.ts`), for footage that is S-Log3 (S-Gamut3.Cine
  or S-Gamut3) or already Rec.709; out in Rec.709 gamma 2.4, Resolve's timeline. S-Log3 shows
  as Resolve's Color Space Transform with tone mapping None shows it (scene light as display
  light), with a shoulder from 0.8 so what's past white rolls off instead of clipping. The LUT
  reads Sony's code value as written (code / 1023): Sony flags its files full range and
  Resolve's Auto reads them so (`lut:check -- cst` checks it). Luca's clips (A7C II) say
  S-Gamut3.Cine / S-Log3 in their own XML, so Cine is the default and a Sony clip's own words
  win. Calls made while building, Luca's to confirm: 65 points by default (33 strays ~1 ΔE p95
  from the preview on his clips, 65 0.3); LUT works with the frame empty (the colours alone);
  with a clip, Save and Download preset are hidden; For ("This clip" / "Any footage") regrades
  the preview too; Footage, Gamut and Size kept in the browser (`recolour.lut`); a press on the
  LUT sheet's scrim closes it. A clip is imported as its keyframes (about one each 0.5 s, at
  most 24, long edge 2048), its colours pooled over them for "This clip"; the clip itself is
  deleted at once, the frames when the sheet closes (D1, as photo imports).
- 2026-12-22 · Recolour's Import takes camera RAWs, by name or by their bytes, decoded on the
  Mac as Match decodes them (`decodeRaw`: LibRaw, else sips); still preview only (D1). Add &
  remove and the inspiration board still refuse RAWs (#122), now by bytes too. Made in the fix
  for Luca's GR IV DNG that came named `.jpeg`; his to confirm.
- 2026-12-22 · Recolour takes Huedini's light, and your own colours (Luca: "i want this done";
  "choose my own colour palette rather than being forced to choose ones from images").
  Replaces "colours only" (2026-12-21) and "Lightness stays" (the grade, below) for light: a
  colour moves 0.19 of the way to its swatches' lightness (black and white stay put), and as it
  gains colour the mean of its R, G and B is kept, so a turned colour comes out darker and
  denser as Huedini's do. Skies go on to the palette's colour: a hue far from the one it is
  given goes past the plain mix (no stop at grey), and a grey swatch gives the palette's cast
  to a colour far lighter or darker than itself (a blue sky given the black turns amber under
  Amber). A colour given a pale nearby hue, or in the highlights given one a way round, keeps
  its own hue (no lime round a yellow sun under a teal board). The colours are yours to
  change on the sheet (colour, hex, Amount, add up to 8, remove, Reset to the picture's), and
  Recolour opens with no picture on your own colours, the last ones made, kept in the
  browser (`recolour.own`); not saved as named palettes. The Preset carries the light in
  Colour Grading's Luminance (still no Exposure, no curve). On Huedini's 24 pairs: colour
  gap 2.23 → 2.61, lightness 5.26 → 4.38, whole 6.08 → 5.47 ΔE.
- 2026-12-21 · Recolour (#227, Luca's answers): one picture's colours on another of his photos,
  colours only. The photo keeps its own lightness and contrast; Style Match stays for the whole
  look. From the colour bar (ⓘ) of any picture, Archive or Inspiration: "Recolour" after Copy,
  on pages the Mac serves only. The photo comes from the archive, or is imported for the
  occasion: an import is preview only, kept in the Mac's temp folder
  (`colour-archive-recolour/<token>`), never in the archive (D1), forgotten when the sheet
  closes and swept 2 h after last use. Exports: Image (full size JPEG from the original, EXIF
  kept without the location, as Save) and Preset (Lightroom .xmp); the LUT for Resolve and
  video come with #228 (S-Log3). Not this round: editing swatches (since 2026-12-22, above), saving palettes, several
  photos at once. Nothing leaves the Mac.
- 2026-12-22 · Recolour's grade (`lib/recolour/grade.ts`) is made for each photo, as Huedini's
  is: on its promo, one map per photo explains it (0.35–1.4 ΔE), one map shared by every photo
  doesn't (0.8–4.6). The photo's colours are shared out over the swatches by entropic optimal
  transport (each swatch takes about its share; `balance` 0.47), then each colour moves 0.58 of
  the way to the swatches it was given, all the way when they are grey. A neutral swatch
  (C < 0.02) counts as grey, so a grey palette gives black and white. Chroma ends at most
  2.4 × its own + 0.09 (fading to 0 at black and white); above L 0.8 a colour moves up to half
  as far, so a sun keeps its own. Lightness stays (the 2026-12-21 call). The sheet makes the
  grade from the photo on screen and sends its `bias` with Image and Preset, so the file is
  the preview; without one the Mac makes it from its own copy. Fitted on 24 photo and palette
  pairs from Huedini's public promo videos: colour gap 3.01 → 2.20 ΔE (untouched 4.20; the
  best map fitted to each photo alone 0.52). Replaces the first two grades (hue windows, then
  tone by lightness), which made every board look alike and turned an orange jacket beige.
- 2026-12-21 · Recolour's Preset is colours only: Colour Mixer, Vibrance, Saturation, Colour
  Grading (since 2026-12-22 with each wheel's Luminance, for the light) and up to 8 Point
  Color swatches, fitted per pixel to the recoloured photo. No Exposure, no curve (`toXmp`'s
  `colourOnly`). It sets those panels outright, so on a photo
  whose edit already uses them it replaces them. The word is Match's ("Same grade" ≤ 0.75).
- 2026-12-19 · Chapter openers have no figure (Luca: remove it). Replaces #220 (2026-12-09); each
  opener is the plain one again: index, name, count, colour band. Nothing finds or makes figures,
  and the viewer's Chapter menu has no "Opener figure". What an archive already made
  (`<id>-figure.avif`, `photo.figure`, `.archive/opener-figures.json`) stays owned, never an
  orphan, until `npm run check:photos -- --fix` deletes it. Still covers keep their subject (#209).
- 2026-12-09 · Moving covers whose subject stands still reveal the title instead of hiding it
  (Luca's answers): still means the picture under Vision's mask hardly changes (`MAX_MOTION` 5 gray
  levels over 0.1 s; Kyoto 1.4, the trams ~17), not that the mask is steady. Three reveals, picked in
  the Cover picker per album and for the home cover: Slide out (default), Rise, Focus. Title mode
  Auto / In front / Reveal overrides the measure. Slide out goes from behind the subject brushed by hand
  (Subject…), else the steady part Vision found, else plays Rise. Once each time the cover appears,
  ~1.6 s, then the kicker and buttons fade in and the loop plays behind a plain title. Moving covers
  only; stills keep the subject in front and the breath. Covers made earlier are measured the first
  time they're shown (no Vision rerun, no bulk pass).
- 2026-12-08 · Round 19 (#223), Luca's yes: #220 a figure on each chapter opener (removed
  2026-12-19); #221 Match treats the subject and the rest apart, landing only if
  `npm run match:bench` improves; #213's tilt switch sits in the Cover picker (iPhone asks for
  motion the first time it's turned on).
- 2026-12-08 · Moving photos: Subject and Rest (after Clear) fill the brush with the still frame's
  subject, or everything but it, found on the Mac (Vision, `POST /api/motion/subject`, from the proxy
  at the still time). No subject or no helper: the brush stays and the corner note says "No subject
  found" (the reason behind a tap).
- 2026-12-08 · Every moving photo's loops play at 60 fps: made at the clip's rate, then under
  50 fps the frames between are made by macOS (`lib/motion/smooth.ts`, the cover helper's `frames`
  step), still seamless. Older Macs (before 15.4) keep the clip's rate, with nothing said. Loops
  made before are redone the first time they play on the Mac and by `check:photos --fix`;
  `motion.fps` records the rate. Replaces the 2026-12-01 output-rate wording.
- 2026-12-08 · A still cover breathes: photo and subject layer scale 1 → 1.04 over 20 s and back
  (`--ease-io`, alternate: `--ease` mirrored rushes through rest), about the subject's centre from
  its mask (the photo's centre with none). One CSS animation, origin in `--breathe-at` on `.cover`.
  Off under Reduce Motion and for moving covers; held off screen or with the page hidden.
- 2026-12-08 · Moving photos: Slow (#215), a switch after the loop length: half speed, frames made
  at 120 fps by macOS and played at 60. The length shown and the 8 s limit count the slowed length
  (so at most 4 s of clip). Offered only where this Mac can make the frames (the clip upload's
  `frames`). The recipe keeps `slow`; made where macOS can't, it plays at half its own rate until
  it's redone at 60.
- 2026-12-08 · #212: on a moving cover, while its subject covers ≥ 90% of the title's text box,
  the title turns into the photo count (the kicker's first part) and back on the next pass.
  Measured as it plays (every 4th frame, the mask drawn 96 px wide), not when the cover is made.
  The words go over the title on one line, shrunk only if they must fit; the h1 never changes
  size and its name stays the title. Covers that never hide the title change nothing.
- 2026-12-08 · Scout (#222): a placed photo's card names the light on its subject with
  `lighting.ts`'s bands, relative to the camera-to-subject bearing (heading + mask centroid through
  the lens's field of view, 50° with no lens): behind ≤ 45°, in their face ≥ 135°, rim counts as
  behind. Headings live in `photos.locations.json` (private); the camera's GPSImgDirection wins.
  Plan again with a bearing matches the words at the photo's altitude on the same side of noon.
- 2026-12-09 · Zine text over a photo (#217) goes, when a photo is placed or a page set to Fill, to
  whichever of its nine positions is clear of the subject (within 0.2% of the least, or ≤ 2%), and
  among those the most readable (least of the box under 3:1 with the text's own colour, read at
  64 px). Never harder to read than the default unless the default covers > 5% of the subject.
  Saved as align/valign with `auto: true`; placing by hand wins; loading moves nothing. Where no
  spot is clear and readable, a plate or a light ink is Luca's call. The Book has no text on photos.
- 2026-12-09 · Plays as you scroll (#214): a switch in the Cover picker's foot, for a moving cover
  only, off by default, hidden under Reduce Motion. Kept with the cover choice (`cover.json`
  `scroll`, an album's `coverScroll`), so it holds everywhere, published site included, and stays on
  when the home photo changes. On: the cover stands still and the first screen of scrolling seeks it
  first frame to last, back on the way up. Its file is re-encoded once with a keyframe every 4
  frames (`motion.cover.gop: 4`, Vision not rerun), kept when the switch goes off. Amends "it plays
  on its own" for covers with the switch on.
- 2026-12-09 · Cover depth (#213): the subject layer moves against the title, on the Mac up to
  8 px further than the page as the cover scrolls away, on a phone with tilt once "Move with tilt"
  is on (Cover picker foot, off by default, kept on the device; iPhone asks when it's turned on;
  touch screens only). A still lays 6 copies of its layer under it at k/7 of the shift so the
  photo's own subject never shows twice (scaling to cover failed on a raised arm); copies exist
  only while moved. A moving cover moves 4 px, no copies. `translate` only. Reduce Motion: none.
- 2026-12-09 · The Book's spreads (#219): when a spread comes into view (or the arrow keys cross
  into it), a plate on white paper whose subject reaches its visible edge (alpha > 0.5 on ≥ 2% of
  the edge) shows its subject 3% larger, grown from the opposite edge (corner, if it reaches two),
  so the reached edge steps out by 3% of the plate (~4 px in the Spreads grid at 1440), fading
  back over 400 ms. Once per spread per showing. Never full-bleed, Reduce Motion or print.
- 2026-12-09 · Zine cut-outs (#218): "Add as cut-out" on a page's panel (shown when the serving
  Mac has the cover helper) lifts a photo's subject with the still mask at print size (up to
  300 dpi across a joined spread, lift capped at 4096 px), edges pulled in and unmixed from the background. A subject over 1% of the picture is
  enough. A cut-out lies over its page or joined spread, kept relative to its box (centre as
  fractions, width 5–150% of the box, turn ±180°); drag to move, handles to size and turn, Size,
  Turn and Remove on the panel. Each make gets a new key; its PNG goes on the save that drops its
  last piece. Outline and handles never print.
- 2026-12-08 · A still cover's subject layer is a plain element masked by `<id>-cover-mask.png`
  (CSS `mask-image`, its own copy of the scrim), not WebGL: nothing moves, and it works in Safari.
- 2026-12-08 · A moving cover plays at 60 fps: its own video (`<id>-cover.mp4`, `motion.cover`),
  the frames between made by macOS on the Mac the first time it's a cover; under 50 fps only.
  Every moving cover gets one, subject or not.
- 2026-12-08 · Making an album from the results tray leaves the Archive as it is: the button
  says Saved and the album joins the brand menu. No jump into the new album (Luca: "it shouldn't
  remove images from the home screen").
- 2026-12-08 · Plan again shows only on a photo taken within 10 km of another of Luca's photos
  (hand-placed or GPS), in the viewer and on Scout's photo cards. Places stay on the Mac, so the
  published site shows it on none.
- 2026-12-08 · A moving photo as a cover plays its loop, and its subject goes in front of the
  title: only the title, never the kicker, colour band or buttons. The subject comes from Apple
  Vision's subject lifting, run on the Mac the first time the photo is a cover. It's kept as
  `<id>-cutout.mp4` beside the loops (`motion.cutout`; null means no subject, not asked again) and
  published with them. No cut-out when the subject is in fewer than half the frames or covers more
  than half the picture: the title would be lost. Reduce Motion: the still, title in front.
- 2026-12-07 · Round 18: **This day** and **Not seen lately** are rules drawn on the Mac when the
  page is asked for, and they open in place like albums (`/album/this-day`, `/album/not-seen-lately`).
  This day is the day and month in earlier years, a week either side. Not seen lately is photos not
  opened in the viewer for 90 days, longest ago first, then never-opened ones spread across the
  archive, at most 24. Opening a photo counts after 0.8 s on screen, recorded in
  `photos.seen.json` (git-ignored, never published). Each row hides when empty. They don't exist
  on the published copy. Nothing is picked by a model, and the home page never changes.
- 2026-12-07 · Style Match says **Close light** or **Different light** before the numbers, from the
  two photos' key (median luminance, limit 0.16) and spread (p95−p5, limit ×1.5). Set from 16
  real bench pairs: refined ΔE 3.86 within the limits against 5.29 beyond them, a thin sample.
  When the light is different, up to 3 board references in nearer light are offered, each
  rematching the same photo. It is a word, never a block.
- 2026-12-07 · Exposure and white balance were already carried as shifts relative to your photo
  (solve.ts: log ratio of mid-tones; WB through Colour Grading, keeping the RAW's as-shot Kelvin).
  Round 18's I2 built nothing. Skin is held back at Restrained (×0.35 on skin masks and point
  colours), so I4 was skipped. Gap: global wheels and the orange mixer band still reach skin.
- 2026-12-07 · Zine picker: filling one page of a spread, **With the facing page** comes first: the
  3 nearest in colour and 1 rhyme (same shape, other colour, from the Book's rhymes). It never
  offers a photo already in the zine.
- 2026-12-07 · Zine **Printer edges**: a test sheet with a mm ruler off each edge, and four numbers
  kept per device (localStorage). Pages on the sheet's outer edges are laid out again inside them.
  Folds stay at exact quarters, and spreads stay flush to their fold. Creep is not compensated:
  two nested sheets of ~0.1 mm paper shift by ~0.2–0.4 mm, under a home printer's ~1 mm error.
- 2026-12-07 · Scout's week of sky: **Mist** (dawn only, air within 2 °C of its dew point, wind
  ≤ 10 km/h known, never assumed) and **Unsure** (ECMWF and GFS total cloud 50+ points apart at
  the hour) are their own marks: a level line, and a dashed ring in place of the verdict. Still
  no sunset score.
- 2026-12-07 · Scout: the "At the pin" tile reads "Sun here 07:05–18:41" unless sun or shade
  changes within 60 minutes. The time bar shows ticks at the first and last direct sun. Arrows
  already stepped 1 minute, so S5's key-moment stops change nothing until a coarser step is
  chosen (`ARROW_STEP_MINUTES`).
- 2026-12-07 · Scout: shadows from estimated heights (buildings without a recorded height, trees)
  are hatched, recorded ones solid; an estimated building's shadow is also drawn at 0.8 of the
  darkness. The "At the pin" tile adds "Estimated shade" (lit, a guessed shadow at the pin) or
  "Heights estimated" (in shade, and all of it guessed), read at 0.3 m above the ground.
- 2026-12-07 · Add & remove: after a batch lands, **Review** shows the new photos one at a time.
  ← → move, ↓ (a swipe down on touch) puts one Out to Removed, never deleted, and moves on.
  Z or ⌘Z brings the whole run back. Counts only, no other words.
- 2026-12-07 · Insights **By month**: a row per month, newest first, at most 60, each a band of its
  photos' colours in capture order (lifted to L ≥ 0.5 like the chapter swatches). Buckets by the
  UTC month and counts every photo that isn't film, the same rules as search, so a band's number
  is what pressing it finds ("March × 2023 × 3"). Insights' "On this day" overlaps A3's This day;
  both kept for now.
- 2026-12-07 · Add & remove: a file already in the archive under any name reads "Already in:
  DSC0123" and links to it. A RAW whose picture of the same name is in the batch or the archive
  reads "With DSC0123" and is counted neither way. Names pair as the archive saves them (accents
  folded, spaces to -). If that picture doesn't go in, the RAW is refused with it. The iCloud
  inbox still refuses every RAW: it sees one file at a time.
- 2026-12-04 · An album opens in place on the Archive (Luca's feedback): its name takes
  "Colour Archive"'s place, its photos the chapters', with no chapters in it. Replaces the
  album's own page; `/album/<slug>` still works as a link. Its cover is the one picked, else
  one of its photos at random, another each day. Albums never take a photo off the Archive.
- 2026-12-04 · The home page has no album covers: albums open from the "Colour Archive" menu and
  ⌘K. Cover, in that menu, picks the photo behind its title; until then it is black. Replaces
  the photo of the day (#202). The colour strip of #200 went with the album page.
- 2026-12-04 · Select (#191) has no button: it starts from ⌘K, so not on a phone.
- 2026-12-03 · Search answers facts first (#190): month, year, camera, lens, film or digital,
  genre and chapter narrow the archive exactly; only words left over go to the picture
  search. A film photo never matches a date or a camera, since its file only knows the
  scanner, and photos labelled film by hand count as film. Also on the published site.
- 2026-12-03 · Deleting an album takes one press, with "Album deleted · Undo" for six seconds
  (#198). Replaces the "Delete?" second press. Its address is kept for two minutes.
- 2026-12-03 · Save (#192) gives the full-size photo as a JPEG without its place, several as
  a numbered zip; on iPhone and iPad the share sheet. Mac only, like "Not in an album" (#193).
- 2026-12-01 · Albums are hand-picked: you name one and choose its photos (a photo can be in
  several); colour chapters are unchanged. The top-left "Colour Archive" opens a menu:
  All photos, your albums, New album. The lightbox's
  "Album" tool ticks the open photo into albums. `albums.json` in the data folder,
  git-ignored. Private until switched to Public; the published site has public albums
  only, and with none the brand is the plain scroll-to-top. Plan: `replica/albums/plan.md`.
- 2026-12-01 · Moving photos (cinemagraphs) are made in the app, from any clip: Sony MP4,
  an iPhone Live Photo's MOV, another app's MP4/MOV/animated GIF. Add & remove opens a
  maker: pick the loop (1–8 s) and the still frame, brush where it moves. The loop is
  seamless (the end crossfades into the start), never back-and-forth. The still is the
  photo for everything else (chapter, palette, search, Book, zine, Match); the loops are
  `<id>-loop-<960|1920|full>.mp4` beside its AVIFs. In the Archive they loop while on
  screen and show the still under Reduce Motion. The clip, mask and recipe stay in
  `Photos/.motion/<id>/`, so a restore renders the loops again; Empty deletes them.
  ffmpeg is the system's (Homebrew), not bundled: no stabilisation (no vidstab), HLG is
  approximated (no zscale), HDR10 is refused.
- 2026-11-25 · Notes in words come before the camera import (Luca's call; changes #180's
  order). A "Notes" button in the Archive's large photo view writes one note on the
  finished JPEG for a typed intent. It runs on Gemini's free tier with Luca's own key
  (`gemini-3.5-flash`), not Claude as #180 planned; on the free tier Google may use what
  is sent. What leaves the Mac per note: the photo as a stripped ≤1568 px JPEG and the
  intent. This amends local-first (2026-10-09, 2026-11-11) by one opt-in network path;
  notes and Useful/Not useful marks stay on the Mac (`.archive/notes-words.json`). The key
  lives in the Keychain (app menu "Notes in Words…"), or `.env` in development, and
  reaches the server only by message. No monthly cap while it's free. Style Match keeps
  no LLM (2026-07-29). #179's measured boxes join the same Notes overlay when built.
- 2026-11-25 · Feedback from the app (`components/Feedback.astro`, `lib/feedback.ts`):
  pictures and a note, never sent to the public repo (screenshots show photos and places).
  A page the Mac serves keeps it on the Mac (`<data>/.archive/feedback/<id>/note.md`
  beside `1.jpg`…); the published site, which has no server, files an issue in the
  private `lucaclo/colourarchive-feedback` with a fine-grained token kept on that device
  (Contents and Issues, write, that repo only). `npm run feedback` is the one inbox.
- 2026-11-25 · Updates panel, on every page (`src/components/Updates.astro`): opened from
  the app menu's "Check for Updates…" (it no longer opens a dialog), ⌘K "Updates", and
  an Updates button in the Book's page head beside Share and Magazine (moved off the
  Archive's top bar the same day: it was in the way). Each device answers for
  itself. The Mac app: version, status, where it's installed (Show in Finder), when it
  last updated, and "Update now", which swaps and relaunches at once onto the same page
  with the panel open; asked from another device, the Mac comes back in the background.
  Phones and browsers: their own build and "Reload", which drops the saved offline copy.
  The Mac also lists the published build (Up to date or Behind its archive) and the
  devices that opened pages from it (`<data>/.archive/devices.json`: name, home-screen or
  not, last seen, build; never the user agent or address). The Mac can't see phones that
  load from Netlify. Pages served by the Mac reload themselves on return when its build
  changed. Every build bakes `version` and `builtAt` (`src/lib/build-info.ts`), and
  `publish.json` carries the same `builtAt`.
- 2026-11-24 · The Mac app also installs a downloaded update by itself at a quiet moment
  (#168; re-opens the 2026-11-17 line, which swapped only on quit or Restart to Update):
  10 minutes with no window in front, no request in flight (an upload, a book PDF), no
  scan or other busy job, and nothing from the phone. It reopens the page that was open,
  without taking focus, or comes back hidden. An update already downloaded goes in at
  launch, before the server starts. One try per version; every swap is logged in
  `~/Library/Logs/Colour Archive/update.log`.
- 2026-11-23 · Mac app releases are self-signed with one stable certificate, "Colour
  Archive Release" (20 years; kept as two repository secrets, never in the repo), so
  every build has the same designated requirement and macOS keeps its permissions
  across updates. The updater refuses a download that doesn't satisfy the running
  app's own requirement; a running ad hoc app skips that check, so the first signed
  release installs. Still no Developer ID (#167).
- 2026-11-18 · The published site keeps itself current on a phone: when a page comes back
  to the screen and `/publish.json` names a newer build, it reloads. The service worker
  never caches `/publish.json`; bump its `VERSION` to make every device drop its saved
  copy once (v2, 2026-11-18).
- 2026-11-18 · One archive (D1): the Mac app's folder, `~/Pictures/Colour Archive`, the
  same kind of folder anyone who installs the app gets. The repo's `photos/`,
  `public/img` and `src/data` are a development copy (the tracked JSON stays as CI's
  fixture). A public build on the Mac, `deploy:site`, `drift`, `check:photos` and
  `doctor` all read the app's folder (`src/lib/archive-home.ts`); `COLOUR_ARCHIVE_DATA`
  overrides it, and with neither they refuse. Nothing publishes by itself: the dev
  server's auto-deploy is gone (it published the checked-out branch from the copy).
- 2026-11-18 · Scout's "Stand here" (the eye button) puts the camera exactly at the pin,
  1.7 m above the real ground (no exaggeration). Drag or arrow keys turn the head,
  60° down to 30° up; the view reaches 150 km. While standing, walls are solid and lit
  windows and flat labels are hidden, and a tap doesn't move the pin. Escape leaves.
- 2026-11-18 · Scout elevation comes from Mapterhorn (open survey data, 512 px tiles).
  Missing deep tiles are cut from an ancestor, never left flat.
- 2026-11-18 · Satellite: where Esri has no imagery, the tile is cut from the nearest
  ancestor that has some (up to 8 zooms up), never Esri's grey placeholder.
- 2026-11-17 · The Mac app updates itself: every merge to `main` publishes release
  `v0.2.<run>` (`.github/workflows/app-release.yml`); the app checks 30 s after launch
  and every 4 h, downloads in the background, and swaps on quit or "Restart to Update"
  (`desktop/updater.cjs`, not electron-updater: unsigned). The app menu's line under
  About says the version and whether it is the newest.
- 2026-11-17 · The published Scout searches through a same-origin proxy rule
  (`public/_redirects`), not server functions, and reads Nominatim with the Mac's own
  parser (`src/lib/scout/nominatim.ts`). The rule ships inside `dist/client`, so a Drop
  deploy has search too.
- 2026-11-16 · The zine is kept on the Mac as `zine.json` in the data folder, with device
  photos in `<data>/.archive/zine/`, so every device opens the same one (D2, R13-41).
  Saves are versioned like the book. A browser's pre-round-13 zine moves across once;
  a second browser's own zine is offered ("Use it"), never dropped.
- 2026-11-16 · Removed originals stay in `Photos/.trash` until asked: a "Removed · N" link
  on Add & remove lists them with Restore and Empty. Nothing auto-empties (D4, R13-16).
  Empty deletes only the names the list showed.
- 2026-11-16 · Book saves merge and are versioned: a stale tab gets "Changed elsewhere ·
  Reload" and writes nothing; one `book.json.bak` is kept (R13-01, R13-31).
- 2026-11-16 · Writes to `/api` come only from this server's own origin, or with no
  Origin at all (Shortcuts, curl). No login (R13-02, `src/middleware.ts`).
- 2026-11-11 · Phone reaches the Mac from anywhere ("Mac as engine", Tailscale Funnel
  behind `desktop/remote-gate.mjs`). No cloud storage, no sync. Full editing on Netlify
  was rejected: fs-bound server, local ML models, function size limits.
- 2026-11-02 · No Flickr API (paid; tried). Hotspot and photographer sources are keyless.
- 2026-10-19 · Scout hotspots need a point of view, not documentation. Wikimedia Commons
  is an opt-in reference layer (`?commons=1`), off by default.
- 2026-10-09 · Single-user and local-first: no login, Stripe or email.
- 2026-09-28 · Photo locations are hand-placed (no archive photo has GPS), stored in the
  git-ignored `photos.locations.json`, Mac-only, never baked into the static build.
- 2026-07-31 · Scout: a tab inside the app; typed place + radius, draggable pin; sun
  direction plus real terrain and building shadows; weather only scales shadow strength;
  full date control.
- 2026-07-29 · Style Match: fully local, no network and no LLM in the advice path.
  RAW + JPEG; Lightroom cloud (not Classic) as the target; lives in the Inspiration
  board; faithful↔restrained slider; output is evidence, slider numbers, `.xmp`, and a
  live WebGL preview. Scope: colour, light, grain, vignette, texture/clarity,
  sharpening, NR.

## Design
- 2026-12-30 · Round 20's details are built (`replica/round-20/plan.md`, all of A, B and C).
  Settled on the way (confirm): chapter counts and the cover's count follow filters and search;
  the viewer's Share says "Shared" on the button and no longer adds "after the next publish";
  Book Share (a link to /book/view) gets no done state; the undo fuse still burns under Reduce
  Motion (it tells time; rise and leave are cut); Sounds on/off sits in ⌘K under This page and the
  Mac app's View menu; haptics never on a tab change; the 7-minute hold on Scout's time bar is
  for fingers only; squircles show in Chromium only. In the Mac app the window buttons sit at
  {x 14, y 30} (not yet seen in Electron); the viewer's count and Scout's sidebar step clear of
  them (76 px, 28 px).
- 2026-12-30 · Inspiration under 360 px: Add drops to its icon (the word stays for VoiceOver),
  and the colour dot can take its own row under the grouping control.
- 2026-12-29 · Scout's sheet holds five sections as one row of tabs, Day, Night, Plan, Camera,
  Yours, one open at a time (supersedes the five stacked folds). Each is still its
  `<details class="group">` (summary hidden, one `name`), so code that opens a group or fold
  by id still works; `scout/view/sections.ts` keeps the row in step and remembers the last
  (`scout.section`). A section made only of folds (Plan, Yours) opens its first the first time
  it shows. The seven time jumps are gone: the times list is the way to a moment. The Camera
  section is the tools: their Tools fold has no heading and is open whenever Camera is (the
  icon tabs stay, one tool at a time).
- 2026-12-29 · Night's map switches (stars, Milky Way arc, moon path, solstice, frame,
  monolith) sit at the top of the Night section as "On the map", bound to the same layers as
  in Layers; the Milky Way popover is gone. Layers is grouped Basemap, Shadows, Sun and sky,
  Photographs, Measure, with Units and Night vision at its foot.
- 2026-12-29 · "Export a light sweep" sits at the foot of Camera › Time-lapse: it renders the
  clip Time-lapse plans. Share keeps its five actions and Layers only layers.
- 2026-12-29 · Scout's sheet ground is the sky's colour kept dark (`scout/sky-ground.ts`:
  L 0.155-0.19, C at most 0.04, 40% of the sky's chroma), cross-fading 600 ms: navy at blue
  hour, leather at golden hour, near-neutral at noon and night. White text is at least 12:1.
- 2026-12-29 · The time is the sheet's one big number (JetBrains Mono 300, 2.4 rem, 1.9 on a
  phone) with its light written under it, Play and Now beside the pair. While the time moves
  the minute and its light stand large over the map (the instrument readout), gone 650 ms
  after. The date is one chevron capsule; Today shows only off today; the slider has hour
  ticks. The day's name rides in the zone line ("Today · GMT", "Fri 7 Aug · GMT+1").
- 2026-12-29 · A term with a tip (`.card-k`, `.facts dt`) is the tip: the word dotted
  underneath and the whole word the target. No ⓘ circle.
- 2026-12-29 · Add & remove: in Colour order a band of the chapters' colours, each field as
  wide as its count, sits over the grid (sticky on the desk, under the head; one target a
  finger high on a phone); a press goes to the chapter, the field in view is marked, and the
  band is one Tab stop with arrow keys. Arrivals develop from the pending tile's grey (900 ms;
  Reduce Motion fades). The drop veil counts ("Drop 3 photos"). No glass on a photo: genre and
  medium are words on scrims at the cell's head and foot (60% flat for 26 px, gone by 46 px;
  white on it measured at least 5.8:1 on all 118), the × a dark circle, the medium a dot. A
  3 px gutter, and the focus ring in it.
- 2026-12-28 · The viewer's Background goes Colour, Black, Grey, White; every viewing starts on
  Colour: a dark ground in the photo's own most colourful hue (`lib/ui/photo-tint.ts`,
  `VIEWER_TINT`, L 0.17-0.22, C at most 0.05), darker at the edges. A photo with no colour to give stands on
  the dark. Inspiration's viewer stands on its picture's colour too. Tools take `TOOL_TINT`
  (L 0.19-0.24, C at most 0.055) from their working colours: low chroma, so a sheet reads as
  leather or slate, not a wash. White text is at least 12:1 on either. Insights takes its
  largest chapter's colour. A colour under 8% of the picture never tints (a thin red stripe
  turned a white and grey Recolour sheet red); with none left, the ground is the app's own.
- 2026-12-28 · Continuous controls are instruments: `input.range[data-instrument]` is a ruler
  with a needle, lit up to the value; with `data-readout` its value stands large over the
  photo while it moves and goes 650 ms after release (`lib/ui/instrument.ts`).
- 2026-12-28 · Tool sheets (`[data-modal]`: Recolour, Match, ⌘K, the pickers) give the system
  pointer back on the ring pages; a viewer that is only looked at keeps the ring (`data-ring`).
- 2026-12-28 · Recolour (supersedes the 28 px band of 2026-12-25): the stage on the working
  colours' tint, the panel a step darker with no hairline; the band one 72 px surface (56 px on
  a phone), hexes inside segments 56 px or wider; Strength, Amount, Lightroom's and the LUT's
  strengths are instruments. It opens on a recolour: your last photo, else the archive's first.
  Change shows your photos as a contact sheet in the stage (Import and From your archive at
  its head); the crop-mark frame is left only for an archive with no photos.
- 2026-12-28 · Inspiration runs wider than the other big-title pages: from 1200 px its column
  is min(100rem, 100% - 2 × --page-pad), head and board together. Grouped by Colour, each group
  opens on a field of its colour (readableInk name); a group short of a row lays out as one
  justified row, at most 62vh. Match: the reference large on the left on its tint, the drop
  zone a tall field beside it, the strengths instruments over the preview.
- 2026-12-28 · Insights: Colour is one band of blocks by photo count (each a way to its
  chapter, at least 24 px wide), years are columns, Your look's photos 96 px tall.
- 2026-12-28 · Compare keeps the app's neutral ground: it is for judging colour, and a tinted
  surround would shift both grades. Its richness is size.
- 2026-12-28 · The shared book view opens each chapter as the Archive does (`.chapter-gap`, full
  bleed). The Book editor is unchanged (2026-11-04 holds). A zine the Mac has never saved opens
  filled from the book, saved only at the first change.
- 2026-12-26 · Tool pages (Recolour, Match, Compare, Insights) take their richness from colour
  as surface, bigger photographs and instruments (Luca's taste check; "living detail" not
  picked). A photo's own colour, kept dark so white text reads, tints the ground in the
  viewer and the tools, not only in chapter openers. Continuous controls are drawn as dials,
  rulers or wheels, with the value shown big over the photo only while it changes. The look
  audit and the research behind it are in `~/.claude/skills/design-playbook/` (outside the
  repo; its shots hold archive photos). Design audits use every reference study there.
- 2026-12-25 · Recolour's layout (the overhaul's W4): your photo large on the ground with its
  caption under it ("Yours · Change", "Hold for the original"), "From Inspiration" under that; a
  panel beside it (`clamp(320px, 26vw, 400px)`, scrolling, its exports pinned at its foot) of
  sections on hairlines named in Fraunces italic: the picture with "Colours" and its count (one
  proportional band, 28 px, the picked colour ruled 2 px under it; well, hex in the data face with
  no box, Amount; Add, Remove, Undo, Reset as text), "Strength", then Light / Masks / Before /
  after as label rows with switches; Save (primary), Lightroom, LUT. A disabled primary reads as
  off (no fill, a hairline). iPad portrait: the stage over the panel, the panel in two columns.
  Phone: stacked, the picture a thumbnail beside the band, the foot pinned on glass.
- 2026-12-22 · Recolour's colours under the picture: its bar, each colour a radio (a tap picks
  it); under it the picked one's colour well, hex and Amount (its percent of the photo, the
  others keeping their proportions, none under 2%); then Add (its complement on the painter's
  wheel, the colour picker straight after), Remove, and Reset once a picture's are changed. With no picture the
  picture's place shows your colours as paint chips, a square. The heading says "your colours"
  once they are yours. The way in: Recolour (three circles) before Add in Inspiration's head,
  an icon on the phone, and "Recolour in your own colours" in ⌘K on the Archive and Inspiration.
- 2026-12-22 · Recolour is Match's sibling (Luca's answers): full screen, title and sub as
  Match's ("{photo} in the colours of {picture}"), your photo large with "Yours, recoloured ·
  Change" and "Hold for the original" under it, the picture whose colours they are beside it
  (under it on the phone) with its bar as the caption, Strength None–Full and Before / after,
  then Save and Download preset. Captions under the pictures, nothing over the photo but the
  wipe line. It opens on the same layout with your frame empty (crop marks, From your archive,
  Import, drop anywhere). Audit in `DESIGN_AUDIT_RECOLOUR.md`.
- 2026-12-21 · The Inspiration viewer has the Archive's ⓘ: beside Close in the band above the
  picture, hidden for a picture without colours. Pressed, the colour bar shows under the source
  link; a swatch opens the Archive searching that colour (`/?colour=`). The Recolour sheet is a
  div dialog over either viewer (z 89: above the viewers, under the picker and corner note).
- 2026-11-23 · No medium guess: a photo with no camera EXIF has no medium until it is
  set on Add & remove ("— medium"). It counts in totals only, never as digital or film
  (#109).
- 2026-11-23 · Uploads stop at 250 MB a file (a 16-bit TIFF of a 33 MP frame is about
  200 MB), refused before reading, on the page, the endpoint and the iCloud inbox (#113).
  Camera RAW names come from one list, `src/lib/raw-formats.ts` (#122). Clips for moving
  photos are not held to it (they go to the maker).
- 2026-12-07 · A new arrival that looks like a photo already in the archive (same shot or
  burst, any name) is added and says "Near duplicate of DSC0123" on its row (#111). The
  pairwise test lives on in `near-duplicate.ts`; the Book's duplicate groups stay gone.
- 2026-11-24 · The Book's Blurb files are PDF/X-3:2002 (#170): PDF 1.3, every image on an
  embedded sRGB v2 profile (`icc-srgb.ts`, built in code; libvips's is v4), and Blurb's
  own profile as the output intent (one CMYK profile, GRACoL 2006 based; Blurb's guide
  names no condition and its preset's link is dead). The profile is downloaded once into
  `.book-print/` and never committed; without it the files are plain PDFs and say so.
- 2026-11-24 · Proof (#170): sRGB → Blurb CMYK through libvips (perceptual: sharp offers no
  other intent), back through the profile's colorimetric table (A2B1) evaluated in
  `proof.ts`, so the paper's black (L* 9.4) shows. Not the issue's relative + black-point
  compensation, which sharp can't do. A page is marked when, over its photographs, more
  than 15% moves past ΔE2000 8 ("Blues shift on paper"), or more than 25% is detail
  darker than the paper's black ("Shadows close up on paper"). On the 116-page book:
  6 pages, all shadows. Proofs are cached by what the page shows and the profile.
- 2026-11-23 · The Book's Blurb sizes are Blurb's real exports, not the names (10 × 8 in
  is a 9.5 × 8 in page): page bleed on the top, bottom and outside edge only, page 1 on
  the right, and the cover on Blurb's ImageWrap board with a 22 pt wrap and the spine from
  Blurb's own table by page count (`BLURB_SPINE_PT`, read 2026-11-23). Other sizes keep
  bleed all round and the spine estimate (#169).
- 2026-11-23 · The Book: a photo's note prints in the paper under its plate, left-aligned,
  in the openers' serif italic, at most three lines (`captionPlacements` in
  `book-pages.ts`, shared by the PDF and the spread view, which draws grey lines). The top
  photo of a stacked pair has its note above it. Full-bleed pages print no note (#117).
- 2026-11-23 · The Book: moving a photo to another chapter has the same Undo note as
  Leave out ("Moved to Blue: DSC0123") (#116). Ported in round 18; #115's duplicate-group
  half dropped, as the Book has no duplicate groups since 2026-12-02.
- 2026-11-24 · Scout's kept list (#173): spots with a lit sunrise or sunset in the next
  three days come first, soonest at the top, the rest in kept order; the line leads with
  "Thu sunset · lit", then the frame and the note (the coordinates go). The light comes from the Mac's cache (`scout.next-light.json`),
  read with push's own `readingFor` at most every 3 h for spots asked about in the last
  14 days, so opening the list never calls the forecast. Each row has a 40 px picture:
  the first reference photo, else one satellite tile at the pin.
- 2026-12-04 · Photo viewer (Round 17, `replica/round-17/plan.md`): no control stands over the
  photo. The tools sit in a band above it, or at the foot up to 900 px wide; Details and Same
  roll lift the photo. On touch, a tap leaves only the photo.
- 2026-12-06 · On a phone on its side, one of More, Same roll and Details is open at a time:
  opening one closes the others.
- 2026-12-04 · Background (the framed picture in the viewer's tools, or B) puts black, grey or white behind the
  photo, for that viewing only: it is black again when the viewer closes. The app stays dark only.
- 2026-12-04 · On touch the count is ‹ 5 / 110 ›: nothing in the viewer needs a swipe (WCAG
  2.5.1). Amends "swipe carries navigation on a phone", where the arrows were hidden.
- 2026-12-04 · In the viewer a click or double tap is 100%: one pixel of the file to one of the
  screen. The arrow keys keep the zoom. Escape leaves the zoom before it leaves the photo.
- 2026-12-02 · The Book shows no duplicate flag (Luca's call): no "N possible duplicates"
  by a chapter's name, no gold ring, no ⧉ badge, and so no Similar shots survey, which
  only the flag opened. `lib/duplicates.ts` went with it (git history has it). Leaving a
  photo out is the × on its tile, as for any other.
- 2026-12-01 · Phone top bar: the brand is back (it opens albums) on the first row, with More
  at its far end (3 Dec: beside the filters it fell to a third row at 375 px); the filters
  and colour keep the second. Amends 2026-11-18's "the title goes".
- 2026-11-25 · While a modal sheet is open, the ring cursor goes and the system pointer
  comes back, on the sheet and the dimmed page (`global.css`, `:has(dialog:modal)`). The
  ring can't be drawn above the top layer. A sheet closes on a backdrop press only when
  the press starts and ends outside it: `<dialog data-backdrop-close>`
  (`lib/ui/backdrop.ts`), not `e.target === dialog`.
- 2026-11-25 · Feedback is a round glass bubble after Add & remove in the tab bar (an
  action, so a button). On the published site it shows to a device with a token, while a
  draft waits, and in an installed copy (the home-screen app has no address bar for
  `#feedback`, and its own storage); a visitor in a browser never sees it. Up to 4 pictures; errors are the sheet's own
  quiet line ("Couldn’t send", reason on a tap) and the draft stays; sent is the "Sent"
  pill. At 400 px and under, tabs lose a little padding so the bar fits 375 px.
- 2026-11-18 · Big-title pages (Inspiration, Add & remove, the Book) share one column and
  one head: `--page-max` (68rem) and `--page-pad` (20 px on a phone, 48 px at the desk),
  `.page-head` with the count beside the title and icon-and-word actions that drop to the
  icon on a phone. The Book's head is `.page-head ph-static` (no fold).
- 2026-11-18 · Type roles, app-wide: the UI face for anything read or tapped, labels
  included; JetBrains Mono only for values; Fraunces italic for titles and notebook
  labels and notes. Never the system face in italic, never mono in italic. 11 px
  (`--t-caption-2`) is the dense tier: Scout's sheet, field labels, tab labels.
- 2026-11-18 · Copy: curly apostrophes; no em-dash asides in UI strings (a colon, a full
  stop, a comma or brackets instead); a count follows its label after a space, no "·"
  ("Removed 24", like "On a chapter edge 18").
- 2026-11-18 · Scout: moving the pin (a map tap, or "Scout here" from your photos) shows
  no note and no Undo. The pin and the sheet's new name say it moved.
- 2026-11-18 · Phone and tablet Archive: the top bar and tab bar slide away on scroll
  down and come back on scroll up (fade in place with Reduce Motion). Desk keeps them.
- 2026-11-18 · Scout's phone sheet has a "min" detent: a small centred tab with the
  place's short name and nothing else ("Repulse Bay", not "淺水灣 Repulse Bay": the half
  in the reader's script, then Latin; `scout/short-name.ts`). Tapping it opens peek. The
  grabber cycles min → peek → half → full; a pull past peek settles at min.
- 2026-11-17 · Scout's `.btn.ghost` (Tools-fold actions: Check now, Find dates…) is a
  clear capsule with a 26% `--fg` hairline; hover fills, pressed loses the line.
- 2026-11-17 · On touch, segments, tabs and small buttons answer out to their capsule's
  edge with an invisible `::after`. The drawn pill keeps its size; every control's target
  is ≥ 36 px on a phone (`node_modules/.cache/r13/phone-sweep.mts` checks).
- 2026-11-16 · Scout's five actions (month grid, save image, copy plan, copy link, save
  offline) open from a share button in the sheet head, beside the star. Layers holds only
  layers (D5, R13-34).
- 2026-11-16 · The Book may grow invisible hit areas (`::after`, padding) to 36 px on
  touch; its look stays (D3, R13-43).
- 2026-11-04 · Design system in `global.css` + `src/lib/ui/`: `.btn`, `[data-seg]`,
  `.field`, `[data-reveal]`, `.page-head`. Press feedback is `lib/ui/press.ts`; don't add
  `:active { transform: scale() }` rules (opt out with `data-no-press`).
- 2026-11-04 · Leave the Book page alone unless asked (overhaul reverted as "no value").
- Nov 2026 · Scout chrome is always dark; tools live in one Tools fold with icon tabs.
- 2026-10-13 · Errors are quiet: a small corner note, title only, reason one tap away,
  dismissible for the visit. Raw error text goes to the console. Only a truly blocking
  failure (no WebGL) may stay up.
- 2026-10-02 · Minimal text app-wide: labels, counts and actions. No kickers, ledes,
  keyboard hints or explanatory sentences; detail goes behind an info tip if anywhere.
- 2026-10-01 · "Darkroom notebook" look for Scout and Inspiration: sentence-case Fraunces
  italic labels, hairline rules instead of boxed cards, crop marks, contact-sheet
  captions, dotted leaders. Avoid em-dash-heavy, aphoristic copy.
- Phone controls use `var(--hit)` (36px), not literal 44px. Photos beat the HIG floor.
- New full-screen overlays carry `role=dialog` and `data-modal`.
