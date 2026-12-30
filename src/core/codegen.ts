// Export: turn a design into a complete Connect IQ project. The Monkey C engine is fixed and
// hand-written (engine/source); only Design.mc and the resources are generated here.

import { buildIconAtlas, buildTextAtlas, loadIconImages, toFnt, type FontAtlas } from './atlas';
import { ctx2d, getPlatform, type CanvasLike, type ImageLike } from './canvas';
import { getDevice, type Device } from './devices';
import { FIELDS, FIELD_BY_ID, WEATHER_GROUPS, type FieldId } from './fields';
import { fieldGlyphs, parseDateFormat, unitText } from './format';
import { getFont } from './fonts';
import { ICON_CHARS, ICON_IDS, iconChar } from './icons';
import { ditherMip, hexToInt } from './palette';
import { fontPx, render, unit, type AtlasSource } from './render';
import { boundField, isGauge, type Design, type Element } from './schema';
import { defaultSamples } from './fields';

export const ENGINE_VERSION = '1.0.0';

const TYPE_CODES: Record<Element['type'], number> = {
  time: 1, date: 2, text: 3, data: 4, icon: 5, circle: 6, arc: 7, rect: 8, line: 9,
  gaugeArc: 10, gaugeBar: 11, gaugeDots: 12, ticks: 13, hands: 14, image: 15,
};
const KIND_CODES: Record<string, number> = {
  int: 0, count: 1, percent: 2, distance: 3, temp: 4, timeOfDay: 5, duration: 6, string: 7,
  altitude: 8, pressure: 9, hours: 10, condition: 11, highLow: 12,
};
const ALIGN = { left: 0, center: 1, right: 2 } as const;
const CASE = { none: 0, upper: 1, lower: 2 } as const;
const AOD = { hide: 0, show: 1, dim: 2 } as const;
const PART = { hm: 0, h: 1, m: 2, s: 3, ampm: 4 } as const;
const FMT = { plain: 0, short: 1, commas: 2 } as const;
const STYLE = { stick: 0, baton: 1, needle: 2 } as const;
const SHAPE = { dot: 0, star: 1, square: 2 } as const;
const RULE = { below: 0, above: 1, goal: 2 } as const;

export interface FontSpec {
  index: number;
  kind: 'text' | 'icon';
  font?: string;
  size: number; // design units
  tracking?: number;
  weight?: number;
  solid?: boolean;
  chars: Set<string>; // text glyphs, or icon ids for icon fonts
}

export interface ImageSpec {
  index: number;
  id: string; // element id or '__bg'
  src: string;
  w: number; h: number; // design units
}

export interface Plan {
  fonts: FontSpec[];
  images: ImageSpec[];
  strings: string[];
  dateFormats: (number | string)[][];
  rules: (number)[][];
  fields: number[];
  elements: (number)[][];
  fontOf: Map<string, number>;
  hasSeconds: boolean;
  bgImage: number;
}

const applyCase = (s: string, c: string) => (c === 'upper' ? s.toUpperCase() : c === 'lower' ? s.toLowerCase() : s);

/** Glyphs a text element can ever print. */
export function glyphsFor(el: Element): string {
  switch (el.type) {
    case 'time': {
      const base = el.part === 'ampm' ? 'AMPamp' : '0123456789' + (el.part === 'hm' ? el.sep : '');
      return applyCase(base, el.case) + base;
    }
    case 'date': {
      const parts = parseDateFormat(el.format);
      let s = '';
      for (const p of parts) {
        if (typeof p === 'string') s += p;
        else if (p === 2 || p === 3) s += 'SundayMondayTuesdayWednesdayThursdayFridaySaturday';
        else if (p === 6 || p === 7) s += 'JanuaryFebruaryMarchAprilMayJuneJulyAugustSeptemberOctoberNovemberDecember';
        else s += '0123456789';
      }
      return applyCase(s, el.case);
    }
    case 'text': return applyCase(el.text, el.case);
    case 'data': {
      const f = FIELD_BY_ID[el.field];
      let s = fieldGlyphs(el.field) + el.prefix + el.suffix;
      if (el.unit) s += unitText(el.field, true) + unitText(el.field, false);
      if (f.kind !== 'string') s += '-';
      return applyCase(s, el.case) + (el.case === 'none' ? '' : '');
    }
    default: return '';
  }
}

