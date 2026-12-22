# Design audit: Recolour (#227)

Audited 2026-12-22 on branch `recolour`. Shots in `design-shots/rc-before/` (git-ignored, they hold
archive photos); script `node_modules/.cache/rc-states.mjs`. Lenses: Apple HIG (`modality.md`,
`sheets.md`, `buttons.md`, `toggles.md`, `sliders.md`, `writing.md`), the app's own system
(`.btn`, `.range`, `.switch`, `.lb-close`, `.lb-palette`), the darkroom-notebook vocabulary
(2026-10-01) and Round 17's "nothing over the photo". Its nearest sibling is Match's result,
which does the same job for the whole look.

## Summary

**Rating: needs work.** The screen's job is "this picture's colours, on your photo". The sheet
never shows the picture: only a rounded strip of its swatches, so you can't judge whether the
colours landed where they should. Around that, it is a generic centred dialog (title, pill strip,
photo, link, slider, switch, two equal pills, all stacked in the middle) that shares nothing with
Match, the screen people already know for this kind of task. It will be remembered for nothing.

## Critical

1. **Invisible over a fullscreen viewer.** `f` makes `#lightbox` the fullscreen element; the
   sheet is outside it, so it draws underneath while the viewer goes inert (review #1).
   `modality.md › Best practices`: "Always give people an obvious way to dismiss a modal view."
   Fix: open the sheet (and the picker) inside the fullscreen element, or leave fullscreen first.
2. **Picker keys reach the viewer.** Arrow keys in "From your archive" change the photo under the
   sheet; `p`, `i`, `f`, zoom keys too (review #2). Fix: the picker stops keys while open over a
   viewer.

## Improvements

3. **High: the source picture is missing.** Match puts "Yours, graded" beside "The reference",
   each captioned. Recolour shows a 224 px pill strip in the header, which repeats the viewer's
   bar and ties to nothing. `modality.md`: "Make it easy to identify a modal view's task." Fix:
   the board (or archive) picture beside your photo, its bar as its caption.
4. **High: a template dialog, not this app.** A 896 px rounded card floats mid-screen; on desktop
   the photo gets 850 × 475 of a 1440 × 900 screen and a third of the card is black. Every
   element is centred. `modality.md`: "Consider using a full-screen modal style for … editing a
   photo." Match is full-screen with hairline rules; Recolour should be too.
5. **High: the actions don't say what they do.** "Image" and "Preset" are nouns in two equal
   pills. `writing.md › Be action oriented`: "When labeling buttons and links, it's almost always
   best to use a verb." `buttons.md › Style`: "use a button that has a prominent visual style for
   the most likely action." Fix: "Save" (the viewer's word for the same file, primary) and
   "Download preset" (Match's word, ghost).
6. **Medium: two controls for one comparison.** A wipe line and a Before / after switch, and no
   hold. Match has "Hold for the original" on the photo plus the switch for the line. Fix: the
   same pair, the same words.
7. **Medium: "Change photo" floats.** A centred underlined link between the photo and the
   controls, in empty space on the phone. Fix: it belongs in your photo's caption, as a text
   button after the name.
8. **Medium: the first step is an empty card.** "From your archive" and "Import" sit in a
   1440-wide card 160 px tall (`desktop-2-choose.png`). Fix: the stage is there from the start,
   with your frame empty: crop marks (the notebook's drop zone), the two ways inside it, and a drop
   anywhere on the sheet.
9. **Medium: phone floor.** `.lb-recolour` is 32 px tall, under `--hit` 36 px (review #8).
10. **Low: a third close button style.** A filled 44 px circle in the card corner; the viewer
    and Match use `.lb-close`. Fix: `.lb-close`.
11. **Low: the error repeats the title.** "Couldn't recolour" under the title "Couldn't
    recolour" (review #9). Fix: say why, or say nothing more.

## What works

- The copy is already minimal: "None" and "Full" at the ends of Strength are Match's own.
- The bar's "Copy · Recolour" in the viewer is the right place to start from.
- Strength is live, drawn by the same table the Image is made from.
- Escape and × close the sheet, not the viewer; focus stays inside.
