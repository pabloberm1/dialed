// Pure logic behind the editor's design system: appearance, popover placement, sheet detents
// and the zone colors. Kept free of React and the DOM so it can be unit tested.

export type Appearance = 'system' | 'light' | 'dark';
export type Scheme = 'light' | 'dark';

export const APPEARANCE_KEY = 'dialed:appearance';

/** The scheme to draw in: the user's choice, or the system's when they chose "system". */
export function resolveAppearance(choice: Appearance, systemDark: boolean): Scheme {
  if (choice === 'light' || choice === 'dark') return choice;
  return systemDark ? 'dark' : 'light';
}

export function parseAppearance(v: string | null | undefined): Appearance {
  return v === 'light' || v === 'dark' ? v : 'system';
}

// ---------- zones ----------

/**
 * Five-step zone scale, low to max, like a sport watch's heart-rate zones:
 * 1 grey, 2 blue, 3 green, 4 orange, 5 red. Used for data and status colors.
 */
export type Zone = 1 | 2 | 3 | 4 | 5;

/** Zone for a fraction of a range (0..1). Out-of-range values clamp. */
export function zoneFor(fraction: number): Zone {
  if (!Number.isFinite(fraction)) return 1;
  const f = Math.min(1, Math.max(0, fraction));
  if (f < 0.2) return 1;
  if (f < 0.4) return 2;
  if (f < 0.6) return 3;
  if (f < 0.8) return 4;
  return 5;
}

/** Status for a measured share against a limit: good under 80% of it, warn up to it, over past it. */
export function limitStatus(value: number, limit: number): 'good' | 'warn' | 'over' {
  if (value > limit) return 'over';
  if (value > limit * 0.8) return 'warn';
  return 'good';
}

// ---------- popovers ----------

export interface Box { left: number; top: number; width: number; height: number }

export interface Placement {
  left: number;
  top: number;
  side: 'top' | 'bottom';
  /** transform-origin inside the popover, so it scales out of its anchor */
  originX: number;
  originY: number;
}

/**
 * Where a popover goes: under its anchor (or above it when there's no room below), aligned to
 * the anchor's start, center or end, kept inside the viewport with a margin.
 */
export function placePopover(
  anchor: Box, pop: { width: number; height: number }, view: { width: number; height: number },
  align: 'start' | 'center' | 'end' = 'center', gap = 8, margin = 8,
): Placement {
  const below = view.height - (anchor.top + anchor.height) - gap - margin;
  const above = anchor.top - gap - margin;
  const side: 'top' | 'bottom' = pop.height <= below || below >= above ? 'bottom' : 'top';
  let left =
    align === 'start' ? anchor.left
      : align === 'end' ? anchor.left + anchor.width - pop.width
        : anchor.left + anchor.width / 2 - pop.width / 2;
  left = Math.max(margin, Math.min(left, view.width - margin - pop.width));
  let top = side === 'bottom' ? anchor.top + anchor.height + gap : anchor.top - gap - pop.height;
  top = Math.max(margin, Math.min(top, view.height - margin - pop.height));
  const originX = Math.max(0, Math.min(pop.width, anchor.left + anchor.width / 2 - left));
  const originY = side === 'bottom' ? 0 : pop.height;
  return { left: Math.round(left), top: Math.round(top), side, originX: Math.round(originX), originY: Math.round(originY) };
}

// ---------- sheets ----------

/** Detents as fractions of the viewport height, smallest first. */
export const DETENTS = [0.5, 0.92] as const;

/**
 * Which detent a released sheet settles at, from its height and the drag's velocity
 * (px/ms, positive = moving down). Returns -1 to dismiss.
 */
export function snapDetent(height: number, velocity: number, viewHeight: number, detents: readonly number[] = DETENTS): number {
  const frac = height / viewHeight;
  // A flick picks the next detent in its direction.
  if (Math.abs(velocity) > 0.5) {
    if (velocity > 0) {
      const lower = [...detents].reverse().findIndex((d) => d < frac - 0.02);
      return lower === -1 ? -1 : detents.length - 1 - lower;
    }
    const upper = detents.findIndex((d) => d > frac + 0.02);
    return upper === -1 ? detents.length - 1 : upper;
  }
  // Dragged well below the smallest detent: dismiss.
  if (frac < detents[0] * 0.6) return -1;
  let best = 0;
  for (let i = 1; i < detents.length; i++) if (Math.abs(detents[i] - frac) < Math.abs(detents[best] - frac)) best = i;
  return best;
}
