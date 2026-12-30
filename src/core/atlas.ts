// Bitmap fonts. Connect IQ watch faces can't use TTF files, so Dialed rasterizes each font at the
// exact pixel size a watch needs and writes an AngelCode BMFont (.fnt + .png). The preview draws
// text from the very same glyph atlases, so what you see is what the watch draws.

import { ctx2d, getPlatform, type CanvasLike, type ImageLike } from './canvas';
import { getFont } from './fonts';
import { ICON_CHARS, ICON_IDS, iconSvg } from './icons';

export interface Glyph {
  code: number;
  x: number; y: number; w: number; h: number;
  xo: number; yo: number; adv: number;
}

export interface FontAtlas {
  key: string;
  px: number;
  lineHeight: number;
  base: number;
  glyphs: Map<number, Glyph>;
  canvas: CanvasLike;
}

const PAD = 1;

export function textFontKey(font: string, px: number, trackPx: number): string {
  return `t:${font}:${px}:${trackPx}`;
}
export function iconFontKey(px: number, weight: number, solid: boolean): string {
  return `i:${px}:${weight}:${solid ? 1 : 0}`;
}

interface Cell {
  code: number;
  canvas: CanvasLike | null;
  w: number; h: number; xo: number; yo: number; adv: number;
}

/** Vertical metrics: the line box centers on the cap height, which centers digits nicely. */
function lineMetrics(ctx: CanvasRenderingContext2D, px: number) {
  const mH = ctx.measureText('H');
  const m0 = ctx.measureText('0');
  const cap = Math.max(mH.actualBoundingBoxAscent || 0, m0.actualBoundingBoxAscent || 0) || px * 0.7;
  const fa = mH.fontBoundingBoxAscent ?? px * 0.9;
  const fd = mH.fontBoundingBoxDescent ?? px * 0.25;
  const half = Math.max(fa - cap, fd, 1);
  const lineHeight = Math.ceil(cap + 2 * half);
  const base = Math.round(lineHeight / 2 + cap / 2);
  return { lineHeight, base };
}

/** Rasterize the given characters of a font at px pixels. */
export function buildTextAtlas(fontId: string, px: number, trackPx: number, chars: string): FontAtlas {
  const font = getFont(fontId);
  const p = getPlatform();
  const scratch = ctx2d(p.createCanvas(8, 8));
  const css = `${px}px "${font.family}"`;
  scratch.font = css;
  const { lineHeight, base } = lineMetrics(scratch, px);
  const codes = [...new Set([...chars].map((c) => c.codePointAt(0)!))].sort((a, b) => a - b);
  const cells: Cell[] = [];
  for (const code of codes) {
    const ch = String.fromCodePoint(code);
    const m = scratch.measureText(ch);
    const adv = Math.round(m.width) + trackPx;
    const left = Math.ceil(m.actualBoundingBoxLeft || 0);
    const right = Math.ceil(m.actualBoundingBoxRight || 0);
    const asc = Math.ceil(m.actualBoundingBoxAscent || 0);
    const desc = Math.ceil(m.actualBoundingBoxDescent || 0);
    const w = left + right + PAD * 2;
    const h = asc + desc + PAD * 2;
    if (ch.trim() === '' || w <= PAD * 2 || h <= PAD * 2) {
      cells.push({ code, canvas: null, w: 0, h: 0, xo: 0, yo: 0, adv });
      continue;
    }
    const c = p.createCanvas(w, h);
    const cx = ctx2d(c);
    cx.font = css;
    cx.fillStyle = '#ffffff';
    cx.textBaseline = 'alphabetic';
    cx.fillText(ch, PAD + left, PAD + asc);
    cells.push({ code, canvas: c, w, h, xo: -(PAD + left), yo: base - (PAD + asc), adv });
  }
  return pack(textFontKey(fontId, px, trackPx), px, lineHeight, base, cells);
}

