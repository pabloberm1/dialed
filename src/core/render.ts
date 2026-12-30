// The preview renderer. It mirrors the Monkey C engine (engine/source/DialedView.mc) step by
// step: same coordinate rounding, same draw order, same glyph atlases, same always-on rules.
// If you change one, change the other (CONTRIBUTING.md explains how to check both).

import { measure, type FontAtlas } from './atlas';
import { getPlatform, type Ctx, type ImageLike } from './canvas';
import type { Device } from './devices';
import { FIELD_BY_ID, SAMPLE_DEVICE_GOALS, WEATHER_GROUPS, type FieldId, type SampleData } from './fields';
import { formatData, formatDate, formatTime, ruleValue, type Env } from './format';
import { iconChar } from './icons';
import { dimHex, quantizeMip } from './palette';
import { boundField, type Design, type Element, type GaugeArcEl, type GaugeBarEl, type GaugeDotsEl, type HandsEl } from './schema';

export interface AtlasSource {
  text(font: string, px: number, trackPx: number, s: string): FontAtlas | null;
  icon(px: number, weight: number, solid: boolean, iconId: string): FontAtlas | null;
}

export interface Frame {
  device: Device;
  env: Env;
  samples: SampleData;
  lowPower: boolean;
  atlases: AtlasSource;
  /** Pre-scaled bitmaps by element id, plus '__bg' for the background. */
  images?: Map<string, ImageLike>;
  deviceGoals?: Partial<Record<FieldId, number>>;
}

export interface Rect { x: number; y: number; w: number; h: number }

export interface RenderResult {
  bounds: Map<string, Rect>;
  /** Share of screen pixels lit, 0..1 (only computed in AMOLED always-on). */
  lit?: number;
  missing: boolean; // some atlas wasn't ready yet
}

// ---------- shared math (mirrors DialedView.mc) ----------

export const unit = (v: number, w: number) => Math.floor((v * w) / 1000 + 0.5);
export const unitMin1 = (v: number, w: number) => Math.max(1, unit(v, w));
export const fontPx = (size: number, w: number) => Math.max(6, unit(size, w));

/** Always-on burn-in shift for this minute: cycles through 9 positions. */
export function aodOffset(minute: number, w: number): [number, number] {
  const k = Math.max(2, Math.floor(w / 104));
  const seq: [number, number][] = [[0, 0], [k, 0], [k, k], [0, k], [-k, k], [-k, 0], [-k, -k], [0, -k], [k, -k]];
  return seq[minute % 9];
}

export function goalFor(el: GaugeArcEl | GaugeBarEl | GaugeDotsEl, deviceGoals: Partial<Record<FieldId, number>>): number {
  if (el.goal && el.goal > 0) return el.goal;
  const f = FIELD_BY_ID[el.field];
  if (f.goal === 'device') return deviceGoals[el.field] ?? 1;
  return typeof f.goal === 'number' ? f.goal : 100;
}

export function ratioOf(value: number | string | null | undefined, goal: number): number {
  if (typeof value !== 'number' || goal <= 0) return 0;
  return Math.max(0, Math.min(1, value / goal));
}

/** Resolve a field's value from sample data the same way the engine resolves live data. */
export function valueOf(field: FieldId, samples: SampleData, env: Env): number | string | null {
  if (field === 'nextSun') {
    const now = env.hour * 3600 + env.min * 60;
    const rise = samples.sunrise as number | null;
    const set = samples.sunset as number | null;
    if (rise == null || set == null) return null;
    return now >= rise && now < set ? set : rise;
  }
  const v = samples[field];
  return v === undefined ? null : v;
}

// ---------- rendering ----------

