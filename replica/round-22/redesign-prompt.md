# Round 22: the redesign (prompt)

Paste everything under the line into a fresh Claude Code session in the Colour Archive folder.
Run it at xhigh effort. Written 2 Jan 2027 from docs/, the design playbook's audit
(`~/.claude/skills/design-playbook/projects/colour-archive/audit-2026-12.md`) and three
skills installed that day in `.claude/skills/`: impeccable, better-typography and
web-design-guidelines (not yet committed, with `skills-lock.json`).

---

## The ask

Redesign Colour Archive's look, layout and experience across the whole app: every page, the
navigation between them, and the Mac app, phone and site. The change should show in one glance
at a thumbnail, not only on close inspection. Luca: the recent work has been "limited and
marginal". This round makes a change "to a great extent".

The bar is design-luc's, in his words: "refined, dynamic and minimalist aesthetic, but not
minimalist feel". Every page is to end **Strong**: it would hold up beside Halide, Darkroom,
VSCO, Spotify, Apple's Photos and the photo books in the playbook. "Good" is not the target.

## Why the last passes stayed marginal (don't repeat them)

1. **The target was Good.** In audit-2026-12.md the target column says "Good" for nearly every
   page. Nobody aimed at Strong, and no fresh critique ever checked that the target was met.
2. **"Evolve, never swap" became "change little".** design-luc's "directions evolve the settled
   look" and "leave Strong pages alone" meant the Archive, the front door, was never reconsidered.
   Every pass patched surfaces inside the old structure.
3. **No one owned the whole app.** The work came as per-feature briefs on separate files: a tint
   here, a band there, rulers, Scout's tabs. Navigation, how pages connect, one layout grid, one
   type scale and one motion system were never designed as a whole. `src/` holds 74 different
   `font-size` declarations.
4. **Colour was capped too low to show.** The viewer tint is C ≤ 0.05 and the tools C ≤ 0.055
   (decisions 2026-12-28). It was a fair reaction to the oxblood wash, but colour as surface,
   Luca's first source of richness, barely reads.
5. **Done when checked for presence, not difference.** "A shot shows X" passes a 72 px band. It
   never asked whether the before and the after look like different apps.
6. **Most of it is still waiting.** `design-pass-2` and `round-21` are unmerged and wait on
   Luca's eye, so each round has built on looks he hasn't judged.

## Skills, and what each is for

Order of authority: `docs/decisions.md` > design-luc > everything else (design-luc
checklist.md §E). This round may reopen settled design calls **only** through the direction
Luca picks in Phase 2. That direction lists each call it reopens, and he approves the list.

| Skill | Use it for | Don't use it for |
|---|---|---|
| **design-luc** | The rules and his taste: SKILL.md, taste.md, language.md, patterns.md, checklist.md A–E, workflow.md ("Restyling an existing app"), `scripts/shots.mjs`, `scripts/tint.mjs` | |
| **design-playbook** | The evidence: audit-2026-12.md, `quality/` reference studies and shots, prompting.md (read §1 before writing any brief) | |
| **impeccable** (new) | The redesign engine. Modes: *Experience* for the Archive, viewer, albums, year, Book view; *Operate* for Scout, Recolour, Match, Compare, Insights, Add & remove, the Book editor, zine. `shape` to plan, `critique` for a heuristic score before and after, `bolder`, `layout`, `typeset`, `colorize`, `distill`, `overdrive` on named pages, `reference/craft-floor.md` before every UI edit. Its rule governs every page picked for redesign: "Refinement preserves; redesign replaces. Never split the difference into polish on the discarded look." | Overriding a settled call or design-luc. If it asks for PRODUCT.md or DESIGN.md, write them short, drawn from decisions.md, with a first line saying decisions.md wins. If its launcher or `live` browser mode fails (HTTPS-only dev server), use its stated fallback: read the references directly and shoot with Playwright. Its first run downloads its engine from the skill's GitHub releases, checked against `scripts/engine-checksums.txt`. Its `detect` is a check you run by hand. Don't turn on its edit hook (`impeccable hooks on`) without Luca's word. |
| **better-typography** (new) | One type scale with roles (size + line-height + weight per role), tabular numbers on every changing value, `text-wrap`, the measure, 16 px inputs on iOS, rem sizes, no faux weights | Changing typefaces, unless the picked direction reopens the faces |
| **web-design-guidelines** (new, Vercel) | The floor. The reviewer runs it on every builder's diff and reports `file:line` findings: focus, labels, forms, reduced motion, listed transition properties, touch, overscroll, images | Style calls |
| **ui-ux-pro-max** | UX rules only: `--domain ux` queries (one outcome each), `references/pro-rules.md`'s pre-delivery checklist, `--stack astro` | **Never `--design-system`.** On 2 Jan 2027 it returned Archivo + Space Grotesk on pure black for this app, the exact system Luca rejected on 1 Oct 2026. Don't `--persist` anything. |
| Already installed | apple-design (sheets, drags, HIG), information-architecture (the navigation rethink), emil-design-eng + animate + review-animations (motion), a11y-audit + `npm run a11y` | |

