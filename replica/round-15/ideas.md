# Round 15: twenty changes that would make a real difference

Date: 2026-11-19 · draft 4 (after two independent reviews; what changed is at the end). Evidence:
`recon.md` (usage, measured on the real archive, read-only), `market.md` (neighbours, Aug–Nov
2026), `reviews.csv` + `feedback.md` (1,381 new App Store reviews from 23 apps; round 9's 7,374
re-mined). Nothing here is built. Sizes: S ≈ a day, M ≈ a few days, L ≈ a round.

## What the evidence says

1. **The archive stopped growing on 2 Oct.** Every one of the 110 photos came in by hand upload.
   The iCloud inbox shipped on 29 Oct and has **never imported anything**: macOS hasn't let the
   app into iCloud Drive. Place suggestions from the iPhone are blocked the same way (Full Disk
   Access). Both would break again after every update, because the app is signed ad hoc
   (`codesign -dr -` → `cdhash`): "macOS is unable to tell that version N+1 of your app is the
   'same code' as version N" (Apple DTS).
2. **Much of what's built has never been switched on.** Kept-spot notifications: no VAPID key
   exists, so the button was never pressed. Tailscale isn't installed, so the phone reaches the
   Mac only at home. No roll has been renamed, no note written, 1 photo placed, 0 favourite
   photographers. Round 9's rule still holds: anything that needs typing or setup goes unused.
3. **One unknown matters most:** are photos waiting in Lightroom since September? If yes, intake
   is the bottleneck and L2 comes first. If not, the archive is simply between shoots, and the
   print and sharing work (L1, L4) matters more.
