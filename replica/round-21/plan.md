# Round 21: everything from the 30 Dec list

Asked 2026-12-30, after "what else can we improve or add": "do everything". Branch `round-21`,
from `design-pass-2` (committed locally at a552bc5 so Scout and Add & remove build on it; its own
PR still waits on Luca's eye). Builders work in `.claude/worktrees/r21-*`, two at a time
(known-issues: six at once ran out the usage limit), each on its own throwaway archive
(`ditto` of the real one into the session scratchpad) and port.

| # | Work | Who | Worktree / port |
|---|---|---|---|
| 1 | Round 20 batches A and B, from the 19 Dec leftovers (`replica/round-20/plan.md`) | builder | r21-details / 4441 |
| 2 | Fixes: Inspiration at 375 and 320 px; the e2e that fail on `main` (F01-E2, R2-F01-E1, R5-4-E1, feedback sending, round16 #197 sort); smoke's 44 px finger test; #114, #115, #116 checked and fixed | builder | r21-fixes / 4442 |
| 3 | #167: the "Colour Archive Release" certificate (made, in `~/Library/Application Support/Colour Archive Signing/`, password in the login keychain) into the two repository secrets | main | needs `gh auth login` |
| 4 | #174: from Lightroom on the iPad to the archive in one share (Shortcut, arrivals strip, Keep all, Check, Mac notification) | builder | r21-intake |
| 5 | Round 20 batch C | builder | after 1 merges |
| 6 | L3 contact sheets by shoot and by roll, with S4 honest film dates | builder | r21-sheets |
| 7 | S11 each photo's link previews as that photo; S8 Directions from a kept spot or plan | builder | r21-links |
| 8 | "2026 in colour": the year as a page and a zine | design here, build by builder | r21-year |
| 9 | Old worktrees: keep what's unshipped, list what's superseded | main | — |

Already fixed in code, issues still open (close with a note once `gh` works): #107, #109, #111,
#113, #117, #118, #122.
