# Round 18 research rules (shared by every researcher)

Colour Archive is a personal photo archive and toolkit for one photographer: dark, quiet,
minimal, few words, photographs first. Web app (Astro) served from the photographer's Mac,
also an Electron Mac app, used on Mac, iPad and iPhone with touch, trackpad, mouse and keyboard.
Single user, local-first: no login, no payments, no cloud sync.

## Sources
Go beyond app stores: Reddit threads, forums (DPReview, Fred Miranda, Lightroom Queen,
Adobe Community, vendor forums), public feature-request boards (with vote counts as shown),
reviews by photography writers (PetaPixel, Fstoppers, DPReview, Digital Camera World, Shotkit,
Amateur Photographer, The Verge, Ars Technica, Six Colors, MacStories), design critiques, and
usability/accessibility research where it bears on the area (NN/g, Baymard, Apple HIG, WCAG).

Use WebSearch to find pages and WebFetch to read them. Apple's customer-review RSS feed is
allowed: https://itunes.apple.com/<cc>/rss/customerreviews/page=<1-10>/id=<APP_ID>/sortBy=mostRecent/json
but earlier rounds already collected App Store reviews for: Lightroom, Capture One, Photomator,
Darkroom, VSCO, Snapseed, Apple Photos, Google Photos, Amazon Photos, Flickr, SmugMug, 500px,
Unsplash, Glass, Immich, Ente, Mylio, ApolloOne, Slidebox, Swipewipe, Artifact Uprising,
Chatbooks, Mixbook, PastBook, Shutterfly, OnceUpon, Cosmos, Are.na, mymind, PhotoPills,
Sun Surveyor, The Photographer's Ephemeris, PlanIt Pro, Alpenglow, PeakFinder, Astrospheric,
Clear Outside, Sunlitt, Locationscout, Atlas Photo. Spend most effort on the other source types.
Reddit: try thread URLs on old.reddit.com, or https://www.reddit.com/r/<sub>/search.json?q=...&restrict_sr=1 ;
if Reddit blocks you, say so. The Hacker News Algolia API is fine.

## Non-negotiable
- Never invent or paraphrase a quote. Each quote is copied exactly from a page you fetched in
  this session, with that page's URL (the thread, review or comment, not a search page).
  Trim only with […].
- Never invent counts, votes, ratings, dates or sources. Votes and counts only as read on the
  page, with the date read (today is 2026-12-06).
- A source you can't reach (blocked, 403, login wall, paywall) goes under "Unreachable".
  Don't guess what it says.
- Search-engine snippets are not sources: open the page, or leave it out.
- No usernames in the output.

## Output (write both files)
Write the CSV as you go: create it with the header first and append rows after every few pages read, so nothing is lost if the run is cut short. Write the .md at the end. Roughly 60–90 rows; depth on the strongest themes beats breadth.
1. CSV, header exactly: `source,url,date,rating,tool,kind,theme,text`
   - source: e.g. `Reddit r/Lightroom`, `Adobe Community feature request (134 votes, read 2026-12-06)`,
     `PetaPixel review`, `NN/g`
   - date: of the post or comment if shown (YYYY-MM-DD or YYYY-MM), else blank
   - rating: stars if any, else blank
   - kind: hate | missing | unsolved | praise | principle
   - theme: short snake_case label, reused across rows
   - text: the verbatim quote, CSV-escaped (use Python's csv module to write it)
   Aim for 60+ rows from at least 5 distinct source types, mostly from the last 3 years.
2. Markdown summary:
   - **Ranked themes**: each with n quotes, n distinct source types, n tools; sorted by
     evidence (independent sources weigh more than many quotes from one thread). Mark a theme
     "thin" if under 3 quotes or a single source type. 1–2 linked quotes each.
   - **What each tool does well**: what makes it attractive, effective, accessible, with a
     linked quote or a linked writer's statement.
   - **Asked for by name**: features users request, with vote counts where a board shows them.
   - **Ideas for Colour Archive**: 6–10 concrete ideas tied to the themes (name the evidence
     rows by theme), including 2–3 that go beyond what any of these tools do. Respect: single
     user, local-first, no login/payments/cloud sync, dark minimal UI, few words.
   - **Unreachable**: URLs tried and not read.
   - **Sample**: row totals by source type.

Report back in under 400 words: top 5 themes with counts, top 5 ideas, unreachable list.
The files are the deliverable.
