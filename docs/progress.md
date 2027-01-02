# Progress

## Now
- 2 Jan · Installed three skills for the project (impeccable, better-typography,
  web-design-guidelines; find-skills came the day before), none committed, with
  `skills-lock.json`. Wrote the round 22 redesign prompt (`replica/round-22/redesign-prompt.md`,
  uncommitted) on Luca's ask: a whole-app redesign aiming at Strong, three directions to pick
  from. Not started.
- 31 Dec · `round-21` (from `design-pass-2`, which is committed locally at a552bc5 and waits on
  Luca's eye; neither is pushed). Luca: "do everything" (the 30 Dec list). Merged into it, each
  checked here: the fixes (Inspiration at 375/320; the e2e that failed on `main`; smoke's setups;
  #116 Undo everywhere), Round 20 complete (A, B, C), #174 at home (Arrived strip, Get Shortcut,
  the Mac's note), By shoot (L3 + S4), photo links (S11), Directions (S8), Similar on the phone
  (#175), and 2026 in colour (`/year/<yyyy>`). #167's two secrets set (30 Dec): the next release is
  the first signed one. Nine issues closed as already fixed (#107 #109 #111 #113 #114 #115 #117
  #118 #122). Plan: `replica/round-21/plan.md`. Calls marked (confirm) in decisions wait on Luca.
- 30 Dec · Published `main` (67fb898, from a clean worktree) to Netlify on Luca's word:
  118 photographs (4 added, 1 removed) and 1 shared Scout hotspot; `npm run drift` matches.
  `design-pass-2` is not on the site.
- 29 Dec · `design-pass-2` (from `main` at 67fb898, not committed; Luca: "use the newly made
  design skill … at least 2 features one of which must be scout which i want you to reorganise
  in an intuitive way"). Scout: five section tabs in place of five stacked folds, Night's map
  switches in Night (popover gone), Layers grouped, the light sweep in Camera › Time-lapse,
  the jumps gone, the time as one big number with its light, the scrub readout over the map,
  the sheet on the sky's own dark colour (`sky-ground.ts`), a chevron date capsule, hour ticks,
  dotted terms for tips. Add & remove (a builder, checked here): the chapter band, arrivals
  develop, the drop veil's count, words on measured scrims, 3 px gutter. Checked: Scout and
  upload e2e (failures listed in known-issues, none from this pass), `npm test` (one load
  flake), tsc, lint, shots at 1440 and 393. Waiting on Luca's eye in the app.
- 28 Dec · `design-pass` (from `main` after #232, Luca: "update the UI and design of every
  page and feature using the new found information. then merge to main"): the photo tint
  (`lib/ui/photo-tint.ts`), instruments (`lib/ui/instrument.ts`), the viewer's Colour
  background, the system pointer over tool sheets, Insights as a picture, Compare to the edges,
  the shared book view's openers, a never-saved zine filled from the book; Recolour and
  Inspiration + Match by builders on `dp-recolour` and `dp-insp`. Waiting on Luca's eye on the
  tint (low chroma, decisions 2026-12-28).
- 28 Dec · #233 (`.design/` untracked) and #232 (the Recolour overhaul and #231) merged; the
  app's v0.2.39 carries them. Old commits still hold the 76 `.design/` shots: rewriting
  history is Luca's call.
- 26 Dec · Design playbook built outside the repo (`~/.claude/skills/design-playbook/`), with
  Colour Archive's design language and a look audit; Luca's taste check is in decisions.
- 26 Dec · Recolour overhaul (Luca, 25 Dec: "do all of these and completely overhaul the
  feature's design and UI"; `replica/recolour-overhaul/plan.md`), merged with #232 on Luca's
  word. Built: the redesigned sheet (stage + panel; iPad two columns; phone stacked), the grade
  in a worker (17 points while dragging, 33 at rest; Strength a blend), the Light switch
  (`ownLight`), the Lightroom sheet (Sliders | Profile, the word before Download; Profile =
  an RGBTable, unverified in Lightroom), a tap on the picture takes its colour, undo/redo,
  the session (last archive photo, Strength, Light), "From Inspiration", the audit in git
  (`npm run recolour:audit`), masks from Apple's models (`/api/recolour/masks`, sky decided
  again by colour in `matte.ts`), and the region grade drawn by the preview shader and written
  by the Image (three tables, two maskedmerge, 16 bits). Not yet in the sheet: the Masks switch
  (masks and the region grade are ready behind it), zoom (W6), Display P3 (W9).
- #231 (merged with #232): skin keeper (1.1), separation keeper (1.2), relight on at 0.8, the
  LUT sheet's Tetrahedral step and `lut:check -- compare`'s trilinear reading (0.2), Compare
  grades (0.4), and a sharper share-out for quiet colours (`quietSoftness`, default unchanged
  at 0.1). Waiting on Luca: his picks on the Compare round `quiet-share-out-2026-12-24` (today
  against `quietSoftness` 0.04,
  44 pairs, in the real data folder; `npm run compare -- scores`), his eye on the phone layout
  of Compare, and the device checks in 0.2. If he picks 0.04: make it the default, after
  bringing board 10's cusp stray (3.62 against the table) under 2.5 (known-issues).
- `recolour-video` also carries Recolour's light and shade (Luca picked B on 23 Dec; decisions):
  in `grade.ts`, so photos, Preset and LUT all change. Waiting on Luca's eye on his own photos
  and clips in the app; the comparison sheets are local (scratchpad `compare-*.jpg`).
- `recolour-video` (from `main` at aa97629, not committed): #228, Recolour's LUT for DaVinci
  Resolve and clips. Built and checked here; waiting on Luca: the LUT in Resolve on his own
  S-Log3 clip, `npm run lut:check -- cst` and `compare` on Resolve's own renders (it says which
  levels Resolve reads), his eye on `design-shots/rc-lut/` (local), the five calls in
  decisions (2026-12-23). Committed with its PR on 24 Dec (Luca's word).
- Recolour (#227) merged as #229 and the RAW import as #230. Still waiting on Luca: his eye on
  the sheets (`design-shots/rc-grade/final/`, local) and recolours of his own, the phone through
  the Mac, one Preset in Lightroom on the iPad; the RAWs-into-Recolour call in decisions.

## Next
- Round 22: paste `replica/round-22/redesign-prompt.md` into a fresh session. Its first
  question settles the base branch (`round-21` carries `design-pass-2`; neither is on `main`).
- Luca's eye on `round-21` in the app (one dev server on a throwaway, or after merge in the app):
  the (confirm) lines in decisions (2026-12-30/31), Round 20's details, the Arrived strip's look at
  desk size, By shoot, the year opener's count scrim. Then push, PR (stacked on `design-pass-2`'s)
  and merge on his word.
- After the next two releases: `codesign -d -r-` on each says `certificate leaf` (same hash);
  close #167, then grant iCloud Drive and Full Disk Access once.
- Luca, once: share a photo from Lightroom on the iPad with the new Shortcut (/get on the Mac);
  it should land in the Arrived strip. Not yet tried on a device.
- In the Mac app: the window buttons at {x 14, y 30} (`trafficLightPosition`) were never seen in
  Electron; check them against the top bar's first row.
- Old worktrees: the superseded ones' uncommitted changes are saved as patches in
  `.claude/worktrees/_archive/`; removing the worktrees waits on Luca's word. `frame-notes`
  (#179's measuring engine, no UI) stays. The six old dev servers were stopped on 31 Dec (Luca's
  word), including :4432 that showed the Compare round: start one again for his picks.
- Luca's eye on the design pass (#234) in the app, v0.2.40 or later: the tint's strength
  (`photo-tint.ts` ranges are the one place to change it), Recolour opening already recoloured,
  Inspiration's wider board, Insights' band. The next design audit uses every reference study
  in `~/.claude/skills/design-playbook/quality/`, not just Nolana and Spotify.
- Luca's eye on `design-pass-2`: Scout's section tabs and sky ground, Add & remove's band and
  scrims; then commit, PR and merge on his word.
- Not yet touched by either pass: Get the app, 404 (Good), the Book editor (leave unless
  asked), the zine's controls, the viewer's tool band on the desk.
- Luca to decide whether to rewrite history to remove the old `.design/` shots (#233 merged).
- Recolour overhaul, in order: the Masks switch in the sheet (off by default until Luca picks
  the region grade in Compare; "Without masks" in the Lightroom and LUT sheets; the board's sky
  from its own masks), then zoom to true 100% with full-size crops (W6, the crop endpoint
  first), then Display P3 for P3 sources (W9). Waiting on Luca: one Profile preset imported in
  Lightroom on the iPad; his OK for `npm run recolour:audit -- keep-bench` (copies Huedini's
  pairs into the real data folder) and for a kept `photos.json` there; the Resolve and iPad
  checks from #228; his 44 Compare picks (`quiet-share-out-2026-12-24`).
- #231 next: audit set v2 (0.3: ~40 photos by kind, people first; skin and sky inside real
  masks), then light first (1.3's grey-edge + CAT16), the board's own light (1.4), the Light
  switch (1.5), wide gamut (1.6). Phase 2 masks start from Apple's models (Luca, 24 Dec). Open
  calls: several photos at once, the Lightroom profile route, free Resolve on the Mac.
- #228 later: Moving photos read Sony S-Log3 clips as plain BT.709 (flat loops); `footage.ts`'s
  conversion could show them as Rec.709. A clip with no Sony XML (passed through another app)
  reads as Rec.709 with no way to say it is S-Log3. The learned look from the issue's "Later".
- Recolour: tune `DEFAULT_PARAMS` (`lib/recolour/grade.ts`) from Luca's eye, checking each
  change on the sheets and `smooth-boards.mts` (known-issues, Recolour). Left as is: skies
  that Huedini keeps cool (the skier, Amber) turn amber here too, since no colour rule tells
  them apart; Huedini's clouds stay richer gold. Open: whether a Preset that replaces the photo's own
  Colour Mixer and Grading is acceptable, or the sheet should say so. `round16.e2e` "#197
  Sort… dragging" fails on `main` too (not recorded before).
- Title reveal for still moving covers: merged with Round 19 (#225) on Luca's word, 9 Dec. Try on
  the iPhone and in Safari (mask-image on the slide window, WAAPI filter on Focus).
- Round 19 (#209–#220 and #222) merged as #225. Open: #221 (Match already has subject/background masks; close it, or build the
  narrower Vision-subject version that lands only if `match:bench` improves). Try on devices:
  #213 tilt direction on the iPhone, #214 in Safari, moving covers in Safari, on the iPhone and in
  the Mac app (#208 was never tried there), the 60 fps loops on the Mac display. Luca's call: the Girard plate has no clear caption spot
  (#217): plate, or light ink.
- Round 18 (`replica/round-18/`, branch `round-18`, uncommitted): read `after.md`, then commit
  and open a PR on Luca's word. Try on a real iPhone and iPad: Review's swipe down (U2), the
  printer test sheet on the home printer (B2), the bands in Insights (A4). Open calls: keep
  Insights' "On this day" beside the This day album, or drop one; a coarser arrow step for
  Scout (S5 does nothing until then); pair RAWs in the iCloud inbox too.
- Round 17, the photo viewer (`replica/round-17/plan.md`): try it on a real iPhone, iPad and
  trackpad: touch feel, Safari's own pinch (`gesture*` events), the trackpad's tail after a swipe.
- Older than Round 17, found in its review: Tab leaves the viewer after Close (the trap's
  last stop is a hidden swatch, and Shift+Tab sticks on Play); a zoom is dropped at the
  slideshow's next photo.
- Albums, Round 16 and two feedback fixes merged from `albums-main` (3 Dec, Luca's word). The
  `albums` and `albums-main` worktrees can go.
- Still open from Round 16: Save on a real iPhone (#192).
- Notes in words: PR #186 (`camera-words-try`). To use it: merge, the new app release,
  then "Notes in Words…" in the app menu and paste the Gemini key. Not run live: the
  Electron menu, key window and Keychain hand-off (would touch the real profile). #179
  adds its measured boxes with `noteBoxLayer(...).draw()` in `index.astro`. #180 has a
  status line and a comment with what's still open.
- Sheet fixes (branch `fix/feedback-cursor`, not committed): when merged, close
  feedback `2026-11-25-1213-6049` with `npm run feedback -- done …`, and release the
  Mac app.
- Feedback (merged #184, Mac app 0.2.15): to use it from the phone, make a
  fine-grained token (the sheet's "New token" fills in the form; pick only the
  `colourarchive-feedback` repo), paste it once in the phone's app (bubble, or
  `#feedback` in a Safari tab), then `npm run deploy:site`. The Mac app gets the bubble,
  Help › Send Feedback… and the window picture with the next release after merge.
- Round 15: Luca chose nine of the twenty (`replica/round-15/ideas.md`), filed as issues
  #167 S1 signing, #168 S12 quiet updates, #169 S3 Blurb pages, #170 L1 PDF/X-3 + Proof,
  #171 S5 phone home first, #172 L5 watches, #173 S7 kept-spot pictures, #174 L2 Lightroom
  share, #175 S14 Similar on the phone. Build #167 first; #168 and #174 depend on it, #170
  on #169, #172 and #174 (away) on #171. Open question that sets the order after #167: are
  photos waiting in Lightroom since September?
- Moving photos: shipped from the `motion-photos` worktree on 2 Dec (Luca's word),
  before a real Live Photo, a Sony 50p clip or iPhone/iPad playback were tried. Try
  those next; the worktree itself can go once the PR is merged.
- Luca: publishing is now by hand (`npm run deploy:site`). Want the app to publish on
  its own after a photo change? It needs a one-time Desktop permission, asked again
  after each update, or the repo moved off the Desktop.
- The repo's own `photos/`, `inspiration/`, `public/img` (1.0 GB) are now only a dev
  copy; they could go once round 14 ships. Backup of the 2 replaced files:
  `~/Pictures/Colour Archive/.archive/.before-merge-2026-11-18/`.
- 9 files in the real archive belong to no entry: `npm run check:photos -- --orphans`.
- Install Tailscale on the Mac, switch on "Let My Phone In From Anywhere", redeploy.
  Needs Luca: `brew install --cask tailscale-app` asks for his password, then sign-in,
  and the new app build (the 19 Oct app has no such menu item).

## Log
One line per session, newest first: date · branch · what changed · what's open.

- 2026-12-30/31 · round-21 · "What else can we improve or add", then "do everything". Built by
  builders in worktrees, two at a time, each rerun and merged here: the fixes, Round 20 A+B (from
  19 Dec leftovers) and C, #174, By shoot, S11/S8/#175 with the viewer's Undo, the year page. Here:
  the certificate and secrets (#167), nine stale issues closed, a phone layout for By shoot's
  strips, the Mac window's viewer and Scout offsets, the merges and their conflicts, docs. One
  builder ran out of usage (resumed after the reset); ENFILE from old dev servers made e2e flaky.
  Open: Luca's eye on everything marked (confirm), the device tries, the PRs.
- 2026-12-28 · design-pass (PR #234) · #232 and #233 merged (app v0.2.39). The design pass on
  Luca's word ("update the UI and design of every page and feature … then merge to main"):
  photo tint and instruments as shared pieces, the viewer's Colour background, the system
  pointer over tool sheets, and Recolour, Inspiration, Match, Insights, Compare, the shared
  book view and the zine restyled (three builders in worktrees, checked here; usage limits and
  ENOTFOUND while the Mac slept stopped them several times). Tint judged by rendered swatches:
  chroma lowered, an 8% share floor, Insights from its largest chapter. Open: Luca's eye.
- 2026-12-26 · recolour-231 (no code) + untrack-design · Luca asked for a personal audit of
  the app's design language plus research on what high-quality apps look like and how to get
  it from AI, kept as a reusable folder. Built the design playbook outside the repo
  (`~/.claude/skills/design-playbook/`, a personal skill): his taste, 13 principles, a workflow,
  checklists, a 610-term vocabulary, prompting and tools guides, a guide to the installed design
  skills, measured studies of about 150 sites and apps with shots, and Colour Archive's own
  design language plus a page-by-page look audit (Recolour empty and Compare rated Bland).
  His taste check: tool pages get richness from colour as surface, bigger photographs and
  instruments; a photo's colour tints the viewer and tools (decisions). Found `.design/`
  (76 old review shots with archive photos) tracked on public `main` since ffe8586: PR #233
  stops tracking it; history still holds it (Luca to decide on a rewrite); local copy in
  `design-shots/old-design-reviews/`.

- 2026-12-24 · recolour-231 · Luca: the grade feels "universal", it "fails to allocate specific
  colours to specific features. unlike huedini". Measured on Huedini's 24 pairs (`alloc.mts`):
  Huedini is colour-only too, but keeps a photo's colours apart (spread 1.22× the photo's, 11%
  of distinct pairs merged) where ours blends them (1.09×, 21%) and adds more chroma (1.83×
  against 1.52×). Cause: a soft share-out (every quiet colour takes nearly the same blend) and
  the light layer (quiet colours at one light take one colour). Built `quietSoftness`: the
  share-out's softness for colours of little chroma of their own (fading back over C 0.04–0.12
  and in the highlights). At 0.04: spread 1.19×, merged 15%, chroma 1.53×, Huedini's pairs
  5.75 → 5.37; 8-bit steps worst 2.39 (today 2.49); the table strays 3.62 at board 10's yellow
  cusp (today 2.32 there on that sample), via the photo's shares, not a step. Default left at
  0.1 until Luca picks it on Compare: round `quiet-share-out-2026-12-24` made in the real data
  folder on his word (11 photos, one per chapter plus Camel, Blue and the portrait, chosen by how
  much the versions differ; boards 4, 10, 11, 12). 3 tests, failing on a broken copy (0.01).
  Dev server on :4432 against the real archive (inbox and Photos library off) to show it.
- 2026-12-24 · recolour-231 · #231 begun on Luca's answers (commit and PR `recolour-video` →
  #232; relight 0.8; skin kept by default; Apple's masks first). Skin keeper: skin drift per
  grade p90 68° → 8.1°, grades pushing skin off 12 → 0 of 84. Separation: merged pairs on
  boards of several hues 9.6% → 5.1% (one-hue boards merge hues by design; all boards 20%), a
  sepia board 15° → 6° from its hue. Huedini's pairs 5.83 → 5.75; random steps worst 2.49, the
  yellow cusp's 2.81 as before; table vs grade 2.32; Preset "Same grade" 71 → 74 of 84. The
  reviewer caught separation over-keeping hues on one-hue boards, cancelling relight, and a
  3.65 step at the yellow cusp: all fixed and tested.
  Compare grades by the builder (`/compare`, `npm run compare`). The workflow edits from #231's
  session applied (CLAUDE.md e2e row and file names, builder's broken-copy rule). One `npm test`
  run lost `motion/smooth.test.ts`'s temp folder (known-issues).

- 2026-12-24 · Recolour audit and plan, filed as #231 (`replica/huedini/audit.md`). Luca: "do an
  internal audit … be thorough and harsh … colour theory and rotorscope … a detailed plan … so
  that it surpasses huedini and other competitors", then "create an issue on github". Measured:
  skin through every grade (median 18° hue drift; teal boards turn 81–93% of skin teal), 18% of
  distinct colour pairs merge, skies inside real sky masks drained to C 0.01–0.04, preset fit
  71/84 "Same grade" (worst 1.70), Resolve's default trilinear reading off by p99 0.81 at 65³.
  Three research passes (Explore): competitors, local masks and rotoscoping, export formats and
  colour science. Found: Match's `regions.ts` already makes sky/skin/subject masks and `xmp.ts`
  writes Lightroom AI masks; Recolour uses neither. Reviewer on the halo work: the relight hue
  limit swapped sides at half a turn (3.5 ΔE step), fixed; 6 untested details now pinned
  (`steps.mts` added). Checks: 2957/2957, check clean, lint 0 errors, build passes.
- 2026-12-24 · recolour-video · Light and shade, continued. Halo round a sun fixed (tone keeps a
  colourful highlight's lightness; relight fades above L 0.65, hue only, at most 25°). Relight
  judged on the three most colourful photos: a yellow train lit by a sunset, skies toward the
  board's blue, no artefacts; costs nothing measured (Huedini 5.83 either way). Still off,
  Luca's call. Engine: Huedini 5.83, split 2.97 vs 2.27, smooth worst 1.74.
- 2026-12-23 · recolour-video · Recolour's light and shade. Luca: "fails to adjust for lighting
  and shade… a step back from huedini"; of two prototypes (A clean shade, B the palette's
  colour by light) he picked B, "fix the banding and the brown sea", plus research, audits and
  comparison with proper gradings. B's banding was a histogram-match cliff (slope 22): clip-
  limited at 2.5; the brown sea, light chosen without colour: weighted by the share-out. In
  `grade.ts` as a light layer, its map sent with `bias` as `light` (`source.ts`, `preset.ts`).
  Builder wrote five baselines (Reinhard, MKL, IDT, Chang, split tone); research (Explore)
  backed the approach and suggested relighting colourful objects (built, off). Reviewer: 8
  findings, all fixed (whole-chroma fade near white, mirrored bells, tests that couldn't
  fail, 0-to-1 request check). Engine vs today: light/shade 3.08 vs 2.27, smooth 1.74 (limit
  2.5), Huedini 5.86 vs 5.47 and closer than every baseline. Open: Luca's eye in the app.
- 2026-12-23 · recolour-video · #228, Recolour for video. Luca's two clips (`VID examples/`, A7C II)
  say S-Log3 / S-Gamut3.Cine in Sony's XML at the file's end, and are flagged full range (Y′
  black 93 for S-Log3's 95), so the LUT reads Sony's code/1023 (data levels, Resolve's Auto).
  Engine `footage.ts` (mine): S-Log3 to Sony's codes (95/420/598), the Cine matrix to Sony's to
  8 decimals, a shoulder from 0.8, gamma 2.4 out; on his clips 33 points stray 1.2 ΔE p95, 65
  points 0.3, so 65 is the default. Builders: clip import (keyframes from packet flags, 5.4 s
  for the snow clip), `npm run lut:check` (chart with camera colours, ffmpeg/compare/cst both levels),
  the LUT sheet and scrubber. The snow clip through the sheet's own LUT in ffmpeg against the preview:
  p50 0.38, p95 1.0 ΔE. Reviewer: the LUT's name carried the content hash (now `fileStem`, as
  Save), closing mid-upload didn't stop it (now aborted; the Mac drops frames for a gone sheet),
  `VID examples/` wasn't ignored (now in .gitignore), and four small ones fixed. Unit 2945,
  check, lint 0 errors, build, video e2e 6/6 three runs, recolour e2e 10/10, a11y 0 broken.
  Not tried: Resolve (not on this Mac), Safari, the phone.
- 2026-12-22 · recolour-raw-import · Luca: an import in Recolour is "extremely blurry". His file
  was a GR IV DNG named `….jpeg`: the import refused RAWs by name only, and sharp read the DNG's
  first page, its 160×120 thumbnail (the black bars were the thumbnail's). `isRawBytes`
  (raw-formats.ts) finds a RAW by its bytes; Recolour's Import decodes RAWs as Match does (his
  file 6224×4160 in 1.4 s, preview 2048) and the chooser offers them; Add & remove and the
  inspiration board refuse RAWs by bytes too (none of the archive's 121 photos read as one).
  Review fixes: CR2 needs its whole mark (a TIFF's first pixel read "CR"); the upload is named
  as its bytes say (`rawExtension`), since the Mac app has only sips and sips reads by
  extension; Match's decode reads bytes too. Unit 2911, check, lint 0 errors, build, recolour
  e2e Import 2/2; with sips alone his DNG and a real ARW, both called .jpeg, open at full
  size. Not tried: Safari, the phone, the Mac app itself.
- 2026-12-22 · recolour · Recolour, third pass ("i want this done"). Light as Huedini's (pull
  to the swatches' lightness, mean RGB kept as colour rises), skies committed past grey, a
  grey's cast for far-off skies, own hue kept against lime; softness 0.1 for a smooth table.
  Huedini gap: whole 6.08 → 5.47, light 5.26 → 4.38, colour 2.23 → 2.61. Preset fits the
  Colour Grading Luminance too. Your own colours: editable bar, + / Remove / Amount / Reset,
  Recolour with no picture from Inspiration's head and ⌘K, last palette kept (`own.ts`).
  Unit 2902, check, lint 0 errors, build, recolour e2e 8/8 three runs (a fourth hung while
  the Mac slept, 15:56–16:14), a11y 0 broken. Open: Luca's eye on the sheets. Then PR #229:
  CI's slower runner broke the bake-time test (100 ms a bake), so the table keeps each grade's
  full-strength work and Strength only blends (19 ms a grade, 1.6 ms a strength on the Mac);
  the reviewer's 10 points fixed but Escape in the hex field (closes the sheet, as everywhere)
  and the 320 px head; e2e 9/9.

- 2026-12-22 · recolour · Recolour, second pass on Luca's feedback. UI rebuilt as Match's
  sibling, opening on an empty frame (builder; rerun: unit, check, lint, e2e 3×, a11y 0). The
  grade: more Huedini pairs from its public videos (neon wipe, launch-video collage registered
  per tile, dragon flat areas), which showed Huedini makes its grade per photo. New grade:
  photo-made optimal transport over the swatches, mix 0.58, grey swatches give black and
  white, highlight keep; the sheet's `bias` goes with Image and Preset so files match the
  preview. Per-photo colour gap 3.01 → 2.20 (untouched 4.20, per-photo floor 0.52); the old
  grade's beige jackets and look-alike boards are gone. Unit 2889, check, lint 0 errors,
  recolour e2e 6/6 four runs (one more timed out at 741 s while contact sheets rendered
  beside it; alone it takes 98 s), a11y 0 broken. Open: lightness (Luca's call).
- 2026-12-21 · recolour · Recolour (#227), image version. Engine `src/lib/recolour/`: roles
  from the bar, an OKLCH grade (lightness kept, hue pull, capped chroma, drain, grey cast,
  gamut by chroma) baked into one 33³ table at the chosen strength; the preview shader and
  ffmpeg `lut3d` read it the same way (≤ ΔE 0.5 on 1,000 colours, shader within 2 levels).
  Preset: per-pixel Levenberg–Marquardt on Lightroom's colour sliders through Match's model,
  0.16–0.75 ΔE/pixel from the recolour in ~0.5 s on real pictures; colour-only .xmp (Match's
  writer always wrote Exposure, which would reset a photo's own). Mac routes (import to the
  temp folder only, source, image, preset, forget), Image full size with EXIF minus location.
  UI: Inspiration ⓘ and bar, Recolour after Copy in both viewers, the sheet, the album picker
  on Inspiration. Builders for routes and UI, every Done-when rerun: unit 2876, recolour e2e
  4/4 three runs, a11y 0 in 27 states, check, lint (no new warnings), CI build; a static
  build carries no Recolour. Not tried: a real phone, Safari, Lightroom on the iPad, Luca's eye.
- 2026-12-21 · remove-opener-figures (docs only) · Huedini recon (ElevenLabs' palette
  recolour): `replica/huedini/` recon.md, plan.md, features.csv. Public sources only: the app is
  login-walled and ElevenLabs' Use Policy §12 bars researching competing products with an
  account. Pixel tests on its promo frames: one global LUT explains its grade (held-out ΔE
  0.57–0.85), lightness kept, missing hues drained; one promo clip is a generative re-render
  instead; classic palette transfers reach ≤22% of its recipe. Huedini makes no LUT. Luca's
  flow and answers: Recolour after Copy under the ⓘ colour bar of any picture (Inspiration gets
  the ⓘ), onto an archive photo or an imported one (preview only), colours only; exports LUT
  (S-Log3 default), Lightroom preset, image. Filed as #227 (image) and #228 (video, depends on
  #227). Resolve isn't installed; Lightroom desktop is. Nothing built.
- 2026-12-19 · remove-opener-figures · Chapter openers have no figure (Luca: remove it): #220's
  finding, cutting, placement, `/api/opener-figure`, the Chapter menu's "Opener figure", CSS and
  tests gone; openers are plain again. `photo.figure` stays as a legacy field, owned so it's never
  an orphan; `check:photos --fix` deletes `<id>-figure.avif`, the field and opener-figures.json
  (`legacy-figures.test.ts`). 2827 tests, check, lint, build green; seen at 1440 on a throwaway.
  Open: run `npm run check:photos -- --fix` on the real archive after the merge, on Luca's word.
- 2026-12-09 · round-19 → main (#225) · Still subjects reveal the title: Kyoto's flickering mask
  fixed by measuring motion under it (`motion/stillness.ts`, `measure-cover.ts`), three reveals
  (`ui/title-reveal.ts`), Title/Reveal/Subject… in the Cover picker (`cover-title.ts`,
  `ui/brush-subject.ts`, `POST /api/cover/brush`). Seen in headless Chrome on a throwaway with the
  real Kyoto and tram clips. 2846 tests, check, lint, build green. Open: try on
  the iPhone and in Safari (mask-image on the slide window, WAAPI filter on Focus).
- 2026-12-09 · round-19 · Round 19, 13 of 14 issues: still and moving covers share one subject
  mask (#209), smoother loops and slow motion (#210, #215), the maker fits the subject on a phone
  (#211), title swap to the count (#212), cover depth with tilt in the Cover picker (#213), scroll
  play (#214), breath on ease-in-out (#216), captions on readable areas (#217), zine cut-outs
  (#218), Book subjects step out (#219), opener figures (#220), light on a placed photo's subject
  (#222). Builders in worktrees, every Done-when rerun; 2827 unit tests, check, lint, build and all
  13 round 19 e2e green on the combined branch. Open: #221, the push after #224.
- 2026-12-08 · cover-smooth-albums · "less choppy, seamless, higher fps": the cover video is now
  the widest loop at 60 fps, the frames between made by macOS (VideoToolbox frame-rate conversion,
  7 s for a 7 s loop; ffmpeg's minterpolate took ~90 s), the last frame joined to the first. Every
  moving cover gets one (`motion.cover`, `<id>-cover.mp4`); the first `cutout`s are replaced on
  sight. The mask median had been dropping 2 frames at each end and drawing the mask 2 frames
  off; padded. Canvases capped at the video's own pixels. Measured on Luca's HK tram loop
  (25 fps): drawn at 59.8 per second, 16.7 ms median. The loop's restart holds ~2 frames (50 ms)
  in headless Chrome, natively or with two copies, so it's one copy. "Making an album shouldn't
  remove images from the home screen": the tray's New album jumped into the new album; it now stays
  and says Saved (round16 #194 changed to match). "Plan again only within 10 km of a similar
  photo" (Luca chose any photo): in the viewer and on Scout's cards. Checked: unit 2681, check,
  lint (no new warnings), CI build, round16 e2e 15/16 (#192 iPhone share fails on main too).
  Round 19 ideas written.
- 2026-12-08 · cover-depth · "If the cover is a video, the subject hides the title, and the title
  shows as it moves away": a moving photo as a cover (home or album) now plays its loop. The first
  time, the Mac lifts the subject from every frame with Apple Vision (a Swift helper built once into
  ~/Library/Caches) and saves `<id>-cutout.mp4`, the loop with its masks stacked underneath. The
  cover draws the picture behind the title and the subject in front of it. No subject, or one
  filling more than half the frame: plain loop, title in front. Reduce Motion: the still.
  Checked: unit 2675, check, lint (no new warnings), CI build. Playwright on a throwaway (:4440)
  with a made-up clip (a building sliding across): the title is hidden and shows again, on desktop
  and iPhone sizes; a tap still opens the viewer; Reduce Motion has no layers; a no-subject cover
  plays the plain loop and isn't asked again.
- 2026-12-07 · round-18 · Round 18, research-led, every area: one press does one thing and the busy
  look waits 1 s (Q1–Q7); Match switches per move, provenance, Close/Different light; search facts
  as pieces and Closest; This day and Not seen lately; By month in Insights; zine With the facing
  page and Printer edges; Scout Sun here, Mist/Unsure, hatched estimated shadows; Add & remove
  tiles at once, Review, Already in: and RAW with its JPEG. Numbers in `replica/round-18/after.md`.

- 2026-12-06 · cover-in-menu · Round 17, the photo viewer: one gesture engine (the next photo
  follows the finger, flicks, pinch and trackpad, zoom with edges), nothing over the photo,
  a click is true 100%, Background, ‹ › on touch, Inspiration's zoom. Reviewer's 11 faults fixed.
  Unit 2519, check, lint, build, a11y 21/21 states, `round17.e2e` 18/18 three runs, the viewer
  suites green (F06-H1's old flake aside). Merged with Cover-in-menu on Luca's word; not tried
  on a real device.
- 2026-12-04 · cover-in-menu · Cover moved into the "Colour Archive" menu, Select's button removed
  (still in ⌘K), Insights' Year bars no longer cover the years.
- 2026-12-04 · albums-in-place · Luca's feedback on albums: one opens in place on the Archive, with
  no chapters and its cover behind its name (picked, or random by day). The home page lost its album
  covers, and Cover picks its backdrop, black until then. Merged as #204, app v0.2.25.
- 2026-12-03 · albums-main · Round 16, all 13 issues (#190–#202): search by facts, Select, Save,
  "Not in an album", albums from a search, a colour, Add & remove and ⌘K, suggested names, Sort,
  Undo, album slideshow and colour strip, the cover's photo of the day. Unit 2511, check, lint, plain,
  published and app builds; `albums.e2e` 15/15 and `round16.e2e` 17/17, three runs and on the app's server;
  a11y 24/24 states; private name in no published file; title at 444 ms with the cover photo, 440 without.
  Merged on Luca's word. Open: a real iPhone's share sheet, the cover's week.
- 2026-12-03 · albums-main · "Where do I find the album feature": built 1 Dec, but left
  uncommitted in the `albums` worktree. Moved onto current `main`; album pages now play moving
  photos; on phones More sits beside the title and five photo tools share one row. Both feedback
  notes fixed: stars, not cream, round Scout's globe; no slit above the folded page title. Unit
  2478, check, lint, build, a11y 15/15 pages, albums e2e 15/15 three runs, Scout 10/10, private name in no
  build. Not committed. Also Round 16 research (4,139 reviews from 13 photo apps).
- 2026-12-02 · moving-photos · "Why can't I add the mp4": Moving photos lived only in the
  uncommitted `motion-photos` worktree. Moved onto `main` (code clean, docs merged), checked:
  unit 2454, check, lint (no new warnings), build; motion e2e 6/6 three runs on a copy of
  that session's test archive (:4432); shot of the maker. Not tried: a real Live Photo or
  Sony clip, Safari, iPhone/iPad playback.
- 2026-12-02 · fix/book-no-dup-flag · Luca: "remove possible duplicate", chose hiding the
  flag. The Book loses the chapter count, ring, ⧉ badge, the survey only they opened,
  `lib/duplicates.ts` and the R5-3 e2e. Checked: unit 2391, check, lint, build; Playwright
  on the dev copy: 110 tiles, no flag or survey, leave out + Undo work (save mocked).
- 2026-12-02 · fix/match-and-archive · "Why won't the app update": it was up to date;
  v0.2.18 is the newest release and nothing had merged since. The #108/#119/#121 fixes
  (written 23 Nov, never committed, on a base 14 commits behind) moved onto current
  `main`, checked (unit, check, lint, build) and opened as a PR.
- 2026-12-01 · albums · Albums (plan `replica/albums/plan.md`): store and op API
  (`src/lib/albums.ts`, `/api/albums`), `/album/<slug>` with viewer, edit (drag and
  Alt+arrows reorder, cover, remove, rename, delete) and picker; brand menu, cover row on
  the Archive's cover, lightbox Album tool; phone brand row. Public albums only on the
  published site and in any prerendered build (checked with a plain and a static build:
  private names in 0 files). Reviewed and fixed: private names in a plain build, a stale
  tab on a reused slug (409 "Changed elsewhere"), removed photos keep their slot, id caps,
  hand-edit guard, save queue with resync, drag hysteresis. Unit 2321, e2e 15/15 on a
  throwaway. Not committed. Open: album pages don't play moving photos
  yet (a short follow-up once both branches are on `main`); `public/img` is a local
  symlink, put `public/img/.gitkeep` back before committing.
- 2026-12-01 · motion-photos · Moving photos (cinemagraphs): drop a clip on Add & remove,
  set loop and still, brush where it moves; ffmpeg renders a seamless masked loop at
  960/1920 over the still, which is ingested as a normal photo (`src/lib/motion/`,
  `/api/motion/*`, `lib/ui/motion-maker.ts`, `lib/ui/motion-play.ts`). Loops play in the
  chapters and the viewer, the still under Reduce Motion. Byte ranges in the app's `/img`
  server, sw.js leaves `.mp4` alone, restore re-renders, `check:photos --fix` repairs a
  missing loop. Reviewed (2 data-loss paths fixed: DELETE mid-make, a re-make deleting
  loops). Unit 2346, e2e 6/6 on a throwaway. Not committed. Open: never tried on a real
  iPhone/iPad or Safari; no stabilisation; `public/img` is a local symlink, put
  `public/img/.gitkeep` back before committing.
- 2026-11-25 · camera-words-try · Notes in words ahead of the camera import (Luca's
  call): Notes in the Archive's large photo view, an intent, one note from Gemini (free
  tier) as numbered boxes on the photo and words in a panel, Useful/Not useful marks,
  kept in `.archive/notes-words.json`; "Notes in Words…" key window in the Mac app
  (safeStorage, handed to the server by message). On the phone the photo lifts above the
  sheet. Checked: `npm test` 2316/2316, check, lint, CI-style build; e2e 3 runs in a row;
  one live note on a made-up image (boxes exact, cached repeat 18 ms, cross-origin 403,
  key in no file, log or build); static build has no Notes. Reviewer pass: the key had
  sat in the server's env (inherited by sips/dcraw_emu), moved to a global slot; plus
  intent kept while writing, failed marks and emptied notes get the quiet note, Details
  and Notes one at a time, the desk panel moves right off a box. e2e 10/10 ×3.
- 2026-11-25 · fix/feedback-cursor · First in-app feedback: in the Feedback and Updates
  sheets the pointer vanished (ring under the top layer, then drawn ~400 px off inside
  the sheet) and a text selection let go past the edge closed the sheet. Now the system
  pointer shows while a sheet is open, and Feedback, Updates and the Book's survey close
  only on a press that starts and ends on the backdrop. Unit, check, lint, feedback and
  updates e2e pass on a throwaway archive. Open: commit, PR, release.

- 2026-11-25 · feedback · Feedback from the app: a bubble beside the tab bar (also ⌘K,
  Help › Send Feedback…, `#feedback`) opens a sheet for up to four pictures (Add, paste,
  drop; the Mac app starts with a picture of its window) and a note, sent with page,
  device, window and build. Pages the Mac serves keep it in `.archive/feedback/`; the
  published site files an issue in the new private repo `lucaclo/colourarchive-feedback`
  with the device's token. `npm run feedback` pulls issues in and lists what's open with
  picture paths; `done <id>` closes. Checked: 2364 unit, feedback e2e 10/10 three runs
  (Mac and published servers), a11y clean incl. the open sheet, shots desk/phone/375 px,
  one real issue filed, pulled and closed (then deleted); reviewer pass, 8 small fixes
  (freeze while sending, rate-limit 403 keeps the token, 413 cap). Not run: the capture
  inside a packaged app.

- 2026-11-25 · fix/updates-to-book · The Updates button moves from the Archive's top bar
  (in the way) to the Book's page head, beside Share and Magazine. The published site has
  no Book page, so a phone on Netlify opens the panel only through `#updates`.
- 2026-11-25 · updates-panel (stacked on mac-signing: #167/#168 committed locally as
  3c4fb27 at Luca's say-so) · Updates panel on every page: app menu "Check for Updates…",
  ⌘K "Updates", the Archive top bar in the app window. The Mac app shows version, status,
  where it's installed (Show in Finder), when it last updated, and Update now (swap and
  relaunch at once onto the same page with the panel open); phones and browsers show
  their own build and Reload (drops the saved copy). The Mac lists the published build
  and devices that opened pages from it. Builds bake version + builtAt. Checked: 2341
  unit, panel e2e 12/12 three runs, a11y, shots at desk and iPhone, the scratch round
  trip with a new Update Now step. Merged as #182, released as v0.2.12 and installed on
  the Mac (08:15). Found: `~/Desktop/Colour Archive.app` was a Chrome shortcut to the dev
  server (localhost:4321), not the Mac app; Luca deleted it.

- 2026-11-19 · main (docs only) · Round 15 research: usage measured read-only on the real archive
  (last photo added 2 Oct; inbox never imported, iCloud Drive refused; places need Full Disk Access;
  ad hoc signing means every update drops macOS grants; push never switched on), 1,381 new App
  Store reviews from 23 apps, market Aug–Nov 2026, two independent reviews of the plan. Files in
  `replica/round-15/`. Nothing built.

- 2026-11-18 · phone-refresh · Luca's phone still looked old after the deploys. Service
  worker v2 (every device drops its saved copy once; `/publish.json` never cached) and the
  published pages reload themselves on return to the screen when a newer build is live.
  Checked in WebKit at iPhone size against a local v1 → v2 switch and a newer stamp.
- 2026-11-18 · phone-fixes · Chapter count: number in mono, "photographs" in the UI face.
  The offline pill and Scout's note no longer wrap at half width on a phone (`left: 50%`
  shrink-wrap). "Netlify looks old" was a comparison with :4400, another session's test
  server on a throwaway archive (114 photos); Netlify matched the Mac app exactly.
- 2026-11-18 · polish-type · Type, alignment and copy pass over every page and state
  (probes in `node_modules/.cache/type-audit/`). Buttons no longer fall back to Arial;
  Inspiration, Add & remove and the Book share one column and head (the Book's count
  beside its title, Share and Magazine as icon buttons on a phone); Scout's sheet text
  on one left edge (tiles were 10 px in, times 2 px), slider labels out of mono, the ND
  field a well like the selects; Match labels back in Fraunces italic; zine Remove styled;
  "NaN m" scale hidden; 404 and Insights lose their explanatory lines; curly apostrophes
  and no em-dash asides in ~130 UI strings (a builder did the lib ones). e2e 44/44 on a
  throwaway archive (one Scout rerun after an upstream 502). Merged as #164; Netlify
  deployed from `main`.
- 2026-11-18 · remove-pin-undo · Scout's "Pin moved · Undo" note is gone (map tap and
  "Scout here" from a photo); the R13-32 and R14 tap e2e now check the sheet name.
- 2026-11-18 · round-14 · Shipped the phone tab bar fix (#162). Built: Archive bars hide on
  scroll; Scout sheet min detent; no Esri grey tiles; Mapterhorn terrain with ancestor
  fill; "Stand here" at 1.7 m with head-turn drag, 150 km view, still frame 16–19 ms, a
  drag 0.7–0.9 s (was 5–11 s). Checked with WebGL shots in 5 places and on a phone.
  Then: one draped stack in every view (3D scrub redraws 35–50 → 4–5 tiles a step; the
  pictures are the same apart from the sun-path end dots, no longer half covered);
  night free-look arrows no longer scrub the time; features e2e 28 min → 2.5 min
  (pages closed after each test). Later: the minimised sheet is a small tab with the
  short name only (Repulse Bay). D1 settled: `~/Pictures/Colour Archive` is the one
  archive (repo's 2 Fan Ho refs, photographers file and caches merged in); public builds,
  publish, drift, check:photos and doctor read it; dev auto-deploy removed. Proved by
  a public build from a test archive (stamp, cover and images all followed it); drift
  says the live site matches. Shipped: #163 merged, v0.2.6 released, Netlify deployed
  from the real archive and confirmed live.
- 2026-11-17 · round-13 · The Mac app updates itself from GitHub releases, one per merge
  to `main`; the app menu shows "Up to Date · Version 0.2.N". Checked end to end in
  scratch (0.2.0 → 0.2.1, relaunch, up to date). Not yet run on GitHub; the installed
  app (0.1.0) needs the first 0.2.x installed by hand once.
- 2026-11-17 · round-13 · Scout search is back on the published site: `/nominatim/*`
  proxy in `public/_redirects`, parsed in the page by the Mac's parser
  (`scout/nominatim.ts`); the two Netlify functions are gone, so a plain
  `npm run deploy:site` works again. Scout `.ghost` buttons styled. Round 9 ideas: all
  built already (#7 sky-check is #143). Deployed and checked live on a phone viewport.
- 2026-11-17 · round-13 · Finished 3f (Scout touch sizes) and 6c (share menu); review of
  6a/6b found 3 data-loss paths (failed zine move saved a blank zine, a second browser's
  zine stranded, Restore deleting a lone original) and 9 smaller ones, all fixed with
  tests. Saves checked on `npm run preview` and the app build. Phone sweep: every
  control ≥ 36 px. Older e2e brought up to date (`/get` Mac path, server zine). Pushed
  and deployed. D1 open; a short revealed Inspiration tile puts its credit mid-photo.
- 2026-11-16 · round-13 · Batches 1–6 built (D2–D5 decided): versioned book saves, origin
  lock, clean imports, Scout phone search, phone reach, keyboard, words, zine on the Mac,
  Removed list.
- 2026-11-13 · round-13 · Whole-app sweep on a throwaway copy (desk, iPad, phone): 4 S1,
  1 S2, 17 S3, 21 S4. Plan written. Nothing fixed yet; D1–D5 open.

- 2026-11-12 · workflow-omega · Orchestrator/worker setup: CLAUDE.md, docs/, builder +
  reviewer agents, reflect skill, effort and autocompact settings.
- 2026-11-11 · round-12 · Mac-as-engine remote gate, `npm run a11y`, phone tab bar gap.
- 2026-11-09 · round-10 · Round 11 audit, all 35 items fixed (`replica/round-11/`).
- 2026-11-04 · round-10 · Design system pass; Book overhaul reverted.
- 2026-11-02 · round-10 · Favourite photographers, keyless sources, monochrome Match.
- Oct 2026 · rounds 4–9 · Match accuracy model, colour search, book spreads, zine, ⌘K,
  Scout map-first. Notes per round in `replica/round-N/`.
- Jul–Sep 2026 · Style Match, Scout, Mac app, UI overhaul.
