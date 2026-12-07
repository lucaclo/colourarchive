# Round 18: after, measured the same way as baseline.md

Same throwaway archive (110 photos), dev server, headless Chromium. `npm run feel` is the
standing check (scripts/feel.ts). Raw: `node_modules/.cache/r18/q*.json`, `after-hover.json`,
`node_modules/.cache/feel/latest.json`.

## Every page (Q1–Q7)
| | before | after | how |
| --- | --- | --- | --- |
| Double press does the work twice, desk | 4 of 4 (Save 2 downloads, Zine PDF 2, Zine JPG 2, Book Share 2 tabs) | 0 of 4 | `feel twice`, same probe run with the guard switched off for the before |
| Double press, phone | 4 of 4 (Save 2, PDF 2, JPG 2, Share 2) | 0 of 4 | same |
| Feedback sent twice with one key (lost reply, Send again) | 2 notes kept | 1 note kept (second answer 200 with the first id) | two POSTs to the throwaway |
| Tab stops outside the open photo viewer | 126 of 139 | 0 of 13 | `feel keys` |
| Space on a focused photo | opens and starts the slideshow | opens only | `feel space` |
| Inspiration: focus stops with no visible focus / hidden under the tab bar | 1 / 3 | 0 / 0 | `feel keys` |
| Phone targets under 36 px | 13 (Archive 12, Scout grabber 81×16) | 8 (Archive's chapter colours only) | `feel targets` |
| Phone targets under 24 px (WCAG 2.5.8) | 0 | 0 | same |
| Hover styles that also fire on touch | 200 of 217 | 0 of 217 | `feel hover`, CSSOM of each page |
| Slow work: button disabled, focus lost | 25 sites | 9 left on purpose (selects, final states, a starting state) | grep + builder table |
| Busy look | pulse from the first frame | nothing under 1 s, then a ring in place of the label, size kept (286×44 both) | screenshot at 0.4 s and 1.3 s |
| Zine Download PDF pressed by keyboard, CPU slowed 20× | focus dropped to the page (disabled) | focus stays on the button throughout | Playwright |
| Status notes read aloud when they appear | depends on the note (hidden live regions are often silent) | repeated once in an always-present live region | Playwright: shown note → announcer text |

The 8 phone targets left under 36 are chapter colours on the Archive's cover strip (24×45)
and foot strip (24–33 × 36). Their width is set by the chapter's photo count, and 12
chapters can't each be 36 px wide across a phone. They pass WCAG's 24 px minimum, and a
finger can now slide along the foot strip, jumping chapter by chapter as an index list does.

Not changed: the "already" card's distances (Inspiration) still show only on hover. On touch,
a tap opens the photo, and VoiceOver reads the distances as the card's label.

## Inspiration and Style Match
| | before | after | how |
| --- | --- | --- | --- |
| Switch one move off (Light, Colour Grading, Saturation, Mixer, Point Color, Effects, each mask) (I1) | not possible: the whole preset or nothing | each move has its own switch; it leaves the preview and the downloaded .xmp, and comes back exactly | Playwright: Light off changes the preview, the .xmp Exposure2012 goes +0.30 → +0.00 and the tone curve is dropped, back on restores the preview pixel for pixel; focus stays on the switch |
| Where a reference came from and when (I5) | the credit only | "flickr.com · Saved Jul 2026 · Shot 2019" under the credit (no shot year for film) | `provenance.test.ts`, shot |
| Does this reference suit this photo? (I3) | not said | "Close light" or "Different light · the reference is brighter/darker/harder/softer" before the numbers; when different, up to 3 references from your board in nearer light, each a 44 px button that rematches the same photo | `light-fit.test.ts`; Playwright: a different-light pair showed 3 suggestions, and pressing the first by keyboard rematched to "Close light" |

How the light limits were set (`BENCH_ROWS=… npm run match:bench`, 16 real pairs, a small sample).
Distance ≤ 1 means within both limits: key 0.16 and spread ×1.5.

| real pairs | n | refined ΔE mean | median | tone error, levels |
| --- | --- | --- | --- | --- |
| Close light (distance ≤ 1) | 8 | 3.86 | 3.52 | 9.6 |
| Different light (distance > 1) | 8 | 5.29 | 4.68 | 18.2 |

There is a counter-example: one "darker" pair still refined to 1.04. That is why it is a word and three
suggestions, not a block. Bench unchanged by this round's Match work: synthetic 1.95, real 4.43.

## Archive
| | before | after | how |
| --- | --- | --- | --- |
| Search made only of facts ("2025", "film", "august", "sony"): time to settle after typing ends (A1) | 784–793 ms | 0 ms | `search.mts`, desk, same 9 queries as before-search.json |
| Search with words left over ("sea", "night", "red car") | 784–834 ms | 290–335 ms | same: the 350 ms wait stays only for picture search |
| Facts read from a query | one line of text | removable pieces ("2025 ×", "Film ×"), then "looks like: sea"; Backspace on a piece removes it | shots a1-tray-*.png |
| Weak picture matches | shown as matches | count reads "Closest N" when the best is below 0.021 (checked by eye on 27 queries; one archive) | textSearch.test.ts |
| Details and caption: chapter, date, camera, lens (A2) | text | each searches that fact in one press | Playwright: SONY ILCE-7CM2 → 53 photos; the date → "March × 2023 × 3" |
| Ways back into old work (A3) | none | **This day** (hidden today: no photo within a week of 7 Dec) and **Not seen lately** (24) in the brand menu, opening in place in 59–78 ms at desk, iPad and phone | `a3.mts`: opening a photo writes the record; after a reload it has left the list; Back returns to the Archive |
| Seeing the archive by time (A4) | Year bars, counts only | **By month** in Insights: 9 bands of each month's colours; a press shows that month | `colour-calendar.test.ts` (7); `a4.mts` at desk and phone: printed count = Archive count on 3 bands, via Enter, Space and a press; bands 30 px desk, 36 px phone; Tab reaches 9 of 9 |

## Book and Zine
| | before | after | how |
| --- | --- | --- | --- |
| Filling a zine page beside a filled one (B3) | the whole book in chapter order | **With the facing page** first: 3 close in colour, 1 rhyme; shown 51–56 ms after the picker opens | `b3.mts` at desk, iPad, phone; a used photo is never offered again |
| Printer that can't reach the edge (B2) | full-bleed photos clipped by the printer | test sheet (mm rulers off each edge) and four numbers kept per device; edge pages laid out again inside them | `b2.mts`: test sheet PDF 104 KB; inputs 44 px desk, 36 px phone; kept after reload; sheet preview shot b2-sheet-edges.png |

## Scout
| | before | after | how |
| --- | --- | --- | --- |
| When the sun is on the pin (S1) | "In sun" now, and the next change | "Sun here 05:48–20:28", with ticks on the time bar at the first and last direct sun | `s1.mts`: tick minutes = label minutes at desk and phone |
| Arrow keys near sunrise (S5) | 1-minute steps | 1-minute steps, unchanged; stops on key moments matter only once a coarser step is chosen | same probe: lands on sunrise 05:33 |
| Mist at dawn, models that disagree (S3) | not said | **Mist** mark (a level line) and **Unsure** (a dashed ring in place of the verdict) in the week of sky | `sky-week.test.ts`; live London week: 1 mist day (Sat 12 Dec); mocked split: Tue and Wed read "sunrise unsure, the forecasts disagree"; 19 of 168 London hours have the two models 50+ points apart |
| Shadows from guessed heights (S2) | drawn like measured ones | hatched (8 px diagonal); the tile adds "Estimated shade" or "Heights estimated" | `shadow-layer.test.ts` (estimated carries negated darkness); shot: hatched tree shadows beside solid recorded ones; tile read "In sun / Estimated shade / Sun here 08:18–15:27"; S1 probe still passes |

## Add & remove
| | before | after | how |
| --- | --- | --- | --- |
| Six JPEGs (20.4 MB) dropped: first tile on screen (U1) | 7.1 s (after every upload finished) | 2 ms; each picture within 228 ms | Playwright, throwaway |
| "Sending" shown while the Mac is already processing | stuck for 7 s | "Processing on your Mac" at 112 ms | same |
| All six in the archive | about 14 s | about 14 s | same: the server's work is unchanged |
| Taking a bad frame out after adding a batch (U2) | open each, then Remove | **Review**: ↓ (swipe down) puts it Out to Removed and moves on; Z or ⌘Z brings the whole run back | `round18-review.e2e.ts` 4 of 4 on three runs: desk and phone ↓ ↓ then Z, iPad swipe, a failed Restore stays Out with a corner note; throwaway back at 110 |
| A file already in, under another name (U3) | "Already in the archive" | "Already in: DSC06225", linked to that photo | `ingest-batch.test.ts`; `round18-dupes.e2e.ts`: count stays at 110 |
| A RAW dropped with its JPEG (U3) | "Camera RAW isn't supported", counted as not added | "With DSC06225", counted neither way; refused with its JPEG if the JPEG fails | `raw-formats.test.ts`; same e2e: "1 added · 1 not added" for JPEG + its RAW + a lone RAW; "2 not added" for a broken JPEG + its RAW |
| Count after adding one photo | +2 (the sending tile was counted) | +1 | found by the U3 e2e |