4. **Neighbours fail at the same joints**: complexity ("having the users watch a video … is a UX
   failure"), saved places you can't recognise, desk and phone that don't meet, alerts you can't
   set, prints darker than the screen, film that carries no metadata, sharing that needs a cloud.

## Do these first, no code (not counted in the twenty)

- **Camera GPS**: Sony Creators' App location linkage on the a7C II, and Lightroom's export set to
  keep location. 0 of 110 photos carry GPS, originals included (`mdls`), 38 frames from Aug–Sep
  among them. Every place-aware feature waits on this. (Round 9 #3a, still undone.)
- **Install Tailscale** and switch on "Let My Phone In From Anywhere" (`progress.md` Next).
- **After S1 ships**: grant iCloud Drive and Full Disk Access once.
- **Press "Tell me when one reads lit" once** in Scout on the home-network app.

---

## Five large features

### L1 · The book goes to print
**Problem.** The book is curated (107 of 110, Blurb landscape) and has had a print PDF since
9 Oct, but Blurb would likely refuse it: interior bleed is added on all four edges
(`book-print.ts:152`) where Blurb's pages bleed on the top, bottom and outside edge only; the
spine is "roughly 0.06 mm a page" (`book-pages.ts:105`); the pages are DeviceRGB with no output
intent (`pdf-pages.ts`) where Blurb asks for PDF/X-3:2002 ("Your book files need to be in the
PDF/X-3 format", Adobe Community). And nothing shows how the pages will look on paper.
**Change.** (a) S3 below, first. (b) PDF/X-3: each image tagged with an embedded sRGB profile, an
output intent, `GTS_PDFXVersion`, `Trapped`. (c) **Proof**, one action beside Print: the spreads
re-rendered sRGB → Blurb's paper profile → sRGB on the Mac; pages whose colour shifts past a set
ΔE or whose shadows close up are marked, with an optional lift per page. (d) An order list: one
proof copy first, then the run.
**Evidence.** Blurb: "Images tend to print darker than they appear on screen"; "you cannot soft
proof the book in LR you can only soft proof photos in the Develop module." (Adobe Community);
"I ordered twice and gave up." (HN). The book is the archive's printed form. Caveat: `book.json`
last changed 13 Oct; this matters only if you mean to order.
**Decisions touched.** "Leave the Book page alone unless asked" and D3 (its look stays): Proof is
one action and a view; nothing else on the page moves. **Needs your yes.**
**Size** L. **Done when** a unit test finds in both PDFs `/OutputIntents` with `/S /GTS_PDFX`, an
ICC stream on every image, `/GTS_PDFXVersion (PDF/X-3:2002)` and Trim/Bleed boxes (veraPDF checks
PDF/A, not X); one real cover upload passes Blurb's check (you, once); Proof marks a test page
with a saturated cyan photo; a desk-width Playwright shot of Proof.

### L2 · From Lightroom on the iPad to the archive in one share
**Problem.** Lightroom on iOS has no automatic export ("How does Adobe not have this feature on
iOS yet", Adobe Community) and its API is gone (end of life 31 Jul 2026). Adding a photo today
means exporting, getting the file to the Mac, and opening Add & remove there. The archive grew by
hand only, and not since 2 Oct.
**Change.** (a) A ready-made **"Add to Colour Archive"** Shortcut for the share sheet, linked
from `/get`: images go to `/api/upload`, links to the board (no-Origin writes are allowed,
R13-02). It replaces the README's eight hand-built steps, which still point at the old dev port
`:4321`. Works at home now; away with S5. (b) An **Arrivals** strip on Add & remove for each batch:
chapter (and the runner-up on an edge), roll, the suggested place, and a duplicate or burst flag
that links to the survey (which stays on the Book page). **Keep all** is one tap. (c) When an
arrival carries the camera filename of a photo you downloaded a Match preset for
(`myName` in `match/roundtrip-store.ts`), the strip **offers the Check** for it, with the Check's
usual question of whether you changed anything after the preset (`api/match/roundtrip.ts:22`); it
doesn't run unasked, because an unanswered Check is ineligible and could mislead. Only 1 of the 3
downloads so far has a camera filename, so this pays off only if presets are
made from originals. (d) A macOS notification, "3 photos arrived".
**Evidence.** The stall itself; the inbox route blocked; the Check is ours alone ("no independent
tests exist" for VSCO's new Style Match). Lightroom 12 applies presets and keywords as tethered
images arrive: same pattern, applied to intake.
**Partly built.** Per-row chapter fit and edge (`ingest-batch.ts:54-58`), GPS at ingest
(`:145-155`), the inbox line (`upload.astro:134`). This joins them up.
**Depends** S1 and the Full Disk Access grant for suggested places (without them, the strip shows
no place); S5 for sharing away from home.
**Size** L. **Done when** a curl with no Origin and a multipart image lands a photo on a throwaway
archive and in the strip; Keep all writes it; an arrival named like a recorded download offers
its Check; phone and desk shots of the strip.

### L3 · Contact sheets: the archive by shoot and by roll
**Problem.** The archive has one axis, colour. You can't see a day's shoot or a roll together;
the lightbox's "Same roll" strip (`index.astro:532`) is the only trace. 83 photos are dated and
9 rolls are inferred.
**Change.** A second way through the archive, **By shoot**, beside colour: each shoot (digital
frames grouped by time, a gap of 3 h or more starts a new one) and each roll (film, by scan batch,
dated honestly per S4) laid out as a contact sheet: frames in order on a dark strip with frame
numbers, the shoot's colour bar from its chapters. A tap opens the lightbox; from a sheet on the
Mac: **Zine from this**, **Plan again** (Scout). On the published site too (computed at build),
without places and without the Mac-only actions.
**Evidence.** Thin from reviews: "Order by date. Seems an obvious feature that's missing. Dates
next to photos would be a useful option." (Once Upon 4★), and the film quotes in `market.md` #10.
The case rests on the archive itself: colour is its only axis, and a shoot or a roll, the unit a
photographer remembers, is invisible.
**Decisions touched.** Places are "never baked into the static build" (2026-09-28): published
sheets carry a date and a count only; the Mac's add the place. "Minimal text": nothing else on
a sheet.
**Size** L. **Done when** on a public build the 9 rolls and the dated shoots open as sheets in
order with no place names in the HTML; `npm test` covers the grouping; phone and desk shots.

### L4 · Sets: a few photos, chosen once, used everywhere
**Problem.** Everything works on the whole archive or one photo. You can't hand someone twelve
pictures, make a zine from a choice, or give Match a group without rebuilding the choice each
time.
**Change.** Select photos anywhere (archive, a contact sheet, a search, the colour tray) and make
a **Set**, named from what's in it ("Kyoto · Mar 2025 · 12", editable, never required). A set
becomes: an unlisted page on the published site (an unguessable link, not a secret; no places)
with real previews (S11); the zine's source; Match's multi-reference; a Scout trip of its places
(Mac only); work prints. No expiry: a static site can't enforce one between deploys. A set as a
book section is left out (the Book stays as it is unless you ask).
**Evidence.** "Apple makes it so easy to share galleries and I don't want to expose my NAS."
(HN); iOS 27 Shared Albums now "eat into iCloud storage" (MacRumors); Ente shows album
descriptions on shared links; Are.na's channels and Present mode; round 10 C6.
**Decisions touched.** The lightbox's "Share" already means Share to Scout: the new action is
**Set**. A set's public page appears after the next `deploy:site` (nothing publishes itself, D1).
**Size** L. **Done when** a set made on a throwaway archive appears as a page in a public build
with only its photos and no coordinates, and opens in the zine; phone shot of the set bar.

### L5 · Scout watches: say what you're waiting for, hear when it lines up
**Problem.** The one alert that exists (a kept spot's sunset reads lit) has never been switched
on, and it covers one case. The shots you wait for are specific: the moon behind a tower on a
clear night, a moonless clear night at a dark spot, the Milky Way core over the sea.
**Change.** **Watch** on any plan Scout can already judge: alignments (`go-tonight.ts`), a kept
spot's light (#142), Milky Way nights (#154). The Mac checks every few hours across
the forecast's **seven days** (go-tonight's own limit) and sends one notification in words when
light and weather line up ("Moon behind the IFC, Thu 19:42, clear"), once more on the day if it
holds, then the watch ends. The list is a short fold in Scout. Turning notifications on becomes
part of keeping a spot or making a watch, not a separate button.
**Evidence.** "Very helpful but really wish you could set notifications" (Clear Outside 4★,
11 Nov 2026); Alpenglow fans love the nudge; open issue #83. No fog: Open-Meteo's fog codes can't
see a valley at grid scale.
**Size** M–L: the loop exists (`push.ts`, `push-plan.ts`, `go-tonight.ts`). Works today on the
home-network app. On the published app it needs push allowed off the Mac's own build (the client
refuses on a static build today) and a cross-origin subscribe carrying S5's token.
**Done when** a unit test feeds a recorded forecast and an alignment and gets exactly one message
with the right words; a throwaway-server e2e shows the watch in the fold and a decrypted test push
(round 9's http_ece stand-in).

---

## Fifteen small and medium changes

| # | change | size | why (evidence) | done when |
| --- | --- | --- | --- | --- |
| S1 | **Keep macOS permissions across updates.** Sign every release with one self-signed certificate (a GitHub secret), in an afterSign `codesign` step, since electron-builder only uses identities `security find-identity -v` calls valid. Pin the resulting requirement in the updater (`updater.cjs:233` only runs `--verify`). | S–M | The inbox and place suggestions are blocked and would re-block after every update. Apple DTS: ad hoc code "does not include a stable DR". Needs one trial release. | Two consecutive releases print the same `codesign -dr -` requirement, with no `cdhash`; after an update on your Mac, `GET /api/inbox` has no `problem`. |
| S2 | **Connections.** One small window from the app menu, growing out of the phone items already there ("Let My iPad In", "Let My Phone In From Anywhere", `main.cjs:589-604`): Inbox, Photos library, Phone at home, Phone away, Notifications, Publishing. Each row says its state in words and opens the exact Settings pane (macOS can't re-raise a refused prompt). The no-code steps above live here too. A menu-bar icon is optional: the Dock icon stays while the engine runs. | M | Two pipelines failed silently for weeks; the only sign was a corner note on one page. "Too much set up." (Atlas Photo 2★, 14 Nov 2026); "Most people that self host don't want to have to be a sysadmin" (HN). | Unit tests map each probe to its state; on your Mac, each row reads correctly before and after granting. |
| S3 | **Book pages and spine sized the way Blurb wants.** Interior bleed on top, bottom and outside edge only (left pages bleed left, right pages right); cover and spine from Blurb's own numbers for the page count and paper. Export only; the page's look doesn't change. | S | Blurb's 8×10 spec: 8.125 × 10.25 in with bleed on three sides (Adobe forum copy of Blurb's sheet); ours bleeds all round. A wrong page size fails preflight whatever the PDF type. **Check Blurb's calculator for 10×8 landscape first.** | Unit test: blurb-land page MediaBox equals the calculator's size; odd and even pages bleed outward; spine equals Blurb's table at three page counts. |
| S4 | **Honest film dates.** Film shows "scanned Mar 2025" (roll titles, the lightbox, contact sheets), never as a shooting date. (Nothing in the app writes EXIF, so there's no export to fix.) | S | Roll titles take a month from scan dates (`api/rolls.ts:11`) while `colophon.ts:65` already says "Film carries the scan date, not the day it was shot". | Roll titles read "scanned …"; `rolls.test.ts` covers it. |
| S5 | **The phone reaches the Mac: home first, then away.** The published app asks the home address (`.local:43443`, CORS on its ping) before the Funnel one (`TabBar.astro:26`). **Pairing happens inside the home-screen app** (it doesn't share Safari's storage, so no QR to Safari): the app shows "Pair", the Mac's Connections window shows a six-digit code, and the app keeps a per-device token. Both the Mac's server and the remote gate accept writes from the published origin only with that token. | M | One home-screen app instead of two. TPE users plan on the desk and check on the phone (TPE forum, Sep 2026); "I wish there was parity on all features between web and mobile." (Ente 3★). Implements "Mac as engine" (2026-11-11). **Amends R13-02**: a foreign Origin may write only with a device token (the token answers the cross-site risk R13-02 guards against). iOS opens the Mac's pages in an in-app sheet; accept that. | WebKit test on a throwaway server: home address used when it answers, Funnel otherwise; a write from the published origin with the token passes, without it 403, at both the server and the gate; one run on your iPhone. |
| S6 | **Kept spots live on the Mac,** merged across devices like the zine (D2); each browser's own spots move across once. The published app syncs them with S5's token. | M | Spots are per browser (`scout-spots.v1`); "Very hard to save and recall favourite locations" (Alpenglow 2★, Aug 2026). Watches and pushes need the list on the Mac. | Two browser contexts on a throwaway server share spots; old local spots move once; merge tests. |
| S7 | **Kept spots you can recognise.** Each spot in the list shows its reference photo (`SpotPhoto`, `spots.ts`) or a satellite tile crop (a plain image, no map render), and its next good light ("Thu sunset, lit"), sorted by soonest. The light comes from the Mac's push loop, cached, not two forecast calls per spot each time the list opens (the burst #64 and #83 avoided). | M | "Often I experience some difficulties to remember what these saved plans are, and I have to reopen them." (TPE forum, 29 Oct 2026; the developer agreed to thumbnails); "I have to do about 3 click back then pick map" (TPE forum, 7 Oct 2026). | Phone shot of the list with a picture and a next-light line per spot, in order. |
| S8 | **Directions.** On a kept spot or plan, "Directions" opens Apple Maps (Google Maps elsewhere) to the pin, with "be there by 16:20" from the plan's first event. | S | "Is there anyway to share to Apple Maps." (TPE forum, 20 Sep 2026, for CarPlay). Thin evidence, tiny cost, used on the day. | The link is `maps.apple.com/?daddr=lat,lon` for the right point; e2e checks the href. |
| S9 | **Your light in Calendar.** A subscribed `webcal` feed from the Mac through the Funnel's public address, with a token in the URL (the gate needs a route for it; Calendar can't sign in): watches, a kept spot's lit evenings, alignments. The phone refreshes it on its own and shows it on the lock-screen Calendar widget, the Watch and CarPlay, which a web app can't reach itself. Not the `.local` address: a calendar subscribed "in iCloud" is fetched by Apple's servers, which can't reach it or trust the private CA. Today's `.ics` is a one-off download (`alignment-panel.ts:354`). | M | "I have the widget always up" (Sun Surveyor 5★); "set up the widget to keep it top of mind" (Alpenglow 3★); Alpenglow 12 added Live Activities and Watch saved locations. Needs Tailscale. | The feed validates (RFC 5545) with VALARMs; through the gate it answers with the token and refuses without; an event moves after a recorded forecast change. |
| S10 | **Match presets straight to the iPad.** Download also hands the `.xmp` to Lightroom on the Mac (installed), whose presets sync to the iPad; failing that, an iCloud Drive "Colour Archive Presets" folder Lightroom on the iPad imports from (needs S1). | S | The edit happens on the iPad; Match ends in a Mac download. Adobe's experts give the route: "import them in Lightroom desktop on your computer (then they will be synced)". **Verify first** that opening an `.xmp` with Lightroom imports it. | A preset downloaded on the Mac appears under Presets on the iPad without AirDrop. |
| S11 | **Each photo's link previews as that photo.** Static `/p/<id>` pages on the published site with their own preview image (1200×630, the photo letterboxed, never cropped) and title; the lightbox gets "Copy link". No coordinates. A photo's page exists once it's published (`deploy:site`), like the photo itself. | S–M | Links show the site's cover today (hash links, one `og:image`, `Layout.astro:91`). Sets (L4) build on it. | `curl` of `/p/<id>` shows that photo's `og:image`; a Messages preview by hand. |
| S12 | **Updates that land.** When an update has downloaded and the app has sat with no window in front for ten minutes, or at the next login, swap and relaunch quietly onto the same page, instead of waiting for a quit that rarely comes. | S | Your installed app is 0.2.4 while 0.2.7 is out (`progress.md`); the walk for this round saw "Removed · 23", a copy bug fixed in #164, because the running app predates it. Fixes don't reach you. **Re-opens 2026-11-17** ("swaps on quit or Restart to Update") for that reason. **Needs S1 first**, or every quiet update re-blocks the inbox. | The updater's scratch e2e (`node_modules/.cache/updater/e2e.mts`) with idle simulated: the swap happens without a quit and the window reopens on the same route. |
| S13 | **Composition lines on a reference.** A toggle in the reference viewer that draws, without words: the horizon, the thirds, the subject's box and the light's direction arrow (from `light-read.ts`, which already drives "Shoot this light"). | M | Learning from a picture rather than keeping it: "optimizing for saves is just optimizing for familiarity" (Art Direction, 2026) and "never revisit them" (HN) argue for it only loosely. Thin. Horizon and subject position are new measurements (`composition.ts` re-weights scene classes for Match; it doesn't find a horizon). Lines, not text, to keep to "minimal text". | Lines drawn on three references with known horizons within 2% of frame height; phone and desk shots. |
| S14 | **Similar on the phone.** Bake each photo's twelve nearest (embeddings exist) into the public build, so the published lightbox shows Similar, hidden there today (`index.astro:530`). The Mac's colour-to-composition slider (`index.astro:590`) is fixed at its default there and hidden. | S | Wandering by likeness is the archive's best browsing after colour, and the phone is where you browse. | The published lightbox shows Similar in the Mac's order at the slider's default for three photos. |
| S15 | **Undo a chapter move**, the way Remove and the Book's Exclude have Undo. Moves happen in the Book (`book.astro:268`), Add & remove (`upload.astro:960`) and the lightbox (`index.astro:2187`). | S | Open issue #116 ("Book: no undo for 'move to chapter'"); a mis-move today means finding the photo again in the other chapter. Internal evidence only. **Touches the Book page**: an Undo note beside the one Exclude already shows (`book.astro:644-655`), its look unchanged. | Move, Undo, the photo is back, in each of the three places; e2e on a throwaway archive. |

---

## Order

1. **The no-code steps, S1, then S12**, then grant the two permissions: what's built starts
   working, and stays working through updates that now actually arrive.
2. **Ask yourself the backlog question.** Backlog: **L2** next (with S2, S4). None: **S3 → L1**.
3. **S5 → S6 → S7, S8, S9, L5**: Scout's spots become one list and start talking to you.
4. **L3, then L4 with S11**: new ways to see and to share.
5. **S10, S13, S14, S15** as wanted.

## What changed after the second review (draft 3 → 4)

Checked and accepted: L2 offers the Check instead of running it (an unanswered Check is
ineligible; 1 of 3 real downloads has a camera filename) and names its dependencies; published
contact sheets carry no places (2026-09-28); Sets lose expiry and the book section; watches lose
aurora (Hong Kong's latitude) and name what push on the published app needs; S5 pairs inside the
home-screen app and amends R13-02 openly; S7 reads light from the push loop's cache; S9 goes
through the Funnel with a token route; S4 drops an EXIF export that doesn't exist; S13 is lines,
not a text card ("Shoot this light" already exists); S14 fixes the slider; S15 names its three
places and flags the Book. **Instagram export dropped** (made on the Mac, posted from the phone,
and no sign you post there); replaced by **S12, updates that land**, found when the walk showed a
fixed bug still on screen.

## What changed after the first review (draft 1 → 3)

An independent review (a fresh agent with the repo) found the first draft's premise and six items
wrong. Checked and accepted:
- The stall predates the inbox (29 Oct vs 2 Oct), so permissions don't explain it; the premise is
  now "built but switched off", and the backlog question is asked, not assumed.
- **Dropped**: phone pairing with an offline queue (XL: four server-rendered pages, about 10k
  lines; an offline queue is sync, against 2026-11-11; versioned book saves would refuse queued
  writes). Replaced by S5. **Next three hours** (built: `glance.ts`). **Pin import** (Takeout
  lists carry no coordinates). **Test strip** (work prints are for order, not tone; the zine was
  never saved). **Board density** (three columns already above 900 px; groups are just small).
  **Focus point** (the zine pans; mattes exist for ~20 photos; it would change printed pages).
  **GPS hint** became a no-code step. **Publish on its own** (the packaged app has no build, repo
  or Netlify CLI; it would tie the app to the dev checkout, against D1).
- **Corrected**: watches use seven days, not ten, and no fog; S1 signs in an afterSign step and
  pins the requirement; Connections opens Settings rather than re-asking; Arrivals leaves the
  survey on the Book page; film dates say "scanned".

## Not suggested, and why

- A sunset score, accounts, subscriptions, a feed, generative edits: what neighbours' users hate
  most, and against settled calls.
- Lightroom cloud API ingest: end of life 31 Jul 2026, partner-only.
- LUT export from Match: Lightroom on the iPad imports presets, not LUTs or profiles (`.cube` is
  "Open for Voting" on Adobe's board).
- A reference-suitability warning: Match already says when two photos "are made of different
  things" (`match/engine.ts`).
- Scroll restoration after the auto-reload: kept already (`index.astro`, `POS_KEY`).
- Saved searches as live boards (mymind Smart Spaces): thin at 110 photos; revisit at 500.
- Instagram-ready exports: the grid does centre-crop every post to 3:4, but exports would be made
  on the Mac and posted from the phone, and nothing shows you post there.

## Also noticed

- 40 issues are open from August–September, several already done (e.g. #126, VALARM). A triage
  would make the list trustworthy again.
- CI `smoke` fails in 15 Scout tests on `main` (`progress.md`).