export function render(ctx: Ctx, design: Design, frame: Frame): RenderResult {
  const { device, env, lowPower } = frame;
  const W = device.size;
  const aod = lowPower && device.display === 'amoled';
  const goals = { ...SAMPLE_DEVICE_GOALS, ...frame.deviceGoals };
  const bounds = new Map<string, Rect>();
  let missing = false;
  const [ox, oy] = aod && design.settings.aodShift ? aodOffset(env.min, W) : [0, 0];
  const P = (v: number) => unit(v, W);
  const X = (v: number) => unit(v, W) + ox;
  const Y = (v: number) => unit(v, W) + oy;

  ctx.save();
  ctx.clearRect(0, 0, W, W);
  ctx.fillStyle = aod ? '#000000' : design.bg.color;
  ctx.fillRect(0, 0, W, W);
  const bgImg = frame.images?.get('__bg');
  if (!aod && design.bg.image && bgImg) ctx.drawImage(bgImg, 0, 0, W, W);

  const showSeconds = !lowPower || (device.display === 'mip' && design.settings.lowPowerSeconds);

  for (const el of design.elements) {
    if (el.hidden) continue;
    if (aod && el.aod === 'hide') continue;
    if (!showSeconds && el.type === 'time' && el.part === 's') continue;
    let color = ruleColor(el, frame, goals);
    if (aod && el.aod === 'dim') color = dimHex(color);
    const col = (c: string) => (aod && el.aod === 'dim' ? dimHex(c) : c);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineCap = 'butt';

    switch (el.type) {
      case 'time':
      case 'date':
      case 'text':
      case 'data': {
        const px = fontPx(el.size, W);
        const tr = Math.round((el.tracking * W) / 1000);
        const s =
          el.type === 'time' ? formatTime(el, env)
          : el.type === 'date' ? formatDate(el, env)
          : el.type === 'text' ? (el.case === 'upper' ? el.text.toUpperCase() : el.case === 'lower' ? el.text.toLowerCase() : el.text)
          : formatData(el, valueOf(el.field, frame.samples, env), env);
        const atlas = frame.atlases.text(el.font, px, tr, s);
        if (!atlas) { missing = true; break; }
        bounds.set(el.id, drawText(ctx, atlas, X(el.x), Y(el.y), s, el.align, color));
        break;
      }
      case 'icon': {
        const px = fontPx(el.size, W);
        const id = el.icon === 'weather' ? weatherIcon(frame.samples.weather) : el.icon;
        const atlas = frame.atlases.icon(px, el.weight, el.solid, id);
        if (!atlas) { missing = true; break; }
        bounds.set(el.id, drawText(ctx, atlas, X(el.x), Y(el.y), iconChar(id), 'center', color));
        break;
      }
      case 'circle': {
        const r = P(el.r);
        ctx.beginPath();
        ctx.arc(X(el.x), Y(el.y), r, 0, Math.PI * 2);
        if (el.stroke > 0) { ctx.lineWidth = unitMin1(el.stroke, W); ctx.stroke(); } else ctx.fill();
        bounds.set(el.id, { x: X(el.x) - r, y: Y(el.y) - r, w: 2 * r, h: 2 * r });
        break;
      }
      case 'arc': {
        const r = P(el.r);
        arc(ctx, X(el.x), Y(el.y), r, el.start, el.end, unitMin1(el.width, W), el.cap);
        bounds.set(el.id, arcBounds(X(el.x), Y(el.y), r, unitMin1(el.width, W)));
        break;
      }
      case 'rect': {
        const w = P(el.w), h = P(el.h);
        const x = X(el.x) - Math.floor(w / 2), y = Y(el.y) - Math.floor(h / 2);
        roundRect(ctx, x, y, w, h, Math.min(P(el.radius), Math.floor(Math.min(w, h) / 2)));
        if (el.stroke > 0) { ctx.lineWidth = unitMin1(el.stroke, W); ctx.stroke(); } else ctx.fill();
        bounds.set(el.id, { x, y, w, h });
        break;
      }
      case 'line': {
        const lw = unitMin1(el.width, W);
        ctx.lineWidth = lw;
        ctx.lineCap = el.cap === 'round' ? 'round' : 'butt';
        ctx.beginPath();
        ctx.moveTo(X(el.x), Y(el.y));
        ctx.lineTo(X(el.x2), Y(el.y2));
        ctx.stroke();
        const x0 = Math.min(X(el.x), X(el.x2)), y0 = Math.min(Y(el.y), Y(el.y2));
        bounds.set(el.id, { x: x0 - lw, y: y0 - lw, w: Math.abs(X(el.x2) - X(el.x)) + 2 * lw, h: Math.abs(Y(el.y2) - Y(el.y)) + 2 * lw });
        break;
      }
      case 'gaugeArc': {
        const ratio = ratioOf(valueOf(el.field, frame.samples, env), goalFor(el, goals));
        const r = P(el.r), lw = unitMin1(el.width, W), cx = X(el.x), cy = Y(el.y);
        const span = el.end - el.start;
        if (el.segments <= 1) {
          if (el.track) { ctx.strokeStyle = col(el.track); arc(ctx, cx, cy, r, el.start, el.end, lw, el.cap); }
          if (ratio > 0) { ctx.strokeStyle = color; arc(ctx, cx, cy, r, el.start, el.start + span * ratio, lw, el.cap); }
        } else {
          const n = el.segments;
          const seg = (span - el.gap * (n - 1)) / n;
          const lit = litCount(ratio, n);
          for (let i = 0; i < n; i++) {
            const a0 = el.start + i * (seg + el.gap);
            if (i >= lit && !el.track) continue;
            ctx.strokeStyle = i < lit ? color : col(el.track!);
            arc(ctx, cx, cy, r, a0, a0 + seg, lw, el.cap);
          }
        }
        bounds.set(el.id, arcBounds(cx, cy, r, lw));
        break;
      }
      case 'gaugeBar': {
        const ratio = ratioOf(valueOf(el.field, frame.samples, env), goalFor(el, goals));
        const w = P(el.w), h = P(el.h);
        const x = X(el.x) - Math.floor(w / 2), y = Y(el.y) - Math.floor(h / 2);
        const rad = Math.min(P(el.radius), Math.floor(Math.min(w, h) / 2));
        const n = el.segments;
        if (n <= 1) {
          if (el.track) { ctx.fillStyle = col(el.track); roundRect(ctx, x, y, w, h, rad); ctx.fill(); }
          if (ratio > 0) {
            ctx.fillStyle = color;
            if (el.vertical) {
              const fh = Math.max(Math.floor(h * ratio), Math.min(h, 2 * rad));
              roundRect(ctx, x, y + h - fh, w, fh, rad);
            } else {
              const fw = Math.max(Math.floor(w * ratio), Math.min(w, 2 * rad));
              roundRect(ctx, x, y, fw, h, rad);
            }
            ctx.fill();
          }
        } else {
          const gap = P(el.gap);
          const lit = litCount(ratio, n);
          const len = el.vertical ? h : w;
          const seg = Math.floor((len - gap * (n - 1)) / n);
          for (let i = 0; i < n; i++) {
            if (i >= lit && !el.track) continue;
            ctx.fillStyle = i < lit ? color : col(el.track!);
            const o = i * (seg + gap);
            if (el.vertical) roundRect(ctx, x, y + h - o - seg, w, seg, rad);
            else roundRect(ctx, x + o, y, seg, h, rad);
            ctx.fill();
          }
        }
        bounds.set(el.id, { x, y, w, h });
        break;
      }
      case 'gaugeDots': {
        const ratio = ratioOf(valueOf(el.field, frame.samples, env), goalFor(el, goals));
        const n = el.segments;
        const lit = litCount(ratio, n);
        const sp = P(el.spacing), r = unitMin1(el.dot, W);
        const x0 = X(el.x) - Math.floor((sp * (n - 1)) / 2);
        for (let i = 0; i < n; i++) {
          if (i >= lit && !el.track) continue;
          ctx.fillStyle = i < lit ? color : col(el.track!);
          shape(ctx, el.shape, x0 + i * sp, Y(el.y), r);
        }
        bounds.set(el.id, { x: x0 - r, y: Y(el.y) - r, w: sp * (n - 1) + 2 * r, h: 2 * r });
        break;
      }
      case 'ticks': {
        const cx = X(el.x), cy = Y(el.y), r = P(el.r);
        for (let i = 0; i < el.count; i++) {
          const major = el.major > 0 && i % el.major === 0;
          ctx.fillStyle = major ? col(el.majorColor) : color;
          const len = P(major ? el.majorLength : el.length);
          const lw = unitMin1(major ? el.majorWidth : el.width, W);
          quad(ctx, cx, cy, (i * 360) / el.count, r - len, r, lw, lw);
        }
        bounds.set(el.id, { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r });
        break;
      }
      case 'hands': {
        drawHands(ctx, el, X(el.x), Y(el.y), env, W, showSeconds, col);
        const r = P(el.minuteLength);
        bounds.set(el.id, { x: X(el.x) - r, y: Y(el.y) - r, w: 2 * r, h: 2 * r });
        break;
      }
      case 'image': {
        const w = P(el.w), h = P(el.h);
        const x = X(el.x) - Math.floor(w / 2), y = Y(el.y) - Math.floor(h / 2);
        const img = frame.images?.get(el.id);
        if (img) ctx.drawImage(img, x, y, w, h);
        else if (el.src) missing = true;
        bounds.set(el.id, { x, y, w, h });
        break;
      }
    }
  }
  ctx.restore();

  let lit: number | undefined;
  if (aod || device.display === 'mip') {
    const img = ctx.getImageData(0, 0, W, W);
    const d = img.data;
    if (aod && design.settings.aodGrid) {
      const phase = env.min % 2;
      for (let y = 0; y < W; y++) for (let x = (y + phase) % 2; x < W; x += 2) {
        const i = (y * W + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = 0;
      }
    }
    if (device.display === 'mip') quantizeMip(d);
    if (aod) lit = litShare(d, W);
    ctx.putImageData(img, 0, 0);
  }
  return { bounds, lit, missing };
}

/**
 * Average screen luminance inside the round screen, 0..1 (like the simulator's "Luminance Usage").
 * Garmin blanks always-on screens that go over 10%.
 */
export function litShare(d: Uint8ClampedArray, W: number): number {
  let sum = 0, total = 0;
  const r2 = (W / 2) ** 2;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    if ((x - W / 2 + 0.5) ** 2 + (y - W / 2 + 0.5) ** 2 > r2) continue;
    total++;
    const i = (y * W + x) * 4;
    sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  }
  return total ? sum / 255 / total : 0;
}