/** Decide fonts, strings, images and element arrays. Pure, unit-tested. */
export function plan(design: Design): Plan {
  const fonts: FontSpec[] = [];
  const fontOf = new Map<string, number>();
  const strings: string[] = [];
  const strIdx = (s: string) => {
    const i = strings.indexOf(s);
    if (i >= 0) return i;
    strings.push(s);
    return strings.length - 1;
  };
  const dateFormats: (number | string)[][] = [];
  const rules: number[][] = [];
  const fields = new Set<number>();
  const images: ImageSpec[] = [];
  const elements: number[][] = [];
  let hasSeconds = false;

  const textFont = (el: Element & { font: string; size: number; tracking: number }) => {
    const key = `t|${el.font}|${el.size}|${el.tracking}`;
    let i = fontOf.get(key);
    if (i === undefined) {
      i = fonts.length;
      fonts.push({ index: i, kind: 'text', font: el.font, size: el.size, tracking: el.tracking, chars: new Set() });
      fontOf.set(key, i);
    }
    for (const ch of glyphsFor(el)) fonts[i].chars.add(ch);
    return i;
  };
  const iconFont = (size: number, weight: number, solid: boolean, ids: string[]) => {
    const key = `i|${size}|${weight}|${solid ? 1 : 0}`;
    let i = fontOf.get(key);
    if (i === undefined) {
      i = fonts.length;
      fonts.push({ index: i, kind: 'icon', size, weight, solid, chars: new Set() });
      fontOf.set(key, i);
    }
    for (const id of ids) fonts[i].chars.add(id);
    return i;
  };

  let bgImage = -1;
  if (design.bg.image) {
    images.push({ index: 0, id: '__bg', src: design.bg.image, w: 1000, h: 1000 });
    bgImage = 0;
  }

  const n = (v: number) => (Number.isInteger(v) ? v : Math.round(v * 1000) / 1000);
  const col = (c: string) => hexToInt(c);

  for (const el of design.elements) {
    if (el.hidden) continue;
    if (el.type === 'image' && !el.src) continue;
    const field = boundField(el);
    if (field) fields.add(FIELD_BY_ID[field].code);
    let rulesIdx = -1;
    if (el.rules?.length && field) {
      const flat: number[] = [];
      for (const r of el.rules) {
        let value = r.value ?? 0;
        if (r.when === 'goal') {
          const goal = isGauge(el) ? el.goal : undefined;
          const def = FIELD_BY_ID[field].goal;
          value = goal && goal > 0 ? goal : typeof def === 'number' ? def : -1;
        }
        flat.push(RULE[r.when], n(value), col(r.color));
      }
      rules.push(flat);
      rulesIdx = rules.length - 1;
    }
    const head = [TYPE_CODES[el.type], n(el.x), n(el.y), AOD[el.aod], col(el.color), rulesIdx, field ? FIELD_BY_ID[field].code : 0];
    let params: number[] = [];
    const goalOf = (g: { field: FieldId; goal?: number }) => {
      if (g.goal && g.goal > 0) return n(g.goal);
      const def = FIELD_BY_ID[g.field].goal;
      return def === 'device' ? -1 : typeof def === 'number' ? def : 100;
    };
    switch (el.type) {
      case 'time':
        if (el.part === 's') hasSeconds = true;
        params = [textFont(el), ALIGN[el.align], PART[el.part], strIdx(el.sep), el.lead ? 1 : 0, CASE[el.case]];
        break;
      case 'date':
        dateFormats.push(parseDateFormat(el.format));
        params = [textFont(el), ALIGN[el.align], dateFormats.length - 1, CASE[el.case]];
        break;
      case 'text':
        params = [textFont(el), ALIGN[el.align], strIdx(applyCase(el.text, el.case)), CASE[el.case]];
        break;
      case 'data': {
        const f = FIELD_BY_ID[el.field];
        const noUnit = !el.unit || f.kind === 'highLow' || f.kind === 'condition' || f.kind === 'string';
        const um = noUnit ? '' : unitText(el.field, true);
        const ui = noUnit ? '' : unitText(el.field, false);
        params = [
          textFont(el), ALIGN[el.align], f.code, FMT[el.fmt],
          um ? strIdx(um) : -1, ui ? strIdx(ui) : -1,
          el.prefix ? strIdx(el.prefix) : -1, el.suffix ? strIdx(el.suffix) : -1, CASE[el.case],
        ];
        break;
      }
      case 'icon': {
        if (el.icon === 'weather') {
          fields.add(FIELD_BY_ID.weather.code);
          const ids = WEATHER_GROUPS.map((g) => g.icon);
          params = [iconFont(el.size, el.weight, el.solid, ids), -1, strIdx(ids.map(iconChar).join(''))];
        } else {
          params = [iconFont(el.size, el.weight, el.solid, [el.icon]), strIdx(iconChar(el.icon)), -1];
        }
        break;
      }
      case 'circle': params = [n(el.r), n(el.stroke)]; break;
      case 'arc': params = [n(el.r), n(el.start), n(el.end), n(el.width), el.cap === 'round' ? 1 : 0]; break;
      case 'rect': params = [n(el.w), n(el.h), n(el.radius), n(el.stroke)]; break;
      case 'line': params = [n(el.x2), n(el.y2), n(el.width), el.cap === 'round' ? 1 : 0]; break;
      case 'gaugeArc':
        params = [FIELD_BY_ID[el.field].code, goalOf(el), el.track ? col(el.track) : -1, el.segments, n(el.r), n(el.start), n(el.end), n(el.width), el.cap === 'round' ? 1 : 0, n(el.gap)];
        break;
      case 'gaugeBar':
        params = [FIELD_BY_ID[el.field].code, goalOf(el), el.track ? col(el.track) : -1, el.segments, n(el.w), n(el.h), n(el.radius), n(el.gap), el.vertical ? 1 : 0];
        break;
      case 'gaugeDots':
        params = [FIELD_BY_ID[el.field].code, goalOf(el), el.track ? col(el.track) : -1, el.segments, n(el.dot), n(el.spacing), SHAPE[el.shape]];
        break;
      case 'ticks':
        params = [n(el.r), el.count, n(el.length), n(el.width), el.major, n(el.majorLength), n(el.majorWidth), col(el.majorColor)];
        break;
      case 'hands':
        if (el.seconds) hasSeconds = true;
        params = [STYLE[el.style], n(el.hourLength), n(el.hourWidth), n(el.minuteLength), n(el.minuteWidth), col(el.minuteColor),
          el.seconds ? 1 : 0, n(el.secondLength), n(el.secondWidth), col(el.secondColor), n(el.center), col(el.centerColor)];
        break;
      case 'image':
        images.push({ index: images.length, id: el.id, src: el.src, w: el.w, h: el.h });
        params = [n(el.w), n(el.h), images.length - 1];
        break;
    }
    elements.push([...head, ...params]);
  }
  return { fonts, images, strings, dateFormats, rules, fields: [...fields].sort((a, b) => a - b), elements, fontOf, hasSeconds, bgImage };
}

