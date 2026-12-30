// Palette from a photo or screenshot of a watch face, entirely in the browser.
//
// 1. Downscale. 2. Find the round face: the largest dark blob (holes filled), its biggest
// inscribed circle; if the dark area runs off the picture (a full-bleed screenshot), the
// centered circle. 3. Background = the most common color inside the circle. 4. Accents =
// k-means (Lab) over the saturated, lit pixels, antialiasing fringes merged away, ranked by area.

import { rgbToHex } from '../../core/palette';
import { labDist, rgbToHsl, rgbToLab, satVal, type RGB } from './color';

export interface PixelImage { data: Uint8ClampedArray | Uint8Array; width: number; height: number }

export interface ExtractedPalette {
  /** Most common color on the face. */
  bg: string;
  /** The background is dark (true for nearly every Garmin face). */
  dark: boolean;
  /** Up to 3 accent colors, most used first. */
  accents: string[];
  /** Main neutral text color, when there is one (white, warm white, gray). */
  ink?: string;
  /** Where the face was found, as fractions of the picture's width/height. */
  circle: { cx: number; cy: number; r: number };
}

const MAX = 192;

/** Box-filter downscale so the long side is at most MAX px. */
export function downscale(img: PixelImage, max = MAX): PixelImage {
  const s = Math.min(1, max / Math.max(img.width, img.height));
  if (s === 1) return img;
  const w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y / s), y1 = Math.min(img.height, Math.floor((y + 1) / s));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x / s), x1 = Math.min(img.width, Math.floor((x + 1) / s));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = y0; yy < Math.max(y1, y0 + 1); yy++) for (let xx = x0; xx < Math.max(x1, x0 + 1); xx++) {
        const i = (yy * img.width + xx) * 4;
        r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; a += img.data[i + 3]; n++;
      }
      const o = (y * w + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n;
    }
  }
  return { data: out, width: w, height: h };
}

const lumaAt = (d: PixelImage['data'], i: number) => (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;

/** Find the round face. Returns pixel coordinates in the (downscaled) image. */
export function findFace(img: PixelImage): { cx: number; cy: number; r: number } {
  const { width: w, height: h, data } = img;
  const N = w * h;
  const fallback = { cx: w / 2, cy: h / 2, r: Math.min(w, h) * 0.48 };
  // Dark mask (transparent counts as not-dark: PNG corners around a round face).
  const dark = new Uint8Array(N);
  for (let p = 0; p < N; p++) dark[p] = data[p * 4 + 3] > 128 && lumaAt(data, p * 4) < 0.24 ? 1 : 0;
  // Largest 4-connected dark component.
  const label = new Int32Array(N).fill(-1);
  const stack: number[] = [];
  let bestLabel = -1, bestSize = 0, bestBorder = 0;
  for (let p = 0, n = 0; p < N; p++) {
    if (!dark[p] || label[p] >= 0) continue;
    let size = 0, border = 0;
    label[p] = n;
    stack.push(p);
    while (stack.length) {
      const q = stack.pop()!;
      size++;
      const x = q % w, y = (q / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border++;
      const nb = [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, y > 0 ? q - w : -1, y < h - 1 ? q + w : -1];
      for (const r of nb) if (r >= 0 && dark[r] && label[r] < 0) { label[r] = n; stack.push(r); }
    }
    if (size > bestSize) { bestSize = size; bestLabel = n; bestBorder = border; }
    n++;
  }
  // A blob that hugs the frame is the frame (a full-bleed face or a dark photo): use the center.
  if (bestLabel < 0 || bestSize < N * 0.04 || bestBorder > 2 * (w + h) * 0.25) return fallback;
  // Fill holes: everything not reachable from the border without crossing the blob.
  const outside = new Uint8Array(N);
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const p = y * w + x; if (label[p] !== bestLabel && !outside[p]) { outside[p] = 1; stack.push(p); } }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const p = y * w + x; if (label[p] !== bestLabel && !outside[p]) { outside[p] = 1; stack.push(p); } }
  while (stack.length) {
    const q = stack.pop()!;
    const x = q % w, y = (q / w) | 0;
    const nb = [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, y > 0 ? q - w : -1, y < h - 1 ? q + w : -1];
    for (const r of nb) if (r >= 0 && !outside[r] && label[r] !== bestLabel) { outside[r] = 1; stack.push(r); }
  }
  // Chamfer distance transform inside the filled blob; its peak is the inscribed circle.
  const INF = 1e9;
  const dist = new Float32Array(N);
  for (let p = 0; p < N; p++) dist[p] = outside[p] ? 0 : INF;
  const D1 = 1, D2 = Math.SQRT2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x;
    if (!dist[p]) continue;
    let v = dist[p];
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) v = Math.min(v, 1);
    if (x > 0) v = Math.min(v, dist[p - 1] + D1);
    if (y > 0) v = Math.min(v, dist[p - w] + D1);
    if (x > 0 && y > 0) v = Math.min(v, dist[p - w - 1] + D2);
    if (x < w - 1 && y > 0) v = Math.min(v, dist[p - w + 1] + D2);
    dist[p] = v;
  }
  let peak = 0, px = w / 2, py = h / 2;
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const p = y * w + x;
    if (!dist[p]) continue;
    let v = dist[p];
    if (x < w - 1) v = Math.min(v, dist[p + 1] + D1);
    if (y < h - 1) v = Math.min(v, dist[p + w] + D1);
    if (x < w - 1 && y < h - 1) v = Math.min(v, dist[p + w + 1] + D2);
    if (x > 0 && y < h - 1) v = Math.min(v, dist[p + w - 1] + D2);
    dist[p] = v;
    if (v > peak) { peak = v; px = x; py = y; }
  }
  if (peak < Math.min(w, h) * 0.12) return fallback;
  return { cx: px + 0.5, cy: py + 0.5, r: peak };
}

