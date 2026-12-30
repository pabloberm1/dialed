// Whether to show first-run onboarding. Shown once: never again after it's finished or skipped,
// never on a share link, and never to someone who already has faces (returning users from before
// onboarding existed). `?welcome` in the URL forces it (for testing and demos).

import { getItem, setItem } from '../storage';

const KEY = 'dialed:onboarding';
const safeStore = (): Pick<Storage, 'getItem'> => ({ getItem: (k: string) => getItem(k) });
export type OnboardingState = 'started' | 'done' | 'skipped';

export function shouldOnboard(fromLink: boolean, hasFaces: boolean, search = typeof location !== 'undefined' ? location.search : '', store: Pick<Storage, 'getItem'> | undefined = safeStore()): boolean {
  if (/[?&]welcome\b/.test(search)) return true;
  if (fromLink || !store) return false;
  try {
    const s = store.getItem(KEY);
    if (s === 'done' || s === 'skipped') return false;
    if (s === 'started') return true; // closed the tab halfway: pick up again
    return !hasFaces;
  } catch {
    return false;
  }
}

export function setOnboarding(s: OnboardingState): void {
  setItem(KEY, s);
}

/** Arrow-key movement through a grid of [data-nav] items (rows found from layout). */
export function gridKeys(e: React.KeyboardEvent<HTMLElement>): void {
  const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
  if (!keys.includes(e.key)) return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-nav]')].filter((x) => x.offsetParent !== null);
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  const top = items[0].offsetTop;
  const cols = Math.max(1, items.filter((x) => Math.abs(x.offsetTop - top) < 4).length);
  // A horizontal carousel (one row) moves left/right with up/down too.
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols, Home: -i, End: items.length - 1 - i }[e.key]!;
  const j = Math.max(0, Math.min(items.length - 1, i + step));
  if (j !== i) { e.preventDefault(); items[j].focus(); items[j].scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }
}
