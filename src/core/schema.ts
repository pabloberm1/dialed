// The Dialed design format. A design is plain JSON: this is what the editor edits, what links
// encode, what templates/*.json hold and what an AI assistant writes (see docs/schema.md).
//
// Coordinates use design units: the watch screen is 1000 x 1000 with (500, 500) at the center,
// so one design fits every screen size. Angles are degrees clockwise from 12 o'clock.

import { DEFAULT_FONT, FONT_BY_ID } from './fonts';
import { FIELD_BY_ID, type FieldId, isFieldId } from './fields';
import { ICON_NODES } from './icons';

export const SCHEMA_VERSION = 1;
/**
 * Most elements a face can have. The watch redraws every element each update, and past this
 * Garmin's watchdog stops the face ("code executed too long"): 100 mixed elements trip it on a
 * Forerunner 255 in the simulator, 64 don't.
 */
export const MAX_ELEMENTS = 64;

export type Align = 'left' | 'center' | 'right';
export type AodMode = 'hide' | 'show' | 'dim';
export type TextCase = 'none' | 'upper' | 'lower';
export type Cap = 'round' | 'butt';

/** Color a part by its data: first matching rule wins. */
export interface ColorRule {
  when: 'below' | 'above' | 'goal';
  value?: number; // in the field's display units (%, bpm, …); not used for 'goal'
  color: string;
}

interface Base {
  id: string;
  name?: string;
  x: number;
  y: number;
  color: string;
  /** What this element does in always-on (low power) mode on AMOLED watches. */
  aod: AodMode;
  hidden?: boolean;
  locked?: boolean;
  rules?: ColorRule[];
  /** Field the rules read, for elements not bound to data themselves. */
  ruleField?: FieldId;
}

export interface TextStyle {
  font: string;
  size: number; // font size in design units
  align: Align;
  case: TextCase;
  tracking: number; // extra letter spacing in design units
}

export interface TimeEl extends Base, TextStyle {
  type: 'time';
  part: 'hm' | 'h' | 'm' | 's' | 'ampm';
  sep: string;
  lead: boolean; // leading zero on hours
}
export interface DateEl extends Base, TextStyle {
  type: 'date';
  /** Tokens: d dd ddd dddd m mm mmm mmmm yy yyyy; anything else is literal. */
  format: string;
}
export interface TextEl extends Base, TextStyle {
  type: 'text';
  text: string;
}
export interface DataEl extends Base, TextStyle {
  type: 'data';
  field: FieldId;
  fmt: 'plain' | 'short' | 'commas';
  unit: boolean;
  prefix: string;
  suffix: string;
}
export interface IconEl extends Base {
  type: 'icon';
  icon: string; // an icon id, or 'weather' for the current condition
  size: number;
  weight: number; // stroke width on the 24-unit icon grid
  solid: boolean;
}
export interface CircleEl extends Base {
  type: 'circle';
  r: number;
  stroke: number; // 0 = filled
}
export interface ArcEl extends Base {
  type: 'arc';
  r: number;
  start: number;
  end: number;
  width: number;
  cap: Cap;
}
export interface RectEl extends Base {
  type: 'rect';
  w: number;
  h: number;
  radius: number;
  stroke: number; // 0 = filled
}
export interface LineEl extends Base {
  type: 'line';
  x2: number;
  y2: number;
  width: number;
  cap: Cap;
}
interface GaugeBase extends Base {
  field: FieldId;
  /** Goal in canonical units (meters, minutes…); omit to use the watch's goal or the field max. */
  goal?: number;
  track: string | null;
  segments: number; // 1 = continuous
}
export interface GaugeArcEl extends GaugeBase {
  type: 'gaugeArc';
  r: number;
  start: number;
  end: number;
  width: number;
  cap: Cap;
  gap: number; // degrees between segments
}
export interface GaugeBarEl extends GaugeBase {
  type: 'gaugeBar';
  w: number;
  h: number;
  radius: number;
  gap: number; // design units between segments
  vertical: boolean;
}
export interface GaugeDotsEl extends GaugeBase {
  type: 'gaugeDots';
  dot: number; // dot radius
  spacing: number; // center to center
  shape: 'dot' | 'star' | 'square';
}
export interface TicksEl extends Base {
  type: 'ticks';
  r: number; // outer radius
  count: number;
  length: number;
  width: number;
  major: number; // every Nth tick is major (0 = none)
  majorLength: number;
  majorWidth: number;
  majorColor: string;
}
export interface HandsEl extends Base {
  type: 'hands';
  style: 'stick' | 'baton' | 'needle';
  hourLength: number;
  hourWidth: number;
  minuteLength: number;
  minuteWidth: number;
  minuteColor: string;
  seconds: boolean;
  secondLength: number;
  secondWidth: number;
  secondColor: string;
  center: number; // center cap radius
  centerColor: string;
}
export interface ImageEl extends Base {
  type: 'image';
  w: number;
  h: number;
  src: string; // data:image/png;base64,…
}

