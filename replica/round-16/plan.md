# Round 16: albums, and what else is worth changing

Date: 2026-12-03. Filed as issues #190–#202. Sizes: S is about a day, M a few days.

> **Correction, later the same day.** Albums were already built on 1 December and never merged; this
> plan missed them because they sat uncommitted in another worktree. They are now on current `main` in
> the `albums-main` worktree, with item 1's two fixes, waiting for Luca's word to ship. What exists:
> `replica/albums/plan.md`. Still to build from items 2 and 4: **Select** on the Archive grid, **Not in
> an album**, **Album from a search or colour**, **Album on Add & remove**. Both choices at the end were
> settled on 1 December: the title has its own row on a phone, and albums are private until switched on.

## The order I'd do it in

| # | change | size | why |
| --- | --- | --- | --- |
| 1 | Fix your two open feedback notes: **done, not merged** | S | Both still happen in the app until it ships |
| 2 | **Albums**: pick photos, open them from the title: **built, not merged** (Select is left) | M | Your idea. People's album complaints elsewhere show what to get right |
| 3 | Search that knows dates, cameras and film | S–M | "Sony" finds 1 photo, the wrong one; 71 were shot on one |
| 4 | Albums, part two: "Not in an album", from a search or colour (arrange, cover and phone are built) | S | The details people complain about most once albums exist |
| 5 | Save a photo or an album out of the app | S–M | The photo viewer has no way to save a picture |
| 6 | A photo on the cover, new each day | S | The app opens on a black screen; worth trying, easy to undo |

One thing only you can do: **add the two signing secrets** (see "Needs you" below). Without them
the iCloud inbox stays blocked, and that is still the main way photos could arrive by themselves.

---

## 1. Your feedback notes (S)

- **Scout: white behind the globe when zoomed in.** Reproduced. `globeFillsView()`
  (`lib/scout/view/space.ts:151`) assumes the globe sits in the middle of the screen. The side panel
  pushes it right, so a corner is left uncovered, and `page.ts:915` paints that corner in the map's
  cream colour. Fix: allow for the panel and the tilt when deciding whether the globe fills the view.
  **Done when** the same view shows the galaxy in every corner, in 2D and 3D, panel open and closed.
- **Inspiration: gap above the top bar.** Reproduced by measurement. The header is 145.4 px tall,
  `lib/ui/page-head.ts` reads it as 145, and the 0.4 px left over is a slit where photos show
  through. Fix: measure the exact height. It also fixes Add & remove, which uses the same header.
  **Done when** the glass starts at 0 or above at 2× on all the pages that fold.

Two open issues look finished in the code and can be closed after a quick check: #107 (a failed search
now says so) and #115 (the Book's duplicate flag was removed in #188).

---

## 2. Albums (M)

**Problem.** The archive has one order, colour. There is no way to keep a choice of photos together.

**What you do**
1. Press **Colour Archive**, top left. A menu drops down: All photographs, your albums, New album.
2. Press an album. The page shows only its photos, under its name. The title now reads that name.
3. To fill one: press **Select**, tap photos, press **Add to album**.
4. From a single open photo: press **Album** and tick the albums it belongs in.

**Design**
- The menu is the Genres menu's own style (`.genre-menu`), so nothing new to learn. Each album shows
  its first photo, its name and its count. Newest at the top, and the order never changes by itself.
- Apple's rule for this control: "After people choose an item in a pop-up button's menu, the menu
  closes, and the button can update its content to indicate the current selection."
  (`pop-up-buttons.md`)
- Today the title takes you back to the cover. **All photographs** does that from now on.
- An album opens like a chapter: name, count, a strip of its colours, then the photos. Next, previous,
  the "5 / 12" count and the slideshow all stay inside the album.
- While selecting, the bar "3 selected · Add to album · Cancel" takes the tab bar's place. Shift-click
  picks a run, as on Add & remove.
- A new album's name is filled in from its photos ("Landscape, August 2026") and selected, so typing
  is optional. Earlier rounds found that features which need typing go unused.
- Words used: All photographs, New album, Select, Add to album, Cancel, Album. Failure: the corner
  note "Couldn’t save album".
- **Phone.** The title is hidden on phones today because the bar is full. It fits, at 390 and at
  375 px wide, if All / Digital / Film moves into the Genres menu. Measured on the real page.
  A long album name is cut short with an ellipsis.

**How it's built**
- `albums.json` in the archive's private folder, saved the way the zine is (`lib/zine-store.ts`):
  versioned, so two devices can't overwrite each other, with one backup. Added to `.gitignore`.
- A removed photo leaves its albums; if you restore it, it comes back to them (its id is made from the
  file itself).
- `/api/albums` to read and save; the menu and Select in `index.astro`; ⌘K gets "New album" and
  each album by name.
