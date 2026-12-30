import { describe, expect, it } from 'vitest';
import { limitStatus, parseAppearance, placePopover, resolveAppearance, snapDetent, zoneFor } from '../src/app/design';

describe('appearance', () => {
  it('follows the system unless the user picked one', () => {
    expect(resolveAppearance('system', true)).toBe('dark');
    expect(resolveAppearance('system', false)).toBe('light');
    expect(resolveAppearance('light', true)).toBe('light');
    expect(resolveAppearance('dark', false)).toBe('dark');
  });
  it('reads unknown saved values as system', () => {
    expect(parseAppearance(null)).toBe('system');
    expect(parseAppearance('sepia')).toBe('system');
    expect(parseAppearance('dark')).toBe('dark');
  });
});

describe('zones', () => {
  it('maps a range to five zones, low to max', () => {
    expect([0, 0.19, 0.2, 0.5, 0.79, 0.8, 1].map(zoneFor)).toEqual([1, 1, 2, 3, 4, 5, 5]);
  });
  it('clamps out-of-range and bad values', () => {
    expect(zoneFor(-3)).toBe(1);
    expect(zoneFor(7)).toBe(5);
    expect(zoneFor(NaN)).toBe(1);
  });
  it('rates a share against a limit', () => {
    expect(limitStatus(0.05, 0.1)).toBe('good');
    expect(limitStatus(0.09, 0.1)).toBe('warn');
    expect(limitStatus(0.12, 0.1)).toBe('over');
  });
});

describe('popover placement', () => {
  const view = { width: 1000, height: 800 };
  it('opens below the anchor, centered, scaling from the anchor', () => {
    const p = placePopover({ left: 400, top: 50, width: 100, height: 30 }, { width: 200, height: 100 }, view);
    expect(p).toMatchObject({ side: 'bottom', left: 350, top: 88, originX: 100, originY: 0 });
  });
  it('flips above when there is no room below', () => {
    const p = placePopover({ left: 400, top: 700, width: 100, height: 30 }, { width: 200, height: 300 }, view);
    expect(p.side).toBe('top');
    expect(p.top).toBe(700 - 8 - 300);
    expect(p.originY).toBe(300);
  });
  it('stays inside the viewport', () => {
    const p = placePopover({ left: 960, top: 10, width: 30, height: 30 }, { width: 300, height: 100 }, view, 'start');
    expect(p.left).toBe(1000 - 8 - 300);
    expect(p.originX).toBeGreaterThan(200);
  });
  it('aligns to the end', () => {
    expect(placePopover({ left: 500, top: 10, width: 100, height: 30 }, { width: 240, height: 100 }, view, 'end').left).toBe(360);
  });
});

describe('sheet detents', () => {
  const vh = 800;
  it('settles at the nearest detent', () => {
    expect(snapDetent(420, 0, vh)).toBe(0);
    expect(snapDetent(700, 0, vh)).toBe(1);
  });
  it('dismisses when dragged far down', () => {
    expect(snapDetent(150, 0, vh)).toBe(-1);
  });
  it('follows a flick', () => {
    expect(snapDetent(420, -1, vh)).toBe(1); // up from medium: large
    expect(snapDetent(700, 1, vh)).toBe(0); // down from large: medium
    expect(snapDetent(390, 1, vh)).toBe(-1); // down from medium: dismiss
  });
});
