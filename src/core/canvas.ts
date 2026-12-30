import { FONT_BY_ID } from './fonts';

// A tiny platform layer so the same renderer and font rasterizer run in the browser
// (HTMLCanvasElement) and in Node (@napi-rs/canvas) for tests and scripts/verify-faces.

export type Ctx = CanvasRenderingContext2D;

export interface CanvasLike {
  width: number;
  height: number;
  getContext(type: '2d'): Ctx | null;
}

export type ImageLike = CanvasImageSource;

export interface Platform {
  createCanvas(w: number, h: number): CanvasLike;
  /** Load an image from a data URL or SVG markup. */
  loadImage(src: string): Promise<ImageLike>;
  /** Encode a canvas as PNG bytes. */
  toPng(c: CanvasLike): Promise<Uint8Array>;
  /** Make a curated font usable by canvas text (FontFace in browsers, GlobalFonts in Node). */
  loadFont?(id: string): Promise<void>;
}

let platform: Platform | null = null;

export function setPlatform(p: Platform): void {
  platform = p;
}

export function getPlatform(): Platform {
  if (!platform) platform = browserPlatform();
  return platform;
}

export function ctx2d(c: CanvasLike): Ctx {
  const x = c.getContext('2d');
  if (!x) throw new Error('2D canvas not available');
  return x;
}

let fontBase = '/fonts/';
/** Where the browser loads font files from (Vite's base URL + fonts/). */
export function setFontBase(url: string): void {
  fontBase = url;
}

function browserPlatform(): Platform {
  return {
    async loadFont(id) {
      const f = FONT_BY_ID[id];
      if (!f) return;
      if ([...document.fonts].some((x) => x.family === f.family)) return;
      const face = new FontFace(f.family, `url(${fontBase}${f.file})`);
      await face.load();
      document.fonts.add(face);
    },
    createCanvas(w, h) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c as unknown as CanvasLike;
    },
    loadImage(src) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Could not load image'));
        img.src = src.startsWith('<svg') ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src) : src;
      });
    },
    toPng(c) {
      return new Promise((resolve, reject) => {
        (c as unknown as HTMLCanvasElement).toBlob((b) => {
          if (!b) return reject(new Error('PNG encode failed'));
          b.arrayBuffer().then((ab) => resolve(new Uint8Array(ab)), reject);
        }, 'image/png');
      });
    },
  };
}
