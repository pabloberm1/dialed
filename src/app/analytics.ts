// Privacy-friendly visitor counts (GoatCounter: no cookies, no personal data). Only on the
// public site, never in development or on someone's fork. Events are counts, nothing else.
const SITE = 'pabloberm1.github.io';

type GC = { count?: (o: { path: string; title?: string; event?: boolean }) => void };

export function track(event: string): void {
  try {
    if (typeof location === 'undefined' || location.hostname !== SITE) return;
    (window as unknown as { goatcounter?: GC }).goatcounter?.count?.({ path: event, title: event, event: true });
  } catch {
    /* counting must never break the app */
  }
}
