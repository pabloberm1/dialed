// Glyph atlases for the live preview. Text atlases carry printable ASCII plus whatever else a
// design uses; glyphs are rasterized one by one, so they're identical to the exported fonts.

import { buildIconAtlas, buildTextAtlas, iconFontKey, loadIconImages, textFontKey, type FontAtlas } from './atlas';
import { getPlatform } from './canvas';
import { ICON_IDS } from './icons';
import type { AtlasSource } from './render';

const BASE = (() => {
  let s = '°';
  for (let c = 32; c < 127; c++) s += String.fromCharCode(c);
  return s;
})();

export class AtlasCache implements AtlasSource {
  private texts = new Map<string, { atlas: FontAtlas; chars: Set<string> }>();
  private icons = new Map<string, FontAtlas | 'loading'>();
  private fonts = new Map<string, 'ready' | 'loading'>();

  /** Called when something that was loading is ready (re-render then). */
  constructor(private onReady: () => void = () => {}, preloaded: string[] = []) {
    for (const f of preloaded) this.fonts.set(f, 'ready');
  }

  text(font: string, px: number, trackPx: number, s: string): FontAtlas | null {
    const st = this.fonts.get(font);
    if (st !== 'ready') {
      if (!st) {
        this.fonts.set(font, 'loading');
        const p = getPlatform();
        (p.loadFont ? p.loadFont(font) : Promise.resolve()).then(
          () => { this.fonts.set(font, 'ready'); this.onReady(); },
          () => { this.fonts.set(font, 'ready'); this.onReady(); },
        );
      }
      return null;
    }
    const key = textFontKey(font, px, trackPx);
    let e = this.texts.get(key);
    const missing = [...s].filter((ch) => !e?.chars.has(ch));
    if (!e || missing.length) {
      const chars = new Set([...(e?.chars ?? BASE), ...missing]);
      e = { atlas: buildTextAtlas(font, px, trackPx, [...chars].join('')), chars };
      this.texts.set(key, e);
      if (this.texts.size > 80) this.texts.delete(this.texts.keys().next().value!);
    }
    return e.atlas;
  }

  icon(px: number, weight: number, solid: boolean): FontAtlas | null {
    const key = iconFontKey(px, weight, solid);
    const e = this.icons.get(key);
    if (e && e !== 'loading') return e;
    if (!e) {
      this.icons.set(key, 'loading');
      loadIconImages(ICON_IDS, px, weight, solid).then((imgs) => {
        this.icons.set(key, buildIconAtlas(px, weight, solid, imgs));
        this.onReady();
      });
    }
    return null;
  }
}

/** Build every atlas a design needs at once (for one-shot renders: PNG export, scripts). */
export async function readyAtlases(_cache: AtlasCache, run: () => boolean, tries = 20): Promise<void> {
  for (let i = 0; i < tries; i++) {
    if (run()) return;
    await new Promise((r) => setTimeout(r, 30));
  }
}