export type Element =
  | TimeEl | DateEl | TextEl | DataEl | IconEl | CircleEl | ArcEl | RectEl | LineEl
  | GaugeArcEl | GaugeBarEl | GaugeDotsEl | TicksEl | HandsEl | ImageEl;
export type ElementType = Element['type'];

export interface Design {
  v: number;
  id: string; // stable app id (UUID) used in manifest.xml
  name: string;
  author?: string;
  description?: string;
  bg: {
    color: string;
    image?: string; // full-screen background image, data URL
    imageDim?: number; // 0..0.9 darkening over the image
  };
  settings: {
    hour12: 'system' | '12' | '24';
    units: 'system' | 'metric' | 'statute';
    /** AMOLED always-on: move by a few pixels each minute (burn-in protection). */
    aodShift: boolean;
    /** AMOLED always-on: draw through a checkerboard that flips each minute (halves lit pixels). */
    aodGrid: boolean;
    /** MIP watches: keep seconds ticking in low power using partial updates. */
    lowPowerSeconds: boolean;
  };
  elements: Element[];
}

export const TEXT_TYPES: ElementType[] = ['time', 'date', 'text', 'data'];
export const GAUGE_TYPES: ElementType[] = ['gaugeArc', 'gaugeBar', 'gaugeDots'];

export function isText(e: Element): e is TimeEl | DateEl | TextEl | DataEl {
  return TEXT_TYPES.includes(e.type);
}
export function isGauge(e: Element): e is GaugeArcEl | GaugeBarEl | GaugeDotsEl {
  return GAUGE_TYPES.includes(e.type);
}
/** The field an element reads, if any (bound data, gauge, or rule field). */
export function boundField(e: Element): FieldId | undefined {
  if (e.type === 'data' || isGauge(e)) return e.field;
  if (e.type === 'icon' && e.icon === 'weather') return 'weather';
  return e.ruleField;
}

export const TYPE_LABELS: Record<ElementType, string> = {
  time: 'Time', date: 'Date', text: 'Text', data: 'Data', icon: 'Icon', circle: 'Circle',
  arc: 'Arc', rect: 'Rectangle', line: 'Line', gaugeArc: 'Goal ring', gaugeBar: 'Goal bar',
  gaugeDots: 'Goal dots', ticks: 'Dial ticks', hands: 'Analog hands', image: 'Image',
};

// ---------- ids ----------

let counter = 0;
export function newId(prefix = 'el'): string {
  counter = (counter + 1) % 1e6;
  return `${prefix}-${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 6)}${counter}`;
}

export function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  const h = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
  return `${h()}${h()}-${h()}-4${h().slice(1)}-a${h().slice(1)}-${h()}${h()}${h()}`;
}

// ---------- defaults ----------

const textDefaults = (): TextStyle => ({ font: DEFAULT_FONT, size: 60, align: 'center', case: 'none', tracking: 0 });

