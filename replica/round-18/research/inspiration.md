# Inspiration and Style Match: research summary

Round 18 research, read 2026-12-06. 93 verbatim quotes from 46 pages, in `inspiration.csv`. The text of every page is saved in `inspiration_raw/`. `inspiration_tools/verify.py` checks each quote against the saved text: 93 rows, 0 mismatches. Reddit was not tried, as instructed (it answers 403 here).

Source types: tech and design journalism, photography writers and reviews, vendor forums and feature boards (Adobe Community, the Capture One ideas board, the Pinterest Business Community), Hacker News, Stack Exchange answers (republished by Unique Photo), NN/g, and vendor documentation.

---

## Ranked themes

Themes are ranked by how many independent sources back them, not by how many quotes they have. Pages means distinct pages, and types means distinct source types. A theme is marked **thin** when it has fewer than 3 quotes or comes from a single source type.

### Moodboards and reference collecting

**1. AI images flood the feed, and checking what's real falls on the user** (`ai_flood_authenticity`): 11 quotes, 8 pages, 4 source types, 3 tools (Pinterest, Instagram, Cosmos)
- "I can't even scroll through 100 pins without 95 out of them being some AI slop or theft" ([404 Media, 2026-02](https://www.404media.co/pinterest-is-drowning-in-a-sea-of-ai-slop-and-auto-moderation/))
- "No timestamps. It’s sometimes hard to tell if something is AI-generated. I don’t want AI-generated when it comes to art. Pinterest could choose to display pin timestamps when they were pinned for the first time, but they don’t." ([HN, 2026-02](https://news.ycombinator.com/item?id=47122239))
- The reverse problem hits photographers too: "even saving a simple JPEG from photoshop is apparently now seen as AI modified" ([Pinterest Business Community, 2025-06](https://community.pinterest.biz/t/ai-modified-labels-are-harming-real-illustrators-i-need-help-and-answers/33108)).

**2. Credit and source links get lost, and finding the photographer is hard** (`credit_and_source`): 8 quotes, 6 pages, 5 source types, 5 tools
- "brands/companies are resharing my images with new titles, descriptions without any credit" ([Pinterest Business Community, 2024-05](https://community.pinterest.biz/t/my-work-is-being-shared-without-credit/2876))
- "EXIF data can tell you the camera used and the original capture date, when it’s still attached. Most social platforms strip this on upload" ([SLR Lounge, 2026-09](https://www.slrlounge.com/how-photographers-can-verify-images-found-online/))
- What people praise is keeping the source: Eagle "Automatically saves source url when browser-plugin is used" ([HN](https://news.ycombinator.com/item?id=30985879)).

**3. Own the library: private, local and portable** (`own_private_library`): 10 quotes, 7 pages, 2 source types, 5 tools
- "I just want to be able to take all my references with me. I've been on the platform for about ten years and have very carefully curated it." ([404 Media, 2026-02](https://www.404media.co/pinterest-is-drowning-in-a-sea-of-ai-slop-and-auto-moderation/))
- "I've moved to simply having a local image/video database UI app like Eagle[0] and checking Are.na[1] for interesting collections." ([HN, 2026-02](https://news.ycombinator.com/item?id=47121725))

**4. Calm boards: no ads, no likes, no "For You" feed** (`calm_boards`): 5 quotes, 5 pages, 2 source types, 4 tools (Are.na, Cosmos, Savee, PureRef)
- "There are no ads. There is no "For You" page designed to hijack your dopamine receptors. There is just the stuff you decided was worth keeping." ([Webfolio on Savee, 2026-04](https://www.webfolio.to/articles/savee-the-ad-free-design-inspiration-hub))
- "Cosmos has opted for a minimalist black-and-white design. This is ideal for creatives who want to focus on images rather than on the interface that houses the art." ([TechRadar, 2024-10](https://www.techradar.com/computing/websites-apps/this-app-is-like-pinterest-if-it-were-cooler-and-ad-free))

**5. Feeds and ads replace your own boards** (`feed_and_ads_noise`): 4 quotes, 4 pages, 2 source types, 1 tool (Pinterest)
- "Instead of browsing your board and the things you pinned in the past, what you're now shown are completely unrelated items that you might want to add to your board" ([HN, 2026-02](https://news.ycombinator.com/item?id=47120852))

**6. Group by look within your own collection** (`group_by_look`): 3 quotes, 1 source type. **Thin.**
- "You like an image and want to see more images in your collection that have the same vibe. So you simply click on the ‘Same Vibe’ button" ([Creative Boom on mymind, 2024-04](https://www.creativeboom.com/resources/why-mymind-is-the-visual-inspiration-tool-designers-have-been-crying-out-for/))
- "If you save a brutalist building, it shows you more brutalist architecture. It’s contextual, not behavioral." ([Webfolio on Savee](https://www.webfolio.to/articles/savee-the-ad-free-design-inspiration-hub))

**7. Clutter** (`clutter`): 2 quotes, 1 tool. **Thin.** "Most bookmark tools feel like cluttered digital filing cabinets—full of folders, tags, and organizational overhead." ([Wonder Tools, 2025-06](https://wondertools.substack.com/p/mymind2))

**8. Poor image quality** (`poor_image_quality`): 1 quote. **Thin.** "copied and recompressed and difficult to download image results" ([HN, 2025-02](https://news.ycombinator.com/item?id=43054024))

### Look matching and presets

**9. Black box versus visible sliders: show what changed so I can learn** (`explain_and_learn`): 8 quotes, 6 pages, 4 source types, 6 tools
- "\"Match Color\" in Photoshop is kind of a black box for the user. The magical in the \"Match look\" tool in Capture One is that all the adaptions in the picture are made via the sliders in the RAW developer. That's the point which makes the new tool so sexy - because you can really recapitulate the new look!" ([Adobe Community, 12 votes, 2024-11](https://community.adobe.com/feature-requests-676/p-match-look-feature-666037))
- "a fantastic thing for beginners like experts, since you can learn which settings do matter for which look" (same thread)
- "Is this mainly done with saturation and hue adjustments, or are exposure, white balance, contrast, and vignetting more important?" ([Stack Exchange via Unique Photo](https://www.uniquephoto.com/community/qa/how-can-i-recreate-this-dark-warm-toned-look-in-a-photo))

**10. Matches are approximate, and colour is only part of a look** (`match_is_approximate`): 8 quotes, 6 pages, 3 source types, 4 tools
- "Match Look isn’t a one-click solution to replicate the look and feel of a source image. At this point I’d argue it only makes it visually look about 50-60% of the source." ([The Phoblographer, 2024-10](https://www.thephoblographer.com/2024/10/23/capture-one-16-5-0-beta-1-review-is-this-the-end-of-presets/))
- "color is only part of the difference. The reference also appears to have softer light and stronger post-processing (such as skin smoothing), so matching color alone won’t make the images identical." ([Stack Exchange via Unique Photo](https://www.uniquephoto.com/community/qa/can-i-match-the-color-tone-of-a-reference-jpeg-to-my-raw-photo-in-lightroom-or-photoshop))

**11. Presets and copied settings don't carry across light** (`presets_dont_transfer`): 8 quotes, 6 pages, 2 source types, 3 tools
- "the same settings will appear different on some images, but the same on others. Its EXTREMELY noticeable on studio images." ([Adobe Community, 2023-09](https://community.adobe.com/t5/lightroom-classic-discussions/presets-appearing-different-on-the-same-set-of-photos/td-p/14100909)). An expert in the same thread explains why: the Basic sliders are "image-adaptive", and Dehaze is "unstable".
- "Your reference picture should be similar to your RAW file in the sense of key colors and tonal distribution." ([Alex on RAW, Capture One educator](https://alexonraw.com/?p=8660))

**12. Skin tones go wrong** (`skin_tones`): 6 quotes, 4 pages, 2 source types, 4 tools
- "When the image is lightened in LR using exposure or shadow/highlights, darker skin tones turn orangey." ([Adobe Community, 2023-08](https://community.adobe.com/questions-680/lightroom-needs-a-cyan-filter-for-darker-skin-tones-927931))
- "When I include a skin mask (using color range) in the preset, it looks fine on some photos, but on others the skin ends up looking really bad—desaturated and unnatural." ([Adobe Community, 2025-09](https://community.adobe.com/t5/lightroom-classic-discussions/should-i-include-skin-masks-in-my-preset/td-p/15520014))

**13. Partial matching: carry colour but not contrast, and leave exposure and white balance alone** (`partial_matching`): 4 quotes, 4 pages, 2 source types, 2 tools
- "use those as a reference to ripple through the rest of the session but ignoring contrast" ([Capture One ideas board, 2025-07](https://captureone.ideas.aha.io/ideas/FR-I-2239))
- On Imagen: "the preset it created includes all the settings of the source photo, white balance and exposure included, whereas the software lets you choose manually which settings to include" ([Phototrend, 2026-11](https://phototrend.fr/en/2026/11/imagen-ai-review/))

**14. "Give Lightroom a Match Look"** (`match_look_requested`): 4 quotes, 3 pages, 2 source types
- "This feature has been a big part of why I use C1 for onsite shoots over Lightroom." ([Adobe Community, 2025-04](https://community.adobe.com/feature-requests-676/p-match-look-feature-666037))

**15. Comparing against a reference is manual guesswork** (`compare_with_reference`): 5 quotes, 3 pages, 1 source type. **Thin (single source type).**
- "this is only useful when the tones you want to compare happen to be in the exact same position in both images — which is rarely the case." ([Adobe Community, 13 votes, 2025-06](https://community.adobe.com/feature-requests-676/ability-to-set-linked-eyedroppers-while-using-the-reference-view-666168))

**16. Strength control, because full strength is too much** (`strength_control`): 3 quotes, 1 source type. **Thin.**
- "When I dialed back the Blend and the Luminance – in order to make more of the original image come through – the result was even better" ([Digital Photography School, 2023-10](https://digital-photography-school.com/retouch4me-color-match-review/))
- "Unlike portraits, landscapes can easily handle fairly high levels of Match Look impact." ([Alex on RAW](https://alexonraw.com/?p=8660))

**17. Matching that needs the cloud or 2,000 training edits** (`match_needs_cloud_or_training`): 2 quotes, 1 page. **Thin.** Imagen "goes through a mandatory step of converting the images to DNG and uploading them to the cloud" ([Phototrend](https://phototrend.fr/en/2026/11/imagen-ai-review/)).

**18. A look file you can take elsewhere** (`portable_look_file`): 1 quote. **Thin.** Retouch4me's LUT export means "you won’t always need a reference image on hand in order to duplicate an effect" ([DPS](https://digital-photography-school.com/retouch4me-color-match-review/)).

---

## What each tool does well

- **Pinterest**: Search over years of your own saves is the one thing even unhappy users miss: "It's really nice to be able to just go to my page and search for something I saved instead of having to save everything to folders although I also do that" ([404 Media](https://www.404media.co/pinterest-is-drowning-in-a-sea-of-ai-slop-and-auto-moderation/)).
- **Are.na**: Shows the source of every block, keeps private channels, and runs no ads. "the URL from which the block’s content originated, and all other channels that contain blocks with identical URLs. These provenance records allow for the contextualisation of Are.na content" ([CTM essay, 2018](https://www.ctm-festival.de/magazine/this-is-now-a-history-of-the-way-i-love-it)). From a 2025 HN comment: "not running ads to ignoring design trends and avoiding attention-jacking" ([HN](https://news.ycombinator.com/item?id=45047932)).
- **Cosmos**: A calm black-and-white interface with no likes. Search by colour. Its own documentation lists "AI Content Detection" with "options to show, blur, or hide them" and "Captions" that "surface the artist, photographer, studio, or source behind images" ([cosmos.so/llms.txt](https://www.cosmos.so/llms.txt), vendor claim). Creative Bloq on its AI stance: "There's no sign of any official policy." ([2024-11](https://www.creativebloq.com/design/social-media/what-is-cosmos-the-pinterest-alternative-for-creatives)).
- **mymind**: Fully private, with "Same Vibe" to find similar saves and "Serendipity" to keep or forget them ([Creative Boom](https://www.creativeboom.com/resources/why-mymind-is-the-visual-inspiration-tool-designers-have-been-crying-out-for/)). Its weaknesses are "No import" and "No sharing" ([Wonder Tools](https://wondertools.substack.com/p/mymind2)).
- **Eagle**: Local library, one-time price, keeps the source URL: "one time purchase price, amazing software design, extensions, and more" ([HN, 2025-05](https://news.ycombinator.com/item?id=43860045)).
- **PureRef**: Simple and finished: "it's pretty much done, so I'm not too worried it's not being maintained" ([HN](https://news.ycombinator.com/item?id=34983594)). One user wants an open file format.
- **Savee**: No algorithm, and related items are "contextual, not behavioral" ([Webfolio](https://www.webfolio.to/articles/savee-the-ad-free-design-inspiration-hub)).
- **Capture One Match Look**: The result is built from ordinary sliders that you can see and refine: "All transferred corrections are displayed and can be further refined." ([Adobe Community](https://community.adobe.com/feature-requests-676/p-match-look-feature-666037)). It has four groups you can switch (Normalize, Light and Contrast, Color Adjust, Color Tone) and an impact amount, and the result can go on a layer with its own opacity ([Phoblographer](https://www.thephoblographer.com/2024/10/23/capture-one-16-5-0-beta-1-review-is-this-the-end-of-presets/), [Alex on RAW](https://alexonraw.com/?p=8660)).
- **Lightroom**: Reference View shows two photos side by side, and presets have an Amount slider. An Adobe staffer: "since it is a Lightroom preset, it is tunable using the Amount slider to 0% -200%" ([Adobe Community](https://community.adobe.com/questions-680/lightroom-needs-a-cyan-filter-for-darker-skin-tones-927931)).
- **Imagen**: Carries a correction across a series relative to each photo, and explains what it did: "in relative terms, each image keeping its starting point" and "it acts first, then explains" ([Phototrend, 2026-11](https://phototrend.fr/en/2026/11/imagen-ai-review/)).
- **Retouch4me Color Match**: Separate Blend, Luminance and Color amounts, plus LUT export ([Fstoppers](https://fstoppers.com/reviews/color-match-any-image-using-simple-yet-effective-plugin-639845), [DPS](https://digital-photography-school.com/retouch4me-color-match-review/)).
- **Image2LUT**: Sliders that protect skin and contrast: "preserve the original ones" and "Protect Contrasts" ([Fstoppers, 2018](https://fstoppers.com/post-production/fstoppers-reviews-image2lut-quick-and-easy-way-color-match-pictures-276290)).
- **3D LUT Creator**: Rated the strongest at colour by the same reviewer: "3D LUT Creator is the best tool of the three when it comes to color work" (same Fstoppers review).
- **Photoshop Match Color**: Already installed for most users, but described as "a kind of hit or miss feature" ([Adobe Community](https://community.adobe.com/questions-675/match-color-feature-in-lr-like-ps-952365)).
- **Not covered in this round**: Luminar Neo, Color.io, Dehancer, RNI, Evoto (its reviews are about retouching, not look matching), Neurapix (review pages answered 403), Milanote (G2 and Capterra answered 403), and Photoshop Neural Filters (I found no independent review, and Adobe's help page answered 403). No quotes are claimed for these.

---

## Asked for by name

Vote counts are as shown next to each request on 2026-12-06.

| Request | Where | Votes (views) |
|---|---|---|
| Paired eyedroppers on reference and active photo, with RGB (and HEX/Lab in a reply) side by side | [Adobe, Lightroom Classic](https://community.adobe.com/feature-requests-676/ability-to-set-linked-eyedroppers-while-using-the-reference-view-666168) | 13 (574) |
| Copy RGB values or skin tone from a reference image in Lightroom (cloud) | [Adobe, Lightroom cloud](https://community.adobe.com/feature-requests-681/p-combination-of-skin-tone-with-other-photos-or-reference-image-660597) | 19 (640) |
| A Match Look feature in Lightroom, like Capture One's | [Adobe, Lightroom Classic](https://community.adobe.com/feature-requests-676/p-match-look-feature-666037) | 12 (3079) |
| A Color Match tool, like Premiere Pro's | [Adobe, Lightroom Classic](https://community.adobe.com/feature-requests-676/p-color-match-tool-in-adobe-lightroom-like-in-premiere-pro-666160) | 4 (440) |
| Match a set of photos to a chosen reference shot | [Adobe, Lightroom Classic](https://community.adobe.com/feature-requests-676/p-equalise-photos-in-a-panorama-tool-to-match-all-to-the-chosen-reference-shot-1554748) | 2 (92) |
| Match Look should analyse curve shape, "where your shadows and highlights begin, how steep they curve" | [Capture One ideas](https://captureone.ideas.aha.io/ideas/FR-I-2239) | 1 (the product manager says curves are already used) |
| A cyan filter and colour readout for darker skin | [Adobe, Lightroom cloud](https://community.adobe.com/questions-680/lightroom-needs-a-cyan-filter-for-darker-skin-tones-927931) | thread, 1058 views |
| A "No AI" filter on Pinterest | [HN](https://news.ycombinator.com/item?id=44607088), [Futurism](https://futurism.com/pinterest-ai-slop) | no board |
| First-pinned timestamps on pins | [HN](https://news.ycombinator.com/item?id=47122239) | no board |
| A way to opt out of, or verify against, false "AI modified" labels | [Pinterest Business Community](https://community.pinterest.biz/t/ai-modified-labels-are-harming-real-illustrators-i-need-help-and-answers/33108) | 23 likes on the thread (667 views) |
| An open board file format | [HN on PureRef](https://news.ycombinator.com/item?id=34983735) | no board |

---

## Ideas for Colour Archive

All of these keep to the existing constraints: single user, local, no login or cloud, dark UI, few words.

1. **What-changed lines under every match** (`explain_and_learn`, `match_is_approximate`). Show the 3–5 biggest moves in a few words each, ordered by how much they change the picture (for example `Warmer highlights`, `Blacks lifted`, `Grain +`). Tapping a line switches that move on and off in the live preview, so the user learns which settings matter. This answers the black-box complaint and the user who asked whether a look comes from hue and saturation or from exposure and white balance.
2. **Match by group: Colour, Light, Texture** (`partial_matching`). Three switches beside the faithful↔restrained slider. By default, exposure and white balance carry over as relative shifts, not copied values. This draws on Capture One's four groups, the user who ripples a look "but ignoring contrast", and the Imagen preset that copied white balance and exposure.
3. **Skin guard** (`skin_tones`). When skin is found in the user's photo, limit hue and saturation shifts in that range, and add a small corner note: `Skin kept`. The switch sits under Light. This is backed by six quotes on orange or desaturated skin and by Image2LUT's protect-skin slider.
4. **Reference fit, with a better reference suggested** (`presets_dont_transfer`, `match_is_approximate`). Compare the tonal spread and light of the reference with the photo, and give one word: `Close` or `Different light`. When the fit is poor, offer the three references on the user's own board with the nearest light. *Beyond what these tools do:* none of them checks the reference first or picks a better one from your own board.
5. **Paired sample points** (`compare_with_reference`). Tap a spot on the reference and then a spot on your photo, and the pair's values show in the corner. Up to three pairs. This copies the 13-vote Lightroom request directly, and the 19-vote cloud request asks for much the same.
6. **Provenance on every reference card, read locally** (`credit_and_source`, `ai_flood_authenticity`). Store the source URL, the date first saved, and the photographer, marked confirmed or inferred. If the file carries EXIF or Content Credentials (C2PA), read them on the Mac and show a quiet badge: `Shot 2019` or `Camera-signed`. Add a filter for `Before 2022`. *Beyond what these tools do:* Cosmos guesses with AI detection, but none of these tools reads C2PA or capture dates offline to tell users what is real.
7. **A board is a plain folder** (`own_private_library`). Keep the original files plus one small JSON sidecar per image (source, credit, notes), and accept a Pinterest or Are.na export as import. This answers "take all my references with me", the request for an open PureRef format, and mymind's "No import".
8. **Keep or forget** (`clutter`, `poor_image_quality`). Shows 12 random references, each with Keep or Forget. Low-resolution or recompressed copies are flagged when the board holds a better one.
9. **Strength starts from the subject** (`strength_control`). When a face is present, the faithful↔restrained slider starts toward restrained; for landscapes it starts toward faithful. A small number shows where it sits. This follows Alex on RAW's portrait and landscape advice and DPS dialling back Blend.
10. **Nearest in my archive, and match a chapter** (`group_by_look`, `presets_dont_transfer`). For any reference, show the user's own photos that are already closest in colour and light, so a match starts from a photo that suits it. Then apply the look to a whole chapter as relative moves that keep each photo's starting point, as Imagen's assistant does for a series. *Beyond what these tools do:* mymind and Savee only look within saved inspiration, not across your own work.

---

## Unreachable

Each of these answered 403, timed out, or showed a wall. Nothing was guessed from them.
- https://www.fredmiranda.com/forum/topic/1938822/ (403)
- https://www.l-camera-forum.com/topic/414748-capture-one-introduces-match-look-literally-a-game-changer (403)
- https://support.captureone.com/hc/de/community/posts/22949827057949-Match-Look-question (403)
- https://support.captureone.com/hc/de/community/posts/22653824754333-Match-Look-Took-results (403)
- https://support.captureone.com/hc/de/community/posts/23309278723997-Match-Look-and-Black-skin-tones-corporate-headshot-setups (403)
- https://www.dpreview.com/forums/thread/4779349 (403)
- https://petapixel.com/2026/09/29/imagens-new-intelligent-studio-aims-to-rethink-how-photographers-edit/ (403)
- https://petapixel.com/2025/01/23/designers-complain-ai-is-making-stock-photo-websites-unusable/ (403)
- https://petapixel.com/2025/08/07/ai-is-ruining-nature-photography-on-facebook/ (403)
- https://shotkit.com/imagen-ai-review/ (403)
- https://helpx.adobe.com/photoshop/desktop/effects-filters/neural-filters/neural-filters-known-limitations.html (403)
- https://www.producthunt.com/products/retouch4me-color-match/reviews (403)
- https://www.trustpilot.com/review/eagle.cool and ?page=2 (403)
- https://www.ephotozine.com/article/neurapix-review-36964 (403)
- https://www.ephotozine.com/article/new-neurapix-feature--manually-adjust-smartpresets-37356 (403)
- https://photographylife.com/videos/can-you-memorize-how-this-photo-was-edited (403)
- https://www.capterra.com/p/165790/Milanote/reviews/ (403)
- https://www.g2.com/products/milanote/reviews (403)
- https://blog.saner.ai/mymind-reviews (no response)
- https://aftermath.site/pinterest-sucks-now-ai/ (paywall: subscribers only)
- https://learn.zoner.com/like-the-style-of-someone-elses-photo-try-imitating-it/ (bot check)
- https://publicinfrastructure.org/podcast/40-arena (protected blog)
- https://www.archdaily.com/867900/arena-online-tool-for-contextualizing-the-internet-useful-to-architects-urbanists-designers (subscriber access, only the intro showed)
- Reddit: not tried, as instructed.

---

## Sample

93 rows from 46 distinct pages. 63 rows are dated December 2023 or later, and 10 are undated (vendor documentation, Stack Exchange answers, one educator blog).

| Source type | Rows |
|---|---|
| Photography writers and reviews (Phoblographer, Fstoppers, Digital Photography School, SLR Lounge, Phototrend, Alex on RAW) | 26 |
| Vendor forums and feature boards (Adobe Community, Capture One ideas, Pinterest Business Community) | 25 |
| Tech and design journalism (404 Media, Futurism, Creative Bloq, TechRadar, Creative Boom, Wonder Tools, Webfolio, CTM) | 24 |
| Hacker News | 12 |
| Stack Exchange answers (via Unique Photo) | 3 |
| Vendor documentation (Cosmos) | 2 |
| UX research (NN/g) | 1 |

By kind: 31 hate, 27 praise, 14 missing, 14 principle, 7 unsolved.
