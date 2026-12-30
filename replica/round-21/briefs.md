# Round 21 briefs (all sent and merged by 31 Dec; kept as the record)

Common setup for each: its own worktree off `round-21` (after the last merge), `node_modules`
linked, `public/img` cloned from a fresh `ditto` of the real archive into the scratchpad, its own
port with `--strictPort`, `ASTRO_CACHE_DIR=node_modules/.cache/vite-<name>`,
`COLOUR_ARCHIVE_INBOX=off COLOUR_ARCHIVE_PHOTOS_LIBRARY=/nonexistent/Photos.sqlite`; kill only
own pids; no `git stash`; commit before final checks; no push.

## Contact sheets (L3 + S4), worktree r21-sheets
Design (main session's call, Luca to confirm):
- Entry: the brand menu ("Colour Archive") gets **By shoot** under This day / Not seen lately,
  Mac and published; ⌘K "By shoot". Opens in place like an album (`lib/ui/album-open.ts`) at
  `/album/by-shoot`: "By shoot" where "Colour Archive" stands, the count line as albums have it.
- Sheets, newest first. Head, one line: digital "12 March 2026" (or "12–13 March 2026"), film
  "Roll 4" then "scanned Mar 2025" in the secondary colour; on the Mac only, the place after the
  date (" · Kyoto"); the count in mono at the trailing end. Under it a 6 px band of the frames'
  colours in capture order (`bandBackground`, lifted to L ≥ 0.5 as By month's are). Then the
  frames on a strip darker than the page, fixed height (desk 132 px, phone 84 px), in order,
  wrapping, 6 px gutters, each frame's number in mono under it (digital 1, 2, 3 in capture order;
  film from `frameCaption`). Mac only: **Zine from this**, and **Plan again** when the shoot has a
  place, as `.btn btn-sm` at the head's end.
- A frame opens the photo viewer; the viewer's sequence is the sheets' order.
- Grouping: digital by `capturedAt`, a gap of 3 h or more starts a shoot; film by `inferRolls`;
  undated digital left out. Places never in the static build (decision 2026-09-28): published
  sheets carry date and count only.
- S4: roll titles say "scanned" (`rollTitle` in `lib/rolls.ts`: "Roll 4 · Kyoto · scanned Mar
  2025"), in the lightbox's Same roll, roll titles and the sheets; `rolls.test.ts` covers it.
- Zine from this: `/book/zine?ids=a,b,c` spreads those photos across the pages in order (as
  `fillFromBook`'s spread does), asking the existing "Replace these pages?" when it isn't empty.
Done when: unit tests for grouping (2 h 59 vs 3 h 00, film by roll, undated skipped) and S4;
`PUBLIC_STATIC=true` build of the throwaway has the sheets and no place names, coordinates or
roll names from `photos.rolls.json` in its HTML; e2e: menu → By shoot → sheets newest first, a
frame opens the viewer, Back returns to the Archive, Zine from this fills the zine with those
photos (reset `zine.json` after); shots 1440 and 402; a11y; test/check/lint/build.

## Links (S11 + S8 + #175 + viewer Undo), worktree r21-links
- S11 (`replica/round-15/ideas.md` S11): static `/p/<id>` pages on the published site with
  their own 1200×630 preview (the photo letterboxed on its own dark tint, never cropped) and
  title; the viewer gets "Copy link" (with Round 20's D7 "Copied"). No coordinates.
- S8: on a kept spot or plan in Scout, **Directions** opens Apple Maps on Apple devices
  (`maps.apple.com/?daddr=lat,lon`), Google Maps elsewhere; "be there by 16:20" from the plan's
  first event if there is one. Mac and phone.
- #175 Similar on the phone: finished on 18 Nov in `.claude/worktrees/similar-phone`
  (patch in `.claude/worktrees/_archive/similar-phone-fix-similar-phone.patch`, which no longer
  applies to `index.astro`: port it by hand). Issue #175 has the spec.
- Viewer Undo for a chapter move (#116's last third): an "Undo" button in the chapter menu's
  own status line beside "Reload to see it in place" (option a; nothing over the photo,
  decision 2026-12-04). Extend `tests/round21-move-undo.e2e.ts`.
Done when: `curl` of a built `/p/<id>` shows that photo's og:image and no coordinates; e2e for
Copy link, Directions' href, Similar on `PUBLIC_STATIC=true`, viewer Undo; shots; a11y; checks.

## 2026 in colour, worktree r21-year (after sheets merges: reuses `/book/zine?ids=`)
Design (main session's call, Luca to confirm): `/year/<yyyy>`, prerendered for each year with
dated digital photos, published too (dates and counts only). Like `/book/view`, its own page.
- Opener, full viewport: the year as a numeral in the display serif, very large, over a field
  made of the year's photos' colours (each photo a slice, capture order, as By month's band,
  but full height); one count line, "52 photographs".
- Then January → December, months with photos only: the month name in the openers' italic
  serif with its count in mono; a band of its colours (By month's); its photos in a justified
  row at Archive size (the photos are the hero). A photo opens it large (follow `/book/view`).
- End: the year's chapters as one band of blocks by count (Insights' Colour band), each a way
  to its chapter on the Archive. Mac only: **Zine from 2026** → `/book/zine?ids=…` with the
  year's photos in capture order.
- Reached from Insights' year columns (a year opens its page) and ⌘K "2026 in colour" (the
  newest year; "<yyyy> in colour" for each). Film left out (its date is the scanner's), as By
  month. No model picks anything.
Done when: unit test for the year's grouping; static build has `/year/2026/` with no
coordinates; shots 1440 and 402 of opener, a month, the end; e2e from Insights; a11y; checks.
