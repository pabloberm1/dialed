// Small color helpers for onboarding: HSL, Lab distance, WCAG contrast, luma.
import { hexToRgb, luminance, MIP_PALETTE, rgbToHex } from '../../core/palette';

export type RGB = [number, number, number];

export function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function hslToRgb(h: number, s: number, l: number): RGB {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

/** HSV saturation and value, 0..1 (better than HSL for "is this a color or a gray"). */
export function satVal([r, g, b]: RGB): [number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  return [max === 0 ? 0 : (max - min) / max, max / 255];
}

const lin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };

export function rgbToLab([r, g, b]: RGB): RGB {
  const R = lin(r), G = lin(g), B = lin(b);
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function labDist(a: RGB, b: RGB): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export const hexLab = (hex: string) => rgbToLab(hexToRgb(hex));

/** WCAG contrast ratio, 1..21. */
export function contrast(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Perceived brightness the way the always-on meter (litShare) counts it, 0..1. */
export function luma(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function mix(hex: string, toward: string, t: number): string {
  const a = hexToRgb(hex), b = hexToRgb(toward);
  return rgbToHex(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
}

/** Scale a color toward black until its luma is at most `max`. */
export function capLuma(hex: string, max: number): string {
  const l = luma(hex);
  if (l <= max + 1e-6) return hex;
  const [r, g, b] = hexToRgb(hex);
  const k = max / l;
  // Rounding can push it back over: step down until it fits.
  for (let kk = k; kk > 0; kk -= 0.004) {
    const out = rgbToHex(Math.floor(r * kk), Math.floor(g * kk), Math.floor(b * kk));
    if (luma(out) <= max + 1e-6) return out;
  }
  return '#000000';
}

/** Lighten toward white until the contrast against bg reaches min (keeps the hue). */
export function ensureContrast(hex: string, bg: string, min: number): string {
  if (contrast(hex, bg) >= min) return hex;
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  const bgDark = luminance(bg) < 0.4;
  for (let i = 1; i <= 40; i++) {
    const L = bgDark ? l + ((1 - l) * i) / 40 : l * (1 - i / 40);
    const [r, g, b] = hslToRgb(h, s, L);
    const out = rgbToHex(r, g, b);
    if (contrast(out, bg) >= min) return out;
  }
  return bgDark ? '#ffffff' : '#000000';
}

/**
 * The MIP color closest to hex (in Lab) that keeps at least minContrast against bg and, when
 * given, has luma at most maxLuma. Falls back to plain nearest when nothing qualifies.
 */
export function bestMip(hex: string, bg: string, minContrast = 1, maxLuma = 1): string {
  const target = hexLab(hex);
  let best = '', bestD = Infinity;
  for (const c of MIP_PALETTE) {
    if (contrast(c, bg) < minContrast || luma(c) > maxLuma + 1e-6) continue;
    const d = labDist(target, hexLab(c));
    if (d < bestD) { bestD = d; best = c; }
  }
  if (best) return best;
  for (const c of MIP_PALETTE) {
    const d = labDist(target, hexLab(c));
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

export const isHex = (s: string) => /^#[0-9a-f]{6}$/.test(s);
