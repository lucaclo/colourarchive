# Round 18: the whole app, against what photographers use

Date: 2026-12-06. Draft for Luca's OK; nothing built yet.
Evidence: `research/<area>.csv` (verbatim, linked) and `research/<area>.md` (ranked themes),
measured baseline in `baseline.md`. Sizes: S ≈ an hour or two, M ≈ half a day, L ≈ a day or more.

## The research in one page

**Sample.** 593 verbatim quotes in five areas plus one cross-cutting set on feel and
accessibility. Every quote was checked by script against the page text the researcher saved: 590
match; the 3 that couldn't be (two from one PDF, one from a TPE page) are not used. A sample was
re-read fresh from the live pages: 5 of 5 found, Immich's 241 votes confirmed.
Sources: Adobe Community and feature boards (with vote or view counts), GitHub feature boards,
Capture One's ideas board, Hacker News, photography writers (Fstoppers, Phoblographer, Digital
Camera World, PhotoWorkout, Magnum, Visura), tech press (MacStories, Six Colors, 9to5Mac, 404
Media), NN/g, Baymard, Apple HIG and WWDC, W3C WCAG 2.2, GOV.UK.
**Not reached:** Reddit refused every automated read (403), so there is no Reddit evidence. Also
403: DPReview, Fred Miranda, PetaPixel, Shotkit, Capture One's community, G2, Capterra. Trustpilot
was read only through a summariser, so its 18 Book quotes are not quoted here as verbatim.

**What the measuring said** (`baseline.md`). The app is fast: 280 presses, median 48 ms, none over
100 ms to a visible change; scrolling never drops a frame on the desk. What fails the bar is
elsewhere:
- **Done twice:** a double press saves a photo twice, downloads the zine's PDF or JPG twice.
- **Focus leaks:** with a photo open, 126 of 139 Tab stops land on the page hidden behind it.
- **One key, two actions:** Space on a focused photo opens it *and* starts the slideshow.
- **Small targets:** 13 phone controls under the app's own 36 px floor (the colour strip, Scout's grabber).
- **Sticky hover:** 219 hover styles also apply on touch, where iOS leaves them on after a tap.
- **Search waits:** every search answers ~785 ms after the last key, even "2025" or "film", which
  need no server.

