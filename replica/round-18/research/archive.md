# Archive: browsing, searching, looking at one photo

90 verbatim rows in `archive.csv`, drawn from 38 pages across 8 source types. 63 rows are dated 2024–2026, and some forum comments carry no date. Every quote was copied from a page fetched in this session. Votes are GitHub `upvoteCount` values read through the GitHub API on 2026-12-06. Adobe's new forum pages show view and reply counts, but the vote totals did not come through legibly in the fetched text, so views are given instead.

## Ranked themes

Themes are ranked by independent evidence: the number of source types and distinct pages first, then the vote counts behind them, then the number of quotes.

**1. Lost sense of place: the app has no fixed ground (`lost_sense_of_place`)**
11 quotes · 4 source types · 2 tools (Apple Photos iOS 18/26, iOS 26 system).
In iOS 18, Photos merged everything into one scrolling page. The complaint was not about looks. People no longer knew where they were, or where things would be next time.
- "I can't get over the whole thing where you launch into the MIDDLE of a scrollable area with different destinations up, down, and (sort of) to the right. It's bananas." ([Michael Tsai blog](https://mjtsai.com/blog/2024/06/13/redesigned-photos-app-in-ios-18/))
- "It felt like nothing really had its own place, and everything was just on one never-ending page." ([9to5Mac](https://9to5mac.com/2025/08/28/ios-26-fixed-the-photos-app-its-more-powerful-than-ever/))
- NN/g makes the same point as a rule: "Instead of building reliable habits, users now have to play hide-and-seek with the navigation controls." ([NN/g](https://www.nngroup.com/articles/liquid-glass/))

**2. Search by content: wanted, but people only half trust it (`content_search`)**
11 quotes · 4 source types · 7 tools (Lightroom, Lightroom Classic, Excire Foto/Search, Peakto, Immich, Apple Photos).
People want to describe a photo instead of remembering folders. Every tool still misses, and indexing takes hours.
- "Instead of trying to remember folder names or dates, you can simply describe what you're looking for, because honestly, who has that kind of memory anyway?" ([DIYPhotography](https://www.diyphotography.net/my-photo-library-was-chaos-a-hands-on-review-of-excire-search-2026-and-excire-foto-2025/))
- "when searching for specific photos I know are in the catalogue, it sometimes pulled up similar options but not the exact photo I was aiming for." ([Digital Camera World](https://digitalcameraworld.com/photography/photo-editing/excire-search-2026-review-ai-powered-image-searching-in-lightroom-classic))

**3. Accessibility: small targets, small thumbnails, low separation, dark-only UI (`a11y_targets_type_contrast`)**
7 quotes · 4 source types · 3 tools.
- "As a visually impaired person […] the grid on the iPad for Lightroom mobile has no separation between photos, and it's extremely difficult to distinguish one photo from another." ([Adobe Community, 252 views](https://community.adobe.com/feature-requests-681/p-change-the-grid-display-660914))
- "Must give up using lightroom - my eyes just cannot cope with dark mode." ([Adobe Community](https://community.adobe.com/t5/lightroom-ecosystem-cloud-based-ideas/p-ability-to-change-the-interface-background-color/idi-p/12232927/page/3))
- NN/g says Apple has dropped "at least 0.4cm between targets (and 1cm × 1cm tap areas)". ([NN/g](https://www.nngroup.com/articles/liquid-glass/))
- Gap: no evidence specific to VoiceOver in photo browsers turned up in this session.

**4. Rediscovery: "on this day" and resurfacing (`rediscovery`)**
8 quotes · 2 source types · 3 tools. This theme carries the largest vote counts in the sample: Immich #2836 has 241 and #3981 has 224.
- "And, really, what's the point in building a giant media library if you never revisit those photos and videos?" ([Six Colors](https://sixcolors.com/post/2024/09/in-ios-18-photos-brings-collections-to-the-fore/))
- "First, the **Memories** feature only shows memories for the current day. If a memory is missed, there is currently no easy way to revisit it later." ([Immich #10684](https://github.com/immich-app/immich/discussions/10684))

**5. Automatic curation versus control (`curation_vs_control`)**
6 quotes · 3 source types · 2 tools.
People want resurfacing, but not picks that feel arbitrary, and not a system deciding what they get to see.
- "It makes me feel like I'm not in control, like I might just miss the thing I'm looking for because the system has decided what to highlight and what to downplay. […] Give me all the items in a regular grid so I can scan visually like I'm used to." ([Michael Tsai blog](https://mjtsai.com/blog/2024/06/13/redesigned-photos-app-in-ios-18/))
- "Some seem quite arbitrary […] since they do seem to pick out pretty random pictures, not linked to the current Date." ([Immich #7437, 82 votes](https://github.com/immich-app/immich/discussions/7437))

**6. Letting the person shape the home screen (`customise_home`)**
5 quotes · 3 source types · 1 tool (Apple Photos).
Customising helped, but people resent having to clean up defaults. Removing the option to customise also angers them.
- "removing all the redundant features is a hassle that the user doesn't want to have to sort out for themselves." ([Creative Bloq](https://www.creativebloq.com/tech/we-thought-the-apple-photos-redesign-would-grow-on-people-boy-were-we-were-wrong))
- "They removed option to hide / disable categories / albums" ([9to5Mac comment](https://9to5mac.com/2025/08/28/ios-26-fixed-the-photos-app-its-more-powerful-than-ever/))

**7. Nothing over the photo (`nothing_over_the_photo`)**
5 quotes · 3 source types · 3 tools.
- "anything placed on top of something else becomes harder to see." ([NN/g](https://www.nngroup.com/articles/liquid-glass/))
- "I just can't motivate myself to use an app that is so ugly to look at. Our vocation is aesthetics." ([Fstoppers comment](https://fstoppers.com/originals/photo-mechanic-plus-lightroom-killer-depth-fstoppers-review-part-1-importing-525089))

**8. Grid legibility: density, borders, status on thumbnails (`grid_legibility`)**
6 quotes · 2 source types · 3 tools.
- "Even when the slider is all the way to the right (largest grid size), the size of the thumbnails is small." ([Adobe Community, 168 views](https://community.adobe.com/feature-requests-681/p-increase-maximum-grid-thumbnail-size-661526))
- "I sorted a few hundred already, but it gets quite confusing, because I'm not sure which ones I've already sorted." ([Immich #21029, 28 votes](https://github.com/immich-app/immich/discussions/21029))

**9. Surround colour and true quality in the viewer (`surround_and_true_quality`)**
5 quotes · 2 source types · 2 tools. The Adobe thread has 89 replies and 22,134 views.
- "Editing on a black background can make a photo appear too dark, as there's no white color for reference." ([Adobe Community](https://community.adobe.com/t5/lightroom-ecosystem-cloud-based-ideas/p-ability-to-change-the-interface-background-color/idi-p/12232927/page/3))
- "I can't see the edge of a pitch black horizon against the black lightroom background." ([same thread](https://community.adobe.com/t5/lightroom-ecosystem-cloud-based-ideas/p-ability-to-change-the-interface-background-color/idi-p/12232927/page/3))

**10. Speed and the keyboard (`speed_and_keyboard`)**
4 quotes · 3 source types · 2 tools.
- "Something that took me 2-3 hours in slow as snail Lightroom (Library module), takes 15 minutes at most in PhotoMechanic." ([Fstoppers comment](https://fstoppers.com/originals/photo-mechanic-plus-lightroom-killer-depth-fstoppers-review-part-1-importing-525089))

**11. Metadata as a way in: camera, lens, keywords you can tap (`metadata_as_way_in`)**
4 quotes · 2 source types · 2 tools.
- "I can't click on any of the keywords here and see more (or all) images that are associated with this keyword." ([Phoblographer](https://www.thephoblographer.com/2023/04/16/still-a-long-way-from-being-great-peakto-review/))

**12. Search by colour (`search_by_colour`)**
3 quotes · 2 source types · 2 tools.
- "Now let's say I could click on one of these colors and find more images that had this color in it. Or choose more than one color and see images that have both." ([Phoblographer](https://www.thephoblographer.com/2023/04/16/still-a-long-way-from-being-great-peakto-review/))
- "had a limitation slider that would allow me to contract or expand what might be considered plumb." ([Adobe Community, 230 views](https://community.adobe.com/feature-requests-676/p-search-by-color-name-or-selection-666073))

**13. Gesture conflicts (`gesture_conflicts`)**
4 quotes · 2 source types · 1 tool.
- "I'm constantly accidentally exiting out of an album because my finger meaning to scroll vertically is slightly slanted and takes it as a horizontal swipe." ([Michael Tsai blog](https://mjtsai.com/blog/2024/06/13/redesigned-photos-app-in-ios-18/))
- "the same swipe will lead to switching the view from \"All\" to \"Months\" which is VERY frustrating." ([MacRumors Forums](https://forums.macrumors.com/threads/ios-18-photos-app-redesign-two-months-later-users-still-divided.2443629/))

**14. Portfolio and slow looking (`portfolio_and_slow_looking`)**
4 quotes · 2 source types · 1 tool (Glass).
- "I'd open my favorite shots of them and I just look at them and admire them again." ([HEY World blog](https://world.hey.com/rbkk/i-love-glass-6530382e))

**15. Date navigation: years, months, scrubber (`date_navigation`)**
3 quotes · 2 source types · 2 tools.
- "moving it by just 1 mm can skip several months of photos" ([Immich #20091](https://github.com/immich-app/immich/discussions/20091))

**16. Where am I: a resurfaced photo needs its context (`where_am_i_context`). Thin: one source type.**
4 quotes · GitHub only · Immich.
- "I only wish to view the item, and to explore it in the context of the timeline where it appears, but I am trapped inside the \"memories\" part of the UI." ([Immich #7437](https://github.com/immich-app/immich/discussions/7437))

## What each tool does well

- **Apple Photos (iOS 18):** It made the date view and rediscovery attractive. "the new design of the Months view, which eschews a column layout in favor of a dynamic grid of covers of different sizes" ([MacStories](https://www.macstories.net/stories/ios-and-ipados-18-the-macstories-review/9/)). Immich users point to its zoom levels (years, months, all) as the model to copy ([Immich #20091](https://github.com/immich-app/immich/discussions/20091)).
- **Apple Photos (iOS 26):** Bringing back fixed tabs restored a sense of place. "When you open the app, you are greeted with your photo library in chronological order […] That is precisely how I want to view my photo library." ([9to5Mac](https://9to5mac.com/2025/08/28/ios-26-fixed-the-photos-app-its-more-powerful-than-ever/))
- **Lightroom / Lightroom Classic:** It lets you choose the surround behind a photo. "Go into Detail view (single-image) and right-click the area around the photo. Then, you get the same options that are available in Classic." ([Adobe Community expert reply](https://community.adobe.com/t5/lightroom-ecosystem-cloud-based-ideas/p-ability-to-change-the-interface-background-color/idi-p/12232927/page/3))
- **Photo Mechanic:** Speed and the keyboard. "I was then able to seamlessly scroll through them all — no mean feat." Single keys handle zoom, compare and tagging ([Fstoppers](https://fstoppers.com/originals/photo-mechanic-plus-lightroom-killer-depth-fstoppers-review-part-1-importing-525089)).
- **Glass:** Photo first, no metrics, slow pace, EXIF you can learn from, browsing by camera, and Series as small portfolios. "You see all the recent shots from people you follow chronologically, full-screen." ([Cult of Mac](https://www.cultofmac.com/reviews/glass-app-social-network-for-photographers)) The criticism: creating a Series "is slightly hidden within the regular upload flow" ([ScreensDesign](https://screensdesign.com/showcase/glass-photography-community)).
- **Excire:** Local, private content search. It is "on your computer and not in the cloud" ([Digital Camera World](https://digitalcameraworld.com/photography/photo-editing/excire-search-2026-review-ai-powered-image-searching-in-lightroom-classic)).
- **Peakto:** One place to search across catalogs by camera, lens and ISO, and it brings back forgotten work. "I was seeing photos buried deep in folders I hadn't seen in a few decades." ([Fstoppers](https://fstoppers.com/reviews/peakto-review-hub-all-your-images-and-catalogs-628058))
- **Immich:** People use and like its memories. "I love the memories feature and use it regularly." ([Immich #21905](https://github.com/immich-app/immich/discussions/21905))
- **Capture One, Flickr, 500px:** No page about them could be read in this session (see Unreachable). Nothing is claimed for them.

## Asked for by name

| Request | Tool | Count (read 2026-12-06) |
|---|---|---|
| Memories showcase (automatic collections by date, place, people) | Immich [#2836](https://github.com/immich-app/immich/discussions/2836) | 241 upvotes |
| Push notification for "Memories on this day" | Immich [#3981](https://github.com/immich-app/immich/discussions/3981) | 224 upvotes |
| Enhanced Memories (Trips) | Immich [#7437](https://github.com/immich-app/immich/discussions/7437) | 82 upvotes |
| Collage from memories (title and count only) | Immich [#5229](https://github.com/immich-app/immich/discussions/5229) | 33 upvotes |
| Configurable thumbnail indicators | Immich [#21029](https://github.com/immich-app/immich/discussions/21029) | 28 upvotes |
| Small thumbnail size (title and count only) | Immich [#4455](https://github.com/immich-app/immich/discussions/4455) | 24 upvotes |
| Filmstrip in the single-photo viewer | Immich [#24871](https://github.com/immich-app/immich/discussions/24871) | 18 upvotes |
| Filter by day and month across all years | Immich [#10684](https://github.com/immich-app/immich/discussions/10684) | 17 upvotes |
| Pinch-zoom inside memories | Immich [#21905](https://github.com/immich-app/immich/discussions/21905) | 16 upvotes |
| Full-resolution viewing mode | Immich [#6306](https://github.com/immich-app/immich/discussions/6306) | 14 upvotes |
| True-black (OLED) background | Immich [#13698](https://github.com/immich-app/immich/discussions/13698) | 11 upvotes |
| Extra zoom-out level (year / month / day) | Immich [#20091](https://github.com/immich-app/immich/discussions/20091) | 10 upvotes |
| Change the background colour around the photo (mobile) | Lightroom [idea](https://community.adobe.com/t5/lightroom-ecosystem-cloud-based-ideas/p-ability-to-change-the-interface-background-color/idi-p/12232927/page/3) | 89 replies, 22,134 views |
| Flags and ratings shown in the grid | Lightroom [idea](https://community.adobe.com/feature-requests-681/p-view-options-such-as-flags-and-ratings-in-grid-view-lightroom-661927) | 287 views |
| Monochrome / B&W found by search | Lightroom [idea](https://community.adobe.com/feature-requests-681/p-detect-monochrome-and-black-and-white-in-cloud-based-searching-660964) | 272 views |
| Square grid with separation (iPad) | Lightroom [idea](https://community.adobe.com/feature-requests-681/p-change-the-grid-display-660914) | 252 views |
| Grid without grey frames | Lightroom Classic [idea](https://community.adobe.com/feature-requests-676/p-grid-view-with-less-wasted-space-around-thumbnails-665193) | 232 views |
| Search by colour name, with a tolerance slider | Lightroom Classic [idea](https://community.adobe.com/feature-requests-676/p-search-by-color-name-or-selection-666073) | 230 views |
| Larger maximum thumbnail size | Lightroom [idea](https://community.adobe.com/feature-requests-681/p-increase-maximum-grid-thumbnail-size-661526) | 168 views |
| Option not to launch into the mixed view; a choice of classic or unified layout | Apple Photos ([Six Colors](https://sixcolors.com/post/2024/09/in-ios-18-photos-brings-collections-to-the-fore/), [MacStories](https://www.macstories.net/stories/ios-and-ipados-26-the-macstories-review/16/)) | writers' requests |
| Keywords and Smart Albums on iOS | Apple Photos ([Michael Tsai blog](https://mjtsai.com/blog/2024/06/13/redesigned-photos-app-in-ios-18/)) | quote |

## Ideas for Colour Archive

All of these fit a single user, local data, no login or payments, a dark minimal UI, and few words.

1. **"This day" across years, kept to one line.** On the Archive, show a small count line such as "6 Dec · 4". It opens the photos taken on this day and month in other years. Search would also accept "6 dec" or "december" across all years, through the facts parser. There would be no movies, no notifications and no generated titles. Evidence: `rediscovery` (241 and 224 votes), `date_navigation` (#10684), `curation_vs_control` (arbitrary picks are disliked).
2. **"In place" from any photo that came from search, a tray filter or "this day".** One action jumps to the photo's spot in its chapter, with its neighbours. Back returns to the result set at the same scroll position. Same roll already exists; this generalises it to time and chapter. Evidence: `where_am_i_context`, `lost_sense_of_place`.
3. **Every fact in Details is a link.** Tapping the camera, lens, month or film/digital filters the archive. Tapping a swatch adds that colour to the tray. Check the overlap with the existing colour partners first. Evidence: `metadata_as_way_in` (Peakto keywords not clickable), `search_by_colour` ("click on one of these colors"), Glass's browse by camera.
4. **Colour tolerance in the tray.** A small control from strict to loose widens or narrows what counts as "this colour". Evidence: `search_by_colour` (Adobe's "limitation slider" request).
5. **Show what search understood, and be honest about misses.** Show the parsed facts as removable chips, then the picture-search part. Label weak CLIP results "closest" rather than presenting them as matches. Evidence: `content_search` (Excire "not the exact photo", Immich "isn't exact enough", Lightroom finding only some of the B&W photos).
6. **A stable home.** Write it into decisions.md: the Archive opens grid-first in the same place every time, nothing reorders itself, and any resurfacing sits behind one entry that can be switched off. Evidence: `lost_sense_of_place`, `customise_home`, `curation_vs_control`.
7. **Grid legibility.** Add a fourth, large density level for culling or weaker eyesight. Offer a gutter option: tight mosaic, or separated equal cells. Evidence: `grid_legibility`, `a11y_targets_type_contrast` (the Adobe 168- and 252-view requests).
8. **Viewer guardrails.** Lock direction on drags so a slightly slanted vertical scroll never pages sideways. Never let paging take over the system back-swipe edge. Keep controls off the image with 44px targets. Honour Reduce Motion. Show position (for example "12 / 80") only on keyboard or hover. Evidence: `gesture_conflicts`, `nothing_over_the_photo`, `where_am_i_context` (the filmstrip request has 18 votes).

Ideas that go beyond what any of these tools do:

9. **Colour calendar.** One screen shows the whole archive as months in rows, each drawn as a band of its photos' dominant colours. Tapping a band jumps to that month. It works as date navigation, as rediscovery ("what my winters looked like") and as a colour overview in one view. None of the tools studied plots colour over time. Evidence: `date_navigation` (the scrubber is too sensitive; year/month/day zoom), `search_by_colour`, `rediscovery`.
10. **Resurfacing by neglect, not by AI.** Record locally when each photo was last opened in the viewer. Offer "Not looked at in a year" as a quiet shuffle. It is predictable and explainable, and it involves no curation model. Evidence: `rediscovery` (Peakto's "hadn't seen in a few decades"), `curation_vs_control` (users dislike random picks the system makes for them).
11. **Slow look, ordered by colour.** Full screen with no chrome and no counters. It steps through a chapter or album as a colour gradient, on tap or arrow key, to look again or to try a sequence before Book or Zine. Evidence: `portfolio_and_slow_looking` (Glass: "admire them again", Series), `nothing_over_the_photo`.

## Unreachable

- Reddit: `https://www.reddit.com/r/ios/search.json?q=photos+app+redesign&restrict_sr=1&sort=top&t=year&limit=25` returned **403**. A second attempt through old.reddit.com was refused by the local permission system. No Reddit content was read.
- https://petapixel.com/2021/08/27/glass-photo-app-review-design-needs-work-but-the-mission-is-clear/: 403, both by curl and WebFetch.
- https://www.phonearena.com/news/everybody-hates-the-photos-app-on-the-iphone_id167355: 403
- https://shotkit.com/excire-foto-review/: 403
- https://shotkit.com/photo-mechanic-review/: 403
- https://amateurphotographer.com/review/excire-foto-2027-review-get-on-top-of-even-the-most-disorganised-photo-collection/: 403
- https://forums.appleinsider.com/discussion/223425 (Glass hands-on): 403
- https://forums.macrumors.com/threads/ios-26-photos-app-everything-thats-changed.2463436/page-3: 403
- https://forums.macrumors.com/threads/does-anybody-actually-like-the-new-ios-18-photos-app-merged.2430437/page-28: 403
- https://www.neowin.net/news/ios-26-photos-app-whats-good-and-whats-bad-in-the-latest-update/: 403
- The Capture One support community returned 403 for all three: https://support.captureone.com/hc/en-us/community/posts/9816833103645-Improved-handling-of-catalogues-i-e-faster-and-less-unresponsive, https://support.captureone.com/hc/en-us/community/posts/360014023337-Catalog-browser-thumbnail-rendering-issue, https://support.captureone.com/hc/en-us/community/posts/9165084433949
- https://community.adobe.com/feature-requests-681/erx-support-photo-segmentation-by-date-in-desktop-lightroom-1627810: 404
- Adobe Community vote totals did not come through legibly in the fetched page text. Views and replies are given instead.
- Not attempted in this session: Flickr and 500px pages, digiKam, PhotoPrism and Mylio forums, and AppleVis threads on Photos.

## Sample

| Source type | Rows |
|---|---|
| Photo/tech press reviews (MacStories, Six Colors, 9to5Mac, MacRumors news, Creative Bloq, Fstoppers, Digital Camera World, DIYPhotography, Phoblographer, Cult of Mac) | 28 |
| GitHub feature board (Immich Discussions) | 17 |
| Adobe Community feature requests and questions | 15 |
| Blogs and aggregators (Michael Tsai's quote roundup, a HEY World blog) | 12 |
| Forum (MacRumors) | 8 |
| Article comments (Fstoppers, 9to5Mac) | 4 |
| Usability research (NN/g) | 4 |
| Design teardown (ScreensDesign) | 2 |
| **Total** | **90** |

By kind: hate 31, missing 26, praise 20, principle 11, unsolved 2.
