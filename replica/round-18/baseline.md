# Round 18 baseline: the app as it was on main c0863a5 (2026-12-06)

Throwaway archive (110 photos, 14 references), dev server, headless Chromium (metal).
Probes: `research/probe.mts` (press, keys, targets), `research/area.mts`, `research/search.mts`.
Raw results: `node_modules/.cache/r18/before-*.json`.

## Every press (158 controls on the desk, 122 on the phone, 7 pages)
| | desk | phone |
| --- | --- | --- |
| Event time, median / worst | 48 / 112 ms | 48 / 128 ms (Scout, Eye level) |
| First visible change, median | 1 ms | 4 ms |
| Presses over 100 ms to a visible change | 0 | 0 |
| A double press does the work twice | 4: Save in the viewer (2 downloads), Zine Download PDF (2), Zine JPG (2), Book Share (2 device pings) | (not tested) |
| The page's own tab, pressed | nothing | nothing |

Speed is fine. What fails the bar is "done twice".

## Keyboard (Tab through each page, focused vs unfocused pixels compared)
| page | stops | no visible focus | hidden under something | outside the open overlay |
| --- | --- | --- | --- | --- |
| Archive | 140 | 0 | 0 | |
| Photo viewer open | 139 | 120 | 120 | **126** (Tab walks out past Close into the tab bar and the page behind) |
| Inspiration | 88 | 1 (a photographer chip) | 3 | |
| Add & remove, Book, Zine, Scout | 140, 140, 38, 45 | 0 | 0 | |

Space on a focused photo opens it **and** starts the slideshow (one key, two actions).
Three ArrowRights 50 ms apart move three photos (nothing swallowed).

## Phone targets (effective hit area, `::after` included)
Archive: 12 controls under the app's 36 px floor (the colour strip: segments 24×26, "Jump to" 24×45).
Scout: the sheet grabber 81×16. Every other page: none under 36.

## Per area
| | result |
| --- | --- |
| Archive search, desk: results after the last keystroke | ~785 ms for every query (350 ms wait + layout), facts included ("2025", "film") |
| Archive search, misses | "red car", "portrait of a dog": "Nothing in the archive looks like …" (honest) |
| Archive scroll, 24 wheel steps | desk 0 frames over 33 ms (worst 19 ms); phone worst 33 ms |
| Load (dev server, relative only) | every page's largest paint under 0.5 s; Scout map ready 3.3 s desk, 1.6 s phone |
| Style Match bench, synthetic (24) | ΔE mean 1.95, median 1.45, tone 6.78 levels |
| Style Match bench, real (16) | ΔE mean 4.43, median 4.48, tone 13.53 levels; ~350 ms per match |

Screens: `node_modules/.cache/r18/shots-before/` (7 pages × desk, iPad, phone).
