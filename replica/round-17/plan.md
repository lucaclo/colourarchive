# Round 17: the photo in your hand

Date: 2026-12-04. Earlier rounds compared features. This one asked how the app feels, by using it and
measuring it, then read what photographers praise and criticise in the tools they look at photos with.

## What the measuring said

| measured on the current build | result |
| --- | --- |
| 74 buttons and controls pressed on six pages | 73 answer within 72 ms (median 48). **Buttons are fine** |
| Next photo, arrow key | 40 ms, no blank frames. **Speed is fine** |
| A gentle trackpad pinch in the photo viewer | jumps to the 6× limit |
| Two fingers sideways on a trackpad | also jumps to 6×; never reaches the next photo |
| A quick flick, left or down | ignored |
| A sideways drag on the iPad | the photo slides off into black: the next one isn't there |
| Controls drawn on top of the photo, Mac and iPad | 110 of 110 photos |
| A toolbar label under 4.5:1 contrast | 61 of 110 photos on the Mac, 66 on the iPad (worst 2.05:1) |
| Zoom by keyboard; next photo on a phone without a swipe | impossible |
| Retina sharpness at rest | a 2000 px copy drawn at about 2390 px |
| Zoom in Inspiration's viewer | none |

So the round is the photo viewer, the place where a photograph is actually looked at.

## What others do well, and what they're criticised for

