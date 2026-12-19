# Round 20: fine details

Asked 2026-12-19: "the best UI details that make an app look fine tuned and detailed", from
Luca's list, research and the HIG, without cluttering the screen. Demo with every detail working
beside today's behaviour: `details-demo.html` (artifact "Fine details"). Luca chose all twelve
demo details plus the smaller ones (D13), sound included (off by default). His list added L1–L7.

The reference implementation for D1–D12 is the demo page's own script: port it, don't copy its
markup. Everything here is motion and polish: every item has a Reduce Motion answer, nothing
moves on page load, and nothing new is written on the screen (decisions: minimal text).

## Batch A: pointer and keyboard (Mac)
- **D1 Ring wraps its target.** Pages where the ring is the pointer (`ring-pointer`): over a
  button, link, segment, tab or chip the ring becomes that control's rounded rect (inflate 4 px,
  radius = control's radius + 4, capped at height/2 + 4), filled at 14% paper, no border, and
  leans up to 3 px (x) / 1.8 px (y) toward the pointer; the control itself leans 1.5 px / 1 px
  (`translate`, never `transform`, which press.ts and others own). Over a photo (`.frame`, board
  pictures, Book tiles) it becomes viewfinder corners (38 × 30, 9 px L-marks, 1.5 px, centre dot).
  Free: the 26 px ring as now. Snap between targets on `--spring-move` 300 ms; size changes on
  the same spring; free movement follows the pointer exactly (no lag). Press: scale 0.94.
  Large targets (wider than 320 px or taller than 120 px, e.g. list rows, the cover) keep the
  plain ring. Reduce Motion: no lean, no travel; shape changes by fading.
- **D4 Focus glides.** One `.focus-glide` element follows `:focus-visible` targets (inflate 3 px,
  the target's radius + 3, 2 px paper line), gliding on `--spring-move` 340 ms between targets,
  fading in place on the first. Keyboard only. Hidden inside open `<dialog>`s that it can't reach
  (top layer): those keep their own outlines. Elements with their own inset ring (`.frame`
  `outline-offset: -4px`) keep theirs. Reduce Motion: jumps.
- **D10 Names on hover.** Icon-only buttons with a `title` or `aria-label` (viewer tools, Scout's
  icon row, the Book head on a phone width, tab bar on its compact state) get a small paper label
  under them after 500 ms; while warm (left one less than 400 ms ago) the next shows at once, no
  animation. Removes the `title` while the custom label is in charge so the browser's own doesn't
  double up; `aria-label` stays. Hover devices only. Never over the photo in the viewer: placed
  below the tool band.
- **D13 (Mac part):** the ring fades while typing (keydown in a text field) until the mouse
  moves; ⌘K opens in the same frame (no popIn); a still pointer doesn't move ⌘K's selection
  (only `pointermove` with movement); the chosen row in a menu (brand menu, Chapter, Genres)
  blinks once (~70 ms off, back) before the menu closes; nothing springs while the window is
  being resized (`html.resizing` for 150 ms after the last resize).

## Batch B: feedback and numbers
- **D2 Counts roll.** A `roll(el, n)` helper: each digit a column that turns to its value on
  `--spring-move` 620 ms, staggered 40 ms right to left; columns that appear or go collapse their
  width. Only counts that change while watched: the cover kicker's count, chapter counts and the
  search tray's count when filters or search change, Add & remove's count, the Book's "114 of
  117", Removed N. Never on load. Screen readers get the plain number (`aria-hidden` digits plus
  a visually hidden copy). Reduce Motion: swap.
- **D3 Undo with a fuse, swipe away (L6).** `.undo-bar` rises in (14 px, 0.97 → 1, `--spring-move`
  480 ms) and leaves in 150 ms (6 px down, fade). A 1.5 px hairline along its foot burns down over
  `UNDO_MS`; the clock pauses on hover, on focus inside, and while the page is hidden. On touch
  it can be swiped down to dismiss (past 24 px or 0.11 px/ms). The corner notes
  (quiet errors) swipe away the same way.
- **D7 Done where you pressed (with L2 for Copy).** Copy link, Copy plan, Save image (Scout's
  share menu), Save and Share in the viewer, Share on the Book: the icon cross-scales into a tick
  that draws (stroke-dashoffset 320 ms) and the word changes to what happened ("Copied",
  "Saved"), back after 1.8 s. Where a pill said it before, the pill goes. A failure keeps the
  quiet corner note.
