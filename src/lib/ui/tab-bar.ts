// The tab bar's answers (Round 20, D5), as iOS tab bars do: the current tab's
// icon is the filled one (TabBar.astro draws it), with a small give as it
// becomes current; tapping the tab you are on goes back to the top instead of
// loading the page again.

/** What a tap on a tab does: follow its link, glide to the top, or nothing. */
export type TabTap = 'go' | 'top' | 'stay';

export interface TapAt {
  /** The tab is the page you're on. */
  current: boolean;
  /** The page is scrolled down from its top. */
  scrolled: boolean;
  /** The Archive with an album open: at the top, its tab goes to All photos. */
  inAlbum?: boolean;
}

export function tapTab({ current, scrolled, inAlbum = false }: TapAt): TabTap {
  if (!current) return 'go';
  if (scrolled) return 'top';
  return inAlbum ? 'go' : 'stay';
}

const GIVE_KEY = 'ca.tab-give';

/** The 1.12 give, as the new tab's icon fills. */
function give(svg: SVGElement) {
  const spring = getComputedStyle(document.documentElement).getPropertyValue('--spring-press').trim() || 'ease-out';
  svg.animate(
    [
      { scale: '1', easing: 'cubic-bezier(0.2, 0, 0.4, 1)' },
      { scale: '1.12', offset: 0.375, easing: spring },
      { scale: '1' },
    ],
    { duration: 480 },
  );
}

export function startTabBar(bar: HTMLElement) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  // Only after a tab was tapped to get here: nothing moves on an ordinary load.
  try {
    const from = sessionStorage.getItem(GIVE_KEY);
    sessionStorage.removeItem(GIVE_KEY);
    const svg = from ? bar.querySelector<SVGElement>(`.tab[aria-current="page"][data-section="${CSS.escape(from)}"] svg`) : null;
    if (svg && !reduce.matches) give(svg);
  } catch {
    /* storage blocked: no give */
  }

  bar.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const current = a.getAttribute('aria-current') === 'page';
    const doc = document.scrollingElement ?? document.documentElement;
    const what = tapTab({
      current,
      scrolled: doc.scrollTop > 1,
      inAlbum: a.dataset.section === 'archive' && document.documentElement.classList.contains('in-album'),
    });
    if (what === 'go') {
      if (!current && a.dataset.section && !a.hasAttribute('data-remote')) {
        try { sessionStorage.setItem(GIVE_KEY, a.dataset.section); } catch { /* no give */ }
      }
      return;
    }
    e.preventDefault();
    if (what === 'top') doc.scrollTo({ top: 0, behavior: reduce.matches ? 'auto' : 'smooth' });
  });
}