export const DEFAULTS: { [K in ElementType]: Omit<Extract<Element, { type: K }>, 'id' | 'type' | 'x' | 'y'> } = {
  time: { ...textDefaults(), size: 220, color: '#ffffff', aod: 'show', part: 'hm', sep: ':', lead: true },
  date: { ...textDefaults(), size: 56, color: '#9aa0a6', aod: 'dim', case: 'upper', format: 'ddd d' },
  text: { ...textDefaults(), size: 50, color: '#ffffff', aod: 'hide', text: 'Hello' },
  data: { ...textDefaults(), size: 64, color: '#ffffff', aod: 'hide', field: 'heartRate', fmt: 'plain', unit: false, prefix: '', suffix: '' },
  icon: { size: 60, color: '#ff5a4e', aod: 'hide', icon: 'heart', weight: 2, solid: false },
  circle: { r: 60, stroke: 0, color: '#2a2a2e', aod: 'hide' },
  arc: { r: 470, start: -60, end: 60, width: 14, cap: 'round', color: '#ffffff', aod: 'hide' },
  rect: { w: 300, h: 80, radius: 16, stroke: 0, color: '#2a2a2e', aod: 'hide' },
  line: { x2: 700, y2: 500, width: 6, cap: 'round', color: '#ffffff', aod: 'hide' },
  gaugeArc: { field: 'steps', r: 470, start: -135, end: 135, width: 20, cap: 'round', gap: 3, segments: 1, color: '#34d27b', track: '#1c1c1f', aod: 'hide' },
  gaugeBar: { field: 'battery', w: 300, h: 16, radius: 8, gap: 6, segments: 1, vertical: false, color: '#34d27b', track: '#1c1c1f', aod: 'hide' },
  gaugeDots: { field: 'weeklyRun', dot: 18, spacing: 54, shape: 'star', segments: 5, color: '#ffd23f', track: '#2a2a2e', aod: 'hide' },
  ticks: { r: 490, count: 60, length: 20, width: 4, major: 5, majorLength: 50, majorWidth: 10, majorColor: '#ffffff', color: '#5c5c66', aod: 'hide' },
  hands: {
    style: 'baton', color: '#ffffff', aod: 'show', hourLength: 260, hourWidth: 26, minuteLength: 400, minuteWidth: 18,
    minuteColor: '#ffffff', seconds: true, secondLength: 430, secondWidth: 5, secondColor: '#ff5a4e', center: 18, centerColor: '#ff5a4e',
  },
  image: { w: 300, h: 300, src: '', color: '#ffffff', aod: 'hide' },
};

export function createElement<K extends ElementType>(type: K, overrides: Partial<Extract<Element, { type: K }>> = {}): Extract<Element, { type: K }> {
  const base = structuredCloneSafe(DEFAULTS[type]);
  return { id: newId(type), type, x: 500, y: 500, ...base, ...overrides } as unknown as Extract<Element, { type: K }>;
}

export function createDesign(partial: Partial<Design> = {}): Design {
  return {
    v: SCHEMA_VERSION,
    id: uuid(),
    name: 'Untitled face',
    bg: { color: '#000000' },
    settings: { hour12: 'system', units: 'system', aodShift: true, aodGrid: false, lowPowerSeconds: false },
    elements: [],
    ...partial,
  };
}

function structuredCloneSafe<T>(x: T): T {
  return JSON.parse(JSON.stringify(x));
}

// ---------- validation / normalization ----------

const HEX = /^#[0-9a-fA-F]{6}$/;

export function normColor(c: unknown, fallback: string): string {
  if (typeof c !== 'string') return fallback;
  let s = c.trim();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) s = '#' + [...s.slice(1)].map((ch) => ch + ch).join('');
  return HEX.test(s) ? s.toLowerCase() : fallback;
}