| tool | liked | criticised | what we do |
| --- | --- | --- | --- |
| ApolloOne (Mac viewer, WIRED pick) | "instantaneous response, no screen blackouts, and no temporary low-resolution image rendering" ([5★](https://apps.apple.com/us/app/id1044484672?see-all=reviews#review-14065271672)) | "Xee have very fast performance when panning around zoomed in images; Apollo doesn't" ([3★](https://apps.apple.com/gb/app/id1044484672?see-all=reviews#review-1508325394)) | sharp at rest; panning that glides and has edges |
| Flickr, summer 2026 | the old app's swipe | the new one lost it: "I can’t swipe between photos […] If I zoom in to check detail I get a low res image" ([1★](https://apps.apple.com/gb/app/id328407587?see-all=reviews#review-14299652398)); Flickr went back to the old app ([Pegoraro](https://robpegoraro.com/2026/08/20/flickrs-mobile-apps-have-become-a-mess-its-messaging-is-one-too/)) | the next photo is beside this one and follows the finger |
| 500px | | "a good chunk of images is covered by the info" ([2★](https://apps.apple.com/gb/app/id471965292?see-all=reviews#review-7314784399)); "swiping gestures are inconsistent" ([1★](https://apps.apple.com/gb/app/id471965292?see-all=reviews#review-11551599689)) | nothing covers the photo |
| iOS 26 glass | | floating controls "obscure the page content"; text on images: "the contrast between the text and the background is often too low" ([NN/g](https://nngroup.com/articles/liquid-glass)) | the same fault, measured here, fixed |
| Lightroom on the iPad | | double tap isn't a true 100% ([Adobe](https://community.adobe.com/feature-requests-681/p-100-or-1-1-zoom-661223)); people ask for "moving between photos at 100% zoom to review for sharpness" | a click or double tap goes to 100%, and the arrows keep it |
| Lightroom, every version but Classic | | no way to change the black behind a photo: 134 votes, open since 2016. "I keep editing photos in Black working space, just to find the other day that my photos are too dark!" ([Adobe](https://community.adobe.com/feature-requests-681/p-ability-to-change-the-interface-background-color-661262)) | **Background**, below |

Principles used: Apple's "Designing Fluid Interfaces" (one-to-one tracking, interruption, momentum, soft
edges; [WWDC18 803](https://developer.apple.com/videos/play/wwdc2018/803/)); Apple HIG `pointing-devices.md`
("people rely on the “Swipe between pages” gesture to behave the same way whether they’re browsing […] or
images") and `accessibility.md` ("Offer alternatives to gestures"); [WCAG 2.5.1](https://www.w3.org/WAI/WCAG22/Understanding/pointer-gestures.html);
Baymard's tests of pinch and tap on images ([2016](https://baymard.com/blog/mobile-image-gestures)).

## What gets built

1. **Nothing covers the photo.** The tools move up to where the Archive's own bar sits, and the photo gets
   the space between. On the Mac it's also larger than before. Details and the roll lift it instead of
   hiding its foot. Tool glass dark enough for its labels over anything.
2. **It follows your hand.** One gesture engine (`lib/ui/photo-view.ts`, maths in `photo-view-math.ts`):
   the next photo travels beside this one; flicks count; the ends give softly; a drag can be caught mid-air.
   Pinch is smooth and lands where the fingers are; a zoomed photo has edges and glides. Trackpad: pinch
   zooms, two fingers sideways turn the page, two fingers pan when zoomed. A mouse wheel still zooms.
3. **100%.** Click (or double tap) the photo for its true pixels, again to go back. The count reads "100%"
   meanwhile. Arrow keys keep the zoom, so two frames can be compared for sharpness.
4. **Only the photo.** On touch, a tap puts the controls away and the photo grows; a tap brings them back.
5. **Background** (the out-of-the-box one). A button that turns the room behind the photo from black to grey to
   white, for this viewing only. The eye judges a picture's brightness against what surrounds it, so a photo
   that glows on black can be muddy on the white of a page. QT Luong, a landscape photographer: many "realize
   that their images are too dark only after printing them" ([Terra Galleria](https://www.terragalleria.com/blog/quick-processing-tip-white-application-background/)).
   The book is printed on white; now every photo can be seen that way in one press.
6. **No gesture required.** On touch the count becomes ‹ 5 / 110 ›, two small buttons. Keys: + − 0, Shift and
   arrows to pan, B for the background. Escape leaves the zoom before it leaves the photo.
7. **Sharp at rest.** On the Mac's own pages, a photo drawn larger than its copy gets its original.
8. **Inspiration's viewer** gets the same zoom and the same pull down to close.

**Decisions touched.** "The app is dark only" stays: Background is a viewing surface, black each time a photo
opens. "Swipe carries navigation on a phone" (arrows hidden there) is amended by item 6, for WCAG 2.5.1.

## Results

Measured the same way before and after, on a throwaway copy of 110 photos.

| | before | after |
| --- | --- | --- |
| Gentle trackpad pinch | jumps to 6× | 1.2× |
| Two fingers sideways | zooms to 6× | the next photo |
| 48 px flick left; 80 px flick down | ignored | the next photo; closes |
| Controls over the photo, Mac and iPad | 110 of 110 photos | 0 of 110 |
| A toolbar label under 4.5:1 | 61 photos on the Mac, 66 on the iPad (worst 2.05:1) | 0 and 0 (worst 5.63:1) |
| Next photo, arrow key (median) | 40 ms | 39 ms |
| 100% against the file | couldn't be reached | the same, pixel for pixel |
| Fine detail at rest, 6774 px file on a Retina screen | 65% of what's possible | 99% |
| Portrait photo's height, 1440×900 window | 792 px | 810 px |

Found on the way: a photo opened from its link couldn't be zoomed at all. A review of the diff
found 11 more faults (a sideways phone's buttons under the caption, the last full-size file
showing through, keys lost in ⌘K over Inspiration, and some stuck states); all fixed, with tests.
`tests/round17.e2e.ts`: 18 tests, three runs in a row.

Not tried: a real iPhone, iPad or trackpad. Touch and wheel events were real browser events, made by a script.

## Left out, and why

- **iPhone haptics on the web.** Since iOS 26.5 they fire only when a finger lands on a native switch; the
  library tricks broke. Apple has closed this once already.
- **Comparing two photos side by side.** 13 of 13,100 reviews mention it. Keeping the zoom while stepping
  does most of it.
- **More animation elsewhere.** The buttons already answer; NN/g: delight "turns into distraction on the
  tenth, twentieth, or hundredth time".

## Checks

Unit tests for the maths. `tests/round17.e2e.ts` on a throwaway archive, three runs in a row, with real touch
and wheel events. The measurements above run again, before and after. Every older viewer test still passes.
`npm run a11y`, shots at 375, 390, 820, 1180 and 1440 px, with Reduce Motion too.

**Sample.** 242 new App Store reviews (ApolloOne, 500px, Unsplash, Lightroom, FileLoupe; Apple's feed was
empty for the other seven apps asked for) and the 12,872 from rounds 9, 15 and 16, searched again for how
viewing feels. Most are phone users, not photographers. Reddit wasn't read.