**Found on the way: finished work that never shipped.** Five round-15 features sit uncommitted in
worktrees, based on 18 Nov: the Book's Blurb sizes, PDF/X-3 and proof (#169, #170); Scout's kept
spots with a picture and the next good light (#173); Similar on the phone (#175); upload fixes
(#109, #113, #122). Several match this round's strongest evidence, so they are in the plan.

---

## Archive (90 quotes, 8 source types)

| # | theme | quotes · types | for example |
| --- | --- | --- | --- |
| 1 | No fixed ground: people lost their place when Photos became one page | 11 · 4 | "It felt like nothing really had its own place" ([9to5Mac](https://9to5mac.com/2025/08/28/ios-26-fixed-the-photos-app-its-more-powerful-than-ever/)) |
| 2 | Search by content: wanted, half trusted | 11 · 4 | "it sometimes pulled up similar options but not the exact photo I was aiming for" ([Digital Camera World](https://digitalcameraworld.com/photography/photo-editing/excire-search-2026-review-ai-powered-image-searching-in-lightroom-classic)) |
| 3 | Accessibility: small targets, no separation, dark only | 7 · 4 | "the grid on the iPad for Lightroom mobile has no separation between photos" ([Adobe](https://community.adobe.com/feature-requests-681/p-change-the-grid-display-660914)) |
| 4 | Rediscovery: the biggest votes in the sample (241, 224) | 8 · 2 | "what's the point in building a giant media library if you never revisit those photos" ([Six Colors](https://sixcolors.com/post/2024/09/in-ios-18-photos-brings-collections-to-the-fore/)) |
| 5 | …but not picks the system makes for you | 6 · 3 | "the system has decided what to highlight and what to downplay" ([Michael Tsai](https://mjtsai.com/blog/2024/06/13/redesigned-photos-app-in-ios-18/)) |
| 6 | Facts as a way in: tap a lens, see its photos | 4 · 2 | "I can't click on any of the keywords here and see more" ([Phoblographer](https://www.thephoblographer.com/2023/04/16/still-a-long-way-from-being-great-peakto-review/)) |
| 7 | Search by colour, several at once | 3 · 2 | "click on one of these colors and find more images that had this color in it" (same) |

**Build**
- **A1 · Search answers facts at once, and says what it understood** (themes 2, 6; open issue #107).
  A fact ("2025", "film", "august", a lens) narrows the archive on the next frame, with no wait; only
  words left over wait for the picture search, with its quiet busy mark. The tray shows the facts it
  read as small removable pieces, then "looks like: sea". Weak picture matches say "Closest", not
  pretend to be hits, and a failed search says so (#107). *Before:* ~785 ms for every query. *Target:*
  facts under 150 ms. M.
- **A2 · Every fact in Details is a way in** (themes 6, 7; Glass's browse by camera is praised).
  Camera, lens, month, film or digital, chapter: each is a button that narrows the archive, through
  the same facts search. A swatch adds its colour to the tray. No new chrome, the words are already
  there. S.
- **A3 · Two quiet ways back into old work** (themes 4, 5, 1). In the "Colour Archive" menu, beside
  the albums and opening in place exactly like one: **This day** (this day and month in other years,
  a week either side so it is rarely empty) and **Not seen lately** (the photos you have opened least
  recently in the viewer, from a local record that never leaves the Mac). The home page never
  changes, nothing is picked by a model, and the menu entry hides when it would be empty.
  *Beyond the tools:* resurfacing by neglect, which a person can predict, instead of AI picks. M.
- **A4 · Colour calendar** (themes 4, 7; date navigation is thin, 3 quotes). In Insights, the archive
  as a row per month, each a band of its photos' colours; a band opens that month. *Beyond the
  tools:* none of them shows colour over time. S–M. Thin evidence, so it is last in the area.

## Book and Zine (91 quotes, 8 source types)

| # | theme | quotes · types | for example |
| --- | --- | --- | --- |
| 1 | The print doesn't match the screen, and nothing warns you | 12 · 3 | "a much darker background color than what I showed on my screen" ([Adobe](https://community.adobe.com/questions-675/blurb-problem-print-947396)) |
| 2 | Zine page order is confusing; layout software leaves it out | 14 · 4 | "i spent 2 days failing over and over imposing pages" ([itch.io](https://nashhigh.itch.io/zinearranger/comments)) |
| 3 | Makers sequence by hand: small prints, pairs, rhythm | 18 · 3 | "How can I make a pair for that picture? Give it some company." ([Magnum, Halpern](https://www.magnumphotos.com/theory-and-practice/gregory-halpern-editing-and-sequencing/)) |
| 4 | Auto-fill and templates take control away | 12 · 4 | "the same size photo container that you used on a previous photo" ([Adobe](https://community.adobe.com/feature-requests-676/p-book-module-photo-containers-in-standard-photo-ratios-1615335)) |
| 5 | Printing at home: hidden margins, duplex, creep | 11 · 3 | "some printers have various hidden amounts of white space they'll require" ([Scholars' Lab](https://scholarslab.lib.virginia.edu/blog/on-the-edge-printing-zine-margins)) |
| 6 | Changes made silently at print time | 6 · 3 | "We didn't receive any warnings about the trimming risk in the editor" ([PCWorld](https://www.pcworld.com/article/3322223/shutterfly-photo-book-review.html)) |

Already in the app: the book's rhythm and rhymes in Spreads, soft-print flags, reading the order
back from a photo of prints on the floor, bleed. So theme 3 is largely answered in the Book.

**Build**
- **B1 · Bring in the Blurb proof (#169, #170)** (themes 1, 6). Pages and spine sized as Blurb wants,
  PDF/X-3 files, and a Proof that shows the book on Blurb's paper. Built 24 Nov in `book-fixes`,
  never committed; ported onto `main`, reviewed, its e2e run three times. *Before:* no proof, plain
  PDF. M (port and check).
- **B2 · The zine prints right at home** (themes 2, 5). A test sheet with rulers off every edge; type
  the four numbers your printer cuts off, once, and pages keep clear of them. The flat sheet as it
  will print, with page numbers, fold and cut lines; for 16 pages the inner pages step in by the
  paper's thickness (creep). M.
- **B3 · Give it company, in the Zine** (theme 3). When filling a page, the photos that pair with the
  facing page come first: three by colour or light, one opposite. Uses the Book's rhymes. *Beyond the
  tools:* they all auto-fill; none suggests a pair. S–M.
- **B4 · Undo a chapter move in the Book (#116)** (feel: undo, not confirm). S.

## Inspiration and Style Match (93 quotes, 7 source types)

| # | theme | quotes · types | for example |
| --- | --- | --- | --- |
| 1 | AI images flood the feed; checking what's real falls on you | 11 · 4 | "95 out of them being some AI slop or theft" ([404 Media](https://www.404media.co/pinterest-is-drowning-in-a-sea-of-ai-slop-and-auto-moderation/)) |
| 2 | Credit and source links get lost | 8 · 5 | "Most social platforms strip this on upload" ([SLR Lounge](https://www.slrlounge.com/how-photographers-can-verify-images-found-online/)) |
| 3 | Black box vs sliders you can see and learn from | 8 · 4 | "you can learn which settings do matter for which look" ([Adobe, 12 votes](https://community.adobe.com/feature-requests-676/p-match-look-feature-666037)) |
| 4 | A match is approximate; colour is only part of a look | 8 · 3 | "about 50-60% of the source" ([Phoblographer](https://www.thephoblographer.com/2024/10/23/capture-one-16-5-0-beta-1-review-is-this-the-end-of-presets/)) |
| 5 | Presets don't carry across light | 8 · 2 | "the same settings will appear different on some images" ([Adobe](https://community.adobe.com/t5/lightroom-classic-discussions/presets-appearing-different-on-the-same-set-of-photos/td-p/14100909)) |
| 6 | Skin tones go wrong | 6 · 2 | "darker skin tones turn orangey" ([Adobe](https://community.adobe.com/questions-680/lightroom-needs-a-cyan-filter-for-darker-skin-tones-927931)) |
| 7 | Partial matching: colour without contrast, keep exposure and WB | 4 · 2 | "ripple through the rest of the session but ignoring contrast" ([Capture One ideas](https://captureone.ideas.aha.io/ideas/FR-I-2239)) |

Already in the app: a calm local board with no feed, credits, measured evidence with bars.

**Build**
- **I1 · See what each move does** (themes 3, 4). The evidence lines become switches on the live
  preview: turn "Warmer highlights" off and see what it did. The .xmp follows the switches. S–M.
- **I2 · Match by part: Colour, Light, Texture** (themes 7, 5). Three switches beside the
  faithful↔restrained slider (Capture One's groups are praised); exposure and white balance carry
  as shifts relative to your photo, not copied values. Bench before and after. M.
- **I3 · Does this reference suit this photo?** (themes 5, 4). One word before the numbers, "Close
  light" or "Different light", from the two photos' tone spread and light; when it's different, the
  three references on your own board with the nearest light. *Beyond the tools:* none checks the
  reference, or offers a better one from your own board. M.
- **I4 · Skin kept** (theme 6). If the photo has skin (Match already segments it), hue and saturation
  moves are held back there; a quiet "Skin kept". Bench on the people photos first; skipped if the
  solver already protects skin. S–M.
- **I5 · Where a reference came from** (themes 1, 2). Each card keeps its source and the date it was
  saved, and shows when it was shot if the file still knows ("Shot 2019"), read on the Mac. The credit
  shows on touch too (today it is hover-only, so never on a phone). S.

## Scout (127 quotes, 6 source types)

| # | theme | quotes · types | for example |
| --- | --- | --- | --- |
| 1 | Sunset-quality scores aren't trusted | 9 · 5 | "There are apps out there for sunsets etc but honestly I would never rely on them" ([NPN, former forecaster](https://community.naturephotographers.network/t/i-m-stan-rose-ask-me-anything/36970)) |
| 2 | When light reaches the spot, not sunrise time | 11 · 4 | "What I was not obtaining was the TOD of the sunrise hitting a specific GPS spot." ([NPN](https://community.naturephotographers.network/t/the-photographers-ephemeris-update/41332)) |
| 3 | Plan at the desk, use the phone on site | 11 · 4 | "I prefer PhotoPills' AR mode in the field, while I like to use Planit for in-advance planning." ([Fstoppers](https://fstoppers.com/astrophotography/gamechanger-planning-your-night-photography-638314)) |
| 4 | Fog and mist: wanted, rarely forecast | 8 · 4 | "I can never predict the fog levels here in the Bay Area so it's mostly just look and go for me." ([NPN](https://community.naturephotographers.network/t/i-m-stan-rose-ask-me-anything/36970)) |
| 5 | Three or four apps for one shoot | 6 · 4 | "Most landscape photographers end up running three or four of them together." ([ExpertPhotography](https://expertphotography.com/12-most-useful-landscape-photography-apps/)) |
| 6 | Steep learning curve | 8 · 3 | "it can take many months, and even years, to fully learn" ([Space.com](https://www.space.com/photopills-app-review)) |
| 7 | Shadow maps look sure even where the data is wrong | 8 · 3 | "explained why some of the data is so inaccurate, so you could decide what to trust" ([HN](https://news.ycombinator.com/item?id=40536858)) |
| 8 | One weather number, for the wrong place | 6 · 3 | "we don't get more than one version of the weather forecast" ([Fstoppers](https://fstoppers.com/landscapes/why-weather-apps-are-not-accurate-enough-my-landscape-photography-591215)) |

Already in the app: cloud read toward the sun ("High cloud, open to the west"), the lit, bare or
blocked verdict for a sunrise, night vision, an area saved for offline, "In sun, shade at 20:28".
The writers' easiest tool, TPE, wins by opening straight on the map, as Scout does.

**Build**
- **S1 · Sun here, all day** (theme 2, the most praised feature in the set). From the shadows Scout
  already casts: the first and last minutes of direct sun on the pin ("Sun here 07:05–18:41", or the
  gaps when a ridge or a building gets in the way), as two ticks on the time bar. M.
- **S2 · Say where the shadows are guesses** (theme 7). Buildings with no height of their own and
  estimated trees cast a lighter, hatched shadow, and the pin's line says "heights estimated" when
  it stands in one. *Beyond the tools:* they all draw every shadow with the same confidence. M (mine:
  it touches the custom WebGL layer).
- **S3 · Mist, and honest doubt, in the week of sky** (themes 4, 8, 1). A dawn reads "Mist likely"
  when the dew point is within 2 °C and the wind is light; when two forecast models disagree about
  cloud at sunrise or sunset, the day says "Unsure" instead of one confident number. No sunset score.
  M.
- **S4 · Bring in kept spots you can recognise (#173)** (themes 3, 5). A picture on each kept spot,
  and the next lit sunrise or sunset leading the list, from the Mac's cache. Built 24 Nov in
  `kept-light`, never committed. M (port and check).
- **S5 · The time bar slows near sunrise and sunset** (time control, 4 quotes, 2 types: "Sweeping
  through times or jumping back to a certain point are clunky"). Finer steps within 20 minutes of
  each, and the arrow keys stop at the key moments. S.

## Add & remove (97 quotes, 6 source types)

| # | theme | quotes · types | for example |
| --- | --- | --- | --- |
| 1 | AI culling judges eyes and gets it wrong | 13 · 3 | "What no tool does reliably is judge taste." ([PhotoWorkout](https://www.photoworkout.com/?p=223718)) |
| 2 | Speed is no wait between frames | 7 · 4 | "I can go as fast as I can look at an image, make a decision, and click a button." ([Fstoppers](https://fstoppers.com/reviews/fastest-way-cull-your-photos-review-narrative-select-558836)) |
| 3 | Picks lost between apps | 7 · 3 | "I can't go through re-rating over a 1000 images every wedding." ([Adobe](https://community.adobe.com/questions-675/ratings-not-importing-from-photomechanic-983094)) |
| 4 | Checking focus without zooming every frame | 7 · 3 | "a color overlay … showing sharpness" ([Adobe](https://community.adobe.com/questions-680/assisted-culling-feedback-thread-lrd-1627465/index2.html)) |
| 5 | Stack the burst, pick the best | 7 · 3 | "It absolutely cannot filter out near duplicate images." ([Adobe](https://community.adobe.com/questions-680/assisted-culling-feedback-thread-lrd-1627465/index4.html)) |
| 6 | Deleting feels final, so nothing goes | 5 · 3 | "a habit of \"never delete anything\" forms really easily." ([HN](https://news.ycombinator.com/item?id=38458948)) |
| 7 | One key per decision | 4 · 2 | "Having to use the mouse to click the red or green circle … is wildly inefficient." ([Adobe](https://community.adobe.com/questions-680/assisted-culling-feedback-thread-lrd-1627465/index2.html)) |

**Build**
- **U1 · See it at once, know how far along** (theme 2; feel rule 6). Dropped photos show on the next
  frame from the file itself, while colour, chapter and search run behind; a batch shows "3 of 12"
  and a Stop. Measured before building (time to first tile, progress). M.
- **U2 · Out with one key, back with one** (themes 6, 7; NN/g on undo). After adding a batch, a
  review: ← → move, ↓ puts a photo Out (to Removed, never deleted) and moves on, Z or ⌘Z undoes the
  whole run ("Undo 6"); on the iPad a swipe down. Only counts as words. S–M.
- **U3 · Same photo twice, caught at the door** (theme 5; #111). Any file already in the archive,
  under any name, is named and skipped; a RAW and its JPEG are one photo. M.
- **U4 · Bring in the upload fixes (#109, #113, #122)**: no medium guessed for a paste, a 250 MB
  ceiling refused before reading, one list of RAW formats. From `fix/upload-and-raw`. S (port).

## Every press, every page (95 rules and quotes, 12 source types)

The bar: "immediate, predictable, nothing swallowed or done twice". The sources agree on 25
checkable rules (`research/feel.md`); the measured gaps:
- **Q1 · Nothing done twice.** A press that saves, downloads or sends is busy until it settles and
  ignores repeats; writes carry an id so a retry can't write twice (GOV.UK: invitations "twice,
  because the person sending them was double clicking"). *Before:* 4. *Target:* 0. S–M.
- **Q2 · The viewer holds the keyboard.** The page behind is inert while a photo is open (Apple:
  modality "prevents interaction with the parent view"). *Before:* 126 stops outside. *Target:* 0. S.
- **Q3 · One key, one action.** Space opens a photo and nothing else. S.
- **Q4 · Every phone target at least 36 px.** The colour strip and Scout's grabber grow invisible hit
  areas; their look stays. *Before:* 13. *Target:* 0. S.
- **Q5 · Hover never sticks on touch.** Hover styles only where there is hover; anything hover
  revealed gets a touch path. *Before:* 219 rules. *Target:* 0. M.
- **Q6 · Slow work shows inside its button.** After a second, a small ring in the button that
  started it (aria-busy, never disabled, focus kept); status changes read aloud by the corner note. S.
- **Q7 · `npm run feel`** *(beyond the tools)*: the probes that made `baseline.md` become a standing
  check: every press timed, every write pressed twice, Tab through every page, phone targets. S.

## Order

1. Q1–Q7 (they touch every page; small, measurable, and the gate for the rest).
2. Bring in B1, U4 and S4 (ported, reviewed, tested; the risk is the merge, not the idea).
3. A1, A2, I1, I5, S1, S5, U1, U2, B4 (the strongest evidence for the least change).
4. A3, B2, B3, I2, I3, I4, S2, S3, U3 (larger), then A4 if the round has room.

Each item: its own e2e on the throwaway archive, three runs in a row; the baseline probe again
after; shots at desk, iPad and phone; `npm run a11y`; test, check, lint, build. Builders get one
brief per item; the reviewer reads every diff; I re-run each "Done when" myself.

## Left out, and why

- **AI culling or scoring of faces and eyes**: the top complaint in culling (13 quotes) is that it
  is wrong; the archive is finished work, not a card of raw frames.
- **Ratings that travel between apps**: the app has no ratings to carry.
- **Watches with notifications (#172)**: needs a push key that has never been set up.
- **Importing from Pinterest or Are.na; boards as plain folders**: no sign the board comes from
  either; the board is already local files.
- **Content Credentials (C2PA) checks**: few references carry them; the capture date (I5) does most of it.
- **A fourth grid size, gutters**: 6 quotes from 2 sources; the 3-level pinch exists.
- **A sunset score, AR, a ridge solver, tide tables**: scores are the least trusted thing in Scout's
  evidence; AR needs a native app; line of sight and tides have 3 quotes each.
- **Same light again (a past photo's light, on future dates)**: a good idea, but one photo in the
  archive has a place.
- **Measured notes (#179, `frame-notes`)**: built and uncommitted, but it belongs to the Camera group,
  not these five areas. Worth its own look.