const num = (v: unknown, fb: number, min = -1e6, max = 1e6): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
  if (!Number.isFinite(n)) return fb;
  return Math.min(max, Math.max(min, n));
};
const oneOf = <T extends string>(v: unknown, opts: readonly T[], fb: T): T => (opts.includes(v as T) ? (v as T) : fb);
// Control characters (newlines, tabs, NUL, line separators) break Monkey C strings, XML and comments.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g;
export const cleanText = (s: string): string => s.replace(CONTROL, ' ');
/** Cut to max characters without splitting an emoji or other surrogate pair. */
const cut = (s: string, max: number): string => {
  const a = [...s];
  return a.length > max ? a.slice(0, max).join('') : s;
};
const str = (v: unknown, fb: string, max = 200): string => (typeof v === 'string' ? cut(cleanText(v), max) : fb);
const bool = (v: unknown, fb: boolean): boolean => (typeof v === 'boolean' ? v : fb);

export interface NormalizeResult {
  design: Design;
  warnings: string[];
}

/**
 * Turn any JSON-ish input into a valid Design: fills defaults, clamps numbers, drops what
 * it doesn't understand (and says so). Used for links, imports, templates and AI output.
 */
export function normalizeDesign(input: unknown): NormalizeResult {
  const warnings: string[] = [];
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, any>;
  const base = createDesign();
  const s = (raw.settings ?? {}) as Record<string, unknown>;
  const bg = (raw.bg ?? {}) as Record<string, unknown>;
  const design: Design = {
    v: SCHEMA_VERSION,
    id: typeof raw.id === 'string' && /^[0-9a-f-]{36}$/i.test(raw.id) ? raw.id.toLowerCase() : base.id,
    name: str(raw.name, 'Untitled face', 40).trim() || 'Untitled face',
    ...(typeof raw.author === 'string' && raw.author.trim() ? { author: str(raw.author, '', 60) } : {}),
    ...(typeof raw.description === 'string' && raw.description.trim() ? { description: raw.description.slice(0, 280) } : {}),
    bg: {
      color: normColor(bg.color, '#000000'),
      ...(typeof bg.image === 'string' && bg.image.startsWith('data:image/') ? { image: bg.image } : {}),
      ...(bg.imageDim !== undefined ? { imageDim: num(bg.imageDim, 0, 0, 0.9) } : {}),
    },
    settings: {
      hour12: oneOf(s.hour12, ['system', '12', '24'] as const, 'system'),
      units: oneOf(s.units, ['system', 'metric', 'statute'] as const, 'system'),
      aodShift: bool(s.aodShift, true),
      aodGrid: bool(s.aodGrid, false),
      lowPowerSeconds: bool(s.lowPowerSeconds, false),
    },
    elements: [],
  };
  const list = Array.isArray(raw.elements) ? raw.elements : [];
  const seen = new Set<string>();
  for (const [i, e] of list.entries()) {
    const el = normalizeElement(e, warnings, i);
    if (!el) continue;
    if (seen.has(el.id)) el.id = newId(el.type);
    seen.add(el.id);
    design.elements.push(el);
  }
  if (design.elements.length > MAX_ELEMENTS) {
    warnings.push(`Kept the first ${MAX_ELEMENTS} of ${design.elements.length} elements; watches can’t draw more in time.`);
    design.elements = design.elements.slice(0, MAX_ELEMENTS);
  }
  return { design, warnings };
}

