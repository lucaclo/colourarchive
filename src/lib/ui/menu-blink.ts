// The chosen row blinks before its menu closes (Round 20, D13), as a Mac
// menu's does: its highlight goes off for a moment and comes back, then the
// menu goes, so you see which one you picked. What the row does happens at
// once; only the closing waits. Not motion, so the same with Reduce Motion.

const OFF_MS = 70;
const BACK_MS = 70;

export function blinkThen(row: Element | null | undefined, then: () => void) {
  if (!(row instanceof HTMLElement || row instanceof SVGElement)) {
    then();
    return;
  }
  // `.menu-blink` takes the highlight off; `.menu-blinked` brings it back
  // without its usual fade (global.css).
  row.classList.add('menu-blink', 'menu-blinked');
  setTimeout(() => {
    row.classList.remove('menu-blink');
    setTimeout(() => {
      then();
      row.classList.remove('menu-blinked');
    }, BACK_MS);
  }, OFF_MS);
}