export function litCount(ratio: number, n: number): number {
  return Math.floor(ratio * n + 1e-6);
}

function weatherIcon(v: number | string | null): string {
  const g = typeof v === 'number' ? Math.max(0, Math.min(8, Math.floor(v))) : 8;
  return WEATHER_GROUPS[g].icon;
}

function ruleColor(el: Element, frame: Frame, goals: Partial<Record<FieldId, number>>): string {
  if (!el.rules?.length) return el.color;
  const field = boundField(el);
  if (!field) return el.color;
  const raw = valueOf(field, frame.samples, frame.env);
  const v = ruleValue(field, raw, frame.env.metric);
  for (const r of el.rules) {
    if (r.when === 'goal') {
      const g = el.type === 'gaugeArc' || el.type === 'gaugeBar' || el.type === 'gaugeDots'
        ? goalFor(el, goals)
        : goalFor({ field, goal: undefined } as GaugeBarEl, goals);
      if (typeof raw === 'number' && raw >= g) return r.color;
    } else if (v !== null && r.value !== undefined) {
      if (r.when === 'below' && v < r.value) return r.color;
      if (r.when === 'above' && v > r.value) return r.color;
    }
  }
  return el.color;
}

/** Draw a string from a glyph atlas, vertically centered on y. Returns its box. */
export function drawText(ctx: Ctx, atlas: FontAtlas, x: number, y: number, s: string, align: 'left' | 'center' | 'right', color: string): Rect {
  const w = measure(atlas, s);
  let x0 = align === 'center' ? x - Math.floor(w / 2) : align === 'right' ? x - w : x;
  const top = y - Math.floor(atlas.lineHeight / 2);
  const tinted = tint(atlas, color);
  const box = { x: x0, y: top, w, h: atlas.lineHeight };
  for (const ch of s) {
    const g = atlas.glyphs.get(ch.codePointAt(0)!);
    if (!g) continue;
    if (g.w > 0) ctx.drawImage(tinted, g.x, g.y, g.w, g.h, x0 + g.xo, top + g.yo, g.w, g.h);
    x0 += g.adv;
  }
  return box;
}