// ---------- Monkey C emission ----------

export function mcString(s: string): string {
  // eslint-disable-next-line no-control-regex
  return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ') + '"';
}
function mcNum(v: number, colorSlot = false): string {
  if (colorSlot && v >= 0) return '0x' + v.toString(16).toUpperCase().padStart(6, '0');
  return Number.isInteger(v) ? String(v) : String(v);
}

/** Slots (by element type) that hold colors, so Design.mc stays readable. */
const COLOR_SLOTS: Record<number, number[]> = {
  10: [9], 11: [9], 12: [9], 13: [14], 14: [12, 16, 18],
};

export function designMc(design: Design, p: Plan): string {
  const s = design.settings;
  const fk = new Array(34).fill(0);
  for (const f of FIELDS) fk[f.code] = KIND_CODES[f.kind];
  const el = p.elements.map((e) => {
    const slots = new Set([4, ...(COLOR_SLOTS[e[0]] ?? [])]);
    return '        [' + e.map((v, i) => mcNum(v, slots.has(i))).join(', ') + ']';
  });
  const typeNames = Object.fromEntries(Object.entries(TYPE_CODES).map(([k, v]) => [v, k]));
  const comments = p.elements.map((e) => typeNames[e[0]]);
  const lines = [
    `// Generated by Dialed ${ENGINE_VERSION} (https://github.com/pabloberm1/dialed). Edit the design in Dialed,`,
    `// or carefully by hand: element layouts are documented in docs/architecture.md.`,
    // eslint-disable-next-line no-control-regex
    `// Face: ${design.name.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ')}`,
    'import Toybox.Lang;',
    'import Toybox.WatchUi;',
    '',
    'module Design {',
    `    const BG = 0x${hexToInt(design.bg.color).toString(16).toUpperCase().padStart(6, '0')};`,
    `    const BG_IMAGE = ${p.bgImage};`,
    `    const HOUR12 = ${s.hour12 === 'system' ? 0 : s.hour12 === '12' ? 1 : 2}; // 0 = watch setting, 1 = 12h, 2 = 24h`,
    `    const UNITS = ${s.units === 'system' ? 0 : s.units === 'metric' ? 1 : 2}; // 0 = watch setting, 1 = metric, 2 = statute`,
    `    const AOD_SHIFT = ${s.aodShift};`,
    `    const AOD_GRID = ${s.aodGrid};`,
    `    const LP_SECONDS = ${s.lowPowerSeconds};`,
    `    const HAS_SECONDS = ${p.hasSeconds};`,
    `    const FIELDS = [${p.fields.join(', ')}];`,
    `    // Field kind by field code (see DialedFormat.mc).`,
    `    const FK = [${fk.join(', ')}];`,
    `    const S = [${p.strings.map(mcString).join(', ')}];`,
    `    const DF = [${p.dateFormats.map((d) => '[' + d.map((x) => (typeof x === 'string' ? mcString(x) : String(x))).join(', ') + ']').join(', ')}];`,
    `    const R = [${p.rules.map((r) => '[' + r.map((v, i) => (i % 3 === 1 ? (Number.isInteger(v) ? v.toFixed(1) : String(v)) : mcNum(v, i % 3 === 2))).join(', ') + ']').join(', ')}];`,
    `    // [type, x, y, aod, color, rules, ruleField, ...params]: ${comments.join(', ') || 'none'}`,
    '    const E = [',
    el.join(',\n'),
    '    ];',
    '',
    '    function fonts() as Array {',
    `        return [${p.fonts.map((f) => `Rez.Fonts.F${f.index}`).join(', ')}];`,
    '    }',
    '',
    '    function bitmaps() as Array {',
    `        return [${p.images.map((im) => `Rez.Drawables.I${im.index}`).join(', ')}];`,
    '    }',
    '}',
    '',
  ];
  return lines.join('\n');
}