interface Px { rgb: RGB; lab: RGB; v: number }

/** Deterministic k-means in Lab, seeded by farthest-point from the most saturated pixel. */
function kmeans(px: Px[], k: number): { center: RGB; members: Px[] }[] {
  if (!px.length) return [];
  const seeds: RGB[] = [];
  let first = px[0];
  for (const p of px) if (p.lab[1] ** 2 + p.lab[2] ** 2 > first.lab[1] ** 2 + first.lab[2] ** 2) first = p;
  seeds.push(first.lab);
  const minD = px.map((p) => labDist(p.lab, first.lab));
  while (seeds.length < k) {
    let bi = -1, bd = 10;
    for (let i = 0; i < px.length; i++) if (minD[i] > bd) { bd = minD[i]; bi = i; }
    if (bi < 0) break;
    seeds.push(px[bi].lab);
    for (let i = 0; i < px.length; i++) minD[i] = Math.min(minD[i], labDist(px[i].lab, px[bi].lab));
  }
  let centers = seeds.map((s) => [...s] as RGB);
  let assign = new Int32Array(px.length);
  for (let it = 0; it < 12; it++) {
    for (let i = 0; i < px.length; i++) {
      let b = 0, bd = Infinity;
      for (let c = 0; c < centers.length; c++) { const d = labDist(px[i].lab, centers[c]); if (d < bd) { bd = d; b = c; } }
      assign[i] = b;
    }
    const sum = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < px.length; i++) { const s = sum[assign[i]]; s[0] += px[i].lab[0]; s[1] += px[i].lab[1]; s[2] += px[i].lab[2]; s[3]++; }
    centers = centers.map((c, i) => (sum[i][3] ? [sum[i][0] / sum[i][3], sum[i][1] / sum[i][3], sum[i][2] / sum[i][3]] : c) as RGB);
  }
  const groups = centers.map((center) => ({ center, members: [] as Px[] }));
  for (let i = 0; i < px.length; i++) groups[assign[i]].members.push(px[i]);
  void assign;
  assign = new Int32Array(0);
  return groups.filter((g) => g.members.length);
}

/** The core color of a cluster: mean of its brighter half (antialiased edges are darker blends). */
function core(members: Px[]): RGB {
  const sorted = [...members].sort((a, b) => b.v - a.v);
  const top = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 2)));
  const s = [0, 0, 0];
  for (const p of top) { s[0] += p.rgb[0]; s[1] += p.rgb[1]; s[2] += p.rgb[2]; }
  return [s[0] / top.length, s[1] / top.length, s[2] / top.length];
}

