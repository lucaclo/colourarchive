# Round 15 market research, Aug–Nov 2026

Date: 2026-11-19. Web research (Explore agents plus direct searches), App Store reviews through
Apple's public RSS feed (`reviews.csv`, ranked in `feedback.md`), Hacker News through the Algolia
API. Reddit, FredMiranda and most DPReview forum pages refused fetches, so they are absent or
quoted from search snippets (marked). Earlier rounds covered everything up to mid-October; this
file is what changed since, and where neighbours fail.

## Sample

| source | rows | note |
| --- | --- | --- |
| App Store, new this round | 1,381 from 23 apps (301 since Aug 2026) | Planit Pro, TPE, PeakFinder, Astrospheric, Clear Outside, Sunlitt, Locationscout, Sunsethue, Atlas Photo, Capture One, Lightroom, Snapseed, RNI Films, Dehancer, FilmBox, Lightme Logbook, Frames, Ente, Cosmos, Once Upon, PastBook, Shutterfly |
| App Store, round 9 (re-mined) | 7,374 from 17 apps | targeted queries: saved places, device sync, complexity, widgets |
| Forums, HN, vendor notes | ~60 pages | linked inline |

Apple's feed throttled hard (most apps returned one page of 50, several returned nothing), so the
new sample is wide but shallow per app.

## What shipped, Aug–Nov 2026