Where a generic skill disagrees with design-luc, design-luc wins: phone targets are `--hit`
36 px (not 44), no Brutalism, no GSAP staggers on every grid, dark only.

## Pre-flight

1. Do "Read first, every session" in CLAUDE.md.
2. **Base branch.** `round-21` is stacked on `design-pass-2`, and neither is on `main`. Starting
   from `main` would throw away Scout's reorganisation and all of round 21. In the first
   question (Phase 2), ask Luca: merge them first (recommended), or base `round-22` on
   `round-21` as it is.
3. A throwaway data dir and your own port, never the real archive (known-issues). One dev server,
   stopped at the end.
4. `caffeinate -i -t 5400 &`. Builders commit before their final checks.
5. The four new skill folders in `.claude/skills/` (impeccable, better-typography,
   web-design-guidelines, find-skills), `.agents/skills/find-skills/` and `skills-lock.json` are
   uncommitted. They go in the round's first commit, when Luca asks for commits.
6. Shots show archive photos, and the repo is public. Save them under a git-ignored folder and run
   `git check-ignore <path>` before the first save.

## Phase 1: Audit the whole app (no code)

1. Shoot every route and state at Mac 1440×900, iPad (`--ipad`) and iPhone 393×852 with
   `node ~/.claude/skills/design-luc/scripts/shots.mjs`. Scout needs `--use-angle=metal` (deep
   link in known-issues). Cover at least: the Archive (cover, walls, chapter openers, overview,
   colour tray, search), albums, the year page, the viewer (each Background, Details, Same roll,
   Similar, zoomed), Inspiration + add + its viewer, Match, Recolour, Compare, Insights, the Book
   (list, spreads, shared view, zine), Add & remove (empty, dropping, arriving), Scout (each
   section, night, each detent on the phone), Scout cards, /get, 404, ⌘K, the corner note, the
   feedback sheet. In each: first run, empty, loading, error, one, many.
2. Rate every page Strong, Good, Flat or Bland on the audit's scale, fresh. Don't copy
   audit-2026-12's target column: it was never verified.
3. Run impeccable `critique` on six surfaces: the Archive home, the viewer, Recolour, Inspiration,
   the Book, Scout. Keep the scores as the baseline.
4. Answer the whole-app questions no earlier round asked:
   - **Navigation:** five tabs (Archive, Book, Inspiration, Scout, Add & remove), the feedback
     bubble, ⌘K, albums under the brand. Is that the right shape for how Luca works? Run the
     information-architecture skill on it.
   - **Continuity:** today a cross-document view transition keeps the tab bar and slides its pill
     (global.css, "Moving between sections"), and photos morph only inside the Archive
     (index.astro). Which things should travel between pages: a photo into the viewer, Recolour,
     Match or the Book; a chapter's colour into the Book?
   - **One system:** how many type sizes, spacings, radii, glass recipes and motion curves are in
     use? Count them. For type, the rendered page beats the source: run
     `node node_modules/.cache/type-audit/probe.mjs <out>`, then `summarize.mjs <out>` and
     `states.mjs` (known-issues, "Type and alignment").
   - **Surfaces:** what differs on purpose between the Mac app, the phone home-screen app and the
     published site?
5. Write `replica/round-22/audit.md`: the rating table, the 5–8 problems that would change the feel
   most (ranked), the counts from step 4, and links to the before shots.

## Phase 2: Three directions as pictures; Luca picks

Three whole-app directions, each on the same four screens: the Archive home (cover into the first
chapter), the viewer, Recolour, Scout at half detent. Each at 1440 and 393. They are quick static
HTML mocks with real archive photos, local and git-ignored, shot with `shots.mjs`, and shown side
by side with the before. The directions differ on how far they go:

- **A. Full strength.** The darkroom-notebook language and every settled call kept, each pushed to
  full strength: hero type 4–5× body, colour as surface at the highest chroma that doesn't read as
  a wash where the colour is what the photo is about (measure it with `tint.mjs`), pictures as
  large as the layout allows, one layout grid, one motion set, things travelling between pages.
- **B. New structure.** Same language, rebuilt structure: navigation reconsidered, pages merged or
  split where the audit says so, the Archive as one continuous colour journey, tools laid out
  around the photo rather than around a panel. It lists each settled call it reopens.
- **C. New world.** It keeps only the product's truths: dark only, the content carries the colour,
  nothing over the photo being looked at, quiet corner errors, copy as labels, counts and
  actions, Apple only. It may change the faces, the material and the chrome. It lists every
  settled call it reopens.