- **D6 Edges fade where there's more.** Sideways rows (Photographers, the zine's page strip,
  phone filter rows, any `overflow-x: auto` row of chips) get a 36 px mask on the side with more,
  none at the ends. One helper sets `--edge-l`/`--edge-r` from scroll position, plus
  `animation-timeline: scroll(self inline)` where supported.
- **L2 Play ↔ pause morph** in the viewer: the triangle's two halves become the two bars
  (one SVG, `d` paths of equal point count, 220 ms). Reduce Motion: swap.

## Batch C: phone, type, the Mac window, sound, list items
- **D5 Tab bar.** The current tab's icon is the filled variant (shapes in `TabBar.astro`), with a
  1.12 scale give on change. Tapping the current tab: if scrolled, smooth scroll to top
  (`auto` under Reduce Motion) and no navigation; at the top, nothing. On the Archive with an
  album open, at the top, it goes to All photos as today.
- **D8 Haptics.** `lib/ui/haptics.ts`: `tick()`; Android `navigator.vibrate(8)`, iPhone the
  `<input type="checkbox" switch>` label click (iOS 18+; may be closed in a later iOS, so
  nothing depends on it). Fired on: a segment change, Scout's sheet settling at a detent, Scout's
  time bar crossing sunrise, golden hour start/end, noon and sunset (with a 7-minute soft detent
  that holds the bar on the moment), Review's Out, a switch toggled (L1), Undo. Never on scroll.
  Touch devices only.
- **D9 Type.** `text-wrap: balance` on titles (page heads, chapter titles, sheet heads);
  `text-wrap: pretty` on notes, captions, Match words, Scout notes; `hanging-punctuation: first
  last` on Fraunces quotes and notes; `font-variant-numeric: oldstyle-nums proportional-nums`
  inside Fraunces running text (cover kicker, chapter index, notebook labels), never in data;
  `::selection` amber at 45% (`--sel`); `caret-color` and `accent-color` the same amber;
  EXIF lines use ƒ, a narrow no-break space before units (1/250 s, 35 mm), × for dimensions,
  U+2212 for negative EV.
- **D11 The Mac window.** `titleBarStyle: 'hiddenInset'` with `trafficLightPosition` centred on
  the top bar's first row; pages served to the Mac app (`ColourArchiveMac/` in the user agent)
  get `html.mac-app`, which pads the first row's start by the lights' width (76 px) and marks the
  bar's empty strip `-webkit-app-region: drag` (controls `no-drag`). Pages without a top bar (Scout's
  full map, the viewer) keep a 28 px drag strip at the top. Full screen: no padding.
- **D12 Sound.** `lib/ui/sound.ts`, Web Audio, no files: a shutter (two band-passed noise bursts,
  3.2 kHz then 1.8 kHz 55 ms later) for things kept for good: photos added, a book or zine PDF
  saved, a moving photo made, an album made. Off by default; ⌘K "Sounds on/off" and the Mac app's
  View menu; kept per device. Never on taps or navigation.
- **D13 Small things.** `-webkit-tap-highlight-color: transparent`; `touch-action: manipulation`
  on controls; `user-select: none` on control labels only (never captions, EXIF, notes);
  `scrollbar-gutter: stable` on the document; a broken `<img>` hides and leaves its placeholder.
- **L1 Spring switches.** `input.switch` knob widens 4 px while pressed, travels on
  `--spring-press`, and ticks (D8).
- **L3 Popovers from their button.** Every popover and menu sets `transform-origin` to the side
  of its trigger (Genres, colour filter, Chapter, More, Scout's layers and share, Book's menus).
- **L4 Hairlines.** On 2× screens the rules (`--hair`, `--rule`, separators, glass edges drawn as
  borders) are 0.5 px.
- **L5 Scrubbers.** Scout's time bar, `input.range` and the moving-photo trim grow 4 → 8 px
  thick (track) while hovered or held, the thumb 1.15×, on `--spring-press`.
- **L7 Squircles.** `corner-shape: squircle` on cards, sheets, popovers, tiles and the tab-bar
  capsule's inner rects where radius ≤ 22 px; pills stay round. Chromium (the Mac app) only;
  Safari keeps round corners.

## Left out from the list, and why
Ambient colour glows (colour that isn't in a photograph), bento grids (no dashboard screen),
skeleton shimmer (photos already arrive on their own colour and develop in), text gradients on
titles (a template tell), scaling the page behind a sheet (a transform on the page breaks its
fixed bars).

## Checks for every batch
`npm test`, `npm run check`, `npm run lint` (no new warnings), `CI=true npm run build`, headless
Playwright shots of each detail in its state, `npm run a11y`, Reduce Motion shots, the existing
e2e for the pages touched three runs in a row, and 1440 + 402 px widths.
