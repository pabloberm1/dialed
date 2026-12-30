// Colors. MIP (memory-in-pixel) watches such as the Forerunner 255 and fēnix 7 show 64 colors:
// every channel is one of 0x00, 0x55, 0xAA, 0xFF. AMOLED watches show 16-bit color.

export const MIP_LEVELS = [0x00, 0x55, 0xaa, 0xff];

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

export function hexToInt(hex: string): number {
  return parseInt(hex.slice(1), 16);
}

const nearestLevel = (v: number) => MIP_LEVELS[Math.max(0, Math.min(3, Math.round(v / 85)))];

/** Nearest of the 64 MIP colors. */
export function snapMip(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex(nearestLevel(r), nearestLevel(g), nearestLevel(b));
}

export function isMipSafe(hex: string): boolean {
  return snapMip(hex) === hex.toLowerCase();
}

/** All 64 MIP colors, ordered for a swatch grid. */
export const MIP_PALETTE: string[] = (() => {
  const out: string[] = [];
  for (const r of MIP_LEVELS) for (const g of MIP_LEVELS) for (const b of MIP_LEVELS) out.push(rgbToHex(r, g, b));
  return out;
})();

/** A curated swatch set that is MIP-safe, so faces look the same on every watch. */
export const SWATCHES = [
  '#ffffff', '#aaaaaa', '#555555', '#000000',
  '#ff0000', '#ff5555', '#ffaa00', '#ffff00', '#aaff00', '#55ff55',
  '#00ff00', '#00aa55', '#00ffaa', '#00ffff', '#00aaff', '#0055ff',
  '#5555ff', '#aa55ff', '#ff55ff', '#ff00aa', '#aa0000', '#550000', '#005500', '#000055',
];

/** Richer AMOLED swatches (not all MIP-safe). */
export const AMOLED_SWATCHES = [
  '#ffffff', '#e8e6e3', '#9aa0a6', '#5c5c66', '#2a2a2e', '#1c1c1f',
  '#ff5a4e', '#ff8a3d', '#f5b23d', '#ffd23f', '#c6f432', '#34d27b',
  '#2ee6c5', '#38bdf8', '#5b8cff', '#8b7bff', '#d66bff', '#ff6bb5',
];

/** Half brightness, used for "dim" elements in always-on mode. Mirrors DialedView.mc dim(). */
export function dimHex(hex: string): string {
  const n = hexToInt(hex);
  const d = (n >> 1) & 0x7f7f7f;
  return '#' + d.toString(16).padStart(6, '0');
}

/** Quantize pixels to the MIP palette in place (no dithering: for flat vector art). */
export function quantizeMip(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    data[i] = nearestLevel(data[i]);
    data[i + 1] = nearestLevel(data[i + 1]);
    data[i + 2] = nearestLevel(data[i + 2]);
  }
}

/** Floyd–Steinberg dither to the MIP palette in place (for photos and logos). */
export function ditherMip(data: Uint8ClampedArray, w: number, h: number): void {
  const err = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const i = p * 4;
      for (let c = 0; c < 3; c++) {
        const old = data[i + c] + err[p * 3 + c];
        const nv = nearestLevel(Math.max(0, Math.min(255, old)));
        data[i + c] = nv;
        const e = old - nv;
        if (x + 1 < w) err[(p + 1) * 3 + c] += (e * 7) / 16;
        if (y + 1 < h) {
          if (x > 0) err[(p + w - 1) * 3 + c] += (e * 3) / 16;
          err[(p + w) * 3 + c] += (e * 5) / 16;
          if (x + 1 < w) err[(p + w + 1) * 3 + c] += e / 16;
        }
      }
      // MIP has no partial transparency: snap alpha.
      data[i + 3] = data[i + 3] >= 128 ? 255 : 0;
    }
  }
}

/** Relative luminance 0..1. */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
