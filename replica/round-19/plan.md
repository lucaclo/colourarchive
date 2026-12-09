# Round 19 plan: more like the moving cover

From `ideas.md` (same folder). Each idea is an issue, written in the round-15 shape
(Design with exact words, Decisions touched, Depends on, Tests three runs in a row, Done when).
All of them stand on the moving-cover work: the Swift helper's `frames` (60 fps from macOS)
and `mask` (Apple Vision's subject), in `lib/motion/cover.ts`. That's the pull request from
`cover-smooth-albums`, which goes first.

## Order

| Step | Issue | What | Depends on | Size |
|---|---|---|---|---|
| 0 | PR `cover-smooth-albums` | Covers at 60 fps; tray album stays on the Archive; Plan again within 10 km | — | done, not merged |
| 1 | #209 | A1 Still cover: title behind the subject | PR | small |
| 1 | #210 | B1 Every loop at 60 fps | PR | small |
| 1 | #211 | B3 Subject fills the brush | PR | small–medium |
| 2 | #212 | A3 The title changes while it's hidden | PR | small |
| 2 | #216 | B4 A still cover breathes | #209 | small |
| 2 | #215 | B2 Slow | #210 | small |
| 3 | #213 | A2 Tilt and scroll depth | #209 | medium |
| 3 | #214 | A4 Plays as you scroll | PR | medium |
| 3 | #217 | C1 Captions where the subject isn't | #209 | medium |
| 4 | #218 | C2 Zine cut-outs | #209 | medium |
| 4 | #219 | C3 The subject steps over the frame | #209 | medium |
| 4 | #222 | D2 Where the light was on the subject | #209 | medium |
| — | #220 | A5 A figure on each chapter opener | #209, **needs a yes** | medium |
| — | #221 | D1 Match the subject and the rest apart | #209, **needs a yes** | large |

Tracking issue: #223.

## How it's built

- **Step 1 runs in parallel.** #209 works in the cover files (`lib/ui/cover-motion.ts`,
  `lib/motion/cover.ts`), #210 in the loop renderer (`lib/motion/render.ts`, `store.ts`), and #211
  in the maker (`lib/ui/motion-maker.ts`, a new route). Separate files, so three builders, each in
  its own worktree.
- **#209 adds the shared piece**: `mask` on one still, kept as `<id>-cover-mask.png`. C1, C2, C3,
  B4, A2, A5, D1 and D2 all use it, so its file name and keep/skip rule are settled there and not
  changed later.
- **Every issue is checked the same way**: unit tests, e2e on a throwaway archive three runs in a
  row, shots at phone and desk sizes, `npm run a11y`, then `npm test`, `npm run check`,
  `npm run lint`, `npm run build`. Covers are tested on a copied clip in a throwaway, never on
  the real archive.
- **Device checks Luca does**: A2's tilt on the iPhone, A4's scroll in Safari, and the moving
  cover itself in Safari and on the iPhone (not tried yet).

## Open calls for Luca

1. A5 (#220) changes the plain chapter openers. Yes or no.
2. D1 (#221) changes the Match model. Yes, and it lands only if `npm run match:bench` improves.
3. A2 (#213) asks iPhone for motion. The proposal puts the switch in the Cover picker; fine?
