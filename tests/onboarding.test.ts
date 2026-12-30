import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { getDevice } from '../src/core/devices';
import { hexToRgb, isMipSafe } from '../src/core/palette';
import { litShare } from '../src/core/render';
import { normalizeDesign, type Design } from '../src/core/schema';
import { contrast, hexLab, labDist, luma } from '../src/app/onboarding/color';
import { extractPalette, type PixelImage } from '../src/app/onboarding/extract';
import { CHIPS, rankTemplates, TEMPLATE_TAGS, type Chip } from '../src/app/onboarding/recommend';
import { accentGroups, isChromatic, MIN_CONTRAST, recolorDesign, vivid } from '../src/app/onboarding/recolor';
import { renderToPng } from '../scripts/render-face';

const TPL_DIR = join(__dirname, '../templates');
const SLUGS = readdirSync(TPL_DIR).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''));
const tpl = (n: string): Design => normalizeDesign(JSON.parse(readFileSync(join(TPL_DIR, n + '.json'), 'utf8'))).design;
const near = (a: string, b: string, max = 25) => labDist(hexLab(a), hexLab(b)) < max;

// ---------- synthetic images ----------

function canvasImage(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): PixelImage {
  const c = createCanvas(w, h);
  const x = c.getContext('2d') as unknown as CanvasRenderingContext2D;
  draw(x);
  const d = x.getImageData(0, 0, w, h);
  return { data: d.data, width: w, height: h };
}

/** A face: dark disc, a thick accent ring, a second accent blob, white "digits". */
function face(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, bg: string, a1: string, a2: string) {
  x.fillStyle = bg;
  x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  x.strokeStyle = a1; x.lineWidth = r * 0.1;
  x.beginPath(); x.arc(cx, cy, r * 0.88, -2.4, 2.4); x.stroke();
  x.fillStyle = a2;
  x.beginPath(); x.arc(cx - r * 0.3, cy + r * 0.45, r * 0.1, 0, Math.PI * 2); x.fill();
  x.fillRect(cx + r * 0.1, cy + r * 0.4, r * 0.3, r * 0.08);
  x.fillStyle = '#ffffff';
  x.fillRect(cx - r * 0.45, cy - r * 0.25, r * 0.9, r * 0.3);
}

function addNoise(img: PixelImage, amp: number, seed = 7): PixelImage {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  const d = new Uint8ClampedArray(img.data);
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + rnd() * amp;
  return { ...img, data: d };
}