Ask in one AskUserQuestion, pictures first: (1) the direction, with the recommended one first and
why, from the audit; (2) the base branch (pre-flight 2); (3) whether the Book is in scope.
decisions 2026-11-04 leaves the Book alone "unless asked". Then show three variations of the pick
on the Archive home, and he picks one. Record the pick and its reopened calls in decisions.md.

## Phase 3: The system, before any page

Extend the project's own tokens in `src/styles/global.css` and `src/lib/ui/`. Never add a
parallel set.

- **Type:** one scale with named roles (better-typography). Every size, line-height and weight
  comes from it, and the 74 distinct `font-size` declarations go down to the scale's roles. The
  type-audit probe finds no size off the scale.
- **Colour:** the tint recipe's new limits, if the pick raised them. Every text pair checked with
  `tint.mjs contrast`, and white text stays at least 12:1 on grounds it sits on at length.
- **Space and layout:** one grid for big-title pages, tools and sheets. It replaces today's mix of
  `--page-max` 68rem, Inspiration's 100rem and the tools' own widths, unless the pick keeps them.
- **Material:** one glass, on the floating layer only.
- **Motion:** one set of springs and durations, the 5–7 moments that move, the travelling
  elements from Phase 1, and Reduce Motion as fades. Nothing animates on frequent or keyboard
  actions.
- **Components:** `.btn`, `[data-seg]`, `.field`, `.page-head`, instruments, sheets, the corner
  note, the tab bar, restyled once for all pages.

Done when: a dev-only page showing every token and component is shot at 1440 and 393, and
`npm test`, `npm run check` and `npm run lint` pass.

## Phase 4: Flagship first, then spread

1. **The Archive and the viewer** (cover, walls, openers, overview, albums, year, viewer). Luca
   sees this in the app before the rest is built.
2. Recolour, Match, Compare, Insights.
3. Inspiration.
4. The Book: list, spreads, shared view, zine (if Luca said yes).
5. Add & remove.
6. Scout's chrome and sheet. The main session keeps the map, WebGL and MapLibre layers.
7. /get, 404, ⌘K, the corner note, feedback.

Each page gets its own brief in the CLAUDE.md template plus design-luc's fields: the one job, the
hero, real data with the longest item and the empty case, every state, the one living thing, and
Done when. Builders work in worktrees on files that don't overlap. The main session keeps the
design calls, WebGL/MapLibre and the Match model. A page picked for redesign is replaced, not
polished.

## Phase 5: Check every page

- Shots at 1440, iPad and 393 in every state, `--burst` for motion, `--webkit` for anything
  Safari-facing.
- A before-and-after sheet, side by side.
- **A fresh-context critic** (a new agent) gets only the before, the after, taste.md, checklist.md
  A–E and the best reference shot for that page, and rates the after. Strong passes. Good passes
  only with Luca's OK. Flat or Bland goes back to the builder with the critic's notes.
- The impeccable `critique` score rises over the Phase 1 baseline.
- web-design-guidelines finds nothing above a nit in the diff, and
  `.claude/skills/impeccable/scripts/impeccable detect` finds nothing on the touched files
  (contrast, overflow, broken images, design-system drift).
- `npm run a11y`, then the touched pages' e2e one file at a time (CLAUDE.md), three runs each.
- No performance regression against the profile in memory (prod build, CDP).

## Done when (the round)

- A fresh critic rates every page Strong, or Good with Luca's OK. None is Flat or Bland.
- On a contact sheet of before and after at 360 px wide, every redesigned page is visibly
  different from its before.
- One type scale, one layout grid and one motion set are used app-wide (the counts from Phase 1,
  now down to the system's roles).
- Bursts show the planned elements travelling between pages.
- `npm test`, `npm run check`, `npm run build` and `npm run a11y` pass; touched e2e pass three
  runs.
- docs/decisions.md holds every new call, marked (confirm). docs/progress.md has a dated line and
  Next. known-issues has the new traps. Reflect has run.
- Luca has seen it in the Mac app and on his iPhone. Push, PR and merge only on his word.

## Never

- Archivo, Space Grotesk, Inter, pure black, purple gradients, tracked capitals, boxed tiles with ⓘ,
  glass on a photo or glass on glass, centred cards, emoji as icons.
- Kickers, ledes, explanations, keyboard hints, em-dash asides in UI strings.
- Polish on a page picked for redesign. Change for its own sake on a page rated Strong, unless the
  direction he picked redesigns it.
- Photo names, locations or shots of the archive in git or issues.

## Asking Luca

Multiple choice, the recommended option first, pictures rather than descriptions, at most three
questions at a stop. The stops: the Phase 2 question, the Archive variations, the flagship in the
app, and the final before-and-after before merge.
