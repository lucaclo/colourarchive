# Known issues and traps

Most of these fail silently: a wrong picture, no error. Each says how to check.

## Seeing the page
- The app is dark only (`color-scheme: dark`). One theme per shot; "light and dark" in
  an issue has nothing to check.
- The dev server on :4321 is HTTPS only. `http://localhost:4321` returns nothing and a
  headless shot comes out white. Nothing auto-starts it: check `lsof -iTCP:4321` first.
- Verify UI with headless Playwright (`ignoreHTTPSErrors: true`, wait ~1.2s, scroll with
  `mouse.wheel`). Scripts that import Playwright must live inside the project, e.g.
  `node_modules/.cache/`, not the scratchpad.
- The Chrome extension screenshots go black when its window is backgrounded. Prefer
  Playwright.
- Blank areas in full-page shots are usually the develop-on-scroll reveal. Check with a
  wheel scroll and `img.complete` before calling it a load failure.
- An overlay drawn under an inert one still takes clicks (inert passes them through), so an
  e2e passes while it can't be seen. Check `document.elementFromPoint` at its centre, or a shot.
- Scout in headless needs `--use-angle=metal` (or swiftshader, which is slow and sometimes
  blank: retake before concluding). Deep link:
  `/scout?at=51.5079,-0.0877&tz=Europe/London&n=London&d=2026-08-07&t=700&r=4`
  (`t` is minutes from solar midnight). Dev-only hooks: `window.scout.map()`,
  `window.scout.setMinute()`.
- Chrome on macOS 26 ignores Keychain trust for the local CA. Import it in
  chrome://certificate-manager. Don't use `security add-trusted-cert` from Claude.
- A dark strip of icons under the tab bar in a dev shot is Astro's dev toolbar,
  raised by a tap. Not in the app.
