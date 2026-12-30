// What opens when Dialed loads: the tabs from last time, a shared link as a new face, or for a new
// visitor a starter face. If the last load crashed, nothing reopens on its own (the library shows
// instead), so a face that crashes the editor can never wedge the app.

import { DEVICES } from '../core/devices';
import { designFromHash, linkVersion } from '../core/share';
import type { FaceMeta } from './library/model';
import type { Library } from './library/library';
import { getItem, removeItem, setItem, type StoreLike } from './storage';
import { BOOT_KEY, starterDesign } from './store';

export interface Boot {
  tabs: string[];
  active: string | null;
  problem?: 'link' | 'newer' | 'crashed';
  /** The face a share link became. */
  shared?: FaceMeta;
  /** Warnings from opening the link (unknown fonts, too many elements…). */
  warnings?: string[];
  /** A starter face made because the library was empty (replaced if onboarding makes one). */
  starter?: string;
}

export const validDevice = (id: string | null | undefined): string | null => (id && DEVICES.some((d) => d.id === id) ? id : null);

export async function boot(lib: Library, hash: string, ls: StoreLike | null): Promise<Boot> {
  const crashed = getItem(BOOT_KEY, ls) === 'pending';
  setItem(BOOT_KEY, 'pending', ls);
  const session = crashed ? { tabs: [], active: null } : await lib.loadSession();
  const out: Boot = { tabs: [...session.tabs], active: session.active };
  const deviceHint = validDevice(/[#&]w=([a-z0-9]+)/.exec(hash)?.[1]) ?? validDevice(getItem('dialed:device', ls)) ?? 'fr265';

  if (/[#&]d=/.test(hash)) {
    const r = crashed ? null : designFromHash(hash);
    if (r) {
      const face = lib.createFace(r.design, { name: `Shared: ${r.design.name}`, deviceId: deviceHint, newAppId: true });
      out.shared = face;
      out.warnings = r.warnings;
      out.tabs.push(face.id);
      out.active = face.id;
    } else if (!crashed) {
      out.problem = linkVersion(hash) > 1 ? 'newer' : 'link';
    }
  }
  if (crashed) out.problem = 'crashed';

  if (!out.tabs.length && !crashed) {
    const recent = lib.index.faces.filter((f) => !f.deletedAt).sort((a, b) => b.updated - a.updated)[0];
    if (recent) {
      out.tabs = [recent.id];
      out.active = recent.id;
    } else {
      const d = starterDesign();
      const face = lib.createFace(d, { name: d.name, deviceId: deviceHint });
      out.starter = face.id;
      out.tabs = [face.id];
      out.active = face.id;
    }
  }
  for (const id of out.tabs) await lib.loadDesign(id);
  return out;
}

/** Call once the editor has drawn: this load didn't crash. */
export function bootOk(ls?: StoreLike | null): void {
  removeItem(BOOT_KEY, ls);
}
