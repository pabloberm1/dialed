// Recolor a template with someone's palette (from a photo of their current face).
//
// The template's chromatic colors are grouped by hue and ranked by how much they're used; the
// most used group takes the first accent, the next the second, and so on. Darker members of a
// group (tracks, shadows) stay proportionally darker. Grays, whites and data-warning rule colors
// (red battery, gold goal) keep their meaning and stay as they are.
//
// Guarantees: valid #rrggbb everywhere; accents readable against the background (3:1); on
// AMOLED, nothing shown in always-on gets brighter than the template had it (so the 10% limit
// still holds); on MIP, every color is one of the 64.

import type { Device } from '../../core/devices';
import { hexToRgb, luminance, rgbToHex, snapMip } from '../../core/palette';
import type { Design, Element } from '../../core/schema';
import { bestMip, capLuma, contrast, ensureContrast, luma, mix, rgbToHsl, satVal } from './color';

export interface RecolorPalette { bg: string; dark: boolean; accents: string[] }

const SLOTS = ['color', 'track', 'minuteColor', 'secondColor', 'centerColor', 'majorColor'] as const;
/** Icons whose color means something (a red heart is heart rate): they keep the template's color. */
const SEMANTIC_ICONS = new Set(['heart', 'heart-pulse']);
const keepsColor = (e: Element) => e.type === 'icon' && SEMANTIC_ICONS.has((e as { icon?: string }).icon ?? '');
type Slot = (typeof SLOTS)[number];

/** Elements whose color is read as text or a hand, so it must stand out from the background. */
const READABLE = new Set<Element['type']>(['time', 'date', 'text', 'data', 'icon', 'hands', 'gaugeDots']);
export const MIN_CONTRAST = 3;

export function isChromatic(hex: string): boolean {
  const [, s] = rgbToHsl(hexToRgb(hex));
  const [, v] = satVal(hexToRgb(hex));
  return s >= 0.3 && v >= 0.08;
}

const hueOf = (hex: string) => rgbToHsl(hexToRgb(hex))[0];
const hueDist = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };

interface Group { hues: number[]; weight: number; members: Map<string, number>; primary: string }

/** The template's accent groups, most used first. Exported for tests and the picks screen. */
export function accentGroups(design: Design): Group[] {
  const counts = new Map<string, number>();
  for (const e of design.elements) {
    if (keepsColor(e)) continue;
    for (const k of SLOTS) {
      const v = (e as unknown as Record<string, unknown>)[k];
      if (typeof v === 'string' && isChromatic(v)) counts.set(v, (counts.get(v) ?? 0) + (k === 'color' ? 2 : 1));
    }
  }
  const groups: Group[] = [];
  // Bright colors found groups first, so a dark track joins its bright partner.
  const colors = [...counts.entries()].sort((a, b) => luma(b[0]) - luma(a[0]));
  for (const [c, n] of colors) {
    const h = hueOf(c);
    const g = groups.find((x) => x.hues.some((y) => hueDist(y, h) < 22));
    if (g) { g.members.set(c, n); g.weight += n; g.hues.push(h); }
    else groups.push({ hues: [h], weight: n, members: new Map([[c, n]]), primary: c });
  }
  for (const g of groups) {
    // Primary: the most used reasonably bright member.
    let best = g.primary, bn = -1;
    for (const [c, n] of g.members) if (luma(c) >= 0.2 && n > bn) { bn = n; best = c; }
    g.primary = best;
  }
  return groups.sort((a, b) => b.weight - a.weight);
}

