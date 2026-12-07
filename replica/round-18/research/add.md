# Add & remove: import and culling research

Read 2026-12-06. There are 97 rows in `add.csv`, and every quote was checked word for word against the page fetched in this session. Reddit, DPReview, the Capture One community and Shotkit blocked the fetcher (see Unreachable). As a result, the Adobe Community supplies 47 of the 97 rows, so the sample leans towards Lightroom. Of the 95 rows that carry a date, 67 are from December 2023 or later. Older rows (2018 to 2023) are kept only where nothing newer was reachable, and they are marked below.

## Ranked themes

Ranking puts the number of independent pages first, then source types, then quote count. "Source types" are forum, feature-request board, writer review/article, Hacker News, UX guidance and vendor article.

| # | Theme | Quotes | Source types | Tools | Note |
|---|---|---|---|---|---|
| 1 | ai_wrong_call | 13 | 3 | 6 | 8 independent pages |
| 2 | instant_display | 7 | 4 | 3 | mostly 2018–2022 |
| 3 | ratings_between_apps | 7 | 3 | 3 | |
| 4 | focus_check | 7 | 3 | 3 | |
| 5 | near_duplicate_groups | 7 | 3 | 2 | |
| 6 | delete_anxiety | 5 | 3 | 1 | pairs with #7 |
| 7 | safe_reject | 6 | 2 | 2 | |
| 8 | ai_trust | 6 | 3 | 2 | |
| 9 | ipad_import | 5 | 3 | 3 | |
| 10 | culling_needs_separate_app | 3 | 3 | 5 | |
| 11 | keyboard_flow | 4 | 2 | 3 | |
| 12 | side_by_side_compare | 4 | 2 | 1 | |
| 13 | cull_before_import | 3 | 2 | 2 | |
| 14 | local_processing | 2 | 2 | 2 | thin |
| 15 | analysis_blocks_work | 4 | 1 | 1 | thin (one forum) |
| 16 | cull_state_and_place | 4 | 1 | 1 | thin (one forum) |
| 17 | hobbyist_vs_pro | 4 | 1 | 1 | thin (writers only) |
| 18 | exact_duplicates | 3 | 1 | 1 | thin (one forum) |
| 19 | cull_in_passes | 3 | 1 | 2 | thin (writers only) |