describe('palette extraction', () => {
  it('finds both accents and a dark background on a full-bleed face', () => {
    const img = canvasImage(240, 240, (x) => { x.fillStyle = '#000'; x.fillRect(0, 0, 240, 240); face(x, 120, 120, 118, '#000000', '#55ff55', '#ff8a00'); });
    const p = extractPalette(img);
    expect(p.dark).toBe(true);
    expect(luma(p.bg)).toBeLessThan(0.05);
    expect(p.accents.length).toBeGreaterThanOrEqual(2);
    expect(near(p.accents[0], '#55ff55')).toBe(true);
    expect(p.accents.some((a) => near(a, '#ff8a00'))).toBe(true);
    expect(p.ink && luma(p.ink) > 0.9).toBe(true);
  });

  it('finds the face inside a light phone screenshot and ignores the app around it', () => {
    const img = canvasImage(390, 844, (x) => {
      x.fillStyle = '#f2f2f7'; x.fillRect(0, 0, 390, 844);
      x.fillStyle = '#007aff'; x.fillRect(20, 700, 350, 60); // an app button in another blue
      face(x, 195, 300, 150, '#000000', '#ff2d55', '#00c8ff');
    });
    const p = extractPalette(img);
    expect(Math.abs(p.circle.cx - 0.5)).toBeLessThan(0.05);
    expect(Math.abs(p.circle.cy - 300 / 844)).toBeLessThan(0.05);
    expect(near(p.accents[0], '#ff2d55')).toBe(true);
    expect(p.accents.some((a) => near(a, '#007aff', 12))).toBe(false);
  });

  it('survives noise, rotation and a busy background (a photo)', () => {
    const img = addNoise(canvasImage(500, 400, (x) => {
      const g = x.createLinearGradient(0, 0, 500, 400);
      g.addColorStop(0, '#b8a88f'); g.addColorStop(1, '#8a7d6a'); // a desk
      x.fillStyle = g; x.fillRect(0, 0, 500, 400);
      x.translate(260, 210); x.rotate(0.35); x.translate(-260, -210);
      x.fillStyle = '#26262b'; x.fillRect(205, -40, 110, 480); // strap
      x.fillStyle = '#3a3a40'; x.beginPath(); x.arc(260, 210, 150, 0, Math.PI * 2); x.fill(); // case
      face(x, 260, 210, 128, '#050505', '#aa55ff', '#ffd23f');
    }), 22);
    const p = extractPalette(img);
    expect(p.dark).toBe(true);
    expect(near(p.accents[0], '#aa55ff', 30)).toBe(true);
    expect(p.accents.some((a) => near(a, '#ffd23f', 30))).toBe(true);
    // The desk is not an accent.
    expect(p.accents.some((a) => near(a, '#a09078', 20))).toBe(false);
  });

  it('returns no accents for a black and white face', () => {
    const img = canvasImage(200, 200, (x) => { x.fillStyle = '#000'; x.fillRect(0, 0, 200, 200); face(x, 100, 100, 98, '#000000', '#ffffff', '#888888'); });
    expect(extractPalette(img).accents).toEqual([]);
  });

  it('detects a colored dark background', () => {
    const img = canvasImage(200, 200, (x) => { x.fillStyle = '#0a1a3a'; x.fillRect(0, 0, 200, 200); face(x, 100, 100, 98, '#0a1a3a', '#ffaa00', '#ffaa00'); });
    const p = extractPalette(img);
    expect(near(p.bg, '#0a1a3a', 6)).toBe(true);
    expect(p.dark).toBe(true);
    expect(near(p.accents[0], '#ffaa00')).toBe(true);
  });

  it('reads a real template rendered by the app', async () => {
    const png = await renderToPng(tpl('goals'), 'fr265', { env: { hour: 10, min: 8, sec: 36 } });
    const im = await loadImage(png);
    const c = createCanvas(im.width, im.height);
    const x = c.getContext('2d');
    x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, im.width, im.height);
    const p = extractPalette({ data: d.data, width: d.width, height: d.height });
    expect(p.dark).toBe(true);
    expect(p.accents.length).toBeGreaterThanOrEqual(2);
    // Goals' three rings are pink-red, gold and cyan: every accent found is one of them.
    for (const a of p.accents) expect(['#ff0055', '#ffaa00', '#00ffff', '#aaff00'].some((t) => near(a, t, 30))).toBe(true);
  });
});

// ---------- ranking ----------

describe('recommendations', () => {
  it('tags every template in the gallery', () => {
    for (const s of SLUGS) expect(TEMPLATE_TAGS[s], s).toBeTruthy();
    for (const tags of Object.values(TEMPLATE_TAGS)) for (const k of Object.keys(tags)) expect(CHIPS.map((c) => c.id)).toContain(k);
  });

  it('returns three distinct real templates for every chip combination', () => {
    const ids = CHIPS.map((c) => c.id);
    for (let mask = 0; mask < 1 << ids.length; mask++) {
      const chips = ids.filter((_, i) => mask & (1 << i));
      const r = rankTemplates(SLUGS, chips);
      expect(r).toHaveLength(3);
      expect(new Set(r).size).toBe(3);
      for (const s of r) expect(SLUGS).toContain(s);
    }
  });

  it('puts the best match first', () => {
    expect(rankTemplates(SLUGS, ['running'])[0]).toMatch(/tempo|race/);
    expect(rankTemplates(SLUGS, ['analog'])[0]).toBe('classic');
    expect(rankTemplates(SLUGS, ['minimal'])[0]).toBe('minimal');
    expect(rankTemplates(SLUGS, ['data'])[0]).toMatch(/modular|data/);
    expect(rankTemplates(SLUGS, ['personal'])[0]).toBe('gameday');
  });

  it('covers each chosen interest before doubling up on one', () => {
    const r = rankTemplates(SLUGS, ['running', 'analog']);
    expect(r.some((s) => (TEMPLATE_TAGS[s].running ?? 0) >= 0.6)).toBe(true);
    expect(r.some((s) => (TEMPLATE_TAGS[s].analog ?? 0) >= 0.6)).toBe(true);
    const r3 = rankTemplates(SLUGS, ['minimal', 'data', 'personal'] as Chip[]);
    for (const c of ['minimal', 'data', 'personal'] as Chip[]) expect(r3.some((s) => (TEMPLATE_TAGS[s][c] ?? 0) >= 0.6), c).toBe(true);
  });

  it('falls back to a balanced default with no chips', () => {
    expect(rankTemplates(SLUGS, [])).toEqual(['tempo', 'modular', 'classic']);
  });
});

