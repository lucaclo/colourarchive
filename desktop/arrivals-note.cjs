// Issue #174: photos that arrive while no window of the app is in front (a
// share from the iPad's Shortcut, the iCloud inbox) are said in a macOS
// notification. No title: macOS names the app. A click opens Add & remove at
// its Arrived strip. With a window in front there is none, and the strip has
// them (HIG: handle notifications gracefully when the app is in the
// foreground). Electron is injected so the tests run under plain Node.

/** Where a click on the note goes. */
const ARRIVALS_PAGE = '/upload#arrived';

/** The note's body, or null when there should be none. */
function arrivalNote({ count, front }) {
  const n = Math.floor(Number(count));
  if (front || !(n > 0)) return null;
  return `${n} ${n === 1 ? 'photo' : 'photos'} arrived.`;
}

/**
 * The app's side: counts arrivals for a moment, since a share of several
 * photos can come as one request each, then says them once.
 * @param {{ Notification: { isSupported(): boolean, new (o: { body: string }): { on(e: 'click', f: () => void): void, show(): void } }, front: () => boolean, open: (page: string) => void, waitMs?: number }} deps
 */
function createArrivalNotes({ Notification, front, open, waitMs = 2000 }) {
  let count = 0;
  let timer = null;
  // Held, or a notification can be collected before its click arrives.
  let shown = null;
  return {
    arrived(n) {
      count += Math.max(0, Math.floor(Number(n)) || 0);
      clearTimeout(timer);
      timer = setTimeout(() => {
        const body = arrivalNote({ count, front: front() });
        count = 0;
        if (!body || !Notification.isSupported()) return;
        shown = new Notification({ body });
        shown.on('click', () => open(ARRIVALS_PAGE));
        shown.show();
      }, waitMs);
      timer.unref?.();
    },
  };
}

module.exports = { ARRIVALS_PAGE, arrivalNote, createArrivalNotes };