**1. ai_wrong_call: AI judges eyes and faces, and gets it wrong.** It misses closed eyes, rejects deliberate blinks and shallow focus, and works only on people. Birds, cars and dogs fail.
- "in sports situations it cant tell the difference between closed eyes and droopy eyelids or slightly closed eyelids due to exertion." ([Adobe LrD thread, 2026-11-22](https://community.adobe.com/questions-680/assisted-culling-feedback-thread-lrd-1627465/index1.html))
- "I’ve had images get rejected because the bride’s eyes were closed, but for that photo, it was totally appropriate." ([Fstoppers, 2021](https://fstoppers.com/reviews/fastest-way-cull-your-photos-review-narrative-select-558836))
- Writer: "What no tool does reliably is judge taste." ([PhotoWorkout, 2026-11-05](https://www.photoworkout.com/?p=223718))

**2. instant_display: speed means no waiting between frames.** The working mechanism is the camera's embedded JPEG, not a fresh render.
- "I can go as fast as I can look at an image, make a decision, and click a button." ([Fstoppers on Narrative Select, 2021](https://fstoppers.com/reviews/fastest-way-cull-your-photos-review-narrative-select-558836))
- "is there a way when culling, it can show the embedded jpegs and not the raw images?" ([FastRawViewer forum, 2022](https://www.fastrawviewer.com/node/836))

**3. ratings_between_apps: picks and stars get lost between apps.** Common causes are XMP sidecar case, the drive format and a cache that never re-reads.
- "I can't go through re-rating over a 1000 images every wedding." ([Adobe Community, 2025-08-12](https://community.adobe.com/questions-675/ratings-not-importing-from-photomechanic-983094))
- "Photo Mechanic by default writes the extension in upper case (.XMP), while LR looks for lower case (.xmp)." ([Adobe Community, 2026-01-28](https://community.adobe.com/questions-675/metadata-from-photo-mechanic-not-importing-into-lightroom-when-working-from-external-ssd-1547005))

**4. focus_check: people want to see sharpness without zooming into every frame.** Requests include face close-ups, a sharpness overlay, the focus point, and a sharpness comparison between frames.
- "a color overlay on the eyes or face or subject showing sharpness in photo would be helpful for me to scan through a set of images" ([Adobe LrD thread, 2026-10-12](https://community.adobe.com/questions-680/assisted-culling-feedback-thread-lrd-1627465/index2.html))
- Counterpoint: "The instinct to zoom is rooted in a reasonable fear: what if I select a soft image and do not realize it until I have already edited it?" ([Fstoppers, 2026-03-15](https://fstoppers.com/post-production/5-ways-make-photo-culling-faster-without-regretting-your-picks-900135))

**5. near_duplicate_groups: stack the burst, then pick the best of it.** This is the most requested AI job after eyes.
- "It absolutely cannot filter out near duplicate images.  Companies like aftershoot are doing this perfectly." ([Adobe LrD thread, 2026-06-26](https://community.adobe.com/questions-680/assisted-culling-feedback-thread-lrd-1627465/index4.html))
- "auto-removing duplicates would be nice (with an additional confirmation)" ([Adobe LrD thread, 2026-08-05](https://community.adobe.com/questions-680/assisted-culling-feedback-thread-lrd-1627465/index3.html))

**6. delete_anxiety: people keep everything because deleting feels final.**
- "It’s a Catch-22 situation. I shoot so many pictures I will never have time to sort through them properly, and because of that I can’t get rid of any of them." ([Life After Photoshop, 2020](https://www.lifeafterphotoshop.com/how-to-cull-images-part-1-culling-anxiety-and-how-to-get-around-it/))
- "a habit of \"never delete anything\" forms really easily." ([HN, 2023-11-29](https://news.ycombinator.com/item?id=38458948))

**7. safe_reject: what calms that anxiety.** Rejects are parked rather than deleted, the only shot of a place is never hidden, and undo beats a confirm dialog.
- "near-duplicates were parked for review rather than deleted." ([PhotoWorkout on imagic, 2026](https://www.photoworkout.com/?p=223718))
- "Do not use confirmation dialogs for routine actions." ([NN/g](https://www.nngroup.com/articles/confirmation-dialog/))

**8. ai_trust: one wrong reject means checking everything again.** Scores that shift, or come with no reason, make it worse.
- "As soon as I can’t trust the auto-culling ratings, I have to review every single photo, just like the “old days.”" ([Adobe LrC thread, 2026-09-27](https://community.adobe.com/questions-675/p-assisted-culling-feedback-thread-lrc-1627467/index2.html))

**9. ipad_import: culling on iPad hits storage limits, slow imports and crashes.**
- "Lightroom for iPad required me to transfer photos to internal storage before culling" ([HN, 2026-10-20](https://news.ycombinator.com/item?id=50167091))
- "it takes about half hour for each 1000 photos (from 45MP camera - raw photos)." ([Adobe Community, 2023](https://community.adobe.com/questions-680/importing-photos-to-lightroom-on-ipad-from-ipad-storage-is-slow-928537))

**10. culling_needs_separate_app: people juggle 2–3 apps just to cull.** "it's a constant juggling with 3 apps" ([HN, 2026-04-14](https://news.ycombinator.com/item?id=47761911))

**11. keyboard_flow: one key per decision, with auto-advance.** "Having to use the mouse to click the red or green circle on the photo is wildly inefficient." ([Adobe LrD thread, 2026-10-11](https://community.adobe.com/questions-680/assisted-culling-feedback-thread-lrd-1627465/index2.html))

**12. side_by_side_compare: wanted on iPad and in Lightroom cloud, though writers warn it slows a cull.** "I also need a \"compare view\" on iPad." ([Adobe feature request, 2023](https://community.adobe.com/feature-requests-681/p-compare-photos-and-survey-mode-661147/index1.html)) Against: "comparison mode turns a simple yes-or-no decision into a ranking exercise." ([Fstoppers, 2026](https://fstoppers.com/post-production/5-ways-make-photo-culling-faster-without-regretting-your-picks-900135))

**13. cull_before_import: decide on the card, and import only the keepers.** Photo Mechanic's "secret sauce" is "to target as much of the process to the pre-import stage." ([Fstoppers, 2021](https://fstoppers.com/originals/photo-mechanic-plus-lightroom-killer-depth-fstoppers-review-part-1-importing-525089))

**14–19 (thin):**
- local_processing: "This needs to happen locally." ([Adobe feature request](https://community.adobe.com/feature-requests-676/p-ai-culling-665458/index1.html))
- analysis_blocks_work: "Everytime I open Lightroom, it starts looking for faces.  I can’t do anything until it has stopped." ([Adobe LrC thread](https://community.adobe.com/questions-675/p-assisted-culling-feedback-thread-lrc-1627467/index3.html))
- cull_state_and_place: it will "skip to the next image at random, and lose my place in the collection." ([same thread](https://community.adobe.com/questions-675/p-assisted-culling-feedback-thread-lrc-1627467/index3.html))
- hobbyist_vs_pro: see the next section.
- exact_duplicates: "A “-2” is appended to the file names." ([Adobe Community, 2026-03-21](https://community.adobe.com/questions-675/problems-with-do-not-import-possible-duplicates-for-fuji-x-t5-images-1554519))
- cull_in_passes: "If a photo is not clearly bad during your reject pass, it survives by default." ([Fstoppers, 2026](https://fstoppers.com/post-production/5-ways-make-photo-culling-faster-without-regretting-your-picks-900135))

### Hobbyists and wedding pros (thin: writers only)
- **Pros** cull thousands of frames. They work in passes, with keys and an AI first pass, and they skip compare: "Wedding and event photographers who process thousands of images under tight deadlines know this intuitively" ([Fstoppers, 2026](https://fstoppers.com/post-production/5-ways-make-photo-culling-faster-without-regretting-your-picks-900135)).
- **Hobbyists and slower genres** shoot fewer frames and compare more. "Since then I do rarely more than 100 shots per session. […] we rarely keep more than 10" ([Fstoppers comment, 2026](https://fstoppers.com/post-production/5-ways-make-photo-culling-faster-without-regretting-your-picks-900135)). Writers also say that for a non-pro "culling is never the whole job" ([PhotoWorkout, 2026](https://www.photoworkout.com/?p=223718)): culling is tied to organising and finding photos later.
- Even small sets tire people out: "It currently takes me about 5 minutes to pare 500 photos down to 50 or 60 keepers. To me, that is not acceptable." ([Fstoppers comment, 2026](https://fstoppers.com/post-production/5-ways-make-photo-culling-faster-without-regretting-your-picks-900135))

## What each tool does well

- **Photo Mechanic.** Thumbnails appear instantly from the card, and culling happens before import. "Instantly (literally instantly), all the thumbnails will display on-screen" ([Fstoppers, 2021](https://fstoppers.com/originals/photo-mechanic-plus-lightroom-killer-depth-fstoppers-review-part-1-importing-525089)). "For culling there is nothing better than Photo Mechanic. Worth every penny." ([HN, 2026](https://news.ycombinator.com/item?id=47761911))
- **FastRawViewer.** It shows the real RAW and toggles to the embedded JPEG with one key: "hit the J key switch between the embedded jpeg and raw display. I can quickly check exposure […] then hit J and check focus." ([FRV forum, 2018](https://www.fastrawviewer.com/node/437))
- **Aftershoot.** It runs locally, never hides a one-off shot, and its ratings carry over to Lightroom and Capture One through XMP. "Aftershoot will still present you with that shot after the cull so that you don’t miss out on seeing it." ([Digital Camera World, 2023](https://www.digitalcameraworld.com/reviews/aftershoot-review))
- **Narrative Select.** Speed plus close-ups of faces: "its Close-Ups panel shows every face in a frame at 100% simultaneously" ([PhotoWorkout, 2026](https://www.photoworkout.com/?p=223718)). Hovering over a face's ranking "will tell you why it got that rank" ([Fstoppers, 2021](https://fstoppers.com/reviews/fastest-way-cull-your-photos-review-narrative-select-558836)).
- **Lightroom Assisted Culling.** It is free with the subscription, explains each call and doesn't delete anything. Adobe's FAQ says "Rejects are simply grouped for your review and stay in your album." ([Adobe, 2026-06-11](https://community.adobe.com/questions-680/assisted-culling-feedback-thread-lrd-1627465/index1.html)) Auto Stacking "groups near-duplicates so you choose two or three variations instead of clicking through 20 of the same pose." ([Fstoppers, 2025](https://fstoppers.com/lightroom/cut-1000-shots-100-keepers-lightrooms-new-tool-716520))
- **Capture One.** Similarity groups with arrow keys: up and down move within a group, left and right move between groups. "The grouping doesn’t have to be perfect – it’s just an aid." ([Life After Photoshop, 2022](https://www.lifeafterphotoshop.com/capture-one-23-cull-tool-how-does-this-new-feature-work-and-how-useful-is-it))
- **Excire Foto.** Culling plus search in one local, one-time purchase ([PhotoWorkout, 2026](https://www.photoworkout.com/?p=223718)).
- **FilterPixel.** "DeepCull adds a score and a written reason for every photo." ([PhotoWorkout](https://www.photoworkout.com/?p=223718))
- **Imagen.** The cull feeds a trained editing profile "in one workflow" ([PhotoWorkout](https://www.photoworkout.com/?p=223718)).
- **imagic.** Near-duplicates are parked for review, not deleted ([PhotoWorkout](https://www.photoworkout.com/?p=223718)).
- **Apple Photos (iPhone).** Plug in the SD card and cull on the phone: "I then delete photos and videos I don't want, upload the keepers to iCloud" ([HN, 2026](https://news.ycombinator.com/item?id=48768539)).
- **Bridge and XnView.** No source was reached.

## Asked for by name

Vote counts are as shown on 2026-12-06.
- Lightroom Classic "AI Culling": **85 votes**, Released ([link](https://community.adobe.com/feature-requests-676/p-ai-culling-665458/index1.html))
- Lightroom "Compare Photos and Survey Mode": **25 votes**. Compare shipped in 2022 and Survey is still open ([link](https://community.adobe.com/feature-requests-681/p-compare-photos-and-survey-mode-661147/index1.html))
- "Side-by-side sharpness comparison for photo culling", with a user-defined area and edge view: **4 votes** ([link](https://community.adobe.com/feature-requests-676/p-side-by-side-sharpness-comparison-for-photo-culling-1643207))
- "AI-Assisted Wildlife Burst Culling": **3 votes** ([link](https://community.adobe.com/feature-requests-681/p-ai-assisted-wildlife-burst-culling-in-lightroom-1628270))
- "(Local Mode) real time metadata updates from Photo Mechanic": **3 votes**, Released ([link](https://community.adobe.com/feature-requests-681/p-local-mode-real-time-metadata-updates-from-photo-mechanic-660645))
- iPad "Import errors and crashing … large volume of large files" (bug): **2 votes** ([link](https://community.adobe.com/bug-reports-679/p-import-errors-and-crashing-on-ipad-when-important-large-volume-of-large-files-662739))
- "browse/zoom/compare the photos before to import": no vote count shown ([link](https://community.adobe.com/feature-requests-676/p-browse-zoom-compare-the-photos-before-to-import-them-in-the-library-666260))
- Requested in the Assisted Culling threads, where there are no votes:
  - a keyboard shortcut to flip Select and Reject
  - stacking of duplicates and near-duplicates, with a confirmation
  - automatic best-of-burst
  - a sharpness colour overlay
  - an overlay showing what the AI took as the subject
  - analysis in the background
  - the previous cull, kept
  - select and reject marks in the loupe and filmstrip
  - 5% steps on the sensitivity slider
  - focus-point display
  - RAW and JPEG pairs treated as one
  - "delete all rejected"
  - setting the threshold from the user's own sharp or soft ratings

## Ideas for Colour Archive

1. **Keep / Out pass for a new batch** (keyboard_flow, cull_in_passes, safe_reject). Each pass makes one kind of decision.
   - Arrow keys move between photos. Up keeps and Down puts Out, both with auto-advance. Z undoes.
   - On iPad, swipe up or down.
   - Out goes to the existing trash and is never deleted. Undo takes back the whole last run ("Undo 12"), following the HIG's advice on batch undo. No confirm dialogs (NN/g).
   - The only words are two counts: Kept 41 · Out 12.
2. **Stacks with a pick view** (near_duplicate_groups, side_by_side_compare).
   - Fold each burst into one stack, using the burst/similar check with CLIP embeddings and capture time.
   - Opening a stack shows 2–4 frames side by side with zoom and pan synced. Tap the keeper, and the rest go Out.
   - A frame with no near-twin is never folded away, like Aftershoot (safe_reject).
   - For an archive of a few hundred frames, compare is the right tool. The writers' warning about compare is aimed at pros working through thousands (hobbyist_vs_pro).
3. **Instant first look** (instant_display, analysis_blocks_work).
   - Show each dropped file at once: the embedded JPEG for a RAW, a fast downscale for a JPEG. Pre-render the next 3 frames.
   - Colour, chapter and the search embedding run behind, per photo, and never block a decision.
4. **Focus check without zooming every frame** (focus_check, ai_trust).
   - Hold Space, or long-press, to see 100% at the sharpest tile, found locally from tile contrast.
   - A toggle tints sharp edges. Inside a stack, the 100% view stays synced across frames.
   - The archive never auto-rejects on sharpness: intentional blur and film grain would fail (ai_wrong_call).
5. **Exact duplicates and RAW+JPEG pairs at the door** (exact_duplicates).
   - A content hash catches the same picture under a new name, which is Lightroom's "-2" failure.
   - A RAW and JPEG with the same capture time and file stem become one item.
   - This widens the film duplicate gate to every file.
6. **Ratings that travel** (ratings_between_apps).
   - On import, read the XMP Rating, Label and Pick embedded in JPEGs exported from Lightroom.
   - Write Keep and Out as standard XMP, with a lowercase `.xmp` sidecar for RAWs.
   - Show nothing unless a rating exists.
7. **Beyond the tools: cull on the iPad while the files stay on the Mac** (ipad_import).
   - The Mac already serves the app to the iPad. A card's worth of 50 MB RAWs can stay on the Mac's disk while Luca culls by touch on the iPad, so nothing is copied into iPad storage.
   - That copying step is exactly what users report breaking in Lightroom for iPad.
8. **Beyond the tools: pick by colour, not by face** (ai_wrong_call, ai_trust).
   - Every AI culler judges eyes, and they fail on landscapes, birds and deliberate blur.
   - Colour Archive already knows each frame's palette and chapter. In a stack, it could mark the frame that best fits its chapter's colour, with a two-word reason such as "Truest blue".
   - This is only a suggestion. Luca makes the pick.
9. **Beyond the tools: a "Later" pile that comes back** (delete_anxiety, cull_in_passes).
   - Add a third choice, Later. A week on, those frames return as one small set, to judge with fresh eyes. That replaces "keep it to be safe".
   - Out can then empty itself after a set number of days, with one quiet count beforehand.

## Unreachable
- Reddit: www.reddit.com `/r/photography/search.json?q=culling` and old.reddit.com search. WebFetch said "unable to fetch from" both domains, curl returned a block page, and a retry with a browser user agent was refused by the permission classifier.
- DPReview forum https://www.dpreview.com/forums/thread/4516918: 403
- PhotographyLife https://photographylife.com/how-to-cull-your-images-faster-with-fastrawviewer: 403
- Shotkit https://shotkit.com/aftershoot-review/: 403
- Capture One community posts, all 403:
  - https://support.captureone.com/hc/en-us/community/posts/7709353386141-My-first-impressions-of-the-Cull-feature-meh
  - …/10705908543773-AI-Culling
  - …/15117393567133-Allow-Culling-tool-to-read-images-from-previews
  - …/7826328302877-Culling-Two-Screens-or-Grouping-in-Standard-View
- Fred Miranda https://www.fredmiranda.com/forum/topic/1626070/2/: 403
- Apple Community https://discussions.apple.com/thread/256125398: redirected to the support home. The mirror https://discussions-jp-prz.apple.com/thread/256125398 returned 502.
- Not tried:
  - Bridge and XnView forums
  - the Camera Bits (Photo Mechanic) forum
  - the Narrative, Excire, FilterPixel and Imagen boards
  - G2 and Capterra
  - Lightroom Queen forum (a site search returned none of its pages)

## Sample (rows by source type)
| Source type | Rows |
|---|---|
| Writer review/article (Fstoppers 19, PhotoWorkout 7, Digital Camera World 5, Life After Photoshop 5) | 36 |
| Forum (Adobe Community threads 32, FastRawViewer forum 3) | 35 |
| Feature-request / bug board (Adobe Community) | 15 |
| Hacker News | 7 |
| UX guidance (NN/g 2, Apple HIG 1) | 3 |
| Vendor article (FastRawViewer) | 1 |
| **Total** | **97** |

By kind: hate 34, praise 20, principle 18, missing 17, unsolved 8.