export function extractPalette(input: PixelImage): ExtractedPalette {
  const img = downscale(input);
  const { width: w, height: h, data } = img;
  const face = findFace(img);
  const R = face.r * 0.94;
  const inside: RGB[] = [];
  for (let y = Math.max(0, Math.floor(face.cy - R)); y < Math.min(h, Math.ceil(face.cy + R)); y++) {
    for (let x = Math.max(0, Math.floor(face.cx - R)); x < Math.min(w, Math.ceil(face.cx + R)); x++) {
      if ((x + 0.5 - face.cx) ** 2 + (y + 0.5 - face.cy) ** 2 > R * R) continue;
      const i = (y * w + x) * 4;
      if (data[i + 3] < 128) continue;
      inside.push([data[i], data[i + 1], data[i + 2]]);
    }
  }
  const circle = { cx: face.cx / w, cy: face.cy / h, r: face.r / Math.min(w, h) };
  if (!inside.length) return { bg: '#000000', dark: true, accents: [], circle };

  // Background: the fullest 16-level bin, averaged.
  const bins = new Map<number, { n: number; s: [number, number, number] }>();
  for (const [r, g, b] of inside) {
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const e = bins.get(k) ?? { n: 0, s: [0, 0, 0] };
    e.n++; e.s[0] += r; e.s[1] += g; e.s[2] += b;
    bins.set(k, e);
  }
  let top = { n: 0, s: [0, 0, 0] as [number, number, number] };
  for (const e of bins.values()) if (e.n > top.n) top = e;
  const bgRgb: RGB = [top.s[0] / top.n, top.s[1] / top.n, top.s[2] / top.n];
  const bg = rgbToHex(...bgRgb);
  const bgLab = rgbToLab(bgRgb);
  const dark = (0.299 * bgRgb[0] + 0.587 * bgRgb[1] + 0.114 * bgRgb[2]) / 255 < 0.35;

  // Accents: saturated, lit, and not the background.
  const chroma: Px[] = [];
  const neutral: RGB[] = [];
  for (const rgb of inside) {
    const [s, v] = satVal(rgb);
    const lab = rgbToLab(rgb);
    if (labDist(lab, bgLab) < 14) continue;
    if (s >= 0.42 && v >= 0.3) chroma.push({ rgb, lab, v });
    else if (s < 0.2 && v > 0.62) neutral.push(rgb);
  }
  const accents: string[] = [];
  const minCount = Math.max(8, inside.length * 0.0025);
  if (chroma.length >= minCount) {
    const groups = kmeans(chroma, Math.min(6, chroma.length))
      .map((g) => ({ rgb: core(g.members), n: g.members.length }))
      .sort((a, b) => b.n - a.n);
    // Merge near-duplicates and darker same-hue fringes into the bigger cluster.
    const kept: { rgb: RGB; n: number }[] = [];
    for (const g of groups) {
      const [hg] = rgbToHsl(g.rgb);
      const [, vg] = satVal(g.rgb);
      const twin = kept.find((k) => {
        const [hk] = rgbToHsl(k.rgb);
        const [, vk] = satVal(k.rgb);
        const dh = Math.min(Math.abs(hg - hk), 360 - Math.abs(hg - hk));
        return labDist(rgbToLab(g.rgb), rgbToLab(k.rgb)) < 20 || (dh < 16 && vg < vk * 0.8);
      });
      if (twin) twin.n += g.n;
      else kept.push({ ...g });
    }
    kept.sort((a, b) => b.n - a.n);
    for (const k of kept) {
      if (k.n < Math.max(minCount, chroma.length * 0.05)) continue;
      accents.push(rgbToHex(...k.rgb));
      if (accents.length === 3) break;
    }
  }
  let ink: string | undefined;
  if (neutral.length >= minCount) {
    const s = [0, 0, 0];
    for (const p of neutral) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; }
    ink = rgbToHex(s[0] / neutral.length, s[1] / neutral.length, s[2] / neutral.length);
  }
  return { bg, dark, accents, ink, circle };
}