/** Rasterize icons (already loaded as images at px size) into an icon font. */
export function buildIconAtlas(px: number, weight: number, solid: boolean, images: Map<string, ImageLike>): FontAtlas {
  const p = getPlatform();
  const cells: Cell[] = [];
  const ids = [...images.keys()].sort((a, b) => ICON_IDS.indexOf(a) - ICON_IDS.indexOf(b));
  for (const id of ids) {
    const idx = ICON_IDS.indexOf(id);
    if (idx < 0) continue;
    const c = p.createCanvas(px, px);
    ctx2d(c).drawImage(images.get(id)!, 0, 0, px, px);
    cells.push({ code: ICON_CHARS.charCodeAt(idx), canvas: c, w: px, h: px, xo: 0, yo: 0, adv: px });
  }
  return pack(iconFontKey(px, weight, solid), px, px, px, cells);
}

export async function loadIconImages(ids: string[], px: number, weight: number, solid: boolean): Promise<Map<string, ImageLike>> {
  const p = getPlatform();
  const out = new Map<string, ImageLike>();
  await Promise.all(
    [...new Set(ids)].map(async (id) => {
      out.set(id, await p.loadImage(iconSvg(id, px, weight, solid)));
    }),
  );
  return out;
}

function pack(key: string, px: number, lineHeight: number, base: number, cells: Cell[]): FontAtlas {
  // Shelf packing, deterministic (cells are in code order).
  const area = cells.reduce((a, c) => a + (c.w + 1) * (c.h + 1), 0);
  let width = 64;
  while (width * width < area * 1.3 && width < 2048) width *= 2;
  const maxW = Math.max(...cells.map((c) => c.w + 1), 1);
  while (width < maxW) width *= 2;
  let x = 0, y = 0, rowH = 0;
  const pos: [number, number][] = [];
  for (const c of cells) {
    if (!c.canvas) { pos.push([0, 0]); continue; }
    if (x + c.w > width) { x = 0; y += rowH + 1; rowH = 0; }
    pos.push([x, y]);
    x += c.w + 1;
    rowH = Math.max(rowH, c.h);
  }
  const height = Math.max(8, y + rowH + 1);
  const canvas = getPlatform().createCanvas(width, height);
  const ctx = ctx2d(canvas);
  const glyphs = new Map<number, Glyph>();
  cells.forEach((c, i) => {
    const [gx, gy] = pos[i];
    if (c.canvas) ctx.drawImage(c.canvas as unknown as CanvasImageSource, gx, gy);
    glyphs.set(c.code, { code: c.code, x: gx, y: gy, w: c.w, h: c.h, xo: c.xo, yo: c.yo, adv: c.adv });
  });
  return { key, px, lineHeight, base, glyphs, canvas };
}

/** Width in pixels of a string, the way the watch measures it (sum of advances). */
export function measure(atlas: FontAtlas, s: string): number {
  let w = 0;
  for (const ch of s) {
    const g = atlas.glyphs.get(ch.codePointAt(0)!);
    if (g) w += g.adv;
  }
  return w;
}

/** AngelCode BMFont text format, which the Connect IQ resource compiler reads. */
export function toFnt(atlas: FontAtlas, pngName: string, face: string): string {
  const lines = [
    `info face="${face}" size=${atlas.px} bold=0 italic=0 charset="" unicode=1 stretchH=100 smooth=1 aa=1 padding=0,0,0,0 spacing=1,1`,
    `common lineHeight=${atlas.lineHeight} base=${atlas.base} scaleW=${atlas.canvas.width} scaleH=${atlas.canvas.height} pages=1 packed=0`,
    `page id=0 file="${pngName}"`,
    `chars count=${atlas.glyphs.size}`,
  ];
  for (const g of atlas.glyphs.values()) {
    lines.push(`char id=${g.code} x=${g.x} y=${g.y} width=${g.w} height=${g.h} xoffset=${g.xo} yoffset=${g.yo} xadvance=${g.adv} page=0 chnl=15`);
  }
  return lines.join('\n') + '\n';
}
