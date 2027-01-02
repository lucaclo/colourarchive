// App-wide interaction layer, loaded once by Layout.astro on every page.
import { startPress } from './press';
import { startSegments } from './segments';
import { startPageHeads } from './page-head';
import { startModals } from './modal';
import { startBackdrops } from './backdrop';
import { startOnce } from './once';
// Round 20 B: counts that roll, Undo's fuse, swipe away, done on the button, row edges.
import { rollTo, startRoll } from './roll';
import { undoLife } from './undo-life';
import { startSwipeAway } from './swipe-away';
import { doneOn } from './done';
import { startEdges } from './edges';
import { isBusy, setBusy, startBusy } from './busy';
import { startAnnounce } from './announce';
import { startInstruments } from './instrument';
import { startRing } from './ring';
import { startFocusGlide } from './focus-glide';
import { startTips } from './tips';
import { startResizing } from './resizing';
import { blinkThen } from './menu-blink';
// Round 20 C: ticks you feel, a shutter for things kept, EXIF set properly.
import { startHaptics, tick } from './haptics';
import { setSound, shutter, soundOn } from './sound';
import { exifText } from '../exif-text';

startPress();
startSegments();
startPageHeads();
startModals();
startBackdrops();
startOnce();
startRoll();
startSwipeAway();
startEdges();
// For the pages' is:inline scripts, as caBusy below.
declare global { interface Window { caRoll?: typeof rollTo; caUndoLife?: typeof undoLife; caDone?: typeof doneOn } }
window.caRoll = rollTo;
window.caUndoLife = undoLife;
window.caDone = doneOn;
startBusy();
startAnnounce();
startInstruments();
startRing();
startFocusGlide();
startTips();
startResizing();
startHaptics();
// For the pages' is:inline scripts, which can't import: by the time anyone
// presses a button, this module has run.
declare global {
  interface Window {
    caBusy?: { setBusy: typeof setBusy; isBusy: typeof isBusy };
    caBlink?: typeof blinkThen;
    caTick?: typeof tick;
    caShutter?: typeof shutter;
    caSound?: { on: typeof soundOn; set: typeof setSound };
    caExif?: typeof exifText;
  }
}
window.caBusy = { setBusy, isBusy };
window.caBlink = blinkThen;
window.caTick = tick;
window.caShutter = shutter;
// Also how the Mac app's View menu reads and sets it (desktop/main.cjs).
window.caSound = { on: () => soundOn(), set: (on: boolean) => setSound(on) };
window.caExif = exifText;
