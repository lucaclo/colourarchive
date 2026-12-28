// App-wide interaction layer, loaded once by Layout.astro on every page.
import { startPress } from './press';
import { startSegments } from './segments';
import { startPageHeads } from './page-head';
import { startModals } from './modal';
import { startBackdrops } from './backdrop';
import { startOnce } from './once';
import { isBusy, setBusy, startBusy } from './busy';
import { startAnnounce } from './announce';
import { startInstruments } from './instrument';

startPress();
startSegments();
startPageHeads();
startModals();
startBackdrops();
startOnce();
startBusy();
startAnnounce();
startInstruments();
// For the pages' is:inline scripts, which can't import: by the time anyone
// presses a button, this module has run.
declare global { interface Window { caBusy?: { setBusy: typeof setBusy; isBusy: typeof isBusy } } }
window.caBusy = { setBusy, isBusy };
