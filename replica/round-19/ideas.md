# Round 19 ideas: more like the moving cover

Started from Luca's ask on 8 Dec: "if there is a video as the cover of an album, the subject
hides the title, and as it moves the title is uncovered". That's built, along with
the cover at 60 fps (#208 and the `cover-smooth-albums` branch). These are more ideas in the same
spirit. Each one reuses the three tools that work now:

- **Lift the subject** (Apple Vision on the Mac, `mask` in `lib/motion/cover.ts`): a mask per
  photo or per frame, in about 15 ms a frame at 1920 px.
- **Make frames** (VideoToolbox frame-rate conversion, `frames`): 25 fps to 60 in 7 s for a 7 s
  loop, and the loop still joins.
- **Draw in layers** (`lib/ui/cover-motion.ts`): one video drawn under the text and the subject
  drawn again above it, with the same scrim.

They're grouped by where they show. Each has what you'd see, how it works, what it costs, and
the check that says it's done. The three I'd build first are at the end.

---

## A. Titles and covers

### A1. The still photo behind its title too
**You see:** a photo (not a video) picked as a cover puts its title behind the subject, like
the iPhone lock screen. The subject sits over "Colour Archive", and the rest of the title
reads around it.
**How:** the helper's `mask` runs on the still once (one frame), saved as `<id>-cover-mask.png`
beside its AVIFs. The cover draws the photo's subject into the same front canvas
(`cover-motion.ts`), from the image and the mask instead of the video. Covers you've already
picked get one the first time they show, as video covers do now.
**Rule:** like video covers, no cut-out when the subject covers more than half the photo, or
the title would be lost. Under Reduce Motion it stays: nothing moves.
**Cost:** small. The front layer exists; it needs a texture from an `<img>` and a PNG.
**Done when:** a shot of a picked still with a person shows the title behind them; a facade
photo shows the title in front.

### A2. Tilt and scroll depth
**You see:** on the phone, tilting it moves the subject a few pixels against the title and the
background, so the cover has depth. On the Mac, scrolling down does the same as the cover
leaves.
**How:** builds on A1 (or a video cover). The front canvas gets a small offset from
`deviceorientation` (iPhone asks once; behind a tap on the cover) or from scroll position. The
gap left behind the subject is filled by drawing the subject's own edge slightly wider in the
back layer (no inpainting needed for 4–8 px).
**Cost:** medium. iOS motion permission, plus Reduce Motion turning it off.
**Done when:** with a set tilt in a Playwright context, the subject moves 6 px against the title
and nothing tears at its edge.

### A3. The title changes while it's hidden
**You see:** as the tram passes over "Colour Archive", the words behind it become "113
photographs", then back to the title on the next pass. A change you never see happen.
**How:** the cover already knows, per frame, how much of the title box the subject covers
(read the mask under the `h1`'s box once, when the cover video is made: a list of frame numbers
where it's over 90% covered). Swap the text on those frames. Only on covers with a subject that
fully crosses the title.
**Cost:** small once A1 or the video cover is in. Needs a per-cover "covered frames" list in
`motion.cover`.
**Done when:** a frame-by-frame record of the cover shows the text change only on covered
frames.

### A4. Scroll scrubs the cover
**You see:** the moving cover stands still until you scroll; scrolling plays it forwards, so the
tram drives across as you go down to the chapters.
**How:** the 60 fps cover file, encoded with a keyframe every 4 frames so seeking is quick. Scroll
position maps to `currentTime`, and frames are drawn on `seeked` with `requestVideoFrameCallback`.
An option in the Cover picker ("Plays as you scroll"), off by default.
**Cost:** medium. Seeking costs differ by browser; Safari on the iPhone needs checking first.
**Done when:** a scroll of 300 px moves the video by a set time, and frame times show no stalls
over 50 ms.

### A5. Chapter openers with a figure
**You see:** each colour chapter's opener (the 55vh title page) shows the chapter's strongest
subject cut out, standing over the chapter's colour, with the chapter name behind it.
**How:** `mask` on each chapter's best-scored photo with a subject (most of the frame covered
by one subject, under half). The opener stays its own colour; the figure is an AVIF with
transparency made on the Mac. Choosing which photo: the first in the chapter with a
subject, or one picked by hand from the chapter's ⋯ menu.
**Cost:** medium. A design call: the openers are deliberately plain colour (decisions:
"55vh chapter openers"). Needs Luca's yes before building.
**Done when:** a shot of three openers shows the figures, and a chapter with no subject shows the
plain opener as now.

---

## B. Moving photos

### B1. Every moving photo at 60 fps
**You see:** loops in the chapters and the viewer move as smoothly as the cover, not only the
cover.
**How:** the same `frames` step after each loop is made (the maker and a restore), for the 960
and 1920 loops. The existing loops are redone on first sight or by `npm run check:photos --fix`.
**Cost:** small in code. Files grow by about 1.6×, and making a moving photo takes ~10 s longer.
**Done when:** `ffprobe` on a new loop says 60/1, and the 6-at-a-time grid still plays at 60 on
the Mac (frame times in Playwright).

### B2. Slow motion
**You see:** in the maker, a "Slow" switch beside the loop length. The loop plays at half speed,
still smooth.
**How:** `frames` at twice the rate, then the result tagged at the normal rate: 2× the frames,
½ the speed. The 8 s loop limit counts the slowed length.
**Cost:** small, on top of B1.
**Done when:** a 2 s pick makes a 4 s loop with no repeated frames (frame hashes differ).

### B3. Brush the subject for me
**You see:** in the maker, a "Subject" button fills the brush with the moving subject, from
Vision. You touch up the edges by hand. "Everything but the subject" freezes the person and moves
the world.
**How:** `mask` on the proxy's still frame (the maker already has it), returned as the brush
layer the maker paints into (`lib/ui/motion-maker.ts`). The inverse is the same mask, negated.
**Cost:** small to medium. A new route that runs `mask` on one frame.
**Done when:** a Playwright run presses Subject on the test clip and the brush covers the tram
within a few pixels.

### B4. Breathing stills
**You see:** a picked still cover slowly pushes in (a few percent over 20 s) and drifts, centred on
its subject so faces never leave the frame. A still that feels alive without being a video.
**How:** the subject mask's centre (A1) sets where the push-in heads. CSS transform on the
cover photo, eased; off under Reduce Motion. With A1, the subject layer moves with it.
**Cost:** small.
**Done when:** after 20 s, the subject's centre in a shot is within 5% of where the mask says it
should be.

---

## C. Book and zine

### C1. Captions where the subject isn't
**You see:** in the zine and the Book, a caption or title over a photo goes in the emptiest part
of it (sky, wall), never across a face.
**How:** `mask` per photo when it's put on a page; the layout picks the corner with the least
mask under the caption's box. Saved with the page, so printing doesn't depend on the Mac.
**Cost:** medium. The zine's layout code (`/book/zine`) and the Book's page builder both need a
"caption box" input.
**Done when:** for a test set of portraits, no caption box overlaps more than 5% of the mask.

### C2. Cut-outs for the zine
**You see:** in the zine maker, any photo can be dropped as a cut-out: the subject without its
background, to collage over another page (the dirtylittlezine look).
**How:** `mask` on the photo, a PNG with transparency at print size, kept with the zine. It drags
like the zine's other pieces.
**Cost:** medium (the zine's piece model and PDF export need transparency).
**Done when:** an exported PDF page shows a cut-out over another photo, with a clean edge at
300 dpi.

### C3. Breaking the frame
**You see:** in the digital Book (not print), a photo's subject steps out over the white margin
when you turn to its spread. A head or a hand overlaps the edge of the frame for a moment, then
settles back.
**How:** A1's mask, drawn a few percent larger than the photo, clipped to the margin, faded in
over 400 ms. Only on photos where the subject reaches an edge.
**Cost:** medium. Purely visual; the print path ignores it.
**Done when:** a shot of a spread mid-turn shows the subject over the margin and the print PDF
shows none.

---

## D. Match and Scout

### D1. Match the subject and the background apart
**You see:** Style Match gives two sets of sliders when the reference has a clear subject: one
for the subject (a Lightroom "Select Subject" mask) and one for the rest. A portrait's skin
and its background are matched separately.
**How:** `mask` on the reference and your photo; the Match model's stats run per region
(`lib/match/stats-core.ts`), and the recipe gets a masked adjustment for the subject. The bench
(`npm run match:bench`) gets portrait pairs to prove it helps.
**Cost:** large: the Match model is a settled area (decisions). Worth it only if the bench gets
better.
**Done when:** `npm run match:bench` improves on the portrait set and doesn't get worse on the rest.

### D2. Light on the subject, in Scout
**You see:** for a photo placed on the map, Scout says where the sun was relative to the
subject: "the sun was behind them", "side light from the left", and finds the next time it will be
the same.
**How:** the photo's place and time (already used by Plan again), the subject's position in the
frame from its mask, and the sun's direction (Scout's sun). Needs a heading: from EXIF when the
camera records one, otherwise asked once on the map.
**Cost:** medium. Most photos have no place yet (2 of 113), so it waits on placing.
**Done when:** for a placed test photo with a heading, the light it names matches a hand
calculation.

---

## Build first

1. **A1 still photo behind its title.** Small, and it makes the effect work for any cover,
   not only the few moving ones.
2. **B1 every loop at 60 fps.** The fix you asked for on the cover, everywhere loops play.
3. **B3 brush the subject for me.** Makes moving photos faster to make, with the same Vision step.

Then A3 (the title that changes while hidden) as the playful one, and C1 for the Book.
A5 and D1 touch settled calls, so they need a yes first.
