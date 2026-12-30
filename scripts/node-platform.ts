// Node implementation of the canvas platform (tests, export-face, verify-faces).
import { createCanvas, GlobalFonts, loadImage, type Canvas } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setPlatform, type CanvasLike, type ImageLike } from '../src/core/canvas';
import { FONT_BY_ID } from '../src/core/fonts';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function useNodePlatform(): void {
  setPlatform({
    createCanvas: (w, h) => createCanvas(w, h) as unknown as CanvasLike,
    async loadImage(src) {
      const buf = src.startsWith('<svg') ? Buffer.from(src) : src.startsWith('data:')
        ? Buffer.from(src.slice(src.indexOf(',') + 1), 'base64') : readFileSync(src);
      return (await loadImage(buf)) as unknown as ImageLike;
    },
    async toPng(c) {
      return new Uint8Array((c as unknown as Canvas).toBuffer('image/png'));
    },
    async loadFont(id: string) {
      const f = FONT_BY_ID[id];
      if (f) GlobalFonts.registerFromPath(join(ROOT, 'public/fonts', f.file), f.family);
    },
  });
  for (const f of Object.values(FONT_BY_ID)) GlobalFonts.registerFromPath(join(ROOT, 'public/fonts', f.file), f.family);
}

export function exportAssets() {
  const engineDir = join(ROOT, 'engine/source');
  const names = ['DialedApp.mc', 'DialedView.mc', 'DialedData.mc', 'DialedFormat.mc'];
  return {
    engine: Object.fromEntries(names.map((n) => [n, readFileSync(join(engineDir, n), 'utf8')])),
    buildSh: readFileSync(join(ROOT, 'engine/build.sh'), 'utf8'),
    buildPs1: readFileSync(join(ROOT, 'engine/build.ps1'), 'utf8'),
    installMd: readFileSync(join(ROOT, 'engine/INSTALL.md'), 'utf8'),
  };
}
