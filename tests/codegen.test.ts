import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { appName, designMc, exportProject, glyphsFor, jungle, manifestXml, mcString, plan, slug } from '../src/core/codegen';
import { createDesign, createElement, normalizeDesign } from '../src/core/schema';
import { exportAssets, useNodePlatform } from '../scripts/node-platform';

const tpl = (n: string) => normalizeDesign(JSON.parse(readFileSync(join(__dirname, '../templates', n + '.json'), 'utf8'))).design;

describe('plan', () => {
  it('shares one bitmap font per font + size + spacing, with the union of glyphs', () => {
    const d = createDesign({
      elements: [
        createElement('time', { font: 'bebas', size: 200 }),
        createElement('text', { font: 'bebas', size: 200, text: 'Go!' }),
        createElement('text', { font: 'bebas', size: 100, text: 'x' }),
      ],
    });
    const p = plan(d);
    expect(p.fonts).toHaveLength(2);
    const big = p.fonts[0];
    for (const ch of '0123456789:Go!') expect(big.chars.has(ch)).toBe(true);
  });

  it('collects fields, strings, rules and date formats', () => {
    const p = plan(tpl('tempo'));
    expect(p.fields).toEqual([1, 2, 9, 24]);
    expect(p.dateFormats).toEqual([[2, ' ', 0]]);
    expect(p.rules[0]).toEqual([2, -1, 0xffff00]); // steps goal comes from the watch
    expect(p.strings).toContain(' km');
    expect(p.hasSeconds).toBe(false);
  });

  it('skips hidden elements and empty images', () => {
    const d = createDesign({ elements: [createElement('text', { hidden: true }), createElement('image', { src: '' })] });
    expect(plan(d).elements).toHaveLength(0);
  });

  it('includes unit glyphs for both unit systems', () => {
    const g = glyphsFor(createElement('data', { field: 'weeklyRun', unit: true }));
    for (const ch of 'kmi.0123456789') expect(g).toContain(ch);
  });

  it('includes day and month names for name tokens', () => {
    const g = glyphsFor(createElement('date', { format: 'ddd mmm', case: 'upper' }));
    for (const ch of 'MONTUEWEDTHUFRISATSUNJANFEBDEC') expect(g).toContain(ch);
  });
});

describe('Monkey C output', () => {
  it('escapes strings', () => {
    expect(mcString('say "hi" \\o/')).toBe('"say \\"hi\\" \\\\o/"');
  });
  it('generates Design.mc with the expected constants', () => {
    const d = tpl('classic');
    const mc = designMc(d, plan(d));
    expect(mc).toContain('module Design {');
    expect(mc).toMatch(/const E = \[\n {8}\[13, 500, 500, 0, 0x555555/);
    expect(mc).toContain('function fonts() as Array');
    expect(mc).toContain('Rez.Fonts.F0');
    expect(mc).toContain('const HAS_SECONDS = true;');
  });
  it('lists products in the manifest and size resources in the jungle', () => {
    const d = createDesign({ name: 'A & B' });
    const m = manifestXml(d, ['fr265', 'fr255']);
    expect(m).toContain('<iq:product id="fr265"/>');
    expect(m).toContain('type="watchface"');
    expect(m).toContain('minApiLevel="4.2.0"');
    expect(m).toMatch(/id="[0-9a-f]{32}"/);
    const j = jungle(['fr265', 'fr255', 'fr955']);
    expect(j).toContain('fr265.resourcePath = $(fr265.resourcePath);resources-416');
    expect(j).toContain('fr955.resourcePath = $(fr955.resourcePath);resources-260');
  });
  it('makes safe names', () => {
    expect(slug('Mi Reloj: ñandú!')).toBe('Mi-Reloj-nandu');
    expect(appName('race day')).toBe('RaceDay');
    expect(appName('5k')).toBe('Face5k');
  });
});

describe('exportProject', () => {
  beforeAll(() => useNodePlatform());
  it('writes a complete Connect IQ project', async () => {
    const files = await exportProject(tpl('summit'), ['fr265', 'fr255', 'fenix7'], exportAssets());
    const names = Object.keys(files);
    for (const f of [
      'Summit/manifest.xml', 'Summit/monkey.jungle', 'Summit/source/Design.mc', 'Summit/source/DialedView.mc',
      'Summit/build.sh', 'Summit/build.ps1', 'Summit/INSTALL.md', 'Summit/design.dialed.json',
      'Summit/resources/drawables/launcher.png', 'Summit/resources/drawables/grid.png',
      'Summit/resources-416/fonts/fonts.xml', 'Summit/resources-260/fonts/f0.fnt', 'Summit/resources-260/images/i0.png',
    ]) expect(names).toContain(f);
    expect(names.some((n) => n.includes('resources-218'))).toBe(false);
    const fnt = files['Summit/resources-416/fonts/f0.fnt'] as string;
    expect(fnt).toMatch(/^info face=/);
    expect(fnt).toMatch(/common lineHeight=\d+ base=\d+/);
    expect(files['Summit/build.sh']).toContain('APP="Summit"');
    expect(files['Summit/build.sh']).toContain('PRODUCTS="fr265 fr255 fenix7"');
    const png = files['Summit/resources-260/images/i0.png'] as Uint8Array;
    expect([...png.slice(1, 4)].map((c) => String.fromCharCode(c)).join('')).toBe('PNG');
  }, 30000);
});
