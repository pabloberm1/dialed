// Share links: the whole design, deflated and base64url-encoded in the URL hash (#d=…).
// Nothing is uploaded anywhere. Images make links long, so they're left out past a size limit.

import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { normalizeDesign, type Design, type NormalizeResult } from './schema';

export const LINK_PREFIX = 'v1.';
/** Keep links comfortably under what browsers, chat apps and X accept. */
export const MAX_LINK_CHARS = 16000;

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function stripImages(d: Design): Design {
  return {
    ...d,
    bg: { color: d.bg.color, ...(d.bg.imageDim !== undefined ? { imageDim: d.bg.imageDim } : {}) },
    elements: d.elements.map((e) => (e.type === 'image' ? { ...e, src: '' } : e)),
  };
}

export function encodeDesign(d: Design): string {
  return LINK_PREFIX + toBase64Url(deflateSync(strToU8(JSON.stringify(d)), { level: 9 }));
}

export interface LinkResult {
  hash: string;
  droppedImages: boolean;
}

/** Encode for a link, dropping images if the link would be too long. */
export function linkHash(d: Design): LinkResult {
  const full = encodeDesign(d);
  if (full.length <= MAX_LINK_CHARS) return { hash: '#d=' + full, droppedImages: false };
  return { hash: '#d=' + encodeDesign(stripImages(d)), droppedImages: true };
}

export function decodeDesign(s: string): NormalizeResult {
  const raw = s.startsWith(LINK_PREFIX) ? s.slice(LINK_PREFIX.length) : s;
  const json = strFromU8(inflateSync(fromBase64Url(raw)));
  return normalizeDesign(JSON.parse(json));
}

/** The format version a link says it uses ("v1." → 1), or 0 for unversioned links. */
export function linkVersion(hash: string): number {
  const m = /[#&]d=v(\d+)\./.exec(hash);
  return m ? parseInt(m[1], 10) : 0;
}

/** Read a design from a location hash like "#d=v1.…"; null if there isn't one. */
export function designFromHash(hash: string): NormalizeResult | null {
  const m = /[#&]d=([A-Za-z0-9_.-]+)/.exec(hash);
  if (!m) return null;
  try {
    return decodeDesign(m[1]);
  } catch {
    return null;
  }
}
