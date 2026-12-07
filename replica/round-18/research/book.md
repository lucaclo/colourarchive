# Book and Zine: research summary (round 18)

91 rows in `book.csv`, from 8 source types, read 2026-12-06. 39 rows are dated in the last 3 years and 29 are older (2012–2023). The other 23 have no date on the page; most of those are itch.io comments from the last two years and pages from 2025–26.

Every quote except the Trustpilot ones was checked by exact string match against the page text saved this session (`book_pages/`). Trustpilot refused direct fetches (403), so its 18 quotes were read through the WebFetch reader. That reader caps excerpts at 125 characters, and these quotes could not be byte-checked against the raw page.

CSV theme labels are fine-grained. Below they are grouped into nine umbrella themes, and the labels each one covers are listed so the counts can be traced.

## Ranked themes

**1. The print doesn't match the screen, and nothing warns you**: 12 quotes, 3 source types (Adobe Community, Trustpilot, writer review), 6 tools (Blurb, Lightroom Book module, BookWright, Mixbook, Picaboo, Saal).
Labels: `print_darker_than_screen`, `no_gamut_warning`, `soft_proof_whole_book`, `preview_not_what_prints`, `proof_copy_cost`.
- "a book I had reviewed in Preview and ordered had a much darker background color than what I showed on my screen. In fact it was so dark the type was almost unreadable" ([Adobe Community, 2020](https://community.adobe.com/questions-675/blurb-problem-print-947396))
- "The images were much darker than they appeared in the editor […] there was no way to know this would be necessary." ([PCWorld, Picaboo](https://www.pcworld.com/article/3327118/picaboo-photo-book-review-decent-overall-but-photo-reproduction-is-inconsistent.html)). Recent Trustpilot reviews still say this: "flat, dark, muddy color reproduction" ([Blurb, Oct 2026](https://www.trustpilot.com/review/www.blurb.com)), "dull, dark and loose color" ([Mixbook, Dec 2026](https://www.trustpilot.com/review/mixbook.com)).

**2. Zine imposition and page order are confusing, and layout software leaves it out**: 14 quotes, 4 source types (itch.io, Adobe Community, Hacker News, developer blog), 5 tools.
Labels: `imposition_confusing`, `imposition_missing_in_software`, `page_order_single_sided`, `spread_crossover_placement`, `print_dialog_scaling`.
- "i spent 2 days failing over and over imposing pages. this took less than 5 mins." ([itch.io, ZineArranger](https://nashhigh.itch.io/zinearranger/comments))
- "It's ridiculous to have \"publishing\" software that purports to put together a book but can't print one." ([Adobe Community, InDesign, Dec 2025](https://community.adobe.com/questions-671/how-do-you-print-your-book-in-booklet-format-1616540))

**3. Serious makers sequence by hand: small prints, pairs, then phrases and rhythm**: 18 quotes, 3 source types (photography writing, practitioner newsletters, Adobe Community), all about practice rather than one tool.
Labels: `small_prints_on_floor`, `pairs_then_phrases`, `pair_by_form_not_subject`, `rhythm_like_music`, `visual_echo_chain`, `spread_as_unit`, `no_single_sequence`, `a_side_b_side`, `edit_out_then_bones`, `time_and_other_eyes`, `screen_cannot_show_pacing`, `sequencing_is_hardest`.
- "I have 5x7’s of all the pictures printed so that they can be laid out on the floor. Then, I start pairing pictures […] I don’t know the sequence of the book at the beginning; I just keep building. It’s like lego." ([Visura interview, photobook editor](https://visura.co/Visura/news/spotlight-joan-liftin))
- "Think: ‘How can I make a pair for that picture? Give it some company.’ It could be a picture that’s similar in content, or feeling, or light. Or it could even be an opposite." ([Magnum, Gregory Halpern](https://www.magnumphotos.com/theory-and-practice/gregory-halpern-editing-and-sequencing/))

**4. Auto-fill and templates take control away (cropping, frame fit, sizes)**: 12 quotes, 4 source types (Trustpilot, writer review, Adobe Community, vendor page), 6 tools.
Labels: `auto_fill_picks_badly`, `layout_fit_cropping`, `free_layout_control`, `consistent_frames_margins`, `trim_size_lockin`, `auto_order_by_date`.
- "Their mixbook when they create a book for you was a joke, using the worst photos every time." ([Trustpilot, Mixbook, Dec 2026](https://www.trustpilot.com/review/mixbook.com))
- "It would also be very useful if you could tell it to use the same size photo container that you used on a previous photo." ([Adobe feature request, Dec 2025](https://community.adobe.com/feature-requests-676/p-book-module-photo-containers-in-standard-photo-ratios-1615335))

**5. Printing at home: hidden margins, duplex flips, creep, drift**: 11 quotes, 3 source types (blogs, itch.io, Hacker News), 5 tools.
Labels: `home_printer_margins`, `duplex_home_printing`, `creep_compensation`, `alignment_drift`, `cut_and_fold_guides`, `double_sided_one_sheet`.
- "some printers have various hidden amounts of white space they’ll require to allow for where they grip the paper, even if you set printer settings to zero margins. Very frustrating, especially for printing minizines" ([Scholars' Lab, May 2025](https://scholarslab.lib.virginia.edu/blog/on-the-edge-printing-zine-margins))
- "Some of the free/online tools don't have any creep control though." ([Hacker News, Nov 2026](https://news.ycombinator.com/item?id=50566284))

**6. Lost work and slow editors**: 7 quotes, 3 source types (Trustpilot, Hacker News, writer review), 6 tools.
Labels: `losing_work`, `clunky_slow_editor`, `cross_device_continuity`.
- "I went to work on my book, and all the photos were gone from my project." ([Trustpilot, Blurb, Sep 2026](https://www.trustpilot.com/review/www.blurb.com))
- "local browser auto save to not loose everything on reload - document import/export" ([Hacker News, Nov 2026](https://news.ycombinator.com/item?id=50561777))

**7. Changes made silently at print time (low resolution, trim, cover and spine)**: 6 quotes, 3 source types (writer review, Trustpilot, vendor page), 5 tools.
Labels: `low_res_silent_change`, `trim_cuts_content`, `cover_spine_text`.
- "All Artifact did was shrink the size of the image inside the frame, and I didn’t notice the printing decision until well after the frame was hung." ([The Sweet Setup, 2020](https://thesweetsetup.com/a-review-of-the-artifact-uprising-photo-printing-service/))
- "some text was trimmed off the page. We didn’t receive any warnings about the trimming risk in the editor" ([PCWorld, Shutterfly](https://www.pcworld.com/article/3322223/shutterfly-photo-book-review.html))

**8. Software for sequencing wanted (flip-through, a desk, a true preview)**: 6 quotes, 4 source types, but one quote per label, so thin in depth.
Labels: `flip_through_sequence`, `sequencing_tool_wanted`, `virtual_table`, `local_no_account`, `true_print_preview`, `spreads_match_physical`.
- "It doesn't let me flip back and forth between pages with keys, so I have to click a bunch to view the images as a sequence." ([Buttondown newsletter, 2022](https://buttondown.com/nat/archive/software-for-sequencing/))
- "It looked tidy on screen, but it didn't match the physical booklet." ([fanzines.app developer](https://krthr.co/paper-folds-and-whats-new-in-fanzines-app/))

**9. Own the files: edit without leaving the book, export a PDF you can take anywhere**: 3 quotes, 2 source types. Thin.
Labels: `edit_without_leaving_book`, `pdf_export_independence`.
- "I do not want to be stuck with the layout software of a book printing service which also does not allow me to create a PDF as backup." ([Adobe feature request, Oct 2024](https://community.adobe.com/feature-requests-676/p-ability-to-create-custom-book-templates-sizes-from-scratch-666289))

Not grouped: `paper_and_binding_quality` and `review_before_ordering` (one praise row each).

## What each tool does well
- **Blurb BookWright** soft-proofs the whole book. Blurb support: "Once Show Soft Proof is applied, any out of gamut colors will display as the nearest printable color" ([thread](https://community.adobe.com/questions-675/blurb-problem-print-947396)).
- **Saal Digital** publishes an ICC profile for proofing: "you do need to use soft profiling with Saal's colour profile" ([Trustpilot](https://www.trustpilot.com/review/saal-digital.co.uk)). Also: "Easy to plan the layout and style online and review before ordering."
- **Lightroom Book module** lets you fix a photo without leaving the book: "pop back to the develop module at the drop of a hat for the inevitable touch-up" ([Adobe](https://community.adobe.com/feature-requests-676/p-ability-to-create-custom-book-templates-sizes-from-scratch-666289)). Its PDF export is why some people choose it.
- **Milk Books** leaves layout open: "how much freedom you have to personalise the album, from adding text to creating full-page spreads" ([Trustpilot](https://www.trustpilot.com/review/milkbooks.com)).
- **Mixbook** orders photos for you: "how it puts them in date order by month for me" ([Trustpilot](https://www.trustpilot.com/review/mixbook.com)).
- **Queensberry** shows trim risk while you design: "Photosafe Guides will indicate or hide areas of the image that may be trimmed away" ([help](https://help.queensberry.com/article/230-why-tight-cropping-can-cause-problems)).
- **Maqueteer** (Mac) picks up edits made elsewhere: "Edit your original image with any external tool […] and instantly get updated". It also warns when a portrait photo lands in a landscape frame ([App Store](https://apps.apple.com/al/app/maqueteer/id1505627032?mt=12)).
- **fanzines.app** lays out pages as real spreads and has a Review step "with toggles for cut/fold lines and a 5 mm safe margin" ([blog](https://krthr.co/paper-folds-and-whats-new-in-fanzines-app/)).
- **ZineArranger** does imposition in minutes: "This whole arranging thing is super confusing but this makes it fairly easy!" ([itch.io](https://nashhigh.itch.io/zinearranger/comments)).
- **Sequence** (indie) works in four steps (a Desk to spread out every photo, Spreads with guides, a page-turn Preview, then Export), and its page says "Free. No account. Your photos stay on your computer." ([site](https://photobook-sequencer.netlify.app/)).

## Asked for by name
Adobe's current forum shows replies and views, but no vote count in the page text, so vote counts are not available.
- **Soft proof in the Lightroom Book module**, the way Develop has it ([2020 thread](https://community.adobe.com/questions-675/blurb-problem-print-947396)).
- **Custom page sizes and templates** in the Book module. Marked Released; 188 replies, 5,623 views ([request](https://community.adobe.com/feature-requests-676/p-ability-to-create-custom-book-templates-sizes-from-scratch-666289)). People still ask for any trim size in 2024.
- **Layflat paper** in the Book module. Released 2018; 110 replies, 2,015 views ([request](https://community.adobe.com/feature-requests-676/p-please-add-layflat-paper-offered-by-blurb-in-book-module-666426)).
- **Standard-ratio photo frames, and "same size as the previous frame"**. Open for Voting; 1 reply, 66 views ([request](https://community.adobe.com/feature-requests-676/p-book-module-photo-containers-in-standard-photo-ratios-1615335)).
- **Linked double-page layouts** that can't be split (same custom-templates thread, 2012).
- **Export InDesign's Print Booklet straight to a printer-spreads PDF** ([May 2026](https://community.adobe.com/questions-671/how-can-we-get-adobe-to-add-a-pdf-export-option-as-printer-spreads-1560824)), and "more imposition built into InDesign and Acrobat".
- **Creep offset** ("progressively offset the pages") and **cutting guides** (ZineArranger comments).
- **16-page one-sheet zine printed on both sides**, **autosave plus JSON import/export**, a **print-accurate preview**, and **US Letter support** ([HN thread, 324 points](https://news.ycombinator.com/item?id=50561777)).
- **Copy/paste and empty photo boxes** (Mixbook, Trustpilot), and **keyboard page flipping** (BookWright, newsletter).

## Ideas for Colour Archive
All of these are local, single-user and quiet: one toggle or a corner note, no new chrome.
1. **Proof switch on Spreads and the Zine preview** (theme 1). Shows the print simulation: paper white, lifted blacks, gamut clip. Accepts a printer's `.icc` dropped in (Blurb and Saal publish theirs). A corner note flags dark backgrounds and text-on-colour that will close up. This answers "no way to know this would be necessary."
2. **Print checks before Export, never silent** (themes 4 and 7). Overlays for trim, bleed, safe area and gutter. Effective DPI at the chosen trim size. A photo crossing the gutter. A portrait photo in a landscape frame. Each one is a dismissible corner note with its reason.
3. **The Table** (theme 3, goes beyond the tools). A free canvas where the book's photos lie as small prints. Drag two together and they become a spread. Keep A and B piles. "Lay out" turns the table into Spreads. This is the floor-of-5x7s method from Liftin, Wesley and the newsletter in software.
4. **"Give it company": partner suggestions** (theme 3, goes beyond the tools). For a chosen photo, show three candidates matched on form, colour or light, plus one opposite. The archive's colour data and CLIP embeddings already exist. It suggests only, and never auto-fills (the complaint in theme 4).
5. **Rhythm strip under Spreads** (themes 3 and 8, goes beyond the tools). A thin band of cells, one per spread, showing density (1 or 2 photos), brightness and dominant colour. You see the quiet-to-loud pacing Luminous Landscape describes, and the colour flow, at a glance. Arrow keys turn spreads, and full screen gives a page-turn read-through.
6. **Named sequence versions** (theme 3). Keep "A" and "B" orders in `book.json` and flip between them, with a short notes field for what others said. Sources: "there is no definitive sequence" and Halpern's "Just take notes".
7. **Printer calibration sheet for the Zine** (theme 5). Print one test page with rulers running off every edge, type in the four cut-off numbers once per printer, and the imposition keeps clear of them. This turns the Scholars' Lab workaround into a feature.
8. **Imposed-sheet view with page numbers, fold and cut lines, and creep** (themes 2 and 5). Show the flat sheet as it will print. For 16 pages, offset inner pages by paper thickness. Flag any cross-over spread that isn't the centre spread, and give a single-sided path ("print odd, turn the stack like this").
9. **Autosave and a zine file** (theme 6). Save every change, and export or import a zine as one file so a half-made zine survives a reload or a move between devices.
10. **Edit in place from the book** (theme 9). Open a book photo in the lightbox, adjust it, and come back to the same spread with the change showing. PDF export at any trim size, with vendor presets that set bleed and gutter.

## Unreachable
- `https://www.reddit.com/r/photobooks/search.json?q=sequencing&restrict_sr=1`: 403 ("blocked by network security"). One try only, as instructed.
- `https://www.fredmiranda.com/forum/topic/726293/1/`: 403.
- `https://dgrin.com/discussion/comment/1421858`: connection failed.
- `https://ask.metafilter.com/381840/What-settings-to-use-to-print-this-zine`: 403.
- `https://petapixel.com/best-photo-book-services/`: 403.
- `https://forums.tomsguide.com/threads/artifact-uprising-photo-book-review-gorgeous-book-poor-photo-quality.436562`: empty response.
- Trustpilot (Blurb, Mixbook, Saal Digital UK, Milk Books, Artifact Uprising): 403 to a direct fetch. The first four were read through WebFetch; Artifact Uprising was not read.

## Sample: rows by source type
| Source type | Rows |
|---|---|
| Vendor forum (Adobe Community: Lightroom Classic, InDesign) | 20 |
| Review site (Trustpilot: Blurb 8, Mixbook 5, Saal 3, Milk 2) | 18 |
| Photography writing (Magnum, Visura, Luminous Landscape, Dodho, Tipi) | 13 |
| Tool community comments (itch.io ZineArranger) | 11 |
| Practitioner blogs and newsletters (Substack, Buttondown, Scholars' Lab, fanzines.app) | 10 |
| Hacker News | 7 |
| Writer reviews (PCWorld, The Sweet Setup) | 7 |
| Vendor or product pages (Maqueteer, Sequence, Queensberry) | 5 |
| **Total** | **91** |
