// "What matters to you" chips, template tags, and the ranking that turns one into the other.
// Tags live here rather than in templates/*.json so the gallery format stays untouched.

export type Chip = 'running' | 'minimal' | 'data' | 'analog' | 'personal' | 'sporty';

export const CHIPS: { id: Chip; label: string; sub: string }[] = [
  { id: 'running', label: 'Running goals', sub: 'Steps, weekly miles, race day' },
  { id: 'minimal', label: 'Minimal & clean', sub: 'Just the time, done well' },
  { id: 'data', label: 'All my data', sub: 'Heart rate, Body Battery, stress' },
  { id: 'analog', label: 'Analog classic', sub: 'Hands, ticks, a real dial' },
  { id: 'personal', label: 'Team / personal', sub: 'Your colors, your words' },
  { id: 'sporty', label: 'Bold & sporty', sub: 'Big numbers, loud color' },
];

/** How well each template fits each chip, 0..1. Unlisted = 0. */
export const TEMPLATE_TAGS: Record<string, Partial<Record<Chip, number>>> = {
  tempo: { running: 1, sporty: 0.6, data: 0.4 },
  modular: { data: 1, sporty: 0.4 },
  classic: { analog: 1, minimal: 0.3 },
  goals: { running: 0.8, sporty: 0.7, data: 0.4 },
  summit: { running: 0.7, personal: 0.6 },
  gameday: { personal: 1, sporty: 0.7 },
  chrono: { analog: 0.9, data: 0.6 },
  minimal: { minimal: 1 },
  data: { data: 1, running: 0.2 },
  bold: { sporty: 1, minimal: 0.5 },
  contour: { analog: 0.8, minimal: 0.6 },
  pixel: { personal: 0.6, minimal: 0.3 },
  split: { sporty: 0.8, personal: 0.4, minimal: 0.3 },
  aviator: { analog: 0.9, data: 0.2 },
  race: { running: 1, data: 0.7 },
  serif: { minimal: 0.8, personal: 0.4 },
  night: { minimal: 0.6 },
};

/** Shown when nothing is picked: one runner's face, one data face, one dial. */
export const DEFAULT_PICKS = ['tempo', 'modular', 'classic'];

/**
 * Rank templates for the chosen chips. Score = sum of tag weights over the chips; ties go to
 * the gallery order. A template that only matches one chip can't crowd out a second chip:
 * after the top pick, each next pick prefers a chip not yet covered.
 */
export function rankTemplates(slugs: string[], chips: Chip[], n = 3): string[] {
  const pool = slugs.filter((s) => s in TEMPLATE_TAGS);
  if (!chips.length) {
    const d = DEFAULT_PICKS.filter((s) => pool.includes(s));
    return [...d, ...pool.filter((s) => !d.includes(s))].slice(0, n);
  }
  const score = (s: string, covered: Set<Chip>) => {
    const t = TEMPLATE_TAGS[s];
    let v = 0;
    for (const c of chips) v += (t[c] ?? 0) * (covered.has(c) ? 0.55 : 1);
    return v;
  };
  const out: string[] = [];
  const covered = new Set<Chip>();
  while (out.length < Math.min(n, pool.length)) {
    let best = '', bv = -1;
    for (const s of pool) {
      if (out.includes(s)) continue;
      const v = score(s, covered) - pool.indexOf(s) * 1e-4;
      if (v > bv) { bv = v; best = s; }
    }
    out.push(best);
    const t = TEMPLATE_TAGS[best];
    for (const c of chips) if ((t[c] ?? 0) >= 0.6) covered.add(c);
  }
  return out;
}
