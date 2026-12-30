// Text formatting shared by the preview. The Monkey C engine (DialedFormat.mc) implements the
// exact same rules; tests/format.test.ts pins the outputs so the two can't drift silently.

import { FIELD_BY_ID, WEATHER_GROUPS, type FieldId } from './fields';
import type { DataEl, DateEl, TextCase, TimeEl } from './schema';

export interface Env {
  hour: number; min: number; sec: number;
  dow: number; // 0 = Sunday
  day: number; month: number; year: number;
  is24: boolean;
  metric: boolean;
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function applyCase(s: string, c: TextCase | undefined): string {
  if (c === 'upper') return s.toUpperCase();
  if (c === 'lower') return s.toLowerCase();
  return s;
}

const pad2 = (n: number) => (n < 10 ? '0' + n : String(n));

export function hour12(h: number): number {
  const x = h % 12;
  return x === 0 ? 12 : x;
}

export function formatTime(el: Pick<TimeEl, 'part' | 'sep' | 'lead' | 'case'>, env: Env): string {
  const h = env.is24 ? env.hour : hour12(env.hour);
  const hs = el.lead ? pad2(h) : String(h);
  let s: string;
  switch (el.part) {
    case 'h': s = hs; break;
    case 'm': s = pad2(env.min); break;
    case 's': s = pad2(env.sec); break;
    case 'ampm': s = env.hour < 12 ? 'AM' : 'PM'; break;
    default: s = hs + el.sep + pad2(env.min);
  }
  return applyCase(s, el.case);
}

// Date format tokens. Codes are shared with the engine.
export const DATE_TOKENS: Record<string, number> = {
  yyyy: 9, mmmm: 7, dddd: 3, mmm: 6, ddd: 2, yy: 8, mm: 5, dd: 1, m: 4, d: 0,
};
const TOKEN_ORDER = ['yyyy', 'mmmm', 'dddd', 'mmm', 'ddd', 'yy', 'mm', 'dd', 'm', 'd'];

/** Split a date format into token codes (numbers) and literal strings. */
export function parseDateFormat(fmt: string): (number | string)[] {
  const out: (number | string)[] = [];
  let lit = '';
  let i = 0;
  while (i < fmt.length) {
    const tok = TOKEN_ORDER.find((t) => fmt.startsWith(t, i));
    if (tok) {
      if (lit) out.push(lit), (lit = '');
      out.push(DATE_TOKENS[tok]);
      i += tok.length;
    } else {
      lit += fmt[i++];
    }
  }
  if (lit) out.push(lit);
  return out;
}

export function dateToken(code: number, env: Env): string {
  switch (code) {
    case 0: return String(env.day);
    case 1: return pad2(env.day);
    case 2: return DAY_NAMES[env.dow].slice(0, 3);
    case 3: return DAY_NAMES[env.dow];
    case 4: return String(env.month);
    case 5: return pad2(env.month);
    case 6: return MONTH_NAMES[env.month - 1].slice(0, 3);
    case 7: return MONTH_NAMES[env.month - 1];
    case 8: return pad2(env.year % 100);
    case 9: return String(env.year);
  }
  return '';
}

export function formatDate(el: Pick<DateEl, 'format' | 'case'>, env: Env): string {
  const s = parseDateFormat(el.format).map((p) => (typeof p === 'number' ? dateToken(p, env) : p)).join('');
  return applyCase(s, el.case);
}

// ---------- data values ----------

const M_PER_MI = 1609.344;

/** Round half away from zero, like Monkey C's Math.round. */
export function roundHalf(x: number): number {
  return x < 0 ? -Math.round(-x) : Math.round(x);
}

/** One decimal, like Monkey C's format("%.1f"). */
export function fixed1(x: number): string {
  const r = roundHalf(x * 10);
  const sign = r < 0 ? '-' : '';
  const a = Math.abs(r);
  return `${sign}${Math.floor(a / 10)}.${a % 10}`;
}

function commas(n: number): string {
  const neg = n < 0;
  let s = String(Math.abs(n));
  let out = '';
  while (s.length > 3) {
    out = ',' + s.slice(-3) + out;
    s = s.slice(0, -3);
  }
  return (neg ? '-' : '') + s + out;
}

function countFmt(n: number, fmt: DataEl['fmt']): string {
  const i = Math.floor(n);
  if (fmt === 'short' && i >= 1000) return i >= 100000 ? Math.floor(i / 1000) + 'k' : fixed1(i / 1000) + 'k';
  if (fmt === 'commas') return commas(i);
  return String(i);
}

export function timeOfDay(secs: number, is24: boolean): string {
  const h = Math.floor(secs / 3600) % 24;
  const m = Math.floor(secs / 60) % 60;
  return is24 ? pad2(h) + ':' + pad2(m) : hour12(h) + ':' + pad2(m);
}

export function duration(secs: number): string {
  const s = Math.floor(secs);
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  const ss = s % 60;
  return h > 0 ? `${h}:${pad2(m)}:${pad2(ss)}` : `${m}:${pad2(ss)}`;
}

function distance(m: number, metric: boolean): string {
  const v = metric ? m / 1000 : m / M_PER_MI;
  return v >= 100 ? String(roundHalf(v)) : fixed1(v);
}

function temp(c: number, metric: boolean): number {
  return roundHalf(metric ? c : c * 9 / 5 + 32);
}

/** The unit text shown after a value, for this field and unit system. */
export function unitText(field: FieldId, metric: boolean): string {
  const f = FIELD_BY_ID[field];
  if (!f.unit) return '';
  const u = !metric && f.unitImperial ? f.unitImperial : f.unit;
  return u === '%' || u === '°' || u === 'h' || u === 'd' ? u : ' ' + u;
}

/** Format a raw value (canonical units) as text for a data element. */
export function formatValue(
  field: FieldId,
  value: number | string | null | undefined,
  opts: { fmt?: DataEl['fmt']; unit?: boolean; metric: boolean; is24: boolean },
): string {
  if (value === null || value === undefined || value === '') return '--';
  const f = FIELD_BY_ID[field];
  let s: string;
  if (typeof value === 'string') {
    s = value;
  } else {
    switch (f.kind) {
      case 'count': s = countFmt(value, opts.fmt ?? 'plain'); break;
      case 'distance': s = distance(value, opts.metric); break;
      case 'temp': s = String(temp(value, opts.metric)); break;
      case 'highLow': s = temp(value, opts.metric) + '°/' + temp(value - 8, opts.metric) + '°'; break;
      case 'timeOfDay': s = timeOfDay(value, opts.is24); break;
      case 'duration': s = duration(value); break;
      case 'hours': s = String(Math.floor((value + 59) / 60)); break;
      case 'altitude': s = String(roundHalf(opts.metric ? value : value * 3.28084)); break;
      case 'pressure': s = String(roundHalf(value / 100)); break;
      case 'condition': s = WEATHER_GROUPS[Math.max(0, Math.min(8, Math.floor(value)))].name; break;
      default: s = String(roundHalf(value));
    }
  }
  if (opts.unit && f.kind !== 'highLow' && f.kind !== 'condition' && f.kind !== 'string') s += unitText(field, opts.metric);
  return s;
}

export function formatData(el: DataEl, value: number | string | null | undefined, env: Env): string {
  const s = formatValue(el.field, value, { fmt: el.fmt, unit: el.unit, metric: env.metric, is24: env.is24 });
  return applyCase(el.prefix + s + el.suffix, el.case);
}

/** Value in display units for color rules (km/mi, hours, °, minutes…). Null when not numeric. */
export function ruleValue(field: FieldId, value: number | string | null | undefined, metric: boolean): number | null {
  if (typeof value !== 'number') return null;
  const f = FIELD_BY_ID[field];
  switch (f.kind) {
    case 'distance': return metric ? value / 1000 : value / M_PER_MI;
    case 'hours': return value / 60;
    case 'temp': case 'highLow': return metric ? value : value * 9 / 5 + 32;
    case 'timeOfDay': return value / 3600;
    case 'duration': return value / 60;
    case 'pressure': return value / 100;
    case 'altitude': return metric ? value : value * 3.28084;
    default: return value;
  }
}

/** Every character a data field can print, so the bitmap font includes them. */
export function fieldGlyphs(field: FieldId): string {
  const f = FIELD_BY_ID[field];
  const digits = '0123456789-';
  switch (f.kind) {
    case 'string': return ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]_abcdefghijklmnopqrstuvwxyz';
    case 'condition': return WEATHER_GROUPS.map((g) => g.name + g.name.toUpperCase() + g.name.toLowerCase()).join('');
    case 'count': return digits + ',.k';
    case 'distance': return digits + '.';
    case 'timeOfDay': case 'duration': return digits + ':';
    case 'highLow': return digits + '°/';
    default: return digits + '.';
  }
}