- iOS home-screen apps can report a bottom safe-area gap that isn't there. Never move
  a control by the measured `--vgap`: the tab bar went below the screen (fixed #162).
  Only Scout's map may reach into it. Desktop emulation can't show this; a phone can.
- Design skills save screenshots inside the repo: design-review writes `.design/<slug>/`
  (now ignored, #233), others pick their own folder. Before any skill or script saves a shot,
  `git check-ignore <path>` must pass: the repo is public and the shots show archive photos.
  76 such shots sat on `main` from ffe8586 (Sept) to #233. `src/lib/private-files.test.ts` now
  fails `npm test` (and CI) if git tracks a picture or clip outside the app's own icons and data.
- On the ring pages (Archive, Inspiration, Book, Scout) the ring *is* the pointer. A half
  circle at a window edge in a shot is the ring cut by the edge, not a spinner or a bug.
  Over a `dialog:modal` or an open `[data-modal]` the system pointer comes back (tool sheets
  need the exact point); a viewer that is only looked at keeps the ring with `data-ring`
  (Inspiration's `#lb`). A new full-screen overlay that wants the ring needs `data-ring`.
- The worktree dev server serves plain http: `http://localhost:<port>`. https there is
  refused (curl exit 35). A worktree also has no photo copies: clone the data dir's
  `.archive/public/img/*` into its `public/img/` (`cp -c`) or every photo 404s.
- A dev server left running for days can 504 on a Vite-optimised dependency: Scout's script
  then never loads (`window.scout` undefined, "Nowhere yet", a black map). Restart the server
  (or `--force`) before calling Scout broken.

## Testing safely
- The upload e2e files (round13-upload, round18-review, round18-dupes) share one store, and
  node runs files in parallel: dupes counts the store while the others upload ("121 !== 118").
  Run them with `--test-concurrency=1` (13 of 13 pass); in parallel they fail on `main` too.
- On a phone (≤ 640 px) the sheet grabber's touch reach (Round 18) covers the middle of the
  place name at peek. A test that taps the name to check it does nothing taps its start
  (`position: { x: 8 }`); in min the reach stops, so the name is the tab's target.
- Scout's share menu opens upward from the share button; anything added to it grows it over
  the map, and R13-34's tap on the map at (200, 200) then lands in it.
- `src/lib/recolour/masks.test.ts` can time out under the full `npm test` load (5 s); alone it
  passes in about 1.4 s.
- Don't test writes against the real archive (`~/Pictures/Colour Archive`, D1). Use a
  throwaway `COLOUR_ARCHIVE_DATA` dev server on :4400, plus `COLOUR_ARCHIVE_INBOX` /
  `COLOUR_ARCHIVE_PHOTOS_LIBRARY`. The shell can't read iCloud Drive or Photos (TCC).
  `COLOUR_ARCHIVE_PHOTOS_LIBRARY` names a `Photos.sqlite` file: a folder makes
  `/api/scout/places` 500 (ENOTSUP on copy), which Scout e2e count as a page problem. For none,
  give a path that doesn't exist; `COLOUR_ARCHIVE_INBOX=off` turns the inbox off.
  Plain `npm run dev` uses the repo's development copy, which no longer publishes.
- `check:photos` (`--fix`, `--prune` write), `doctor`, `drift`, `deploy:site` and any
  build (`npm run build` too, not only `PUBLIC_STATIC=true`) read the real archive, found
  from the app's settings.
  Point them elsewhere with `COLOUR_ARCHIVE_DATA` (or `COLOUR_ARCHIVE_PROFILE` for a
  fake settings file).
- `paths.ts` reads `COLOUR_ARCHIVE_DATA` once, when it loads. `astro.config.mjs` imports
  `publish.ts`, which loads it, so `static-archive.ts` must stay the config's first
  local import, and `use-real-archive.ts` each script's first import. Otherwise the
  build stamp counts one archive and the pages show another.
- The Book size select writes `src/data/book.json`; never change it against the dev
  server. `tests/features.e2e.ts` mocks saves.
- After `npm install`, restart the dev server: stale Vite deps give 504s and scripts that
  silently never run. The same after editing `Layout.astro` or `global.css` mid-session:
  the hot reload left Scout no longer writing its state into the address, and
  `feedback.e2e.ts` failed on `%2C` until a restart (passes on a fresh server).
- A `position: fixed` child of an open `<dialog>` is placed against the dialog, not the
  window: `popIn` runs with `fill: both`, so `scale`/`translate` stay applied. The
  dialog's `overflow: auto` also clips it. Don't put floating things inside a sheet.
- macOS has no `timeout` command; a check wrapped in it silently never runs.
- `npm test` once lost `motion/smooth.test.ts`'s temp folder mid-run (ffmpeg: "Error opening
  output … No such file or directory", 2 fails); it passed alone and in the next two full runs.
  Cause not found (24 Dec). Rerun before blaming a change.
- A worktree has no `certs/`, so its dev server is plain `http://`; a wait loop for an
  `https://` ready line never ends. The git-ignored `photos/`, `public/img` symlinked in
  show as untracked (`photos/` in `.gitignore` doesn't match a symlink) and Vite won't serve
  `public/img` through a link outside the worktree.
- `/api/scout/places` 500s in dev without Full Disk Access (can't copy Photos.sqlite).
  Not caused by UI changes.
- Copy a throwaway archive with `ditto <from> <to>`, not `cp -cR`: the clone nested the
  folder and dropped `.archive/src`, so the server showed no photos and every Archive
  e2e timed out. Check `curl -sk <origin>/ | grep -c 'class="frame'` before a run.
- A dev server another session started can't be stopped from this one. Start your
  own on a free port (`E2E_ORIGIN` points the e2e at it).
- Scout e2e treat a 502 from `/api/scout/weather` or `/seeing` as a problem; the Mac
  answers 502 when the forecast service drops out. Rerun that one test
  (`--test-name-pattern`) before blaming the change.
- With `COLOUR_ARCHIVE_DATA` set, dev still serves `/img/*` from the repo's `public/img`.
  A probe that uploads to the throwaway server must route `/img/**` to the throwaway
  folder, or new thumbnails 404.
- `/api/photos` lists only dated photos (83 of 110). Count the store file
  (`.archive/src/data/photos.json`), not that endpoint. Film/Digital overrides live in
  `photos.overrides.json`, so the store's `medium` can differ from what the page shows.
- `*{animation:none}` doesn't reach `::before`/`::after`: the Archive cover's scroll hint
  kept looping, and a page a failed test left open starved every later Scout test under
  SwiftShader. Close contexts in `afterEach`, and include the pseudo-elements.
- `POST /api/book` merges and is versioned since round 13: it needs the `version` from
  the page (`data-version` on `#book-savebar`; no GET since #118), answers 409 when it's stale, and
  keeps `book.json.bak`. Still copy `book.json` before a test that saves the book.
- `npm run check` or `npm run build` (both run `astro sync`) rewrites
  `node_modules/.vite/deps` under a running dev server. The server then 504s on deps
  such as `earcut.js` and Scout's page never runs. Run them last, or restart the server
  with `npx astro dev --force` after.
  `npx tsc --noEmit` and `npx tsx scripts/check-astro-scripts.ts` are safe with the
  server up; only `astro sync` breaks it.
- A worktree's `node_modules` is the main checkout's, so its dev server rewrites the
  shared `.vite/deps` too. Give it its own:
  `ASTRO_CACHE_DIR=node_modules/.cache/vite-<name> npx astro dev --port <n>`.
- In a worktree, build as CI does: `CI=true npm run build`. The broken-images guard
  expects `public/img`, which a worktree doesn't have.
- A Playwright script that builds its output path with `new URL('./shots/', import.meta.url).pathname`
  gets `Colour%20Archive` (percent-encoded) and writes to a stray `~/Desktop/Colour%20Archive/`
  (one exists since 13 Oct, holding old audit shots). Use `fileURLToPath(new URL(…))`.
- Apple's customer-reviews RSS feed throttles after a few requests and then answers 200 with an
  empty feed, not an error; most apps give one page of 50. Space requests out and treat an empty
  page 1 as "throttled", not "no reviews".
- x.com posts answer 402 to the fetcher; read a repost (YouMind keeps ElevenCreative's
  articles) or the video. Promo side-by-sides can be two renders, not one grade: check
  that a LUT fitted on one frame predicts another before reading a transform off them.
- Background agents fail with `ENOTFOUND` when the Mac sleeps during a long wait. Start
  `caffeinate -i -t <seconds>` before a research or agent-heavy session, not only Playwright runs.
- Run long Playwright suites under `caffeinate -i`. The Mac sleeps while a turn waits,
  a test stalls ~16 min and then fails mid fly-in (the dev log shows a 17-minute request).
- Editing a source file while an e2e runs on the shared :4400 server hot-reloads the
  page mid-test and drops pending work. Don't edit during a run, or give it its own port.
- The zine lives on the Mac since round 13, so a new browser context opens the last
  saved zine, not a blank one. Tests reset `<data>/.archive/zine.json` or set the format.
- `/get` offers "Download for Mac" to every Mac user agent, Chromium's headless default
  included. Test the Chrome and Firefox paths with Windows user agents.
- Every write to `/api` needs this server's own Origin (or Referer), or none at all
  (`src/middleware.ts`). A curl test sends `-H "Origin: https://localhost:4400"`;
  Playwright's request context JSON-encodes a string body, so send a Buffer.
- Code passed to `page.evaluate` from a tsx-run test can't define named inner
  functions (tsx adds a `__name` helper the page lacks). Pass a string instead.
- Six parallel workers on the main model ran out the 5-hour usage limit twice, with
  nothing saved; two builders and a reviewer reached it on 2026-11-25. For a sweep, run
  scripted probes from the main session, or at most two workers that each write
  findings to a file as they go. Start the reviewer before a second builder, or review
  a small diff in the main session.

- `npm run check`'s script typecheck (`scripts/check-astro-scripts.ts`) reads only
  `src/pages`: `<script>` blocks in `src/components` (Feedback, Updates, TabBar) go
  unchecked. Check one by writing its block to `src/components/__tc__X.ts`, running
  `npx tsc --noEmit`, and deleting it (CommandPalette's JSON `<script … />` trips the regex).
- A worktree dev server needs its own Vite cache: an untracked `astro.config.fb.mjs`
  that spreads `./astro.config.mjs` and sets `vite.cacheDir` from an env var, then
  `npx astro dev --config astro.config.fb.mjs --port 44xx`. Lint then sees the cache
  folders: pass `--ignore-pattern '.vite-fb*'` or delete them after.
- Published-only UI (no server: the feedback token setup) can be tested on
  `PUBLIC_STATIC=true astro dev`; it renders the static variants.
- In Playwright, a route added later wins: a test's own route for one path skips the
  shared recorder, so record in that route too.
- A build from a worktree with `COLOUR_ARCHIVE_DATA` set compiles, then the publish
  stamp refuses ("would publish 282 broken images"): the worktree has no `public/img`.
  Not a code fault; CI's build runs on the repo fixture. It happens with nothing set too.
  `CI=true npm run build` builds as CI does (the missing images are a warning there).
- `navigator.sendBeacon` with a string body sends `text/plain`, which the middleware refuses
  as "Not valid JSON" (400), silently. Send `new Blob([JSON.stringify(x)], {type:'application/json'})`.
- A probe that fills zine pages writes the throwaway's `zine.json` (and `.bak`). Put the pages
  back to `null` after, or the next run starts from a filled zine and its counts are off.
- While a builder is editing a shared file, Vite reloads every open page: a probe dies with
  "Execution context was destroyed". Rerun it; it isn't the change.
- `tests/round15-proof.e2e.ts` needs the Blurb profile and `E2E_PROOF_MARKED` set; without
  them its three proof tests time out at ~80 s. Not caused by other changes.
- Upload tiles still sending aren't `.cell`; a count of `.cell` misses them until they land.

## Type and alignment
- ui-ux-pro-max's `--design-system` returns Archivo + Space Grotesk on pure black for
  this app (2 Jan 2027), the system Luca rejected on 1 Oct 2026. Use only its `--domain ux`
  rules, `pro-rules.md` and `--stack astro`.
- `.page-head` heights are fractions of a px and `offsetHeight` rounds, so anything stuck
  to its edge needs a px of overlap. Check at 2×: read the top rows of a screenshot.
- `[data-seg]` prepends a `.seg-thumb` span (`lib/ui/segments.ts`), so `:first-child`
  on its items never matches. Use `:first-of-type`. Scout's Sun tile sat 10 px in.
- In `inspiration.astro` the "Last of the tracked capitals" block comes after the
  notebook block and wins. A notebook label listed there falls back to the system
  face in italic at 12 px.
- JetBrains Mono ships no italic: a count inside a Fraunces italic heading renders
  fake-oblique. Give data spans in italic headings `font-style: normal`.
- To check type across the app, run `node node_modules/.cache/type-audit/probe.mjs <out>`
  then `summarize.mjs <out>` (in the same folder): faces outside the three, sizes off
  the scale, tracked capitals, mono words, system italic, and stacked text that starts
  1 to 6 px apart. `states.mjs` does the same for menus, sheets and Match.
- A probe that clicks inside Add & remove's grid can remove photos. Mock every non-GET
  `/api` request in a probe, not a list of routes.
- A fixed or absolute pill at `left: 50%` with `translate(-50%)` only shrink-wraps into
  half the screen and wraps its text. Give it `width: max-content; max-width: calc(100% - 2rem)`.

## Astro
- Astro's own origin check (`security.checkOrigin`, on in production builds, off in dev)
  answers 403 "Cross-site POST form submissions are forbidden" to any write whose
  Origin isn't the server's own and whose content type is a form (multipart,
  urlencoded, text/plain) or missing. So "no Origin is allowed" (R13-02,
  `api-guard.ts`) holds only for JSON bodies: a Shortcut or curl uploading
  multipart to `/api/upload` with no Origin is refused before our middleware runs.
- Scoped `<style>` doesn't reach elements built at runtime. Wrap those selectors in
  `:global(...)`. Symptom: UA-default styling, zero-width lazy images that never load.
- Astro trusts Host only for `allowedDomains`; behind a tunnel or in prod, POSTs get a 403
  origin error that dev never shows. The remote gate rewrites Host and Origin.
- `npm run preview` refused every write until `localhost` was in `allowedDomains`: a prod
  build reads the request as "localhost" with no port, so `src/middleware.ts` saw the
  browser's real Origin as another site. Check any build with a POST carrying its own
  Origin: 400 from the route means it got through, 403 means it didn't.
- `public/sw.js` must keep only `/_astro/` and `/img/` cache-first, or dev CSS goes stale.
- A closed native `<dialog data-modal>` still counts as an open overlay: `lib/ui/modal.ts`
  and the Archive's `overlayOpen()` look for `[data-modal]:not([hidden])`. Tab gets trapped
  in it and the phone bars stop hiding on scroll. Keep `hidden` on a closed dialog and
  remove it just before `showModal()` (the Updates panel does).
- `Astro.clientAddress` reads `X-Forwarded-For` first, and the remote gate listens on
  127.0.0.1 and forwards the phone in that header. "From this Mac" (`/api/updates`
  reveal, Update now in front) needs a loopback address and no `X-Forwarded-For`.
- `astro dev --config` resolves against the project root: an absolute path fails with
  ConfigNotFound. From a worktree, pass `../../../../../../../private/tmp/…/x.mjs`.
- A `PUBLIC_STATIC=true` build of a throwaway archive needs `<data>/.archive/public/img`
  to exist, and with no image files `CI=1` to make the missing-image audit a warning. It
  rewrites `node_modules/.cache/public-static`, which a worktree shares through its symlink.
- `.claude/hooks/security_reminder_hook.py` blocks any Write/Edit whose text contains one
  of its listed risky substrings, even in docs or comments. Read its `substrings` lists
  before writing about them. Build DOM with `createElement`; spawn with `execFile`; a regex's
  `.exec(` counts too, use `.match()`.

- Astro inlines a `.env` secret into the build when a file names that variable and also
  holds `import.meta.env` without a `.` straight after it (`import.meta.env?.DEV`, or
  even in a comment). `src/lib/notes/key.ts` reads only `import.meta.env.DEV`, inside a
  try (plain Node has no `import.meta.env`). Check a build with the key in `.env`:
  `grep -rlF "$KEY" dist` must find nothing.
- The dev server reads `GEMINI_API_KEY` from `.env` once. After adding it, restart.
- Don't put a secret in the server's `process.env`: Match's `sips` and `dcraw_emu` run by
  `execFile` with no `env`, so they inherit it and `ps eww` shows it. The Mac app's notes
  key sits in a `Symbol.for('colour-archive.notes-key')` slot (`desktop/server.mjs`).

## The photo viewer (`lib/ui/photo-view.ts`)
- An animation with `fill: both` or `forwards` keeps hold of `transform` after it ends, and
  inline styles lose to it. `lbPopIn` did: a photo opened from its link couldn't be zoomed.
  Animate `scale` or `translate` instead, and fill `backwards`.
- A photo scaled by a transform is about a fifth softer than its file at 100%, and one left on a
  layer of its own (`will-change`) is softer even when it just fits. So it has `will-change` only
  while it moves, and once still and zoomed it is laid out at its exact size (`crisp()`).
  Take the shape from the photo's own width and height: `data-ratio` is rounded.
- An `<img>` given a new `src` goes on showing the old picture until the new one has loaded.
  The copy already on screen stands in as its background (`standIn()`), and `.lb-wait` moves
  the old picture far off (`-100000px`: a full-size file was wider than `-300vw`).
- A trackpad and a mouse wheel send the same event. The trackpad's has
  `wheelDeltaY === -3 * deltaY` (`wheelKind()`), and goes on sending after the fingers lift.
- Every press stops the photo where it is (`take()`). Each way out of `letGo()` has to send
  it on again, or it stays half zoomed.
- `features.e2e` F06-H1 fails about one run in four with "Transition was skipped": its download
  is a page navigation that never arrives. Older than Round 17.

## Moving photos (ffmpeg, video)
- Safari and iOS won't play a video served without byte ranges. `desktop/server.mjs`
  answers ranges for `/img/*` (`desktop/range.mjs`), and `public/sw.js` leaves `.mp4` to
  the network: the Cache API refuses a 206, and a cached 200 stops Safari playing.
  Check: `curl -sk -r 0-99 -o /dev/null -w '%{http_code}' <origin>/img/<id>-loop-960.mp4`
  gives 206.
- The Mac app's server runs with Finder's PATH (no `/opt/homebrew/bin`). `motion/ffmpeg.ts`
  looks in `FFMPEG_PATH`, Homebrew and `/usr/local/bin` first. A Mac without ffmpeg
  gets "Moving photos need ffmpeg".
- Astro's dev server reads a whole request body into memory before the route runs, so a
  size check in a route can't answer early there (a 4 GB clip just sits). The built
  server streams it, and the 413 works.
- ffmpeg 9 takes an output's colour tags from the frames, not from `-colorspace` flags.
  Tag with `setparams`. Compare pictures in RGB: sharp's greyscale and ffmpeg's
  `-pix_fmt gray` give different values for the same frame.
- In zsh, `$K:end_frame` inside a filter string is read as a `:e` modifier. Write `${K}`.

- Cover cut-outs (`lib/motion/cutout.ts`): the Swift helper is compiled from the source inside
  that file into `~/Library/Caches/Colour Archive/cutout-<hash>`; changing the source makes a new
  one. It checks `xcode-select -p` first, because a bare `/usr/bin/swiftc` without the Command Line
  Tools opens an install prompt. No tools: the plain loop, and the endpoint says 501.
- AVFoundation reads a file's type from its extension: the cover helper's temp files end in
  `.part.mp4`. A `.part` file gives "no video track".
- AVAssetWriter fails ("Cannot Save") when its output file exists: the helper deletes it first.
- ffmpeg's `tmedian=radius=N` gives back N frames fewer at each end, and its output is shifted:
  `tpad=start=N:stop=N:start_mode=clone:stop_mode=clone` before it keeps the count and the line-up.
  Check: `ffprobe -count_frames` on the cover equals the helper's `"frames"`.
- In headless Chrome a looping video holds ~2 frames at its restart (50 ms), with `loop` or with
  two copies taking turns. A video that isn't in the page gets no frames decoded after a seek.
- `npm run a11y` blocks every non-GET, so it can't open the moving-photo maker (its upload is a
  POST). `tests/round19-subject.e2e.ts` runs axe on the open maker instead.
- In Playwright, `response.body()` from `waitForResponse` can come back empty for a response the
  page reads as a blob (the subject PNG). Pass it through `page.route` with `route.fetch()` and
  `route.fulfill({ response, body })` to keep the bytes.
- Archive photos and Inspiration board pictures share ids (content hashes) and `IMG_DIR` file
  names. Removing a photo from the archive deletes `<id>-*.avif` the board may still show. An e2e
  that adds board pictures to the archive and removes them must keep and restore those files
  (`tests/round19-still-cover.e2e.ts` does). The app itself doesn't check yet.
- A still cover's front layer (`.cover-still::after`) copies the `.cover-photo::after` gradient,
  as `FRAG` in `cover-motion.ts` does: change all three together.
- `npm run a11y` blocks `POST /api/cover/mask`; for it to see a still cover's subject layer, the
  mask must already exist.
- Vision finds no subject in a small, dark, low-contrast figure (`DSC06160` gets 0%): that cover
  stores null and keeps its title in front.
- `cover.ts` → `store.ts` → `smooth.ts` import each other: never use another of the three's
  exports at the top level (a `const X = COVER_FPS` gave "Cannot access before initialization").
  Re-export instead.
- Functions passed to `page.evaluate` from a tsx-run test can fail with `__name is not defined`;
  run `page.evaluate('window.__name = (f) => f')` first.
- With six 60 fps loops playing in headless Chromium (software decode) some loops show 49–58
  frames a second though the median frame time is 16.7 ms. Judge smoothness on the Mac's display.
- ffmpeg's `vstack` drops colour primaries and transfer: tag after it (`stackArgs` does).
- A still cover's breath scales the images inside `#cover-photo`, never the box, so its scrim
  stays put. The subject layer scales whole (its mask must follow), so its `::after` runs
  `coverBreatheBack` (1/1.04): change the scale in both keyframes together. A layer added after
  the breath began is put in step by `currentTime` (`inStep`); check with
  `document.getAnimations()`, where all `coverBreathe*` share one `currentTime`.
- A routed upload in Playwright (`page.route` + `route.fetch()`) sends the XHR's File body empty
  (staging token `e3b0c442…`, the sha256 of nothing). Read the clip reply with a direct API post.
- With `setpts` ffmpeg still assumes the input's rate and fills in duplicate frames: give `-r`
  with it (`slowArgs`).
- The maker's `.mm-len` shows the picked span, not the loop: a pass lasts span − crossfade.
- Text with `visibility: hidden` drops out of the accessible name. To hide a heading's words but
  keep its name, use `opacity: 0` (`lib/ui/title-swap.ts`).
- The cover h1 stays a plain text node until a moving cover first hides it; `album-open` sets its
  `textContent` and title-swap starts again. Anything new that writes the cover h1 should write
  `textContent`, not `innerHTML`.
- A single figure never covers 90% of the 1440 cover title's box: `tests/round19-title-swap.e2e.ts`
  uses a drawn tram (1100×300 in a 1280×720 clip), which Vision lifts as one subject.
- The title-swap check's `drawImage` from the video into a `willReadFrequently` canvas costs
  4–5 ms on the frames it runs: keep it to 1 in 4.
- A `.mine-pin` (or any MapLibre marker element) must not set `position: relative`: it beats
  `.maplibregl-marker`'s absolute and every marker after the first is laid out in flow, off its
  place. Check: a pin's rect centre against `map.project` of its place.
- Plan again with `po` (camera offset) finishes before the place's zone is known, so its
  "at HH:MM" is in the browser's zone while Scout's clock uses the place's. Not fixed.
- Scout flies to a link's place after load: before measuring map positions in an e2e, call
  `map.stop()`, `jumpTo` and wait for `idle`, or a projected point drifts.
- `sips` renders a PDF at 72 dpi and scales it up, too soft to compare thin type; use
  `qlmanage -t -s 2400 -o <dir> file.pdf` (pdftoppm isn't installed).
- `src/lib/motion/smooth.test.ts` has failed once with ffmpeg "Error opening output … No such file
  or directory" in its temp folder; a rerun passed. Worth a look if it recurs.
- Covering a share of a letter's box isn't legibility: an italic letter's telling stroke can be a
  third of its box but half its ink. Measure ink (draw the character in the computed font).
- sharp runs a pipeline in its own order, not call order: `removeAlpha()` or `resize()` after
  `joinChannel()` silently drops the joined alpha or doesn't resize. Split into separate `sharp()`
  calls through `.raw()` buffers (found making #220's opener figures, since removed).
- A probe whose text contains `$$eval(` is blocked by the security hook; use `locator.evaluateAll`.
- `requestVideoFrameCallback` doesn't fire for a seek that lands on the frame already shown (the
  first seek at load): a scroll-played cover draws on `seeked` instead.
- Playwright's `route.fulfill({ path })` sends no Range support, so Chrome can't seek the video
  (every seek lands on 0). To test seeking, answer Range with a 206
  (`tests/round19-scroll-play.e2e.ts` `open`).
- lavfi `gradients` is random without `seed=`: the round 19 e2e clips set `seed=1` so Vision sees
  the same clip every time (it once missed the small aside tram).
- Scaling a cover's subject layer to cover its own outline fails on concave outlines (a raised
  arm: 5% of the figure showed at 8 px). Copies under it at steps of the shift work (6: 0.07% at
  1440, 0.41% at 390). Check with `round19-depth`'s red check.
- A CSS animation made mid-breath (a copy, a new layer) starts a frame or two late; `currentTime`
  alone leaves it 16–31 ms behind. While running, copy `startTime` (`inStep` in cover-still.ts).
- The Cover picker's `#pk-foot` outlives each opening: remove last time's `.pk-tilt` before adding
  one (`album-picker.ts`). `.pk-switch`'s `display` beats `hidden` without its `[hidden]` rule.
- Playwright's `page.pdf()` follows `emulateMedia`: after `emulateMedia({ media: 'screen' })` it
  prints with screen styles. Leave it on print (or null) before `page.pdf()`.
- Playwright rounds a screenshot `clip` to whole CSS px; a sub-pixel band gives "0 height". Clip
  wider and read the band from device pixels.
- A `.bs-spread` row's step layer is its last child for 400 ms: its selectors use `:nth-child(2)`
  for the right page, not `:last-child`.
- Zine cut-outs live in `<data>/.archive/zine/` as `cut-*.png` beside `no-subject.json` (photos
  Vision found no subject in). A probe that makes cut-outs must restore both, not only `zine.json`.
- Playwright won't click a control with `aria-disabled="true"` (it waits for it to be enabled):
  to test that it does nothing, click with `force: true`.
- The cover's subject layer darkens itself by the same scrim as `.cover-photo::after` (in its
  shader). Change that scrim and change `FRAG` in `lib/ui/cover-motion.ts` too, or the subject
  shows lighter than what's around it.
- In a fresh worktree the dev server is plain HTTP (no dev cert) and `public/img` is empty. To see
  photos, symlink a throwaway's `.archive/public/img/*` into it one by one, and delete the links
  afterwards (a file made later needs its own link).
- `[data-reveal]` is the design system's develop-on-scroll (every child gets a view-timeline
  animation). The cover's held title is `[data-title-reveal]`; don't shorten it.
- A cover's title reveal (`lib/ui/title-reveal.ts`) moves a copy over a transparent h1. Anything that
  writes the cover h1 mid-reveal is overwritten visually until it lands (1.6 s); `releaseTitle` shows
  it at once. CSS shows a held title after 4 s if no script runs (`revealSafe`).
- The Cover picker is opaque, so a reveal asked for while it's open (a new style, a brushed subject)
  waits for `picker-closed`. The subject brush listens for Escape at the window in capture; the
  picker's own capture handler skips while `.brush-sheet` is open. Add a sheet over the picker the same way.
- `cover.solid` is only what Vision lifted in 90% of frames: Kyoto's pagoda flickers, so its solid is
  the right-hand building. Slide out then emerges from the building; Subject… brushes the pagoda in.
- In dev, `/img` comes from the worktree's `public/img`, not `COLOUR_ARCHIVE_DATA`: a solid or brush PNG
  the server writes to the throwaway 404s until it's copied (or linked) in.

## Recolour (`lib/recolour/`)
- Apple's DETR (semantic segmentation) is wrong at the size of regions, not only at edges: on a
  twilight tower it called half a stone wall sky and missed the dark sky above the roof. Its
  sky is only a prior: `matte.ts` decides the sky again by colour over the whole picture.
- Vision's person segmentation (and its instance masks) finds nobody when people are small
  (skiers at about 4% of the frame): people come from Vision's matte or DETR's "person" class,
  whichever is larger. In Swift, `CIGuidedFilter` exists only by name (`CIFilter(name:)`, keys
  inputImage, inputGuideImage, inputRadius, inputEpsilon), and `CIImage(bitmapData:)` rows are
  already top first: flipping them turns the mattes upside down.
- Lightroom's RGBTable (`rgbtable.ts`) runs blue fastest, the opposite of our tables; the
  envelope must be zero-padded to 4-byte words (unpadded ones are reported to hang Camera Raw);
  `'` stays literal in the base85 text; the id is the upper-case MD5 of the uncompressed table.
  Adobe's identity ramp rounds up at index 15 of 32, so an identity table stores 0xFFFF there.
- The Image with masks (`render.ts` `regionsPass`): ffmpeg's `maskedmerge` takes planar formats
  only (gbrp16le), and a mask must be the same format: build it from the matte's plane with
  `mergeplanes`, not a colour conversion. Widen the matte to gray16le before `scale`, or the scale
  runs at 8 bits. In a test, `new Uint16Array(fs.readFileSync(small).buffer)` reads Node's shared
  buffer pool, not the file: copy the bytes first.
- A grade back from the grading worker is a copy and not in `table.ts`'s cache:
  `bakeTable(result.grade, s)` silently remakes the parts (about 55 ms). Use
  `tableFromParts(result.parts, result.size, s)`. Each channel keeps only the latest job and
  rejects a replaced one with an AbortError: send the strip's tiles one at a time, and catch.
- A RAW can come under a picture's name (a GR IV DNG as `….jpeg`). sharp opens a TIFF-based
  RAW (DNG, ARW, NEF) as a TIFF and reads page 0, the camera's 160×120 thumbnail, with no
  error: the photo is blurred and letterboxed. Check the bytes too (`isRawBytes`), wherever a
  file comes in. Decode it under the extension its bytes say (`rawExtension`): sips reads by
  extension, and the Mac app has only sips (opened from Finder, no Homebrew on its PATH, so
  no LibRaw). A real ARW called `.raw` or `.jpeg` fails in sips; the test DNG
  (`raw-fixture.ts`) called anything but `.dng` gives its thumbnail. Byte 8 of an ordinary
  TIFF is often its first pixel (sharp writes pixels first): CR2 needs its whole mark and its
  directory at 16. LibRaw leaves a DNG uncropped (6224×4160 where Lightroom shows 6192×4128).
- sharp here reads AVIF but not HEIC (`sharp.format.heif.input.fileSuffix` is `['.avif']`). An
  imported HEIC goes through macOS `sips` to TIFF first, which drops its EXIF: the import keeps
  it in `exif.bin` beside the file. sharp 0.34 reads no EXIF from a TIFF either; a 64 px JPEG
  that sips makes from it keeps the EXIF, so a TIFF import's `exif.bin` comes from that.
- node:test `mock.timers` doesn't reach a named `import { setInterval } from 'node:timers'` (call
  `timers.setInterval` through the default import), and its fake timer ignores `unref()`: test an
  unref'd timer in a child process that must exit.
- sharp 0.34 with 16 bits: `toColourspace('rgb16')` on an 8-bit source multiplies by 256, not
  257 (white is 0.996); a 16-bit raw input given `withIccProfile` crushes darks (48 → 0); raw
  16-bit output needs `.raw({ depth: 'ushort' })`; `.tiff()` won't write 16 bits. `withExif`
  always adds an Orientation tag. Notes in `render.ts`'s header.
- The Image's pixels come back from ffmpeg as raw data, so `keepExif()` has nothing to keep:
  `exifFor` in `render.ts` copies the original's EXIF block and edits it (Orientation 1,
  Software, pixel size, thumbnail dropped). Then `withoutPlace` takes out the GPS, as Save does.
- A Lightroom preset sets every field it contains. Match's `toXmp` always wrote
  `Exposure2012`, which would reset a photo's own exposure; Recolour writes with
  `colourOnly`. It still sets Colour Mixer, Colour Grading, Point Color, Vibrance and
  Saturation outright, replacing the photo's own values for those.
- Table smoothness can't be "neighbouring lattice points within ΔE 2 of each other's change":
  plain black and white moves them 4.5 apart at 33 points. The test is that the 33³ table holds
  the grade between its points (p99 < 1, worst < 3 ΔE on random colours).
- Judge a grade change two ways, both local: Luca's boards × six photos
  (`node_modules/.cache/recolour/sheet4.mts out dir strength boards`) and Huedini's own
  results, per photo (`perphoto-lib.mts` + a scan like `hlscan.mts`; side by side with
  `compare.mts`). The unit palettes caught neither of the first two grades' faults.
- The per-photo bench (mean colour gap per cell) rewards hedging: when a hue is unsure, grey
  scores best, so a fit drifts toward washed out. Check output chroma against Huedini's per
  set (`clevel.mts`, `polar.mts`) and look at the collage before taking a lower number.
- Huedini's pairs, from its public videos only (scratchpad `hd/`, rebuilt by `*-pairs.mjs`):
  the launch video's collage tiles drift, so each is registered (scale + shift, NCC) before
  pairing; originals are frames 16–46, graded 49–61, 64–76, 79–94. The tent tile isn't
  graded: leave it out. The neon clip's wipe glow is ~15 px wide, so pair across frames, not
  across the line. The dragon clip is a re-render: flat-area means only.
- Huedini's lightness follows "keep HSL lightness" plus a pull toward the swatches' lightness
  (cross-validated). Keeping HSL lightness (max + min) draws contour rings round a clipped sun:
  keep the mean of R, G and B instead, and only where chroma rises (`lightGainAt`).
- Any weight on lightness in the sharing out (a lighter swatch for a lighter colour) makes the
  table jump between neighbouring colours, which a bigger table doesn't fix. `castReach` gets
  a grey's colours to the palette's cast instead, and needs `softness` 0.1 (not 0.063) to stay
  smooth. Check every change with `smooth-boards.mts` (worst under 2.5) and `steps.mts` (8-bit
  neighbours, worst under 2.5) as well as the tests.
- A straight mix between opposite hues passes through grey (the muted skies); a turn round the
  hue circle instead drew bands, grain and speckles. The straight line pushed past the mix
  (`hueCommit`) is smooth; gate it on the colour's own chroma or near-greys speckle.
- A partial mix between yellow and teal passes through lime. `weakKeep` keeps the colour's own
  hue when it's given a pale nearby hue, or in the highlights a hue a way round; a strong one
  (green given teal) must still be taken, so the unit test for that stays. `lime.mts` counts
  the lime round the sun per board. A pale yellow glow beside a pink sky still reads green to
  the eye though it measures yellow (board 11): contrast, not the grade.
- `node --test` skips files under `node_modules`, so a test kept beside the scripts in
  `node_modules/.cache/recolour/` never runs (and says 0 tests, not an error).
- The audit's checks are in `scripts/recolour-audit/` (`npm run recolour:audit -- <check>`, 25 Dec);
  the older one-off scripts still sit in `node_modules/.cache/recolour/` (git-ignored), with
  Huedini's pairs under `hd/` until `npm run recolour:audit -- keep-bench` copies them into the
  data folder (`.archive/recolour-bench/hd/`, on Luca's OK). With no `photos.json` kept there the
  checks pick the archive's most colourful photos, so their numbers differ from the old scripts'.
  `git grep` skips untracked files: check a new folder for names with `--untracked`.
- Light and shade (decisions, 23 Dec). Against Huedini's pairs by band of light (`resid.mts`),
  the share-out alone puts 1.3–2.3× Huedini's colour in the shade and less in the light; its mid
  lightness is per photo (rock +16, mountain −17), so no tone rule fits it.
- A plain quantile match of light (histogram matching) draws a cliff where the palette has a
  gap in its light: a near-black palette with one light swatch sent L 0.85 → 0.40 and 0.90 →
  0.75 on the snowy clip (slope 22), which banded and blotched skies and amplified noise 14×.
  The map's slope is clip-limited (1/2.5…2.5, what was clipped spread evenly) and both spreads
  are 10% even. Check: `zdiag.mts <board> <clip>` prints the map and its steepest slope.
- Choosing the palette's colour by light alone turns a hazy sea brown when a brown sits at its
  light. The swatches are weighted by the share-out the colour already gets; a power above 1
  on it (`zoneColour`) doesn't help, the last trace (+0.006 brown at chroma 0.01) is the
  share-out's own. Test: "keeps a hazy grey-blue sea out of the brown".
- The light layer overrode the highlight rules at first (lime round a sun under a teal board,
  a light colour moving as far as a mid one): they apply in the layer too, but only to colours
  with a hue of their own, so snow and cloud still take the light's colour. Near black and white
  only the layer's own change fades: fading the whole chroma left a pale disc round a sun's core
  (#ffff00 lost a quarter of its chroma). Check: `ring.mts <grade.ts> '{}'`, `lime.mts 11`.
- A halo round a sun had two causes. The layer's tone darkened the inner glow (mean chroma
  0.151 → 0.133 at L 0.78–0.84): a colour with a hue of its own keeps its lightness, fading in
  over L 0.65–0.9 and chroma 0.04–0.14 (at L 0.7, C 0.1 only about 7% of it). Relight brightened the outer ring: it fades out over L 0.65–0.9, turns hue at most
  `litTurn` 25° and keeps chroma (`litGain` 0). Check: `halo.mts 4 '<looks>'` prints mean
  chroma by band of light for the sunset photo's bright colours; each band should match today's.
- A hue limit written as `sign(turn) × min(|turn|, most)` swaps sides at half a turn: a light
  opposite a colour's hue turns it through grey, the sign of the turn is a coin toss there, and
  neighbouring levels came out 25° one way and 25° the other (3.5 ΔE). The allowed turn falls to
  none toward 180°. `smooth-boards.mts` (3,000 random colours) missed it; `steps.mts '<params>'`
  grades 840,000 pairs of 8-bit neighbours and prints the worst step (2.49 with today's grade).
  Test: "relights smoothly where the light is opposite a colour".
- The spreads of light fold each bell back at 0 and 1: cut off there, a blown sky or a #fff
  swatch counted for half its share.
- The light map depends on the photo's sample as the share-out does: the sheet sends `light`
  (65 points) with `bias`; a request without it gets the Mac's own light map.
- Audit any grade change on his material, all local in `node_modules/.cache/recolour/`:
  `audit.mts '<looks json>'` (smooth, noise gain, light/shade split, hue flips, clipping, detail
  in shade and light; two clips and three photos × all boards), `bench-looks.mts` (Huedini's
  pairs, any look), `lucasheet.mts <out> <clip:frame> <boards> <height> '<looks>'` (labelled
  sheet). Classic methods to compare against: `baselines.mts` (Reinhard, MKL, IDT, Chang 2015,
  split tone), checked by `baselines-check.mts`. They separate light and shade more only by
  stretching colour over the whole frame (teal skies, red beaches, IDT's blotches).
- Prototypes: `zones.mts` (the layer outside the engine), `zbench.mts`, `zsmooth.mts`,
  `hdsheet.mts` (Huedini's mountain and skier tiles beside ours).
- The sheet's preview and the Mac's Image must use the same grade: the transport depends on
  the photo's sample, and the two samples differ. Image and Preset carry the sheet's `bias`
  (one finite number per swatch, else ignored; `readRequest` in `source.ts`).

- Skin's window (`skinness`, #231) needs wide edges. A teal board turns the hue just outside it
  teal and the hue inside it not; over a 10° edge that is a 4–6 ΔE step between 8-bit levels.
  The change needs about 30° of hue, and chroma out to 0.22. At the low-chroma edge the graded
  colour can be far stronger than its own (up to 2.4 × + 0.09), so holding its graded chroma at
  skin's hue made the 33³ table stray 3.8: the kept chroma is capped (1.3 × + 0.02) and the
  window fades in over C 0.005–0.045. Check: `skin.mts`, `skin-steps.mts` (every 8-bit
  neighbour in or by skin), `skin-where.mts` (where the table strays).
- `skin.mts` counts hue drift only where the result keeps a colour (C ≥ 0.02): under the two
  grey boards skin goes grey, and a grey's hue is noise (it read as p90 19°).
- Separation: groups as sharp as the share-out (`sepTemper` 1) made the table stray 3.1 and an
  8-bit step 4.6 at `sepKeep` 1, where a colour passes from one swatch's group to the next.
  Most merging was colours given a grey swatch: gated off where the target is grey, separation
  left 15.7% merged at any strength. `probe-sep.mts '<params>'` measures it; read its "boards
  with room for hues" line, since on a one-hue board two hues becoming one is the look.
- Separation handing back each colour's whole offset re-made the photo's own hues under a sepia
  board (35% of colours more than 60° off its hue, 1% before): the offset across hues is kept
  only as far as the board spreads round the circle. Kept along the hue as it was, a colour on
  the far side of its group's hue went past grey to the opposite hue (14%): it shrinks toward
  grey instead. Check: `mono.mts <grade.ts> '<params>'` (sepia and one teal).
- "Universal" (Luca, 24 Dec) is measurable: `alloc.mts '<params>'` scores, on Huedini's 24
  pairs, how far apart the photo's colours end (spread), how many distinct pairs merge, and
  chroma, for Huedini and for ours. Most of our merging is the light layer (`zoneMix` 0: 21% →
  11%), but turning it off pulls colours together (spread 1.09 → 0.84); a sharper share-out
  (`quietSoftness`) fixes both, as the layer picks among the swatches the share-out gives.
- A sharper share-out (`quietSoftness` 0.04) makes the table stray 3.62 at board 10's yellow
  cusp (2.32 there today on the same sample), not through those colours' own softness (they are
  vivid) but through the photo's shares: the lattice points on sRGB's g = 1 face come out
  lighter (L 0.967 → 0.974) and lose chroma to the gamut. Fading the sharpness out in the
  highlights doesn't help. `cusp-dbg.mts` prints those corners. 8-bit steps stay fine (2.39).
- `smooth-one.mts <board> <photo>` disagreed with `smooth-boards.mts` for the same board, photo
  and params (2.16 against 3.62; `cusp-dbg.mts` sides with smooth-boards). Use
  `ONLY=<board> smooth-boards-only.mts '<params>'` instead.
- Separation also handed back relight's turn (a green the light turns 4.1° turned 0.3°):
  relight runs after it, in `gradeOklabRaw`, from what `gradeCore` keeps in `lit`. Test:
  "relights as shipped, with the skin and separation keepers on".
- `smooth-boards.mts` (3,000 random colours) and `steps.mts` (random 8-bit pairs) both miss
  small regions. Board 10's brightest yellows (L 0.97, the sRGB cusp, where the table's corners
  are clipped to C 0.08 and the colours between them aren't) stray 3.0 on a 20,000-colour sample
  before #231; every 8-bit step there (`yellow-steps.mts`, or the reviewer's
  `yellow.mts <grade.ts> <params>`) is 2.81 at worst, with relight on or off. Separation made it
  3.65 until it faded out over L 0.78–0.92; now 2.81 again. Wide gamut (#231 1.6) changes that
  region.
- Separation grades each colour's group too, so a 33³ table takes about 66 ms to bake, not 30.
- A Compare spec (`npm run compare -- make <spec.json>`) names archive photo ids: keep it out of
  the repo (the scratchpad or the data folder), as nothing ignores it there. The page's
  `data-first` and the API's `sides` name the versions, so devtools would unblind a round.
- `probe-audit.mts preset` must run from the repo root (Match's Lightroom tables are read from
  `public/match-lr/` relative to it). The audit scripts read `ARCHIVE` for the throwaway archive.
- Resolve reads 3D LUTs trilinearly unless Project Settings › Color Management › 3D Lookup
  Table Interpolation says Tetrahedral; the preview, ffmpeg and `lut:check` are tetrahedral.
  On the S-Log3 LUT under all 14 boards the two readings differ by p99 0.81, worst 4.57 ΔE at
  65³ (2.30 and 12.9 at 33³): check Resolve set to Tetrahedral (`interp.mts` measures it).
- The S-Log3 LUT reads Sony's code value as written (code / 1023, data levels): Sony flags its
  camera files full range (ffprobe `color_range=pc`) and Resolve's Auto reads them so. Luca's
  clips: Y′ black 93, S-Log3's 0% is 95. Read at video levels instead the picture is off (grey
  0.173 for 0.18, 90% white 1.13): `npm run lut:check -- cst` scores both and says which fits.
  Unverified in Resolve until Luca runs it (Resolve isn't on this Mac).
- Sony's XML (`NonRealTimeMeta`: CaptureGammaEquation, CaptureColorPrimaries, CodingEquations)
  sits in the last ~2 KB of an XAVC MP4, not in ffprobe's tags (`clips.ts` reads 256 KB at each
  end). A clip passed through another app loses it and reads as Rec.709.
- A LUT on a log lattice at 33 points strays from the exact maths by ~1 ΔE p95 on real frames
  (the matrix's clip at 0 and the shoulder fall inside cells); 65 by 0.3. Uniform random codes
  are mostly colours no camera records: test with camera colours (`footage.test.ts`).
- The sheet's preview of a clip and its LUT through ffmpeg agree to p50 0.38, p95 1.0 ΔE at
  full size (the snow clip); compare at full size, since downscaling log codes and graded pixels in a
  different order alone gave p95 3.
- sharp 0.34 reads a 16-bit TIFF as 8-bit sRGB through `.raw({ depth: 'ushort' })` alone (65535
  comes back 255): `.toColourspace('rgb16')` on the 16-bit path (`readTiff16`, tiff16.ts).
- ffmpeg's keyframes: `-skip_frame nokey` decodes each one (2 s for a 4K clip); the packets'
  `K` flag (`-show_entries packet=pts_time,flags`) reads them in 0.2 s. Sony's first keyframe
  is at 0.08 s (two B-frames before it); `-ss` counts from the format's `start_time`.
- HLG: after `colorspace=all=bt709:iall=bt2020:itrc=bt709` the frame is already BT.709, so the
  scale's `in_color_matrix` is bt709, not the clip's bt2020 (`matrixOf`).
- ffmpeg 9 drops `-color_trc smpte2084` given as an output flag (reads back `unknown`): a test
  clip that must be PQ is tagged with `setparams`.
- On the Archive, Chrome's inspector cache can drop the `/api/recolour/clip` reply body before a
  test reads it ("Request content was evicted"): read it through `route.fetch()`.
- A probe that closes the browser with the sheet open leaves the clip's folder (no `pagehide`);
  forget it (`POST /api/recolour/forget`) or wait for the 2 h sweep.

## Albums
- A prerendered dynamic route in dev keeps getStaticPaths' first answer until a source file
  changes, so an album made after that answered 404. `albumsOnRequestInDev` in
  `astro.config.mjs` renders `src/pages/album/*` on request in dev (the Mac app does the
  same through renderOnRequest). Astro then warns "getStaticPaths() ignored"; harmless.
- `Astro.isPrerendered` is true in dev as well as in a build (false only on the Mac app's
  server). Private albums show when `!STATIC && (import.meta.env.DEV || !Astro.isPrerendered)`.
  A plain `npm run build` prerenders, so it must list public albums only too.
- The brand menu, "Not in an album" and ⌘K follow album changes without a reload
  only through the event `lib/ui/album-api.ts` sends (`albums-live.ts` hears it). Change an
  album any other way and they stay as rendered.
- A deleted album's slug is taken for two minutes (Undo). A test that makes the same name
  again gets `name-2`: clear `deleted` in the throwaway's `.archive/albums.json` first.
- `Buffer.slice()` is a view, not a copy: blanking a photo's GPS in one changed the original
  bytes too. Copy with `new Uint8Array(part)`.
- Elements moved out of a parsed document (`albums-live.ts`) can't be found in it afterwards:
  look in the page. Nothing fails; the open album just doesn't redraw.
- A browser's own image drag cancels a pointer drag: prevent `dragstart`. Synthetic pointer
  events don't show it; test with `page.mouse`.
- On a phone the cover's chapter strip takes taps for 44px below its line. Put anything new
  under it lower than that, or `npm run a11y` reports target-size.
- Check privacy after any change to the home page or album pages: a `PUBLIC_STATIC=true`
  build of a throwaway with one private album, then `grep -rl '<private name>' dist` finds
  nothing.

## MapLibre / WebGL
- To know whether the globe covers a point of the screen, ask
  `map.transform.isPointOnMapSurface(point)`. A radius worked out from the zoom ignores
  perspective, tilt and the panel's padding: it said "covered" at z3.3 with all four corners bare.
- Add sources and layers on `style.load`, not `load`.
- `setPaintProperty` on a missing layer fires `error` instead of throwing: check
  `getLayer` first.
- Vector tiles load in a worker; they don't show in main-thread resource timing.
- Custom layers get a zero-width `depthRange`, clears are masked like draws, and MapLibre
  caches GL state: set `depthRange(0,1)`, open masks before clearing, save and restore
  everything. Verify by reading pixels.
- Don't expand screen-space line ribbons in a custom layer (hung the GPU process).
- Clustered HTML markers must rebuild on `render` with a dirty flag; images inside
  markers and popups need eager loading.
- `fitBounds` throws ("reading 'center'") when its padding plus the map's own padding
  leaves no room, which happens on a phone with the sheet up. Anything after it in the
  same function never runs (R13-30). Guard `cameraForBounds` and fall back to `flyTo`.
- Esri imagery sends a 2,521-byte grey "Map data not yet available" JPEG with HTTP 200
  where it has none. `?blankTile=false` gives a 404 instead, but that 404 has no CORS
  header (a console error per tile). `satellite-protocol.ts` spots the size and uses an
  ancestor tile instead.
- Mapterhorn elevation stops at different depths by place (z17 Alps, z16 Lake District,
  z12 Patagonia) and 404s below that; `terrarium-tile.ts` cuts the tile from an ancestor.
  The east–west stripes over Patagonia are in Mapterhorn's data, not our decoding.
- `queryTerrainElevation` returns 0, not null, before the terrain tiles load. Wait for
  `idle` or terrain `sourcedata` before placing anything on the ground.
- Standing (Eye level), MapLibre's tile zoom fails both ways. Its glancing-angle penalty
  uses the camera's height over the centre, about 0, so every tile came in at z0.
  `setSourceTileLodParams` zeroes the penalty only at one exact value (horizon 89.25°);
  just off it, it becomes a boost of ~25 zooms and the page locks up. Use the
  per-source `calculateTileZoom` hook (`eye-camera.ts`).
- Terrain draws draped layers into a pool of 30 textures. Each unbroken run of draped
  layers is a "stack", and stacks steal each other's slots: with 2 or more stacks, or
  more than ~28 terrain tiles, every tile redraws every frame (220 ms against 18).
  Check `map.painter.renderToTexture._stacks.length` and
  `map.terrain.tileManager.getRenderableTiles().length`. `keepDrapedTogether` in
  `view/page.ts` keeps one stack: on every style change it lifts each non-draped layer
  (circle, symbol, fill-extrusion, custom) above all draped ones. So a new layer's
  `beforeId` only orders it among layers of its own kind.
- `getStyle().layers` leaves out custom layers; `getLayersOrder()` has them all.
- ScaleControl's move handler calls `unproject`, which with terrain reads pixels
  back from the GPU (185 ms per move while standing). Standing removes it.
- MapLibre bug: past the elevation's maxzoom, `getTerrainData` assumes the elevation
  tile is the overscaled tile's own parent, so a coarser one floats buildings off the
  hillside. Keep each source's tile zoom at or under its own `maxzoom`.
- `getCameraAltitude()` is NaN on the globe transform. Work it out from
  `transform.elevation`, pitch and `cameraToCenterDistance`.
- Under SwiftShader (no GPU) the 2D map takes 0.6 s a frame and standing 2.5–6.5 s
  while tiles load. The page freezes, Vite's reload socket drops, and the console fills
  with "send was called before connect". Run eye-view tests on Metal (`gpu: true` in
  `tests/features.e2e.ts`).
- Arrow keys step Scout's time from a document keydown handler. Anything else using
  arrows (standing, night free-look) needs a capture-phase listener and
  `stopImmediatePropagation`.
- Scout ignores a `z` in the address. A probe that needs a zoom calls
  `window.scout.map().jumpTo({center, zoom})` after load.
- Estimated trees and buildings never move the "light windows" (first and last direct sun),
  so the pin's shade note can't come from them: `notePin` reads `shadowCeilingAt` at the pin
  (eye 0.3 m) and keeps known and guessed shade apart.
- Estimated shadows are hatched in the fragment shader (negative darkness, `discard` on a
  diagonal). The fallback 2D shadow layer has no shader and stays unhatched.

## Publishing
- A public build still writes `dist/server`; only `dist/client` is published. Check
  Mac-only markup there with `grep -o 'id="x"' dist/client/index.html | wc -l`: the page
  is one line, so counting lines finds script references too.
- Netlify's upload refused the two Scout functions from Aug 2026, so there are none now:
  the published Scout reaches Nominatim through `public/_redirects` (`/nominatim/*`,
  200 proxy) and parses in the page. Don't add a functions directory; every
  `netlify deploy` would try that upload again. `npm run drift` says whether the proxy
  answers.
- A Netlify proxy forwards the query string as is; Nominatim answers it from Netlify's
  IPs. If it ever starts refusing, Photon (komoot) sends CORS headers and needs no proxy.
- "Netlify looks old": compare it with the Mac app (`127.0.0.1:43210`, the real archive),
  never with :4400, which is often a session's test server on a throwaway archive
  (`ps eww <pid>` shows its `COLOUR_ARCHIVE_DATA`). The public site has only the Archive,
  Scout, `/get`, `/book/view` and the 404.

## Mac app updates
- `app.getVersion()` in a packaged app reads `Contents/Resources/app/package.json`, not
  Info.plist. A hand-made test version needs both changed, then `codesign --force
  --deep -s -`. `node_modules/.cache/updater/e2e.mts` does the whole round trip in scratch.
- An app relaunched by `open` gets no environment: test copies pass `COLOUR_ARCHIVE_*`
  through the install script (`open -n --env`), or the relaunch opens the real profile.
- Releases are signed with one self-signed certificate, "Colour Archive Release"
  (`desktop/after-sign.cjs`, from two repository secrets), so macOS keeps its grants
  across updates. A build without it is ad hoc, and every signed copy refuses it as an
  update ("The download isn’t signed by Colour Archive."). Check: `codesign -d -r-` on
  the app prints `certificate leaf`, never `cdhash`.
  The two secrets only exist since 30 Dec 2026: every release before (to v0.2.4x) is ad hoc,
  so the first signed one installs over them (the updater skips the pin for a `cdhash` app).
- After a test with a throwaway keychain, set the user search list back to the login keychain
  by its path (`security list-keychains -d user -s ~/Library/Keychains/login.keychain-db`).
  Feeding back the printed list left a broken entry once, and `find-generic-password` then
  found nothing.
- codesign finds an identity only when its keychain is on the user search list, even
  with `--keychain`. A self-signed one shows `CSSMERR_TP_NOT_TRUSTED` and still signs.
  `-R` takes the requirement as a separate `=…` argument; joined (`-R==…`) is a syntax error.
- While a release goes out without the release certificate (ad hoc), macOS may ask
  about the Keychain at launch after an update: the app decrypts the notes key when its
  server starts. Denied, `ready` is false and the Notes button stays hidden, though
  "Remove Key" still shows (the file exists).
- GitHub refuses retired runner images (`macos-14` failed the first release). The
  release job runs on `macos-latest`.
- The round trip's scratch copies show in the Dock (hidden or not), and a Dock Quit
  ends a run as "never saw … Ready" with `before-quit` but no `app.quit` in `app-N.log`.
  To tell it from a bug: `/usr/bin/log show --start … --end …` (zsh's `log` is a
  builtin) shows `com.apple.dock:CopyMenu` then "Handling Quit AppleEvent". Run it
  when nobody is using the Mac.
- The updater downloads with `node:http(s)`, not `fetch`: Electron's fetch (undici)
  failed `assert(!this.paused)` and threw out of the main process when the 200 MB
  body was paused for the disk as its socket ended. It came and went between runs of
  the round trip (`node_modules/.cache/updater/e2e.mts`), which logs main-process
  exceptions to `app-N.log` in scratch.
- A quiet-moment swap waits while any request is open, so a long-lived request (an
  `EventSource`, a long poll) to the app's server would hold every update back until quit.
  There are none today; a new one should go through a listener outside `tracked()` in
  `desktop/server.mjs`, or the update needs a quit. A server job that should hold it too
  wraps itself in `whileBusy()` (`src/lib/busy.ts`).
- Quiet times are 10 min and checked each minute; tests shorten them with
  `COLOUR_ARCHIVE_QUIET_MS`, `COLOUR_ARCHIVE_QUIET_CHECK_MS` and `COLOUR_ARCHIVE_ACTIVITY_MS`.
  A version that failed to install leaves `<version>.attempt` beside it in `updates/` and
  isn’t tried again by itself (quit or Restart to Update still install it).
- The Updates panel reaches the updater through the server, not a preload: `main.cjs`
  posts `{ type: 'app-update', status }` to the server process, which keeps it on
  `globalThis[Symbol.for('colour-archive.app')]` for `/api/updates`; actions go back as
  `{ type: 'app-action' }`. Outside the app (dev, the published site) `app` is null and a
  POST answers 409. The first `/api/updates` on a cold server waits up to 3 s for the
  published stamp, and the panel stays empty until it answers.
- To tell which version Luca was on at a given minute, read
  `~/Library/Logs/Colour Archive/update.log` ("Installed … 0.2.N"). File mtimes inside
  `/Applications/Colour Archive.app` are the CI build's (kept from the zip), so they
  can look earlier than they are. Use `stat -f %Sc` (change time) for the local install.
- The round trip's step 8 (launch 6) is Update Now; it leaves a 5-minute timer, so the
  script lingers ~5 min after `E2E PASS` and still exits 0. Its screen capture of the
  reopened window lands in scratch as `launch6-front.png`.

## Found in round 21 (builders, ports, the Mac app)
- Headless Chromium reports a screen the size of the window, so a page with the Mac app's user
  agent decides it's full screen (`html.mac-full`) and drops the window-button padding. Give the
  context a larger `screen` (`{ width: 1728, height: 1117 }`) when checking `html.mac-app`.
- The built server (not dev) refuses a form POST with no Origin: Astro's `checkOrigin` answers
  403 "Cross-site POST form submissions are forbidden". A test of "no Origin" on the dev server
  passes where production fails; the share Shortcut sends `Origin` for that reason.
- `shortcuts sign` crashes unless a Form file field is `WFItemType 5` with
  `WFTokenAttachmentParameterState` (`src/lib/shortcut.ts`).
- In dev, editing a module that `lib/match/session.ts` imports reloads it and drops every Match
  report not kept; an arrival's Check then has nothing to open.
- "ENFILE: file table overflow" in a dev server's log (and 500s from `/api/notes/words`,
  `/api/devices`) means the whole Mac is out of open files, not a code fault. Old dev servers hold
  them (six from 22–29 Dec held ~58k of 68k on 31 Dec): `sysctl kern.num_files`, then
  `lsof -n | awk '{print $2}' | sort | uniq -c | sort -rn | head` and stop the stale ones.
- Two builders at once: one asked for a port that was taken, Vite moved it to the next, and its
  baseline e2e ran against the other builder's server and data. Start every server with
  `--strictPort` and check the ready line names its port before a run.
- `git stash` in a worktree is shared with every worktree: a builder's `stash pop` applied part of
  an old `fix/match-and-archive` stash and left four files in conflict. Commit instead.
- Scout's R5-4 tests need the second-opinion cloud mocked (`modelsAgree` in `round5.e2e.ts`): the
  page fetches ECMWF and GFS from Open-Meteo itself since round 18, and real disagreement marks
  days "unsure".
- Round 20's undo bar leaves in 150 ms (`undo-life.ts`): a test that checks it's gone right after
  Undo must wait for it (`waitFor({ state: 'detached' })`).

## Open
- Tailscale isn't installed on the Mac yet, so phone-from-anywhere isn't live.
- Nothing publishes by itself since D1: after photo changes in the app, run
  `npm run deploy:site` (`npm run drift` says whether the site is behind). Publishing
  from the app itself isn't built: it would need the app to reach the repo on the
  Desktop (a TCC prompt after every self-update) and run its build.
- Standing doesn't model the earth's curve: peaks 100 km off are drawn ~0.45° high.
- `tests/round16.e2e.ts` "#192 on an iPhone Save opens the share sheet, or waits as Share when
  the tap is too old" fails on `round-21` as on its base (30 Dec): "three photos shared" after
  the test's 4 s wait. Not looked into.
- CI's `smoke` job: after round 21's fixes `npm run smoke` passes 26 of 26 on the Mac; CI's
  failures (15 Scout tests) weren't reproduced here, so they may be CI-only (network, SwiftShader).