export function manifestXml(design: Design, products: string[]): string {
  return `<?xml version="1.0"?>
<!-- Generated by Dialed. Add or remove <iq:product> lines to build for other watches. -->
<iq:manifest version="3" xmlns:iq="http://www.garmin.com/xml/connectiq">
  <iq:application id="${design.id.replace(/-/g, '')}" type="watchface" name="@Strings.AppName" entry="DialedApp" launcherIcon="@Drawables.LauncherIcon" minApiLevel="4.2.0">
    <iq:products>
${products.map((p) => `      <iq:product id="${p}"/>`).join('\n')}
    </iq:products>
    <iq:permissions>
      <iq:uses-permission id="ComplicationSubscriber"/>
      <iq:uses-permission id="UserProfile"/>
      <iq:uses-permission id="SensorHistory"/>
    </iq:permissions>
    <iq:languages>
      <iq:language>eng</iq:language>
    </iq:languages>
    <iq:barrels/>
  </iq:application>
</iq:manifest>
`;
}

export function jungle(products: string[]): string {
  const lines = ['# Generated by Dialed. Each watch also reads the bitmap fonts and images made for its screen size.', 'project.manifest = manifest.xml', 'base.sourcePath = source', ''];
  for (const id of products) {
    lines.push(`${id}.resourcePath = $(${id}.resourcePath);resources-${getDevice(id).size}`);
  }
  return lines.join('\n') + '\n';
}

