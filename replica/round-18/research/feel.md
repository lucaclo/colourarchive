# Feel: immediate, predictable, accessible

Round 18 research, cross-cutting. The bar: "immediate, predictable, nothing swallowed or done twice", on Mac, iPad and iPhone with touch, trackpad, mouse and keyboard.

95 rows in `feel.csv` from 12 source types.

Most rows are principles from research and platform sources. Criticism of real apps here means iOS 26 Liquid Glass (NN/g, MacRumors, Hacker News) and Lightroom/Photoshop's dark workspace (Envato Tuts+). Reddit was blocked. In the tables, "tools" counts the real apps criticised, so most principle themes show 0.

## Ranked themes

Ranked by how many independent source types agree, then by number of quotes. "Thin" means under 3 quotes or only one source type.

### 1. Response and feedback within 0.1 s
`response_and_feedback`: 9 quotes, 5 source types (Academic, Apple HIG/WWDC, Browser/platform docs, NN/g, W3C WCAG), 0 tools.

Every press needs a visible change on the next frame. Feedback before the work finishes is what stops a second press.

- "0.1 second is about the limit for having the user feel that the system is reacting instantaneously, meaning that no special feedback is necessary except to display the result." ([NN/g, 1993-01-01](https://www.nngroup.com/articles/response-times-3-important-limits/))
- "Some interactions naturally take longer than others, but for especially complex interactions, it's important to quickly present some initial visual feedback to tell the user that something is happening. The next frame that the browser will paint is the earliest opportunity to do this." ([Google web.dev, 2025-09-02](https://web.dev/articles/inp))

### 2. Legibility over photos and glass
`legibility_over_images`: 8 quotes, 5 source types (Apple HIG/WWDC, Hacker News, NN/g, Tech press, W3C WCAG), 1 tools (iOS 26 Liquid Glass).

Controls and text over photos or translucent layers lose contrast. The criticism of iOS 26 comes from research and from users alike.

- "One of the oldest findings in usability is that anything placed on top of something else becomes harder to see. Yet here we are, in 2025, with Apple proudly obscuring text, icons, and controls by making them transparent and placing them on top of busy backgrounds." ([NN/g, 2025-10-10](https://www.nngroup.com/articles/liquid-glass/))
- "I have a very strong dislike for the new transparency changes. It absolutely makes things harder to read. And it comes at a cost of making the UI stutter." ([Hacker News comment, 2025-10-11](https://news.ycombinator.com/item?id=45545533))

### 3. Double activation and busy states
`double_activation`: 8 quotes, 4 source types (Design press, Engineering blog, GOV.UK design system, NN/g), 0 tools.

Double presses come from slow feedback, from habit and from tremor. The fix is feedback plus ignoring extra presses plus idempotent writes. Disabled buttons on their own are a poor fix.

- "For example, the GOV.UK Notify team discovered that a number of users were receiving invitations twice, because the person sending them was double clicking the ‘send’ button." ([GOV.UK Design System](https://design-system.service.gov.uk/components/button/))
- "The way to avoid extra clicks is to show the user that the first click has been accepted and is being worked on." ([NN/g, 2014-10-26](https://www.nngroup.com/articles/progress-indicators/))

### 4. Pointer, touch and trackpad input
`pointer_input`: 7 quotes, 4 source types (Apple HIG/WWDC, Browser/platform docs, Design press, W3C WCAG), 0 tools.

Activate on release. Remove the tap delay. Keep hover off touch. Capture the pointer while dragging. Give the iPad pointer hit regions with no gaps.

- "The most accessible way to incorporate pointer cancellation is to make activation occur on the up-event." ([W3C WCAG 2.2 Understanding 2.5.2](https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html))
- "Keep in mind that although a cell phone doesn’t have an input mechanism that can hover over elements, it can emulate this function with a long tap which can be inconvenient and create some usability issues." ([Smashing Magazine, 2022-03](https://www.smashingmagazine.com/2022/03/guide-hover-pointer-media-queries/))

### 5. Target size
`touch_target_size`: 6 quotes, 4 source types (Academic, Apple HIG/WWDC, NN/g, W3C WCAG), 1 tools (iOS 26 Liquid Glass).

24 CSS px is the WCAG AA floor, 44 pt is Apple's rule, and about 1 cm (about 9.6 mm in the study) is what the research found. iOS 26 was criticised for shrinking targets.

- "Based on a study conducted by Parhi, Karlson and Bederson, for users to quickly and accurately select a touch target, its minimum size should be 1cm × 1cm (0.4in x 0.4in)." ([NN/g, 2019-05-05](https://www.nngroup.com/articles/touch-target-size/))
- "Apple has also decided it’s time to crowd and shrink touch targets. The long‑standing guideline of at least 0.4cm between targets (and 1cm × 1cm tap areas) seems to have been tossed out the window." ([NN/g, 2025-10-10](https://www.nngroup.com/articles/liquid-glass/))

### 6. Loading, skeletons and progress for long jobs
`loading_and_progress`: 10 quotes, 3 source types (Academic, Apple HIG/WWDC, NN/g), 0 tools.

Under 1 s show nothing. For 2–10 s use a spinner on the module or a skeleton for the whole view. Over 10 s show determinate progress with counts and a way to stop.

- "The main guideline is to use a looped indicator for delays of 2–9 seconds and a percent-done indicator for delays of 10 seconds or more." ([NN/g, 2014-10-26](https://www.nngroup.com/articles/progress-indicators/))
- "Whenever some other process (e.g., download, upload, convert a file) is involved, it does not make sense (and could even be confusing) to show a skeleton screen. Instead, show a progress bar or a wizard that walks the user through the steps of the process." ([NN/g, 2026-09-02](https://www.nngroup.com/articles/skeleton-screens/))

### 7. Undo, not confirmation
`undo_over_confirm`: 6 quotes, 3 source types (Apple HIG/WWDC, Design press, NN/g), 0 tools.

Confirmations become habit and stop protecting. Undo protects. Where a confirm is needed, it names the item and uses verb buttons.

- "Do not use confirmation dialogs for routine actions. Like in Aesop’s fable, if you cry wolf too many times, people will stop paying attention to the question, and the confirmation dialog will lose its power to prevent errors." ([NN/g, 2026-08-07](https://www.nngroup.com/articles/confirmation-dialog/))
- "This leads to one of the most basic and important mantras of interface design: Never use a warning when you mean undo." ([A List Apart, 2007-07-21](https://alistapart.com/article/neveruseawarning/))

### 8. Keyboard shortcuts and discoverability
`keyboard_shortcuts_discoverability`: 5 quotes, 3 source types (Apple HIG/WWDC, NN/g, W3C WCAG), 0 tools.

Show shortcuts next to their commands. Hover tooltips fail on touch. Respect the standard keys. Single-character keys can fire by accident.

- "Common shortcuts should be visible and easily accessible in the interface. Style them in a way that differentiates them from the corresponding GUI-command label." ([NN/g, 2024-10-18](https://www.nngroup.com/articles/ui-accelerators/))
- "Character key shortcuts work well for many keyboard users. However, particularly if the shortcuts are mapped to single printable characters, keyboard users may trigger them accidentally." ([W3C WCAG 2.2 Understanding 2.1.4](https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html))

### 9. Restless UI: motion and moving controls
`restless_ui`: 4 quotes, 3 source types (Hacker News, NN/g, Tech press), 1 tools (iOS 26 Liquid Glass).

Animation that repeats on every use, and controls that appear or vanish, cost predictability and speed.

- "Safari adds its own twist: the forward button appears and disappears depending on whether there is a page to go forward to. While this may seem logical in theory, in practice it disrupts consistency: changing the size and location of a target makes the interface harder to learn and less predictable." ([NN/g, 2025-10-10](https://www.nngroup.com/articles/liquid-glass/))
- "The first thing I did was turn down transparency. But there's no way to tone down the new animations, which make the UI feel twitchy and distracting." ([Hacker News comment, 2025-10-10](https://news.ycombinator.com/item?id=45544186))

### 10. Reduced motion
`reduced_motion`: 4 quotes, 3 source types (Apple HIG/WWDC, Design press, W3C WCAG), 0 tools.

Respect the OS setting: replace slides and zooms with fades, and stop automatic and repeating motion.

- "When this setting is active, ensure your app or game responds by reducing automatic and repetitive animations, including zooming, scaling, and peripheral motion." ([Apple HIG (Accessibility)](https://developer.apple.com/design/human-interface-guidelines/accessibility))
- "How can a website reduce the chances of triggering a vestibular disorder? Choose any one of the following solutions. Avoid using unnecessary animation. Provide a control for users to turn off non-essential animations from user interaction. Take advantage of the reduce motion feature in the user agent or operating system." ([W3C WCAG 2.2 Understanding 2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html))

### 11. Dark UI for photo work
`dark_ui_for_photos`: 4 quotes, 3 source types (Apple HIG/WWDC, NN/g, Photo tutorial), 1 tools (Lightroom / Photoshop).

Dark surrounds make colours look punchier, small light text on dark is harder to read, and the surround should be neutral.

- "This same effect can happen if your workspace in Photoshop or Lightroom is too dark or too light. A dark interface -- Lightroom's default -- makes colors look punchy." ([Envato Tuts+ (photography tutorial)](https://photography.tutsplus.com/tutorials/want-better-color-use-neutral-gray-themes-in-adobe-photoshop-and-lightroom--cms-23342))
- "the positive-polarity advantage increased linearly as the font size was decreased: namely, the smaller the font, the better it is for users to see the text in light mode." ([NN/g, 2020-02-02](https://www.nngroup.com/articles/dark-mode/))

### 12. Galleries, lightbox and filtering
`gallery_lightbox_filters`: 8 quotes, 2 source types (Baymard, NN/g), 0 tools.

Support pinch and double tap. Back closes the overlay. Never hide thumbnails silently. Filters keep the scroll position and dim the results while they update.

- "The test subjects were observed to rely on both tap and pinch gestures, and for this reason alone we’d recommend supporting both gestures." ([Baymard Institute, 2016-01-12](https://baymard.com/blog/mobile-image-gestures))
- "Houseoffraser.co.uk disappoints after the filters are applied: the page scrolls back to the top of the results. This will usually cause users who are still looking at the filters to lose their place on the page and become disoriented. But worst of all, it increases the chances of an accidental click on the wrong category if users are in the process of selecting a filter and the page scrolls at the same time." ([NN/g, 2016-02-07](https://www.nngroup.com/articles/applying-filters/))

### 13. Maps and bottom sheets on phones
`maps_and_sheets`: 5 quotes, 2 source types (Browser/platform docs, NN/g), 0 tools.

Dense map pins cause mis-taps. Sheet swipes collide with system gestures, so sheets need a visible Close and should close on Back.

- "Plus, the vertical swipe is also prone to swipe ambiguity: depending on where precisely it is initiated, the gesture may close the bottom sheet, may open up the notification drawer, or may display the phone’s control panel." ([NN/g, 2023-06-11](https://www.nngroup.com/articles/bottom-sheet/))
- "Maps on touchscreens often cause touch-target errors. When many locations are presented in a map view, the markers for each location are so small and densely packed that it becomes nearly impossible to precisely select a particular pinpoint." ([NN/g, 2019-05-05](https://www.nngroup.com/articles/touch-target-size/))

### 14. Motion timing and interruption
`motion_timing`: 4 quotes, 2 source types (Apple HIG/WWDC, NN/g), 0 tools.

Feedback motion takes about 100 ms and big moves 200–300 ms. Above 400 ms motion drags. Any animation can be interrupted.

- "Simple feedback animations, such as showing a checkbox or toggle switch, should be roughly 100 ms (0.10 seconds) in total duration." ([NN/g, 2020-02-09](https://www.nngroup.com/articles/animation-duration/))
- "Let people cancel motion. As much as possible, don’t make people wait for an animation to complete before they can do anything, especially if they have to experience the animation more than once." ([Apple HIG (Motion)](https://developer.apple.com/design/human-interface-guidelines/motion))

### 15. Alternatives to gestures and dragging **(thin)**
`gesture_alternatives`: 3 quotes, 1 source types (W3C WCAG), 0 tools.

Every pinch, swipe or drag needs a single-pointer alternative.

- "Authors must ensure that their content can be operated without multipoint or path-based gestures. Multipoint or path-based gestures can be used so long as the functionality can also be operated by another method, such as a tap, click, double tap, double click, long press, or click & hold." ([W3C WCAG 2.2 Understanding 2.5.1](https://www.w3.org/WAI/WCAG22/Understanding/pointer-gestures.html))
- "For example, while a range slider is operated by dragging the slider thumb, an alternative pointer method to change the value is to click/tap anywhere on the slider track to move the thumb to that position." ([W3C WCAG 2.2 Understanding 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html))

### 16. Focus visible, not hidden **(thin)**
`focus_visible`: 3 quotes, 1 source types (W3C WCAG), 0 tools.

Sticky bars, sheets and blur overlays must not hide the focused control, and the focus ring must change by at least 3:1.

- "Typical types of content that can overlap focused items are sticky footers, sticky headers, and non-modal dialogs. As a user tabs through the page, these layers of content can obscure the item receiving focus, along with its focus indicator." ([W3C WCAG 2.2 Understanding 2.4.11](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html))
- "Another form of obscuring can occur when semi-transparent overlays, or overlays that apply a blur or other dimming effect, overlap the focused item." ([W3C WCAG 2.2 Understanding 2.4.11](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html))

### 17. Haptics **(thin)**
`haptics`: 1 quotes, 1 source types (Apple HIG/WWDC), 0 tools.

Use haptics rarely and give each one a single meaning. Mobile Safari has no web vibration, so on the web this only matters for the Electron app and future native shells.

- "Avoid overusing haptics. Sometimes a haptic can feel just right when it happens occasionally, but become tiresome when it plays frequently." ([Apple HIG (Playing haptics)](https://developer.apple.com/design/human-interface-guidelines/playing-haptics))


## Rules to test against

Each rule can be checked. Thresholds come from the sources linked. Where `docs/decisions.md` already settles a value (for example the 36 px phone target), the rule uses that value and names the source it departs from.

1. **Every press shows a visible change within 100 ms: a pressed or selected state on the next frame, before any network or disk work.**  
   Check: CDP or Playwright with the Event Timing API: input to next paint ≤ 100 ms on each control, on an iPhone-class CPU (4× throttle).  
   Source: [NN/g](https://www.nngroup.com/articles/response-times-3-important-limits/), [Apple HIG (Buttons)](https://developer.apple.com/design/human-interface-guidelines/buttons), [Apple WWDC18 session 803 (Designing Fluid Interfaces)](https://developer.apple.com/videos/play/wwdc2018/803/)
2. **Interaction to Next Paint stays at or under 200 ms at p75 on every tab, phone and Mac.**  
   Check: `web-vitals` onINP in a dev build, or a DevTools trace of a scripted session.  
   Source: [Google web.dev](https://web.dev/articles/inp)
3. **Anything that may take over 1 s shows activity inside the control that started it, and the label stays.**  
   Check: Throttle the network to Slow 3G, press each button that writes, and confirm a ring appears in the button within 1 s.  
   Source: [Apple HIG (Buttons)](https://developer.apple.com/design/human-interface-guidelines/buttons), [NN/g](https://www.nngroup.com/articles/response-times-3-important-limits/)
4. **No loading indicator appears for a wait under 1 s, so nothing flashes.**  
   Check: Record the screen; no spinner or skeleton is visible for less than about 1 s on a warm cache.  
   Source: [NN/g](https://www.nngroup.com/articles/skeleton-screens/), [NN/g](https://www.nngroup.com/articles/progress-indicators/)
5. **Full views load with a skeleton shaped like the result (tiles at real aspect ratios). Single modules get a spinner. A skeleton with only the frame is never used.**  
   Check: Screenshot the Archive on a cold load; the placeholder grid matches the final grid.  
   Source: [NN/g](https://www.nngroup.com/articles/skeleton-screens/)
6. **Jobs over 10 s (import, PDF and zine render, CLIP backfill) show determinate progress with a count ('38 of 140'), pace evenly and offer Stop.**  
   Check: Run each job on the throwaway data dir; the bar moves monotonically, never shows 90% before 80% of the time has passed, and Stop leaves no half-written state.  
   Source: [NN/g](https://www.nngroup.com/articles/progress-indicators/), [Apple HIG (Progress indicators)](https://developer.apple.com/design/human-interface-guidelines/progress-indicators), [NN/g](https://www.nngroup.com/articles/skeleton-screens/)
7. **A second press, a double click, a double tap, a held Enter or a retry after a timeout never repeats a write.**  
   Check: e2e: double-click and double-tap every button that writes and assert exactly one server write; the API dedupes repeated request ids.  
   Source: [GOV.UK Design System](https://design-system.service.gov.uk/components/button/), [Stripe engineering blog](https://stripe.com/blog/idempotency), [Smashing Magazine](https://www.smashingmagazine.com/2021/08/frustrating-design-patterns-disabled-buttons/)
8. **A busy control uses aria-disabled and ignores presses, keeping focus and contrast. It does not use the disabled attribute.**  
   Check: grep for `disabled` set on busy buttons; the a11y run shows focus stays on the control during a save.  
   Source: [Smashing Magazine](https://www.smashingmagazine.com/2021/08/frustrating-design-patterns-disabled-buttons/), [GOV.UK Design System](https://design-system.service.gov.uk/components/button/)
9. **Actions fire on release, and sliding off before release cancels. Drags call setPointerCapture and restore state on pointercancel.**  
   Check: Playwright: pointer down on a control, move outside, release, and nothing happens. Fire pointercancel mid-drag and the item returns to its place.  
   Source: [W3C WCAG 2.2 Understanding 2.5.2](https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html), [MDN Web Docs](https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture)
10. **No tap delay: viewport width=device-width, and touch-action: manipulation on controls.**  
   Check: grep the layout head and global.css; on iOS Safari, ten quick taps register as ten.  
   Source: [WebKit blog](https://webkit.org/blog/5610/more-responsive-tapping-on-ios/), [Chrome for Developers blog](https://developer.chrome.com/blog/300ms-tap-delay-gone-away)
11. **Hover styles apply only under @media (hover: hover), so no hover state sticks after a tap.**  
   Check: grep `:hover` rules outside a hover media query; tap a tile on iPhone and nothing stays highlighted.  
   Source: [Smashing Magazine](https://www.smashingmagazine.com/2022/03/guide-hover-pointer-media-queries/)
12. **Anything reversible is undone, not confirmed. The undo shows its result, and ⌘Z repeats it. A confirm appears only for an irreversible step, names the item and uses verb buttons.**  
   Check: List every dialog and second press; each must be irreversible. e2e: remove a photo, press ⌘Z, the photo is back and on screen.  
   Source: [A List Apart](https://alistapart.com/article/neveruseawarning/), [NN/g](https://www.nngroup.com/articles/confirmation-dialog/), [Apple HIG (Undo and redo)](https://developer.apple.com/design/human-interface-guidelines/undo-and-redo)
13. **A transient Undo stays long enough and can be reached from the keyboard. It is not only a toast that vanishes in a few seconds.**  
   Check: Time the Undo note (six seconds is the current album decision) and check it receives keyboard focus or answers ⌘Z.  
   Source: [NN/g](https://www.nngroup.com/articles/user-control-and-freedom/)
14. **Every pointer target is at least 24×24 CSS px or spaced to WCAG 2.5.8, and at least 36 px on phones (decisions.md). Apple's 44 pt and the 1 cm research figure are the reference for primary actions.**  
   Check: The existing phone sweep plus `npm run a11y` (axe target-size).  
   Source: [W3C WCAG 2.2 Understanding 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [Apple HIG (Buttons)](https://developer.apple.com/design/human-interface-guidelines/buttons), [NN/g](https://www.nngroup.com/articles/touch-target-size/)
15. **Hit regions on Mac and iPad have no gaps between adjacent controls; pad about 12 pt around bezelled controls and 24 pt around bare ones.**  
   Check: With a mouse, move across a toolbar; the cursor never falls between two hit areas.  
   Source: [Apple WWDC20 session 10640 (Design for the iPadOS pointer)](https://developer.apple.com/videos/play/wwdc2020/10640/)
16. **Every pinch, swipe or drag has a single-tap or single-click alternative.**  
   Check: Table of gestures × alternatives (zoom, sheet detents, sun ring, chapter move, lightbox next); each row has a working tap path in e2e.  
   Source: [W3C WCAG 2.2 Understanding 2.5.1](https://www.w3.org/WAI/WCAG22/Understanding/pointer-gestures.html), [W3C WCAG 2.2 Understanding 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)
17. **The focused element is never fully hidden by the tab bar, a sheet, the glass chrome or a corner note, and its ring changes by at least 3:1.**  
   Check: Playwright: tab through each page; elementFromPoint at the focused element's centre must return it or a descendant.  
   Source: [W3C WCAG 2.2 Understanding 2.4.11](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html), [W3C WCAG 2.2 Understanding 2.4.13](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html)
18. **Under Reduce Motion, slides and zooms become fades and nothing moves on its own.**  
   Check: Emulate prefers-reduced-motion; document.getAnimations() has no transform or position keyframes.  
   Source: [Apple HIG (Accessibility)](https://developer.apple.com/design/human-interface-guidelines/accessibility)
19. **Feedback motion takes about 100 ms and large transitions 200–300 ms, with nothing over 400 ms. Input during an animation takes effect at once.**  
   Check: grep transition and animation durations in global.css and lib/ui; press during a sheet transition and the press is not lost.  
   Source: [NN/g](https://www.nngroup.com/articles/animation-duration/), [Apple HIG (Motion)](https://developer.apple.com/design/human-interface-guidelines/motion)
20. **Text over photos reaches 4.5:1 and control glyphs 3:1 against the worst photo they can sit on.**  
   Check: Sample luminance behind each floating control across the 20 brightest photos in a test set.  
   Source: [NN/g](https://www.nngroup.com/articles/text-over-images/), [W3C WCAG 2.2 Understanding 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html), [Apple HIG (Materials)](https://developer.apple.com/design/human-interface-guidelines/materials)
21. **Controls don't appear, vanish or move while being aimed at. Filtering keeps the scroll position and dims the results until they are ready.**  
   Check: Layout shift during a filter change stays at 0; scrollY is unchanged after a colour filter.  
   Source: [NN/g](https://www.nngroup.com/articles/liquid-glass/), [NN/g](https://www.nngroup.com/articles/applying-filters/)
22. **Back, Escape or the edge swipe closes the top overlay (viewer, sheet) and leaves the page. Every sheet has a visible Close.**  
   Check: e2e: open the viewer, go back, and the URL is the Archive with the grid at the same scroll.  
   Source: [NN/g](https://www.nngroup.com/articles/user-control-and-freedom/), [NN/g](https://www.nngroup.com/articles/bottom-sheet/)
23. **The viewer supports both double-tap and pinch zoom on touch, and click or keys on desktop.**  
   Check: e2e on iPhone and desktop projects.  
   Source: [Baymard Institute](https://baymard.com/blog/mobile-image-gestures)
24. **Single-character shortcuts work only when focus is outside a text field. Standard ⌘ shortcuts keep their meaning. Every shortcut is listed in ⌘K.**  
   Check: Type 'b' in search and the Background does not change; ⌘C copies in a field.  
   Source: [W3C WCAG 2.2 Understanding 2.1.4](https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html), [NN/g](https://www.nngroup.com/articles/ui-accelerators/)
25. **Status changes (saved, removed, import done) are announced through a live region without taking focus.**  
   Check: Check a role=status or aria-live region in the corner note.  
   Source: [W3C WCAG 2.2 Understanding 4.1.3](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)

## Asked for by name

No public vote board covers this area, so there are no vote counts. These are the requests stated outright in the sources:

- **A way to turn the motion down, not just the transparency.** "The first thing I did was turn down transparency. But there's no way to tone down the new animations, which make the UI feel twitchy and distracting." ([Hacker News, 2025-10-10](https://news.ycombinator.com/item?id=45544186)).
- **A switch for Liquid Glass transparency.** Apple shipped one. The Hacker News story "iOS 26.1 lets users control Liquid Glass transparency" had 207 points and 240 comments (title and counts from the HN Algolia API, read 2026-12-06; the linked article was not fetched). Before that, MacRumors' advice was: "If you're having a hard time adjusting to the Liquid Glass design, there is no opt out, but you can toggle on Reduce Transparency." ([MacRumors, 2025-09-17](https://www.macrumors.com/2025/09/17/ios-26-liquid-glass-critiques/)).
- **Back closes the overlay.** A test participant: “I don't expect to be taken out of that page (…) If I click Back, it brings me out of the page I was on. It doesn't bring me back to the page that I popped out from.” ([NN/g](https://www.nngroup.com/articles/user-control-and-freedom/)).
- **Pinch and double-tap zoom on photos.** Users try both whether or not they work: "Even on sites that had dedicated close-up images in their image gallery the test subjects would still try to zoom the images via gestures." ([Baymard](https://baymard.com/blog/mobile-image-gestures)).
- **Every image visible at once, then pick one.** “I was expecting that they would have all of the images all at once, and I would be able to select which one I want to see.” ([Baymard](https://baymard.com/blog/always-use-thumbnails-additional-images)).

## Ideas for Colour Archive

Each idea names the themes it rests on. All of them keep the app single-user, local-first, dark and low on words, and none re-opens a call in `docs/decisions.md`.

1. **One guard for every action that writes** (double_activation, response_and_feedback). Extend `lib/ui/press.ts` so any button that writes (remove, move to chapter, album delete, book.json, zine save, Feedback send) marks itself busy on the first press and ignores later presses until it settles. Each write also carries a request id that the `/api/*` handler stores for a few minutes, so a retry after a timeout or a double tap on a slow phone cannot write twice. GOV.UK Notify's double invitations and Stripe's idempotency keys are the model.
2. **Busy shows inside the control and says nothing** (loading_and_progress, double_activation). The press state shows at once. After 1 s a small ring appears inside the same button, and the label stays put. The button uses `aria-disabled`, not `disabled`, so keyboard focus is not lost. Past 10 s the corner note takes over. This fits the quiet-error and minimal-text decisions.
3. **Real progress for long jobs** (loading_and_progress). Import, CLIP backfill, PDF and zine render, and the Match bench show "38 of 140" with a thin determinate bar and Stop, in the corner-note style, paced evenly. Nothing jumps to 90% and then stalls. Use no skeleton for these jobs; keep skeletons for full grid loads only, with tiles at the photos' real aspect ratios from the manifest.
4. **Undo for everything that can be reversed, with ⌘Z** (undo_over_confirm). Apply the "Album deleted · Undo" pattern to removing a photo, moving a chapter, book trims and zine edits. ⌘Z on a Mac or iPad keyboard repeats the last Undo. After an undo, scroll to the restored tile and flash it once, so the undo visibly worked. Keep confirmation only for actions that cannot be reversed (emptying the deleted folder). Their buttons name the action and the item ("Delete 12 photos"), never Yes/No.
5. **Beyond the field: an `npm run feel` check** (every theme). A Playwright suite that, on each tab at phone and desk sizes, (a) presses every control and reads the Event Timing API (`PerformanceObserver` 'event', duration and processing end) to fail anything over 100 ms to first paint or 200 ms in total; (b) double-clicks and double-taps every button that writes and asserts exactly one server write; (c) tabs through the page and fails if `elementFromPoint` at the focused element's centre is something else (2.4.11); (d) emulates `prefers-reduced-motion` and fails if `document.getAnimations()` still has transforms; (e) checks hit boxes are at least 36 px on phones and 24 px everywhere. None of the apps studied publishes a check like this. Here it turns the owner's bar into a gate in CI.
6. **Beyond the field: a scrim that adapts to the photo** (legibility_over_images, restless_ui). The manifest already holds each photo's colours. When a floating control (viewer tools, the ‹ 5 / 110 › count, tab bar) sits over a photo, sample the luminance under the control from a downscaled copy of the photo and raise the scrim only as far as 4.5:1 text and 3:1 glyph contrast need. The HIG's fixed 35% dimming layer becomes a measured one. Liquid Glass's legibility failures come from not knowing what is behind it, and this app does know.
7. **Beyond the field: a grey matched to the photo, and neutral chrome** (dark_ui_for_photos). The viewer's Background already offers black, grey and white. Add a tested rule that every surface around a photo has zero chroma (no tinted greys in `global.css` tokens). Optionally let "grey" sit at the photo's mean luminance, so the surround doesn't push a judgement darker or punchier, which is the effect Tuts+ describes for dark workspaces.
8. **Every gesture has a tap** (gesture_alternatives, maps_and_sheets, pointer_input). Audit pinch-zoom, sheet drags, the Scout sun-ring drag and chapter moves. Each gets a one-tap path: tap the ring to jump there, as in WCAG's slider-track example; the grabber cycles detents (already decided); double tap or click gives 100% (already decided). Every drag uses `setPointerCapture` and restores its state on `pointercancel`, so a drag that leaves the element is neither lost nor half-applied.
9. **Nothing moves under the finger** (restless_ui, gallery_lightbox_filters). The tab bar hiding on scroll stays, but nothing hides or shifts while a press is in progress or within 300 ms of one. Colour and search filters keep the scroll position and dim the grid while results update, instead of jumping to the top.
10. **Shortcuts you can find without hint text** (keyboard_shortcuts_discoverability). ⌘K lists each action with its key, right-aligned, as NN/g describes. On a pointer that can hover, a tooltip shows the key; on touch nothing does. Single-letter keys (B, arrows) stay off while typing in a field, and ⌘C, ⌘V, ⌘A and ⌘P keep their usual meaning.

## Unreachable

- https://creativepro.com/color-management-the-effect-of-our-environment/ returned 403.
- https://developer.apple.com/forums/thread/811219 (Apple developer forums, iOS 26 transparency and readability) returned a bot-check page, not the thread.
- https://www.reddit.com/r/ios/search.json?q=liquid%20glass%20readability&restrict_sr=1 returned an HTML block page, not JSON. Reddit counts as blocked.
- https://m2.material.io/design/usability/accessibility.html is JavaScript-only and returned no text, so there is no Material/Android row.
- https://researchr.org/publication/JotaNDW13 gave no response. The CHI 2013 paper by Jota, Ng, Dietz and Wigdor on touch latency ("How fast is fast enough?") was not found as a free PDF, so none of its thresholds are used.
- https://mesadesignsystem.lanl.gov/components/gallery/accessibility gave no response.

Method notes: Apple HIG text was read from Apple's JSON data for each page (`developer.apple.com/tutorials/data/design/human-interface-guidelines/<page>.json`), and the rows link the human page. Text from the two PDFs (Parhi 2006, Harrison 2010) was pulled from the PDF text streams and checked letter for letter, ignoring line-break hyphenation. Every other quote was matched exactly against the fetched page text by script before it was written.

## Sample

| Source type | Rows |
|---|---|
| NN/g | 37 |
| Apple HIG/WWDC | 18 |
| W3C WCAG | 12 |
| Browser/platform docs | 6 |
| Design press | 5 |
| Baymard | 4 |
| GOV.UK design system | 3 |
| Academic | 3 |
| Tech press | 2 |
| Hacker News | 2 |
| Photo tutorial | 2 |
| Engineering blog | 1 |
| **Total** | **95** |

By kind: principle 85, hate 9, unsolved 1. Dated rows from 2023 onward: 27 of 62 dated rows. Many WCAG and Apple HIG pages show no date.
