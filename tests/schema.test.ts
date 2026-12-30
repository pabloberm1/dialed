import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createDesign, createElement, DEFAULTS, normalizeDesign, normColor, type ElementType } from '../src/core/schema';

const ROOT = join(__dirname, '..');

describe('normalizeDesign', () => {
  it('fills defaults for a minimal design', () => {
    const { design, warnings } = normalizeDesign({ name: 'X', elements: [{ type: 'time' }] });
    expect(warnings).toEqual([]);
    expect(design.v).toBe(1);
    expect(design.bg.color).toBe('#000000');
    expect(design.settings).toEqual({ hour12: 'system', units: 'system', aodShift: true, aodGrid: false, lowPowerSeconds: false });
    const t = design.elements[0];
    expect(t).toMatchObject({ type: 'time', x: 500, y: 500, part: 'hm', sep: ':', aod: 'show' });
    expect(t.id).toMatch(/^time-/);
  });

  it('drops unknown element types and says so', () => {
    const { design, warnings } = normalizeDesign({ elements: [{ type: 'hologram' }, { type: 'text', text: 'hi' }] });
    expect(design.elements).toHaveLength(1);
    expect(warnings[0]).toMatch(/unknown type "hologram"/);
  });

  it('replaces unknown fonts and fields with defaults, with warnings', () => {
    const { design, warnings } = normalizeDesign({ elements: [{ type: 'data', field: 'mood', font: 'comic-sans' }] });
    const d = design.elements[0] as { field: string; font: string };
    expect(d.field).toBe('heartRate');
    expect(d.font).toBe('barlowc-semibold');
    expect(warnings).toHaveLength(2);
  });

  it('clamps numbers and rejects bad colors', () => {
    const { design } = normalizeDesign({ elements: [{ type: 'text', size: 99999, x: 'nope', color: 'red' }] });
    const t = design.elements[0] as { size: number; x: number; color: string };
    expect(t.size).toBe(600);
    expect(t.x).toBe(500);
    expect(t.color).toBe('#ffffff');
  });

  it('expands 3-digit colors and lowercases', () => {
    expect(normColor('#F0A', '#000000')).toBe('#ff00aa');
    expect(normColor('#ABCDEF', '#000000')).toBe('#abcdef');
    expect(normColor('javascript:alert(1)', '#000000')).toBe('#000000');
  });

  it('keeps rules and gauge goals, drops junk rules', () => {
    const { design } = normalizeDesign({
      elements: [{ type: 'gaugeArc', field: 'weeklyRun', goal: 40000, rules: [{ when: 'goal', color: '#ff0' }, null, { when: 'below', value: '20', color: 'x' }] }],
    });
    const g = design.elements[0] as { goal: number; rules: unknown[] };
    expect(g.goal).toBe(40000);
    expect(g.rules).toEqual([{ when: 'goal', color: '#ffff00' }, { when: 'below', value: 20, color: '#ff5a4e' }]);
  });

  it('dedupes ids', () => {
    const { design } = normalizeDesign({ elements: [{ type: 'text', id: 'a' }, { type: 'text', id: 'a' }] });
    expect(new Set(design.elements.map((e) => e.id)).size).toBe(2);
  });

  it('only accepts data: URLs for images', () => {
    const { design } = normalizeDesign({ bg: { image: 'https://evil.example/x.png' }, elements: [{ type: 'image', src: 'file:///etc/passwd' }] });
    expect(design.bg.image).toBeUndefined();
    expect((design.elements[0] as { src: string }).src).toBe('');
  });

  it('is idempotent', () => {
    const once = normalizeDesign({ name: 'Y', elements: Object.keys(DEFAULTS).map((type) => ({ type })) }).design;
    const twice = normalizeDesign(JSON.parse(JSON.stringify(once))).design;
    expect(twice).toEqual(once);
  });

  it('creates every element type', () => {
    for (const t of Object.keys(DEFAULTS) as ElementType[]) expect(createElement(t).type).toBe(t);
    expect(createDesign().elements).toEqual([]);
  });
});

describe('templates', () => {
  const files = readdirSync(join(ROOT, 'templates')).filter((f) => f.endsWith('.json'));
  it('has at least 8 templates', () => expect(files.length).toBeGreaterThanOrEqual(8));
  for (const f of files) {
    it(`${f} is valid and needs no fixes`, () => {
      const raw = JSON.parse(readFileSync(join(ROOT, 'templates', f), 'utf8'));
      const { design, warnings } = normalizeDesign(raw);
      expect(warnings).toEqual([]);
      expect(design.name).toBeTruthy();
      expect(design.elements.length).toBeGreaterThan(0);
      expect(design.elements.some((e) => e.type === 'time' || e.type === 'hands')).toBe(true);
      expect(design.elements.some((e) => e.aod !== 'hide')).toBe(true);
    });
  }
});
