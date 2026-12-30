// Hostile and corrupted input: designs from links, imports, AI output and old saves must
// normalize into something every renderer and the exporter can handle, never throw.
import { describe, expect, it } from 'vitest';
import { normalizeDesign } from '../src/core/schema';
import { isFieldId } from '../src/core/fields';
import { getFont } from '../src/core/fonts';
import { getDevice } from '../src/core/devices';
import { plan, designMc } from '../src/core/codegen';

const PROTO_KEYS = ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf'];

describe('prototype keys are not ids', () => {
  it('rejects them as element types, fields, fonts, icons and devices', () => {
    for (const k of PROTO_KEYS) {
      expect(isFieldId(k)).toBe(false);
      expect(getFont(k).id).not.toBe(undefined);
      expect(getDevice(k).id).toBe('fr265');
      const r = normalizeDesign({ elements: [{ type: k }, { type: 'text', font: k }, { type: 'icon', icon: k }, { type: 'data', field: k }, { type: 'gaugeArc', field: k }, { type: 'text', ruleField: k, rules: [{ when: 'below', value: 1, color: '#ff0000' }] }] });
      expect(r.design.elements.map((e) => e.type)).toEqual(['text', 'icon', 'data', 'gaugeArc', 'text']);
      const [t, ic, da, ga, rf] = r.design.elements as any[];
      expect(t.font).not.toBe(k);
      expect(ic.icon).not.toBe(k);
      expect(da.field).not.toBe(k);
      expect(ga.field).not.toBe(k);
      expect(rf.ruleField).toBeUndefined();
      expect(() => designMc(r.design, plan(r.design))).not.toThrow();
    }
  });
});

// ---------- storage and startup ----------

import { getItem, getJson, isStringArray, setItem, type StoreLike } from '../src/app/storage';
import { BOOT_KEY } from '../src/app/store';
import { boot, bootOk } from '../src/app/boot';
import { Library } from '../src/app/library/library';
import { MemoryKV } from '../src/app/library/db';
import { encodeDesign } from '../src/core/share';
import { createDesign, createElement } from '../src/core/schema';

function memStore(init: Record<string, string> = {}): StoreLike & { data: Record<string, string> } {
  const data = { ...init };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } };
}
const throwing: StoreLike = {
  getItem() { throw new DOMException('insecure', 'SecurityError'); },
  setItem() { throw new DOMException('full', 'QuotaExceededError'); },
  removeItem() { throw new DOMException('insecure', 'SecurityError'); },
};

describe('storage never throws', () => {
  it('reads null and reports failed writes when storage is blocked or full', () => {
    expect(getItem('x', throwing)).toBeNull();
    expect(setItem('x', 'y', throwing)).toBe(false);
    expect(getItem('x', null)).toBeNull();
    expect(setItem('x', 'y', null)).toBe(false);
  });
  it('falls back on corrupt or wrong-shaped JSON', () => {
    const s = memStore({ a: '{bad', b: '"fr265"', c: '[1,2]', d: '["fr265"]' });
    for (const k of ['a', 'b', 'c', 'missing']) expect(getJson(k, isStringArray, ['x'], s)).toEqual(['x']);
    expect(getJson('d', isStringArray, ['x'], s)).toEqual(['fr265']);
  });
});