export function recolorDesign(design: Design, palette: RecolorPalette, device: Device): Design {
  const mip = device.display === 'mip';
  const amoled = device.display === 'amoled';
  // Photos come out washed and dim: lift each accent to watch-screen brightness, same hue.
  const accents = palette.accents.filter((a) => /^#[0-9a-f]{6}$/i.test(a)).map((a) => vivid(a.toLowerCase()));

  // Background: a dark tint of theirs when the template is plain black and theirs has a hue.
  let bg = design.bg.color;
  const [, ps] = satVal(hexToRgb(palette.bg));
  if (!design.bg.image && luma(bg) < 0.04 && palette.dark && ps >= 0.25 && luma(palette.bg) > 0.025) {
    bg = capLuma(palette.bg, 0.09);
  }
  if (mip) bg = snapMip(bg);

  const groups = accentGroups(design);
  const map = new Map<string, { target: string; dark: boolean }>();
  if (accents.length) {
    groups.forEach((g, i) => {
      const t = accents[i % accents.length];
      const lp = Math.max(0.02, luma(g.primary));
      for (const c of g.members.keys()) {
        const lc = luma(c);
        if (lc < lp * 0.6) {
          // A track or shadow: the accent, as much darker as the template had it.
          map.set(c, { target: capLuma(t, Math.max(0.03, luma(t) * (lc / lp))), dark: true });
        } else {
          map.set(c, { target: t, dark: false });
        }
      }
    });
  }

  const fix = (orig: string, el: Element, slot: Slot): string => {
    const m = map.get(orig);
    if (!m) return mip ? snapMip(orig) : orig;
    const readable = READABLE.has(el.type) && slot !== 'track';
    const origC = contrast(orig, bg);
    // How much contrast this color needs: full for text and hands, what the template had for
    // a dimmer readable variant, and just "visible" for tracks and shapes.
    const need = readable ? (m.dark ? Math.min(MIN_CONTRAST, origC) : MIN_CONTRAST) : m.dark ? 1.15 : 1.5;
    let out = ensureContrast(m.target, bg, need);
    // Always-on: never brighter than the template had it. Same brightness can read darker in
    // another hue (blue vs red), so lean back toward the template's color until it reads.
    if (amoled && el.aod !== 'hide') {
      const cap = luma(orig);
      const want = Math.min(need, origC);
      let c = capLuma(out, cap);
      for (let t = 0.1; contrast(c, bg) < want - 1e-3 && t <= 1.001; t += 0.1) c = capLuma(mix(out, orig, t), cap);
      out = c;
    }
    if (mip) {
      // 64 colors: when theirs is already the template's hue, the designer's MIP color is the
      // better pick (snapping a dark tint can drift the hue, e.g. navy to teal).
      const same = hueDist(hueOf(m.target), hueOf(orig)) < 25 && contrast(snapMip(orig), bg) >= Math.min(need, origC) - 1e-3;
      out = same ? snapMip(orig) : bestMip(out, bg, Math.min(need, Math.max(1.15, contrast(snapMip(orig), bg))));
    }
    return out;
  };

  const elements = design.elements.map((e) => {
    if (keepsColor(e)) {
      const c = (e as unknown as { color?: string }).color;
      return (mip && c ? { ...e, color: snapMip(c) } : e) as Element;
    }
    const next: Record<string, unknown> = { ...e };
    for (const k of SLOTS as readonly Slot[]) {
      const v = (e as unknown as Record<string, unknown>)[k];
      if (typeof v === 'string' && v.startsWith('#')) next[k] = fix(v.toLowerCase(), e, k);
    }
    if (e.rules?.length) next.rules = e.rules.map((r) => ({ ...r, color: mip ? snapMip(r.color) : r.color }));
    return next as unknown as Element;
  });

  return { ...design, bg: { ...design.bg, color: bg }, elements };
}

/** Same hue, HSV value at least 0.92 and saturation nudged up (a lit screen, not a photo of one). */
export function vivid(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const [s, v] = satVal([r, g, b]);
  if (v === 0) return hex;
  const V = Math.max(v, 0.92), S = Math.min(1, s * 1.12);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  // Rebuild from hue: scale the channel spread to the new saturation, then the value.
  const ch = [r, g, b].map((c) => (max === min ? 1 : (c - min) / (max - min)));
  return rgbToHex(...(ch.map((t) => V * 255 * (1 - S * (1 - t))) as [number, number, number]));
}

/** True when this palette would visibly change the design (so the picks show "your colors"). */
export function paletteApplies(palette: RecolorPalette | null | undefined): boolean {
  return !!palette && (palette.accents.length > 0 || (palette.dark && satVal(hexToRgb(palette.bg))[0] >= 0.25 && luminance(palette.bg) > 0.003));
}

// ---------- descriptions ----------

/** Hue ranges (degrees) for the color words template descriptions use. */
const COLOR_WORDS: Record<string, [number, number]> = {
  red: [340, 15], orange: [15, 42], amber: [30, 50], gold: [38, 58], yellow: [45, 65], lime: [65, 95],
  green: [90, 160], teal: [160, 190], cyan: [175, 200], blue: [195, 250], purple: [250, 290], violet: [250, 290], pink: [290, 340],
};

const inRange = (h: number, [a, b]: [number, number]) => (a <= b ? h >= a && h <= b : h >= a || h <= b);

/** The chromatic colors a design shows: its own colors (weighted by use) and its rule colors. */
function shownColors(design: Design): { base: { hue: number; n: number }[]; rules: number[] } {
  const base: { hue: number; n: number }[] = [];
  const rules: number[] = [];
  for (const e of design.elements) {
    for (const k of SLOTS) {
      const v = (e as unknown as Record<string, unknown>)[k];
      if (typeof v === 'string' && v.startsWith('#') && isChromatic(v)) base.push({ hue: hueOf(v), n: k === 'color' ? 2 : 1 });
    }
    for (const r of e.rules ?? []) if (isChromatic(r.color)) rules.push(hueOf(r.color));
  }
  return { base, rules };
}

const CONDITIONAL = /\b(turns?|goes|go|when|hit)\b/i;

/**
 * A template's description, true to how it looks now: color words the recolored design no longer
 * shows ("minutes on orange" after it turned blue) become neutral. Words still true stay: a gold
 * goal rule ("turns gold when you hit the goal"), or a color that is still the face's main one.
 */
export function describeRecolored(text: string | undefined, design: Design): string | undefined {
  if (!text) return text;
  const { base, rules } = shownColors(design);
  const total = base.reduce((a, b) => a + b.n, 0) || 1;
  // A color word is true of the face when that hue is a real part of it (a third of its color),
  // or, in a "turns gold when…" clause, when a rule or the face shows it at all.
  const trueOf = (w: string, clause: string) => {
    const r = COLOR_WORDS[w.toLowerCase()];
    if (CONDITIONAL.test(clause)) return rules.some((h) => inRange(h, r)) || base.some((b) => inRange(b.hue, r));
    return base.filter((b) => inRange(b.hue, r)).reduce((a, b) => a + b.n, 0) / total >= 0.34;
  };
  const words = Object.keys(COLOR_WORDS).join('|');
  const out = text.split(/(?<=[.,;:])/).map((clause) => {
    const stale = (w: string) => !trueOf(w, clause);
    return clause
      // "minutes on orange" → "minutes on your accent color"
      .replace(new RegExp(`\\b(on|in) (${words})\\b`, 'gi'), (m, p: string, w: string) => (stale(w) ? `${p} your accent color` : m))
      // "All red" → "All one color"
      .replace(new RegExp(`\\b(all) (${words})\\b`, 'gi'), (m, a: string, w: string) => (stale(w) ? `${a} one color` : m))
      // "green phosphor" → "phosphor"
      .replace(new RegExp(`\\b(${words}) (?=[a-z])`, 'gi'), (m, w: string) => (stale(w) ? '' : m));
  }).join('');
  return out.replace(/(^|\. )([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
}