- Traps: photos already use `::after`, so the tick needs its own element. The viewer's list of photos
  is fixed when the page loads (`index.astro:1585`), so it needs an album order to follow. Menu rows
  built at runtime need `:global()` styles.

**Decisions touched.** The title's job (back to the cover) changes. On phones, All / Digital / Film
moves one tap away. Replaces "Sets" (round 15, L4); the name is now Album.

**Tests.** Unit tests for the store (stale save refused, removed and restored photo). E2e on a throwaway
archive, three runs in a row: make an album, add from Select and from the viewer, reload, Back. Shots
at 375, 390, 820 and 1440 px. `npm run a11y`.

**Done when** you can make an album of 12 photos on the Mac in under a minute, open it from the title,
and step through only those 12.

**Evidence**
- "It can't be albums because an album would be a series of photos you yourself arranged, independent
  of when the photos were taken" ([HN, on Immich](https://news.ycombinator.com/item?id=49793113))
- "No one wants to go through all those layers to put a photo into an album."
  ([Apple Photos 1★, Oct 2026](https://apps.apple.com/us/app/id1584215428?see-all=reviews#review-14667901039))
- "With only one tap to put a photo in an album […] this app makes organizing photos a much smoother
  experience!!" ([Slidebox 5★](https://apps.apple.com/us/app/id984305203?see-all=reviews#review-12454222875))
- The newest album missing from the list when adding
  ([Ente 2★, Aug 2026](https://apps.apple.com/us/app/id1542026904?see-all=reviews#review-14387414782)),
  and collections that "change when I add new elements"
  ([Cosmos 2★](https://apps.apple.com/us/app/id1577975475?see-all=reviews#review-13987987863)).
  Hence newest first, and an order that stays put.

---

## 3. Search that knows facts (S–M)

**Problem.** Search only looks at what a picture shows. Measured on your archive today:

| you type | photos found | of those, right | really there |
| --- | --- | --- | --- |
| Sony | 1 | 0 | 71 |
| August 2026 | 0 | 0 | 24 |
| 2025 | 2 | 0 | 18 |
| film | 7 | 5 | 36 |
| Ricoh | 0 | 0 | 3 |

**Change.** Read the words it can know for certain first: month, year, camera, lens, film or digital,
genre, colour chapter. Anything left over ("boat", "temple") goes to the picture search as now, so
"boat August 2026" works. These facts are already in the page, so the published site, which has no
search today, gets this part too. Film is found by "film", never by date: its dates are scan dates.

**Evidence.** "I think it would be better though if I could find pictures by date"
([Apple Photos 4★, Aug 2026](https://apps.apple.com/us/app/id1584215428?see-all=reviews#review-14390489601));
"My only request would be to be able to search by date"
([Synology Photos 5★](https://apps.apple.com/us/app/id1484764501?see-all=reviews#review-13546490253)).

**Done when** the table above reads 71, 24, 18, 36 and 3, and "temple" returns what it does now.

---

## 4. Albums, part two (M)

| piece | why |
| --- | --- |
| **Arrange**: drag photos into your own order, or sort by colour or date | "you cannot put your pictures in the order you want in albums" ([Amazon Photos 3★, Nov 2026](https://apps.apple.com/us/app/id621574163?see-all=reviews#review-14847482064)). "Manual photos order would be nice" is the top comment, 41 votes, on [Immich's album sorting request](https://github.com/immich-app/immich/discussions/1689) |
| **Cover**: choose the photo that stands for the album | "The main feature missing" ([SmugMug 2★](https://apps.apple.com/us/app/id364894061?see-all=reviews#review-11945436325)) |
| **Not in an album**: one more row in the menu | "you have no idea which have been sorted" ([Apple Photos 1★](https://apps.apple.com/gb/app/id1584215428?see-all=reviews#review-12948091603)); Apple has since added it: "a very necessary addition" ([5★](https://apps.apple.com/gb/app/id1584215428?see-all=reviews#review-13662848271)) |
| **Album from a search or colour**: one button on the results row | "making an album from the results" ([Immich](https://github.com/immich-app/immich/discussions/1673)). Pick a colour, keep the result: the most Colour Archive way to make one |
| **Album on Add & remove**, beside Chapter | Losing this "seems ridiculous for an app" ([Flickr 2★](https://apps.apple.com/gb/app/id328407587?see-all=reviews#review-12991012493)) |
| **Show on the published site**: a switch per album | Your phone's home-screen app reads the published site, so an album only appears there if it's published. Off by default, because names can say where you shoot |
| Rename, and Delete with Undo | Deleting an album never deletes photos |

**Done when** an album keeps a hand-made order after a reload and on a second device, and a switched-on
album appears on the phone after `npm run deploy:site` while a switched-off one is nowhere in the build.

---

## 5. Save (S–M)

**Problem.** The photo viewer has no Save. The pictures on the page are smaller AVIF copies, so saving one from the
browser doesn't give you your photo.

**Change.** **Save** in the viewer's More row and in the Select bar. On iPhone and iPad it opens the share
sheet with full-size JPEGs (Photos, Messages, AirDrop). On the Mac it downloads them, an album as a folder
numbered in album order. Location data is removed.

**Evidence.** "it should be easy to select more photos"
([Pic-Time 4★](https://apps.apple.com/us/app/id1434304532?see-all=reviews#review-13304695990)). Also
portability: "any time you move platform, all of these edits and your albums are erased"
([HN](https://news.ycombinator.com/item?id=47292037)).

**Done when** three selected photos reach Photos on your iPhone in one go, with no location in the files.

---

## 6. A photo on the cover (S, try it)

**Problem.** The app opens on a black screen with a title. The first photo is a scroll away.

**Change.** One photograph behind the title, a different one each day. With 111 photos it takes almost four
months to repeat. A tap opens it. The title, count and colour strip stay.

**Evidence.** 186 reviews mention being shown old photos, and 165 of those gave 4 or 5 stars. Most are about family
pictures, so treat it as a hint: "always makes for a brighter spot in my days"
([Google Photos 4★](https://apps.apple.com/us/app/id962194608?see-all=reviews#review-14817886357)).

**Done when** you've seen it on the Mac and phone for a week and still want it.

---

## Needs you

- **Signing secrets.** The installed app (0.2.22) still has a temporary signature, and the repository has no
  signing secrets, so macOS forgets the app's permissions at each update. Add
  `MAC_RELEASE_CERT_P12_BASE64` and `MAC_RELEASE_CERT_PASSWORD` (#167), let one release go out, then allow
  iCloud Drive once. The inbox's last scan, on 17 Nov, was refused.
- **Two choices**, at the end of this page.

## Already on your list, and still right

Nothing I read argues against these, so I haven't re-planned them: #174 (one share from Lightroom on the
iPad), #171 (one phone app that reaches the Mac), #175 (Similar on the phone), #169 and #170 (the book for
Blurb), #172 and #173 (Scout). Rounds 9 and 15 hold their evidence.

## Not suggested

- **Albums inside albums.** Immich's most-wanted album request still open (394 votes), but from people with tens of
  thousands of photos. You have 111.
- **Automatic albums by rule, faces or AI.** Same reason; "Album from a search" covers it.
- **Star ratings or favourites.** An album called Favourites does the same job.
- **Text between photos in an album.** People like it, but no roll has been renamed here and one note written.
- **Shared albums and accounts.** Against the single-user decision (2026-10-09).

---

## What the research was

**Sample.** 4,139 new App Store reviews (US and UK) from 13 apps where organising or showing photos is the
main job, 2,575 of them from 2026. I also re-read the 8,755 reviews from rounds 9 and 15 for albums, ranked 463
Immich discussions by votes, and read Hacker News comments. All quotes are copied exactly and linked.

How often each subject comes up. These are keyword matches, praise included, so read them as rough sizes:

| subject | reviews | of those, 1 to 3 stars | apps |
| --- | --- | --- | --- |
| Bugs and crashes | 420 | 351 | 13 |
| A redesign or update made it worse | 256 | 223 | 11 |
| Old photos brought back | 208 | 36 | 10 |
| Find by date, place or search | 124 | 79 | 12 |
| Albums: my own order | 71 | 21 | 9 |
| Getting a photo out of the app | 71 | 53 | 12 |
| Favourites and ratings | 66 | 30 | 11 |
| Albums: adding a photo | 35 | 21 | 8 |
| Albums: hard to find | 22 | 13 | 6 |
| Selecting several photos | 19 | 12 | 7 |
| Albums: what is already in one | 14 | 7 | 3 |

Prices, ads and billing are also high, as in every earlier round. Colour Archive has none of them.

**The warning in it.** After bugs, the biggest complaint is a redesign that moved things people used. That is
why albums reuse the existing menu, and why moving All / Digital / Film on the phone is your call.

**Limits.** Most reviewers are general phone users, not photographers. The photographer apps (Flickr, SmugMug,
Pixieset, Pic-Time, Nitro) are a smaller part, and many of their reviews are about billing or client work. Reddit
wasn't read. PetaPixel refused the fetch, and two Apple forum threads no longer open.

Files: `reviews.csv`, `feedback.md` (ranked), `themes.json`, `features.csv`.

## Two choices for you (both settled on 1 December: see the correction at the top)

1. **Phone bar.** Move All / Digital / Film into the Genres menu so the title fits top left? I'd say yes, since you
   asked for albums there. The other way is to put albums behind "…".
2. **Album names on the public site.** Off unless you switch an album on? I'd say yes. The alternative is to
   publish them all.