describe('boot: what opens on load', () => {
  const open = async (s: StoreLike, kv = new MemoryKV()) => Library.open({ kv: Object.assign(kv, { persistent: true }) as never, ls: s, now: () => 1 });
  const good = createDesign({ name: 'Mine', elements: [createElement('time')] });

  it('a first visit gets a starter face; a returning one reopens its last face', async () => {
    const kv = new MemoryKV();
    const s = memStore();
    const lib = await open(s, kv);
    const b = await boot(lib, '', s);
    expect(b.starter).toBeDefined();
    expect(b.tabs).toEqual([b.starter]);
    lib.saveSession({ tabs: b.tabs, active: b.active });
    await lib.flush();
    bootOk(s);
    const again = await boot(await open(s, kv), '', s);
    expect(again.starter).toBeUndefined();
    expect(again.tabs).toEqual(b.tabs);
  });

  it('a share link becomes a new face, “Shared: …”, never replacing anything', async () => {
    const s = memStore({ 'dialed:design': JSON.stringify(good) });
    const lib = await open(s);
    const b = await boot(lib, '#d=' + encodeDesign(createDesign({ name: 'Theirs', elements: [createElement('time')] })) + '&w=fr255', s);
    expect(b.shared?.name).toBe('Shared: Theirs');
    expect(b.shared?.deviceId).toBe('fr255');
    expect(lib.index.faces.map((f) => f.name).sort()).toEqual(['Mine', 'Shared: Theirs']);
    expect(b.active).toBe(b.shared?.id);
  });

  it('broken, cut-off and newer links say so', async () => {
    const s = memStore();
    const link = encodeDesign(createDesign({ elements: [createElement('time')] }));
    expect((await boot(await open(s), '#d=' + link.slice(0, 30), s)).problem).toBe('link');
    bootOk(s);
    expect((await boot(await open(s), '#d=' + link.replace(/^v1\./, 'v9.'), s)).problem).toBe('newer');
  });

  it('after a crash on load nothing reopens by itself, not even the link that may have caused it', async () => {
    const s = memStore({ [BOOT_KEY]: 'pending' });
    const lib = await open(s);
    lib.createFace(good, { deviceId: 'fr265' });
    lib.saveSession({ tabs: [lib.index.faces[0].id], active: lib.index.faces[0].id });
    const b = await boot(lib, '#d=' + encodeDesign(good), s);
    expect(b.problem).toBe('crashed');
    expect(b.tabs).toEqual([]);
    expect(lib.index.faces).toHaveLength(1);
  });

  it('works with storage blocked', async () => {
    const lib = await Library.open({ kv: { persistent: true, get: async () => { throw new Error('blocked'); }, put: async () => {}, del: async () => {} }, ls: throwing });
    const b = await boot(lib, '', throwing);
    expect(b.tabs).toHaveLength(1);
    expect(lib.state).toBe('memory');
  });
});

// ---------- export with awkward names and text ----------

import { appName, displayName, exportProject, mcString, slug } from '../src/core/codegen';
import { exportAssets, useNodePlatform } from '../scripts/node-platform';
import { MAX_ELEMENTS } from '../src/core/schema';

describe('awkward names and text survive export', () => {
  it('app names drop what Garmin’s resource compiler rejects', () => {
    expect(displayName('Café "Face" & <co> \\ 🚀')).toBe('Café Face co 🚀');
    expect(displayName('"&"')).toBe('Dialed face');
  });
  it('folder and .prg names stay plain for any name', () => {
    for (const n of ['My face', 'Café ☕', 'a/b\\c', '../../etc', '🚀🚀', '   ', 'Ünïcode Fäce', '$&$\'']) {
      expect(slug(n)).toMatch(/^[A-Za-z0-9_-]{1,32}$/);
      expect(appName(n)).toMatch(/^[A-Za-z][A-Za-z0-9_]*$/);
    }
  });
  it('Monkey C strings never contain raw control characters', () => {
    expect(mcString('a\nb\t"c"\\')).toBe('"a b \\"c\\"\\\\"');
  });
  it('normalize strips control characters from every string', () => {
    const r = normalizeDesign({ name: 'a\nb', elements: [{ type: 'text', text: 'x\r\ny' }, { type: 'data', prefix: 'p\u2028', suffix: '\u0000s' }] });
    expect(r.design.name).toBe('a b');
    const [t, d] = r.design.elements as any[];
    expect(t.text).toBe('x y');
    expect(d.prefix + d.suffix).not.toMatch(/[\u0000-\u001f\u2028]/);
  });
  it('cuts long text without splitting an emoji', () => {
    const r = normalizeDesign({ elements: [{ type: 'text', text: 'a'.repeat(59) + '🚀🚀' }] });
    expect((r.design.elements[0] as any).text).toBe('a'.repeat(59) + '🚀');
  });
  it('exports names with quotes, $ patterns and emoji as plain, valid files', async () => {
    useNodePlatform();
    const d = createDesign({ name: `Café "$'$&" ☕`, elements: [createElement('time')] });
    const files = await exportProject(d, ['fr265'], exportAssets());
    const root = Object.keys(files)[0].split('/')[0];
    expect(root).toBe('Cafe');
    expect(files[`${root}/resources/strings/strings.xml`]).toContain('<string id="AppName">Café $$ ☕</string>');
    expect(String(files[`${root}/INSTALL.md`]).split('\n')[0]).toBe('# Install "Café $$ ☕" on your watch');
  }, 20000);
  it('caps imports at MAX_ELEMENTS', () => {
    const r = normalizeDesign({ elements: Array.from({ length: 500 }, () => ({ type: 'circle' })) });
    expect(r.design.elements.length).toBe(MAX_ELEMENTS);
    expect(r.warnings.join(' ')).toContain('500');
  });
});
