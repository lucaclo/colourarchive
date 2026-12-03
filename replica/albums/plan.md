# Albums: plan

Asked 2026-12-01: "an album feature when pressing the top left colour archive icon, it should
show your listed albums and present them on home page."

## Settled with Luca (2026-12-01)
- An album is hand-picked: you name it and choose its photos. A photo can be in several
  albums. Colour chapters are unchanged.
- Picking an album opens its own page: title, cover photo, its photos in the order you set.
- The home page (the Archive's cover) shows a row of album covers under the title and the
  colour spectrum.
- Each album is private until switched to Public. Only public albums are published.
  Album names never reach the public repo.

## Design calls (mine, within decisions.md)
- **Brand menu.** The top-left "Colour Archive" button opens a menu (role=menu) under it:
  "Cover" (the old scroll-to-top), then each album (a small square thumb, the name, its
  count in mono), then "New album" on the Mac. "New album" turns into a `.field` in place
  ("Album name"); Enter creates the album and opens its page. On the published site the
  menu lists public albums only; with none, the button keeps its old scroll-to-top.
  Phones show the brand too (it was hidden there), as the first item of the top bar.
- **Cover row.** A horizontal row of album cards under the spectrum: a square cover
  (object-fit cover), the name in the UI face, the count in mono. It scroll-snaps
  sideways on a phone. No heading (the nav is aria-labelled "Albums"). It's absent when
  there are no albums.
- **Album page** `/album/<slug>`, using `.page-head ph-static`:
  - Head: "‹ Colour Archive" back link, the name as the title, the count beside it.
    Mac-only actions: Public (switch), Add (opens the picker), Edit.
  - Body: the cover photo large (≤ 70vh), then the album's photos in order on the same
    collage grid the chapters use.
  - A tap opens a simple viewer (the lightbox's look: prev, next, close, swipe, arrow
    keys, Escape).
  - Edit mode: each photo gets Cover and Remove; drag reorders, and Alt+arrows reorder
    from the keyboard. The title becomes editable (rename). "Delete album"
    deletes at once, with Undo on the Archive (#198). Done leaves edit mode.
  - Empty album: "No photos", plus the Add button.
- **Picker** (Add): a full-screen dialog (role=dialog, data-modal) with the archive's
  thumbnails by chapter. Tap toggles a check; the button reads "Add 12". Photos already
  in the album show checked and disabled.
- **Lightbox.** A new "Album" tool (lb-extra, so it's under More on a phone; Mac only)
  opens a menu like Chapter's: a menuitemcheckbox per album for this photo, and a
  "New album" field that creates an album with the photo in it.
- **Copy, exactly:** "Cover", "New album", "Album name", "Albums", "Album", "Public",
  "Add", "Add 12", "Edit", "Done", "Remove", "Delete album", "Album deleted", "No photos",
  "‹ Colour Archive". Counts follow their label after a space.
- Moving photos play on the album page once moving photos is merged (`data-loops` on each
  frame plus the motion-play module). Albums is branched from `main`, so this is a short
  follow-up on whichever lands second.

## Data and API
- `albums.json` at `kept('albums.json')` (in the app: `<data>/.archive/albums.json`), and
  git-ignored in dev. `{ albums: [{ slug, name, photos: id[], cover?: id, public,
  created, updated }] }`, newest first.
- Slug: made from the name at creation (accents folded, lowercase, hyphens), unique with
  -2, -3…; a name with no Latin letters gets `album-<6 hex>`. It's fixed after creation,
  so a link survives a rename.
- Ids of removed photos stay in the album but are filtered out wherever albums are read,
  so a restored photo comes back to its albums. Counts are of existing photos.
- `GET /api/albums` and `POST /api/albums { op, … }`, serialised behind a lock, writes
  from the same origin only:
  - create { name, photos? }
  - rename { slug, name }
  - add { slug, ids }
  - remove { slug, ids }
  - order { slug, ids }
  - cover { slug, id }
  - public { slug, value }
  - delete { slug }
  Names are 1–60 characters after trimming. Errors are plain words.

## Publishing
- Static build: album pages are prerendered for public albums only (getStaticPaths). The
  cover row and the brand menu list public albums only. No New album, no Album tool, no
  edit controls.
- The Mac app renders on request (renderOnRequest), so new albums show at once.

## Decisions touched
- 2026-11-18 phone top bar ("the title goes"): the brand comes back on phones, because it
  now opens albums.
- Minimal copy: only the words above.
- New overlays carry role=dialog and data-modal.
- Book and zine are untouched.

## Tests
- `src/lib/albums.test.ts`: slugs (accents, CJK, collisions), each op, filtering of
  removed ids, name limits.
- `tests/albums.e2e.ts` on a throwaway server, 3 runs:
  1. Create from the brand menu.
  2. Add 3 photos through the picker.
  3. Reorder with Alt+arrow and set the cover.
  4. The cover row on / shows it.
  5. The viewer steps through the photos.
  6. Add and remove a photo from the lightbox Album menu.
  7. The Public switch.
  8. Delete.
- Static check: `PUBLIC_STATIC=true` build of a throwaway with one public and one private
  album. `dist/client/album/<public>/` exists, and grep finds no trace of the private
  album's name anywhere in dist.
- Shots at desk and on the phone: brand menu, cover row, album page, edit mode, picker.
- `npm run a11y` shows no new violations.
