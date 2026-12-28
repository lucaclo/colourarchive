# Round 15 recon: what the app is used for, and what blocks it

Date: 2026-11-19. Read-only: real archive files, the Mac app's GET endpoints on :43210, the published
site, and a phone and desk walk with every non-GET request answered locally
(`node_modules/.cache/r15/walk.mjs`, `interact.mjs`; shots in `node_modules/.cache/r15/shots/`).

## Usage, measured

| fact | number | where from |
| --- | --- | --- |
| photos in the archive | 110 (74 digital, 36 film) | `.archive/src/data/photos.json` |
| photos added per month | Jul 66 · Aug 27 · Sep 15 · Oct 2 · **Nov 0** | `addedAt` |
| photos taken Aug–Sep 2026 (still shooting) | 38 | `exif.capturedAt` |
| film frames with no capture date | 27 of 36 | `exif.capturedAt` |
| inferred film rolls | 9 (titles like "Roll 4 · Wan Chai District · Mar 2025") | `GET /api/rolls` |
| photos placed on the map | **1** of 110; 0 carry GPS | `photos.locations.json` |
| place suggestions from the iPhone | **blocked**: "macOS keeps the Photos library private. Give Colour Archive … Full Disk Access" | `GET /api/scout/places` |
| iCloud inbox | **blocked**: "macOS hasn’t let the archive into iCloud Drive"; 0 added, last scan 17 Nov | `GET /api/inbox`, `inbox.json` |
| phone from anywhere | not live: `remote: null` (Tailscale not installed) | `GET /api/lan` |
| home network | live: `https://MacBook-Air-7.local:43443/` | `GET /api/lan` |
| devices getting kept-spot pushes | **0** | `push.json` |
| photographers known / favourited | 3 / **0** | `photographers.json` |
| inspiration references | 13 (11 on 2 Nov) | `inspiration.json` |
| book | Blurb landscape, 107 of 110 in, 8 moved, 4 out; print PDF made 9 Oct, work prints 1 Nov | `book.json`, `.book-print/` |
| commits to `main` since 1 Oct | 111: Scout 29, Match 17, Book/Zine 16, ingest 7, Inspiration 3 | `git log` |

## Root cause found: every update makes macOS forget the app

`codesign -dr -` on `/Applications/Colour Archive.app` gives `designated => cdhash H"5338cb…"`. The
release job signs ad hoc (`.github/workflows/app-release.yml`), so the code identity is the hash of
the binary itself. macOS keeps privacy grants (Files and Folders, Full Disk Access, Desktop,
Location, Microphone) against that identity. Every merge to `main` ships a new build, the app
updates itself, and every grant stops matching. That is why the inbox and the place suggestions are
blocked today, why publishing from the app "needs a one-time Desktop permission, asked again after
each update" (`docs/progress.md`), and why `known-issues.md` says macOS "may ask again … after an
update". A stable self-signed certificate would keep one identity across builds.

## What the walk showed

- **Add & remove** (phone and desk): a corner note "The inbox can’t be read". The link reads
  "Removed · 23", against the copy rule "Removed 24" (`docs/decisions.md`, 2026-11-18).
- **Archive**: the cover fills the first screen; the lightbox details sheet shows chapter, camera
  and palette, but no date, roll or place for most photos (no data).
- **Inspiration** (desk 1440 px): two giant tiles per row; 13 references take three screens.
- **Published site on the phone**: Archive, Scout and the Book view only. The board, Add, Match,
  the Book editor and the zine need the Mac, which the phone reaches only at home on
  `MacBook-Air-7.local` (a second home-screen app) or nowhere when away.
- **Kept spots** live in each browser's `localStorage` (`scout-spots.v1`): spots kept on the phone
  are not on the Mac, and the Mac, which sends the pushes, never hears about them unless the
  phone can reach it.
- **Scout** on the published site at phone size: clean; the peek sheet answers "16:48 · Daylight
  · 19 m left" at a glance.

## The pattern

Round 9 found that features which ask you to type go unused. Round 15 finds the next layer: much
of what's built has **never been switched on**. Some of it the platform switched off (the inbox,
place suggestions: macOS permissions, which ad hoc signing would revoke again on every update);
some of it was never turned on (kept-spot notifications: no VAPID key exists, so the button was
never pressed; Tailscale not installed; no roll renamed).

Correction after review: the last photo was added on **2 Oct**, and the inbox only shipped on
**29 Oct** (`git log src/lib/inbox.ts`), so permissions don't explain why adding stopped. Every
photo so far came in by hand upload, which still works. Whether photos are waiting in Lightroom
since September is unknown, and it decides whether intake or print and sharing matter more.