const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function slug(name: string): string {
  const s = name.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s-]+/g, '-').replace(/^-+|-+$/g, '');
  return (s || 'face').slice(0, 32);
}

/**
 * The name the watch lists. Garmin's resource compiler rejects XML entities (&quot; &amp; …) and
 * backslashes in the app name, so those characters are dropped.
 */
export function displayName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const s = name.replace(/[&<>"'\\\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  return s || 'Dialed face';
}

/** Pascal-case name used for the .prg file. */
export function appName(name: string): string {
  const s = slug(name).split(/[-_]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('');
  return /^[A-Za-z]/.test(s) ? s : 'Face' + s;
}

// ---------- full export ----------

export interface ExportAssets {
  engine: Record<string, string>; // file name -> Monkey C source
  buildSh: string;
  buildPs1: string;
  installMd: string;
}

export type FileMap = Record<string, string | Uint8Array>;

/** Atlas source for rendering with exact export glyph sets (used for the launcher icon). */
class ExportAtlases implements AtlasSource {
  constructor(private byKey: Map<string, FontAtlas>) {}
  text(font: string, px: number, tr: number) { return this.byKey.get(`t:${font}:${px}:${tr}`) ?? null; }
  icon(px: number, weight: number, solid: boolean) { return this.byKey.get(`i:${px}:${weight}:${solid ? 1 : 0}`) ?? null; }
}

export async function loadScaledImage(src: string, w: number, h: number, mip: boolean, dim = 0): Promise<CanvasLike> {
  const p = getPlatform();
  const img = await p.loadImage(src);
  const c = p.createCanvas(Math.max(1, w), Math.max(1, h));
  const ctx = ctx2d(c);
  const iw = (img as { width: number }).width, ih = (img as { height: number }).height;
  // cover
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale, dh = ih * scale;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  if (dim > 0) {
    ctx.fillStyle = `rgba(0,0,0,${dim})`;
    ctx.fillRect(0, 0, w, h);
  }
  if (mip) {
    const d = ctx.getImageData(0, 0, w, h);
    ditherMip(d.data, w, h);
    ctx.putImageData(d, 0, 0);
  }
  return c;
}

/**
 * The project zip. Dialed Helper accepts only the files made here (helper/internal/project,
 * allowed()): a new kind of file needs adding there too, or one-click install refuses the zip.
 */
export async function exportProject(design: Design, products: string[], assets: ExportAssets): Promise<FileMap> {
  if (!products.length) throw new Error('Pick at least one watch.');
  const p = plan(design);
  const platform = getPlatform();
  const root = slug(design.name);
  const files: FileMap = {};
  const put = (path: string, data: string | Uint8Array) => (files[`${root}/${path}`] = data);

  for (const [name, src] of Object.entries(assets.engine)) put(`source/${name}`, src);
  put('source/Design.mc', designMc(design, p));
  put('manifest.xml', manifestXml(design, products));
  put('monkey.jungle', jungle(products));
  put('resources/strings/strings.xml', `<strings>\n  <string id="AppName">${xmlEsc(displayName(design.name))}</string>\n</strings>\n`);
  put('resources/drawables/drawables.xml', '<drawables>\n  <bitmap id="LauncherIcon" filename="launcher.png"/>\n  <bitmap id="DialedGrid" filename="grid.png"/>\n</drawables>\n');
  put('resources/drawables/grid.png', await gridTile());

  const devices = products.map(getDevice);
  const sizes = [...new Set(devices.map((d) => d.size))].sort((a, b) => b - a);
  let launcherDone = false;
  for (const size of sizes) {
    const group = devices.filter((d) => d.size === size);
    const mip = group[0].display === 'mip';
    const dir = `resources-${size}`;
    const byKey = new Map<string, FontAtlas>();
    const fontXml: string[] = [];
    for (const f of p.fonts) {
      const px = fontPx(f.size, size);
      let atlas: FontAtlas;
      if (f.kind === 'text') {
        await ensureFont(f.font!);
        const tr = Math.round(((f.tracking ?? 0) * size) / 1000);
        atlas = buildTextAtlas(f.font!, px, tr, [...f.chars].join(''));
      } else {
        const imgs = await loadIconImages([...f.chars], px, f.weight ?? 2, !!f.solid);
        atlas = buildIconAtlas(px, f.weight ?? 2, !!f.solid, imgs);
      }
      byKey.set(atlas.key, atlas);
      put(`${dir}/fonts/f${f.index}.png`, await platform.toPng(atlas.canvas));
      put(`${dir}/fonts/f${f.index}.fnt`, toFnt(atlas, `f${f.index}.png`, f.kind === 'text' ? getFont(f.font!).name : 'Dialed Icons'));
      fontXml.push(`  <font id="F${f.index}" filename="f${f.index}.fnt" antialias="true"/>`);
    }
    put(`${dir}/fonts/fonts.xml`, `<fonts>\n${fontXml.join('\n')}\n</fonts>\n`);

    const imgXml: string[] = [];
    const scaled = new Map<string, ImageLike>();
    for (const im of p.images) {
      const w = unit(im.w, size), h = unit(im.h, size);
      const c = await loadScaledImage(im.src, w, h, mip, im.id === '__bg' ? design.bg.imageDim ?? 0 : 0);
      scaled.set(im.id, c as unknown as ImageLike);
      put(`${dir}/images/i${im.index}.png`, await platform.toPng(c));
      imgXml.push(`  <bitmap id="I${im.index}" filename="i${im.index}.png" dithering="none"/>`);
    }
    put(`${dir}/images/images.xml`, `<drawables>\n${imgXml.join('\n')}\n</drawables>\n`);
    if (!launcherDone) {
      // One launcher icon at the largest size any picked watch wants; the compiler scales it down.
      const px = Math.max(...devices.map((d) => d.launcher));
      put('resources/drawables/launcher.png', await launcherIcon(design, group[0], new ExportAtlases(byKey), scaled, px));
      launcherDone = true;
    }
  }

  put('design.dialed.json', JSON.stringify(design, null, 2) + '\n');
  put('build.sh', assets.buildSh.replace(/__APP__/g, appName(design.name)).replace(/__PRODUCTS__/g, products.join(' ')));
  put('build.ps1', assets.buildPs1.replace(/__APP__/g, appName(design.name)).replace(/__PRODUCTS__/g, products.join(' ')));
  put('INSTALL.md', assets.installMd.replace(/__NAME__/g, () => displayName(design.name)).replace(/__APP__/g, appName(design.name)).replace(/__PRODUCTS__/g, products.join(', ')));
  put('.gitignore', 'bin/\n*.der\n*.pem\n');
  return files;
}

const loadedFonts = new Set<string>();
export async function ensureFont(id: string): Promise<void> {
  if (loadedFonts.has(id)) return;
  const p = getPlatform();
  if (p.loadFont) await p.loadFont(id);
  loadedFonts.add(id);
}

async function gridTile(): Promise<Uint8Array> {
  const p = getPlatform();
  const c = p.createCanvas(64, 64);
  const ctx = ctx2d(c);
  const img = ctx.createImageData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const i = (y * 64 + x) * 4;
    img.data[i + 3] = (x + y) % 2 === 0 ? 255 : 0; // opaque black / transparent
  }
  ctx.putImageData(img, 0, 0);
  return p.toPng(c);
}

async function launcherIcon(design: Design, device: Device, atlases: AtlasSource, images: Map<string, ImageLike>, px: number): Promise<Uint8Array> {
  const p = getPlatform();
  const full = p.createCanvas(device.size, device.size);
  const env = { hour: 10, min: 8, sec: 36, dow: 3, day: 29, month: 12, year: 2026, is24: design.settings.hour12 !== '12', metric: design.settings.units !== 'statute' };
  render(ctx2d(full), design, { device, env, samples: defaultSamples(), lowPower: false, atlases, images });
  const out = p.createCanvas(px, px);
  const ctx = ctx2d(out);
  ctx.beginPath();
  ctx.arc(px / 2, px / 2, px / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(full as unknown as CanvasImageSource, 0, 0, px, px);
  return p.toPng(out);
}

export { ICON_CHARS, ICON_IDS };
