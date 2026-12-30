import { describe, expect, it } from 'vitest';
import { decodeDesign, designFromHash, encodeDesign, linkHash, MAX_LINK_CHARS, stripImages } from '../src/core/share';
import { createDesign, createElement, normalizeDesign } from '../src/core/schema';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('share links', () => {
  const design = normalizeDesign(JSON.parse(readFileSync(join(__dirname, '../templates/tempo.json'), 'utf8'))).design;

  it('round-trips a design exactly', () => {
    const s = encodeDesign(design);
    expect(s.startsWith('v1.')).toBe(true);
    expect(/^[A-Za-z0-9_.-]+$/.test(s)).toBe(true);
    expect(decodeDesign(s).design).toEqual(design);
  });

  it('reads a design from a location hash', () => {
    const { hash } = linkHash(design);
    expect(hash.startsWith('#d=v1.')).toBe(true);
    expect(designFromHash(hash)!.design).toEqual(design);
    expect(designFromHash('#nothing')).toBeNull();
    expect(designFromHash('#d=v1.garbage!!')).toBeNull();
  });

  it('keeps typical links short', () => {
    expect(linkHash(design).hash.length).toBeLessThan(2500);
  });

  it('drops images when the link would be too long', () => {
    const big = 'data:image/png;base64,' + 'A'.repeat(MAX_LINK_CHARS * 2).replace(/A/g, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)]);
    const d = createDesign({ bg: { color: '#000000', image: big }, elements: [createElement('image', { src: big }), createElement('time')] });
    const r = linkHash(d);
    expect(r.droppedImages).toBe(true);
    const back = designFromHash(r.hash)!.design;
    expect(back.bg.image).toBeUndefined();
    expect(back.elements).toHaveLength(2);
    expect(stripImages(d).elements[0]).toMatchObject({ type: 'image', src: '' });
  });

  it('normalizes what it decodes (links are untrusted input)', () => {
    const evil = encodeDesign({ name: 'x', elements: [{ type: 'image', src: 'javascript:1' }, { type: 'nope' }] } as never);
    const { design: d, warnings } = decodeDesign(evil);
    expect(d.elements).toHaveLength(1);
    expect(warnings.length).toBe(1);
  });
});