function normalizeElement(e: unknown, warnings: string[], i: number): Element | null {
  if (!e || typeof e !== 'object') return null;
  const r = e as Record<string, any>;
  const type = r.type as ElementType;
  if (typeof type !== 'string' || !Object.hasOwn(DEFAULTS, type)) {
    warnings.push(`Element ${i + 1}: unknown type "${String(r.type)}", skipped.`);
    return null;
  }
  const d = DEFAULTS[type] as Record<string, any>;
  const out: Record<string, any> = {
    id: typeof r.id === 'string' && r.id ? r.id.slice(0, 40) : newId(type),
    type,
    x: num(r.x, 500, -500, 1500),
    y: num(r.y, 500, -500, 1500),
  };
  if (typeof r.name === 'string' && r.name.trim()) out.name = str(r.name, '', 40);
  if (r.hidden === true) out.hidden = true;
  if (r.locked === true) out.locked = true;
  for (const [k, dv] of Object.entries(d)) {
    const v = r[k];
    if (k === 'font') out.font = typeof v === 'string' && Object.hasOwn(FONT_BY_ID, v) ? v : (v !== undefined && warnings.push(`Element ${i + 1}: unknown font "${v}", using default.`), DEFAULT_FONT);
    else if (k === 'field') {
      if (isFieldId(v)) out.field = v;
      else {
        if (v !== undefined) warnings.push(`Element ${i + 1}: unknown field "${v}", using ${dv}.`);
        out.field = dv;
      }
    } else if (k === 'icon') out.icon = v === 'weather' || (typeof v === 'string' && Object.hasOwn(ICON_NODES, v)) ? v : dv;
    else if (k === 'track') out.track = v === null ? null : normColor(v, dv as string);
    else if (k === 'src') out.src = typeof v === 'string' && v.startsWith('data:image/') ? v : '';
    else if (typeof dv === 'string' && dv.startsWith('#')) out[k] = normColor(v, dv);
    else if (typeof dv === 'number') out[k] = num(v, dv);
    else if (typeof dv === 'boolean') out[k] = bool(v, dv);
    else if (k === 'align') out.align = oneOf(v, ['left', 'center', 'right'] as const, dv);
    else if (k === 'case') out.case = oneOf(v, ['none', 'upper', 'lower'] as const, dv);
    else if (k === 'aod') out.aod = oneOf(v, ['hide', 'show', 'dim'] as const, dv);
    else if (k === 'cap') out.cap = oneOf(v, ['round', 'butt'] as const, dv);
    else if (k === 'part') out.part = oneOf(v, ['hm', 'h', 'm', 's', 'ampm'] as const, dv);
    else if (k === 'fmt') out.fmt = oneOf(v, ['plain', 'short', 'commas'] as const, dv);
    else if (k === 'style') out.style = oneOf(v, ['stick', 'baton', 'needle'] as const, dv);
    else if (k === 'shape') out.shape = oneOf(v, ['dot', 'star', 'square'] as const, dv);
    else if (typeof dv === 'string') out[k] = str(v, dv, k === 'text' ? 60 : 30);
    else out[k] = v ?? dv;
  }
  // Clamp sizes to sane ranges.
  const clamp = (k: string, min: number, max: number) => {
    if (typeof out[k] === 'number') out[k] = Math.min(max, Math.max(min, out[k]));
  };
  clamp('size', 8, 600);
  clamp('segments', 1, 60);
  clamp('count', 1, 120);
  clamp('weight', 0.5, 4);
  clamp('tracking', -40, 200);
  if (r.goal !== undefined && (type === 'gaugeArc' || type === 'gaugeBar' || type === 'gaugeDots')) {
    const g = num(r.goal, 0, 0, 1e9);
    if (g > 0) out.goal = g;
  }
  if (Array.isArray(r.rules)) {
    out.rules = r.rules
      .filter((x: any) => x && typeof x === 'object')
      .slice(0, 6)
      .map((x: any) => ({
        when: oneOf(x.when, ['below', 'above', 'goal'] as const, 'below'),
        ...(x.when !== 'goal' ? { value: num(x.value, 0) } : {}),
        color: normColor(x.color, '#ff5a4e'),
      }));
    if (!out.rules.length) delete out.rules;
  }
  if (isFieldId(r.ruleField)) out.ruleField = r.ruleField;

  return out as Element;
}

/** Display-unit value used by color rules (e.g. km for distance, hours for recovery). */
export function ruleUnitHint(field: FieldId): string {
  const f = FIELD_BY_ID[field];
  switch (f.kind) {
    case 'distance': return 'km or mi (watch units)';
    case 'hours': return 'hours';
    case 'temp': return '° (watch units)';
    case 'timeOfDay': return 'hour of day (e.g. 18.5)';
    case 'duration': return 'minutes';
    default: return f.unit ?? 'value';
  }
}