const tintCache = new WeakMap<FontAtlas, Map<string, CanvasImageSource>>();
function tint(atlas: FontAtlas, color: string): CanvasImageSource {
  let m = tintCache.get(atlas);
  if (!m) tintCache.set(atlas, (m = new Map()));
  let c = m.get(color);
  if (!c) {
    const src = atlas.canvas;
    const canvas = getPlatform().createCanvas(src.width, src.height);
    const t = canvas.getContext('2d') as Ctx;
    t.drawImage(src as unknown as CanvasImageSource, 0, 0);
    t.globalCompositeOperation = 'source-in';
    t.fillStyle = color;
    t.fillRect(0, 0, src.width, src.height);
    c = canvas as CanvasImageSource;
    m.set(color, c);
  }
  return c;
}

const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;

export function arc(ctx: Ctx, cx: number, cy: number, r: number, start: number, end: number, lw: number, cap: 'round' | 'butt'): void {
  ctx.lineWidth = lw;
  ctx.lineCap = cap === 'round' ? 'round' : 'butt';
  ctx.beginPath();
  if (end - start >= 360) ctx.arc(cx, cy, r, 0, Math.PI * 2);
  else ctx.arc(cx, cy, r, rad(start), rad(end), end < start);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

function arcBounds(cx: number, cy: number, r: number, lw: number): Rect {
  const R = r + Math.ceil(lw / 2);
  return { x: cx - R, y: cy - R, w: 2 * R, h: 2 * R };
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  if (r <= 0) { ctx.rect(x, y, w, h); return; }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A filled quad along a radius: from r0 to r1 at angle deg (clockwise from 12), w0/w1 widths. */
export function quad(ctx: Ctx, cx: number, cy: number, deg: number, r0: number, r1: number, w0: number, w1: number): void {
  ctx.beginPath();
  for (const [x, y] of quadPoints(cx, cy, deg, r0, r1, w0, w1)) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
}

/** Same math as DialedView.mc quadPts(). */
export function quadPoints(cx: number, cy: number, deg: number, r0: number, r1: number, w0: number, w1: number): [number, number][] {
  const a = (deg * Math.PI) / 180;
  const s = Math.sin(a), c = Math.cos(a);
  const pt = (along: number, across: number): [number, number] => [cx + along * s + across * c, cy - along * c + across * s];
  return [pt(r0, -w0 / 2), pt(r1, -w1 / 2), pt(r1, w1 / 2), pt(r0, w0 / 2)];
}

function shape(ctx: Ctx, kind: 'dot' | 'star' | 'square', x: number, y: number, r: number): void {
  ctx.beginPath();
  if (kind === 'dot') ctx.arc(x, y, r, 0, Math.PI * 2);
  else if (kind === 'square') ctx.rect(x - r, y - r, 2 * r, 2 * r);
  else for (const [px, py] of starPoints(x, y, r)) ctx.lineTo(px, py);
  ctx.closePath();
  ctx.fill();
}

export function starPoints(x: number, y: number, r: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.45;
    const a = (i * 36 * Math.PI) / 180;
    pts.push([x + rr * Math.sin(a), y - rr * Math.cos(a)]);
  }
  return pts;
}

export function handAngles(env: Env): { h: number; m: number; s: number } {
  return { h: ((env.hour % 12) + env.min / 60) * 30, m: env.min * 6, s: env.sec * 6 };
}

/** Hand shape per style: [r0 (tail, negative), r1 (tip), base width factor, tip width factor]. */
export function handShape(style: HandsEl['style'], len: number, w: number): [number, number, number, number] {
  if (style === 'stick') return [-Math.floor(len / 10), len, w, w];
  if (style === 'needle') return [-Math.floor((len * 15) / 100), len, w, 1];
  return [0, len, w, Math.max(1, Math.floor(w / 2))];
}

function drawHands(ctx: Ctx, el: HandsEl, cx: number, cy: number, env: Env, W: number, seconds: boolean, col: (c: string) => string): void {
  const a = handAngles(env);
  const P = (v: number) => unit(v, W);
  const hs = handShape(el.style, P(el.hourLength), unitMin1(el.hourWidth, W));
  quad(ctx, cx, cy, a.h, hs[0], hs[1], hs[2], hs[3]);
  ctx.fillStyle = col(el.minuteColor);
  const ms = handShape(el.style, P(el.minuteLength), unitMin1(el.minuteWidth, W));
  quad(ctx, cx, cy, a.m, ms[0], ms[1], ms[2], ms[3]);
  if (seconds && el.seconds) {
    ctx.fillStyle = col(el.secondColor);
    const L = P(el.secondLength);
    const sw = unitMin1(el.secondWidth, W);
    quad(ctx, cx, cy, a.s, -Math.floor(L / 5), L, sw, sw);
  }
  if (el.center > 0) {
    ctx.fillStyle = col(el.centerColor);
    ctx.beginPath();
    ctx.arc(cx, cy, unitMin1(el.center, W), 0, Math.PI * 2);
    ctx.fill();
  }
}