**Light planning**
- TPE Web 4.5–4.11 (21 Aug → ~10 Nov): photorealistic 3D, PlanIt `.mrk` import, landmark
  alignment, redrawn twilight and Earth-shadow sky ([4.8](https://forum.photoephemeris.com/t/tpe-web-beta-4-8-now-available/1316),
  [4.9](https://forum.photoephemeris.com/t/tpe-web-4-9-beta-update-beautiful-skies/1347)).
- PlanIt Earth: VR Photo Planner (Oct): VR viewfinder from satellite plus elevation, account sync
  ([App Store](https://apps.apple.com/us/app/planit-earth-vr-photo-planner/id6791234468)).
- Alpenglow 12.0/12.1 (Sep–Oct): terrain and building shade, auto-scheduled Live Activities, Watch
  saved locations ([App Store](https://apps.apple.com/us/app/sunset-predictions-alpenglow/id978589174)).
- LightPlan 3.0 (Oct): *Observer View* at eye level, *Plan Links* that open as a 3D web page for
  people without the app ([lightplan.app](https://lightplan.app/)).
- Inverza: Photo Weather (new, Sep–Nov): 16 conditions with confidence bands and **Condition
  History**, did the prediction come true ([App Store](https://apps.apple.com/app/id6760370838)).
- PhotoPills and Sun Surveyor: nothing beyond camera databases.

**Editing and looks**
- Adobe MAX, 10–12 Nov: Lightroom 10 / Mobile 12 (Glow, vectorscope, AI depth masks, Survey view,
  iPad tethering that applies presets and keywords as images arrive, AI Assistant preview). **No
  reference colour match.** Camera Raw 19 stacks up to three LUTs with strength
  ([Newsshooter](https://www.newsshooter.com/2026/11/10/adobe-releases-lightroom-classic-16-0-and-lightroom-10-0-glow-vectorscope-ai-depth-masks-and-tethering-on-lightroom-desktop/),
  [DPReview](https://www.dpreview.com/news/adobe-lightroom-acr-photoshop-updates-november-2026-max/)).
- **The Lightroom API reaches end of life on 31 Jul 2026**; access was partner-only
  ([Adobe](https://developer.adobe.com/firefly-services/docs/lightroom/getting-started/deprecation-announcement/)).
  No official route pulls edits out of Lightroom cloud.
- VSCO Studio Pro for macOS (17 Nov); VSCO iOS has AI Style Match from a reference, untested in
  public. Capture One: no Match Look changes.

**Archive, board, print**
- iOS/macOS 27 Photos (Sep): star ratings, slideshow to video, full-res Shared Albums that count
  against iCloud storage ([9to5mac](https://9to5mac.com/2026/09/17/macos-27-whats-new-for-the-photos-app/)).
- Immich 3.2–3.4 (Sep–Nov): trigger → filter → action workflows, EXIF missing/present filter.
- mymind 4.x (Oct): on-device storage, offline, **Smart Spaces** (a saved search that fills itself).
- Are.na (Nov): multi-select, Present mode with speaker notes.
- iOS 26+: anything added to the Home Screen opens as a web app; push still needs the Home Screen app.
- Nothing new from Blurb, Artifact Uprising, Saal, Newspaper Club or Mixam.

**Film**
- Frames 1.32 (Aug): offline Pro, iCloud sync, price cut. Lightme Logbook 3.0.8 (Sep): Watch
  shot logging. Negative Lab Pro v3 in pre-release.

## Where neighbours fail (the parts that bear on us)

1. **Too complex; you need a video.** "having the users watch a video to be able to understand
   PhotoPills is a UX failure." ([justuseapp](https://justuseapp.com/en/app/596026805/photopills/reviews));
   "Very confusing user interface and complex workflow.. I tried several videos and still so
   confusing." ([PhotoPills 1★](https://apps.apple.com/us/app/id596026805?see-all=reviews#review-13323778550));
   TPE: "It has gotten a little busy over the years with all the features" (asks for a next-three-
   hours mode) ([App Store](https://apps.apple.com/us/app/the-photographers-ephemeris/id366195670));
   Atlas Photo, 14 Nov 2026: "Too much set up." ([2★](https://apps.apple.com/us/app/id6751760948?see-all=reviews#review-14792420628)).
2. **Saved places are hard to recall.** "Very hard to save and recall favourite locations"
   ([Alpenglow 2★, Aug 2026](https://apps.apple.com/gb/app/id978589174?see-all=reviews#review-14459208210));
   "Often I experience some difficulties to remember what these saved plans are, and I have to
   reopen them." ([TPE forum, 29 Oct 2026](https://forum.photoephemeris.com/t/suggestion-for-saved-shot-plans-list/1357));
   "I have to do about 3 click back then pick map to see the location on the map."
   ([TPE forum, 7 Oct 2026](https://forum.photoephemeris.com/t/locations-in-ios-5/1341)).
3. **Plan on the desk, check on the phone, and the two don't meet.** "While I use TPE for the Web
   99% of time, I do like using the IPhone version when I'm at the location."
   ([TPE forum, 28 Sep 2026](https://forum.photoephemeris.com/t/what-happened-to-the-version-5-beta/1322));
   "the fact that edits don’t sync between iOS and macOS versions, is a big miss"
   ([Darkroom 3★](https://apps.apple.com/us/app/id953286746?see-all=reviews#review-14250840662));
   "I wish there was parity on all features between web and mobile."
   ([Ente 3★](https://apps.apple.com/us/app/id1542026904?see-all=reviews#review-14014514308)).
4. **Alerts for the conditions you care about.** "Very helpful but really wish you could set
   notifications" ([Clear Outside 4★, 11 Nov 2026](https://apps.apple.com/gb/app/id6755946435?see-all=reviews#review-14778826677));
   Alpenglow fans: "I love receiving notifications every day"
   ([5★](https://apps.apple.com/us/app/id978589174?see-all=reviews#review-14595662370)).
5. **No hand-off to driving.** "Is there anyway to share to Apple Maps." (TPE 4.8 thread, 20 Sep 2026).
6. **Forecast scores aren't trusted.** Alpenglow's 1–2★ reviews (round 9); Inverza and Alpenglow
   answer with "did it come true" histories. Our words-not-scores call stands.
7. **AI looks: scene-dependent, skin-blind, black box, credit-metered.** "the same color grading
   looks completely different depending on the image's tonal contrast."
   ([Alex on Raw](https://alexonraw.com/capture-one-match-look-copy-color-grading-and-free-adaptive-styles/));
   "Match Look isn't particularly looking at skin tones" (Capture One forum, snippet); "Why does
   applying a simple, non-AI Develop Preset trigger an AI model download?"
   ([Adobe, 1 Nov 2026](https://community.adobe.com/questions-675/lightroom-classic-15-6-ai-model-download-stuck-at-68-when-applying-any-preset-1653890)).
8. **Print: the PDF, the colour and the proof.** Blurb's PDF-to-Book wants **PDF/X-3:2002**
   ([Blurb](https://blurb.com/downloads/pdf_to_book/FewThingsToKnow.pdf)); a typical rejection reads
   "Your book files need to be in the PDF/X-3 format." (Adobe Community). "Images tend to print
   darker than they appear on screen" ([Blurb](https://blurb.com/blog/image-quality-checklist));
   "you cannot soft proof the book in LR you can only soft proof photos in the Develop module."
   ([Adobe Community](https://community.adobe.com/questions-675/book-module-issues-947769));
   "I ordered twice and gave up." (HN 49855293).
9. **Getting photos off the iPad.** Lightroom iOS has no auto-export: "How does Adobe not have this
   feature on iOS yet" ([Adobe](https://community.adobe.com/feature-requests-681/p-auto-import-from-folder-on-ipad-661295));
   captions typed on the iPad don't survive export ([Adobe](https://community.adobe.com/questions-680/lightroom-mobile-cloud-captions-titles-and-keywords-added-on-ipad-do-not-export-with-jpg-1556615));
   iCloud files can sit as placeholders. macOS ties privacy grants to the code signature: "Ad hoc
   signed code does not include a stable DR, and thus macOS is unable to tell that version N+1 of
   your app is the 'same code' as version N." ([Apple DTS](https://developer.apple.com/forums/thread/795739)).
10. **Film logging interrupts shooting; scans carry the scan date.** "I would find constantly
    entering data to be extremely distracting" ([Jim Grey](https://blog.jimgrey.net/2026/08/13/a-new-tool-for-keeping-track-of-your-film-shots-frames/));
    "film lacks all of the meta data … I bought a notebook to record various info"
    ([Frames 5★](https://apps.apple.com/us/app/id6744057317?see-all=reviews#review-13192972234));
    "It was a hassle because you had to be careful with naming the scans."
    ([35mmc](https://www.35mmc.com/06/05/2026/pellica-why-i-built-an-app-to-track-my-film-rolls/)).
11. **Sharing a set without a cloud or an exposed server.** "Apple makes it so easy to share
    galleries and I don't want to expose my NAS." (HN 49538375); iOS 27 Shared Albums now "eat into
    iCloud storage" ([MacRumors](https://macrumors.com/2026/08/20/ios-27-shared-albums-eat-into-icloud-storage)).
12. **Boards: saved and never revisited; AI images; lost credit.** "never revisit them, and then a
    year later realise half of the links are now dead." (HN 46793001); "The moment an image gets
    reposted, credit disappears." ([Art Direction](https://artdirection.substack.com/p/the-infrastructure-behind-the-reference)).

## Still true from earlier rounds

Price, paywalls, accounts, ads and billing remain the top complaints in every category. Colour
Archive has none of them; that's a strength to keep, not a task.
