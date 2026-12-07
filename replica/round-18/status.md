# Round 18: status when the session stopped (2026-12-06, usage limit)

Asked: a research-led round across every area (Archive, Book and Zine, Inspiration and Style
Match, Scout, Add & remove). Show the research summary, a ranked list per area and the build
plan BEFORE writing code. Nothing has been built yet.

## Done
- #205 (Round 17) merged to main after `verify` passed (smoke fails, not required, as on main).
- Worktree `.claude/worktrees/round-18`, branch `round-18` from main c0863a5.
  Throwaway archive: `node_modules/.cache/r18-archive` (110 photos). Dev server was on :4418.
- Research (in `research/`), each quote checked against the researcher's saved pages with `verify.py`:
  - archive: 90 rows, 8 source types, 90/90 verified.
  - feel (usability and accessibility rules): 95 rows, 93/95 verified (the 2 misses are from a PDF).
  - add (import and culling): CSV and summary written; not yet verified or read.
  - book: started, stopped early, may be partial or missing.
  - inspiration and scout: not yet run (briefs in this session's transcript; RULES.md is shared).
  - Reddit refused every automated read (403): no Reddit evidence in this round.
- Baseline measurements (probes in `research/*.mts`, copies of node_modules/.cache/r18/):
  - Phone targets: Archive has 12 controls under 36 px (colour strip segments 24x26, "Jump to"
    24x45); Scout's sheet grabber is 81x16. All other pages pass.
  - Keyboard: with a photo open, Tab leaves the viewer after Close and walks the tab bar and page
    hidden behind it (confirmed by hand). Space on a focused photo opens it AND starts the
    slideshow (code: archive keydown clicks, then the global handler toggles). Probe's
    "invisible/no ring" counts on Add & remove and Book were artefacts (clear select over a pill;
    ring drawn on the tile); keyAudit now compares pixels and must be re-run for the baseline.
  - Press audit (latency, visible response, double-press writes) FINISHED: results in
    `node_modules/.cache/r18/before-press.json` (not yet analysed).
  - Area probe (`area.mts`: search, colour filter, scroll, viewer triple-press, loads) written,
    not run yet.
  - Screens before: `node_modules/.cache/r18/shots-before/` (7 pages x desk/iPad/phone).

## Next
1. Research done (6 areas, 593 quotes). plan.md written; waiting for Luca to choose.
2. Spot-check a few quotes per area by fetching the page fresh.
3. Re-run keys (pixel version), finish press, run area.mts; prod build for load numbers.
4. Write plan.md: research summary, ranked list per area, build plan. Show Luca, wait for his OK.