// ---------- recolor ----------

const PALETTES = [
  { bg: '#000000', dark: true, accents: ['#aa55ff', '#ffd23f'] },
  { bg: '#0a1a3a', dark: true, accents: ['#ff2d55'] },
  { bg: '#000000', dark: true, accents: ['#1a237e', '#3e2723', '#004d40'] }, // very dark accents
  { bg: '#f2f2f2', dark: false, accents: ['#00c8ff', '#ff8a00', '#55ff55'] },
  { bg: '#200008', dark: true, accents: ['#e8ff00'] },
];
const SLOT_KEYS = ['color', 'track', 'minuteColor', 'secondColor', 'centerColor', 'majorColor'];
const READABLE = new Set(['time', 'date', 'text', 'data', 'icon', 'hands', 'gaugeDots']);
const colorsOf = (d: Design) => {
  const out: { type: string; key: string; v: string }[] = [];
  d.elements.forEach((e) => {
    for (const k of SLOT_KEYS) { const v = (e as unknown as Record<string, unknown>)[k]; if (typeof v === 'string') out.push({ type: e.type, key: k, v }); }
    for (const r of e.rules ?? []) out.push({ type: e.type, key: 'rule', v: r.color });
  });
  return out;
};

describe('recolor', () => {
  it('finds the accent groups in order of use', () => {
    const g = accentGroups(tpl('tempo'));
    expect(g.length).toBeGreaterThanOrEqual(3);
    for (const x of g) expect(isChromatic(x.primary)).toBe(true);
    expect(accentGroups(tpl('night'))).toHaveLength(1); // all red
  });

  for (const deviceId of ['fr265', 'fr255', 'fenix7', 'venu3']) {
    const device = getDevice(deviceId);
    it(`keeps every color valid${device.display === 'mip' ? ', MIP-safe' : ''} and readable on ${device.short}`, () => {
      for (const s of SLUGS) for (const p of PALETTES) {
        const orig = tpl(s);
        const out = recolorDesign(orig, p, device);
        expect(out.bg.color).toMatch(/^#[0-9a-f]{6}$/);
        expect(luma(out.bg.color), `${s} bg`).toBeLessThan(0.15); // backgrounds stay dark
        const a = colorsOf(orig), b = colorsOf(out);
        expect(b).toHaveLength(a.length);
        b.forEach((c, i) => {
          expect(c.v, `${s} ${c.type}.${c.key}`).toMatch(/^#[0-9a-f]{6}$/);
          if (device.display === 'mip') expect(isMipSafe(c.v), `${s} ${c.type}.${c.key} ${c.v}`).toBe(true);
          const changed = c.v !== a[i].v && isChromatic(a[i].v) && c.key !== 'rule';
          // Recolored text, icons and hands stay readable (at least as readable as the template).
          if (changed && READABLE.has(c.type) && c.key === 'color' && luma(a[i].v) > 0.25) {
            expect(contrast(c.v, out.bg.color), `${s} ${c.type} ${c.v} on ${out.bg.color}`).toBeGreaterThanOrEqual(Math.min(MIN_CONTRAST, contrast(a[i].v, orig.bg.color)) - 0.05);
          }
        });
      }
    });
  }

  it('maps the main accent to their first color', () => {
    const out = recolorDesign(tpl('tempo'), { bg: '#000000', dark: true, accents: ['#aa55ff'] }, getDevice('fr265'));
    const ring = out.elements.find((e) => e.type === 'gaugeArc')!;
    expect(near(ring.color, vivid('#aa55ff'), 8)).toBe(true);
    expect(near(vivid('#aa55ff'), '#aa55ff', 15)).toBe(true); // same color, a touch brighter
    // Warning rules keep their meaning.
    expect(out.elements.find((e) => e.type === 'data')!.rules).toEqual(tpl('tempo').elements.find((e) => e.type === 'data')!.rules);
  });

  it('leaves the design alone with an empty palette', () => {
    const t = tpl('classic');
    const out = recolorDesign(t, { bg: '#000000', dark: true, accents: [] }, getDevice('fr265'));
    expect(colorsOf(out)).toEqual(colorsOf(t));
  });

  it('never makes always-on brighter on AMOLED (stays under Garmin\'s 10%)', async () => {
    const device = getDevice('fr265');
    const loud = { bg: '#000000', dark: true, accents: ['#ffff55', '#ffffff', '#aaffff'] };
    const lit = async (d: Design) => {
      const im = await loadImage(await renderToPng(d, 'fr265', { aod: true, env: { hour: 10, min: 8, sec: 36 } }));
      const c = createCanvas(im.width, im.height);
      const x = c.getContext('2d');
      x.drawImage(im, 0, 0);
      return litShare(x.getImageData(0, 0, im.width, im.height).data as unknown as Uint8ClampedArray, im.width);
    };
    for (const s of ['tempo', 'night', 'goals', 'pixel', 'race']) {
      const before = await lit(tpl(s));
      const after = await lit(recolorDesign(tpl(s), loud, device));
      expect(after, s).toBeLessThanOrEqual(before + 0.002);
      if (before <= 0.1) expect(after, s).toBeLessThanOrEqual(0.1);
    }
  }, 30000);

  it('keeps tracks darker than their bar', () => {
    const out = recolorDesign(tpl('goals'), { bg: '#000000', dark: true, accents: ['#00aaff', '#ff55aa', '#aaff00'] }, getDevice('fr265'));
    for (const e of out.elements) if ('track' in e && e.track && isChromatic(e.track)) expect(luma(e.track)).toBeLessThan(luma(e.color));
    void hexToRgb;
  });
});

describe('descriptions after recoloring', async () => {
  const { describeRecolored } = await import('../src/app/onboarding/recolor');
  const { TEMPLATES } = await import('../src/app/templates');
  const { recolorDesign } = await import('../src/app/onboarding/recolor');
  const { getDevice } = await import('../src/core/devices');
  const t = (slug: string) => TEMPLATES.find((x) => x.slug === slug)!.design;
  const blue = { bg: '#000000', dark: true, accents: ['#2f9bff'] };
  const red = { bg: '#000000', dark: true, accents: ['#ff3030'] };

  it('keeps the original text when nothing changed', () => {
    expect(describeRecolored(t('split').description, t('split'))).toBe(t('split').description);
  });
  it('drops a color the face no longer shows', () => {
    const d = recolorDesign(t('split'), blue, getDevice('fr265'));
    const s = describeRecolored(t('split').description, d)!;
    expect(s).not.toMatch(/orange/i);
    expect(s).toMatch(/minutes on your accent color/);
  });
  it('keeps colors that stay true, like a gold goal rule', () => {
    const d = recolorDesign(t('goals'), blue, getDevice('fr265'));
    expect(describeRecolored(t('goals').description, d)).toMatch(/gold/);
  });
  it('keeps a color when the new palette has it too', () => {
    const d = recolorDesign(t('night'), red, getDevice('fr265'));
    expect(describeRecolored(t('night').description, d)).toMatch(/^All red/);
  });
  it('neutralizes "All red" and adjectives', () => {
    expect(describeRecolored('All red, low light.', recolorDesign(t('night'), blue, getDevice('fr265')))).toMatch(/^All one color/);
    expect(describeRecolored('Retro terminal: green phosphor, pixel type.', recolorDesign(t('pixel'), blue, getDevice('fr265')))).toBe('Retro terminal: phosphor, pixel type.');
  });
});

describe('semantic icon colors', () => {
  it('keeps red hearts red when recoloring', async () => {
    const { recolorDesign } = await import('../src/app/onboarding/recolor');
    const { TEMPLATES } = await import('../src/app/templates');
    const { getDevice } = await import('../src/core/devices');
    const tempo = TEMPLATES.find((t) => t.slug === 'tempo')!.design;
    const hearts = tempo.elements.filter((e) => e.type === 'icon' && (e as { icon: string }).icon.startsWith('heart'));
    expect(hearts.length).toBeGreaterThan(0);
    const out = recolorDesign(tempo, { bg: '#000000', dark: true, accents: ['#3aa0ff', '#4caf50'] }, getDevice('fr265'));
    for (const h of hearts) expect((out.elements.find((e) => e.id === h.id) as { color: string }).color).toBe((h as { color: string }).color);
  });
});
