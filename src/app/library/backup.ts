// Backups: the whole library as one .zip of .dialed.json files in their folders, and importing
// a zip or loose .dialed.json files back in, merged without overwriting anything.

import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { normalizeDesign, type Design } from '../../core/schema';
import * as M from './model';

export const BACKUP_ROOT = 'Dialed faces';

/** A file or folder name every OS accepts: no slashes, colons, wildcards or control characters. */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const s = name.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '-').replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '');
  return s || 'Untitled';
}

function uniquePath(dir: string, name: string, ext: string, used: Set<string>): string {
  let i = 1;
  for (;;) {
    const p = `${dir}${name}${i > 1 ? ` ${i}` : ''}${ext}`;
    if (!used.has(p.toLowerCase())) { used.add(p.toLowerCase()); return p; }
    i++;
  }
}

/** Zip every live face (not Recently Deleted), keeping the folder structure, empty folders too. */
export function exportLibraryZip(lib: M.LibraryIndex, designOf: (id: string) => Design | undefined): Uint8Array {
  const z: Zippable = {};
  const used = new Set<string>();
  const dirOf = new Map<string | null, string>([[null, `${BACKUP_ROOT}/`]]);
  const dir = (folder: string | null): string => {
    if (dirOf.has(folder)) return dirOf.get(folder)!;
    const f = M.getFolder(lib, folder);
    const parent = dir(f?.parent ?? null);
    const d = uniquePath(parent, safeFileName(f?.name ?? 'Folder'), '/', used);
    dirOf.set(folder, d);
    return d;
  };
  for (const f of lib.folders) z[dir(f.id)] = new Uint8Array(0);
  for (const f of lib.faces) {
    if (f.deletedAt) continue;
    const d = designOf(f.id);
    if (!d) continue;
    const path = uniquePath(dir(f.folder), safeFileName(f.name), '.dialed.json', used);
    z[path] = strToU8(JSON.stringify({ ...d, name: f.name }, null, 2) + '\n');
  }
  return zipSync(z, { level: 6 });
}

export interface IncomingFile { path: string; text: string }

/** Unzip a backup (or any zip) into its .json files; folders come from the paths. */
export function filesFromZip(bytes: Uint8Array): IncomingFile[] {
  const entries = unzipSync(bytes, { filter: (f) => !f.name.startsWith('__MACOSX/') && !/(^|\/)\._/.test(f.name) });
  const out: IncomingFile[] = [];
  for (const [path, data] of Object.entries(entries)) {
    if (path.endsWith('/')) { out.push({ path, text: '' }); continue; }
    if (!/\.json$/i.test(path)) continue;
    out.push({ path, text: strFromU8(data) });
  }
  return out;
}

export interface ImportResult {
  lib: M.LibraryIndex;
  faces: { meta: M.FaceMeta; design: Design }[];
  skipped: string[]; // file names that weren't designs
}

/**
 * Add files to the library under `into`: folders in their paths are created, or merged with a
 * folder of the same name; faces get unique names, so nothing already there is overwritten.
 */
export function importFiles(lib: M.LibraryIndex, files: IncomingFile[], into: string | null, deviceId: string, now: number): ImportResult {
  const faces: ImportResult['faces'] = [];
  const skipped: string[] = [];
  // Drop the backup's own top folder, so importing a backup doesn't nest it a level deeper.
  const paths = files.map((f) => f.path.replace(/\\/g, '/').replace(/^\/+/, ''));
  const tops = new Set(paths.map((p) => (p.includes('/') ? p.split('/')[0] : '')));
  const strip = tops.size === 1 && [...tops][0] === BACKUP_ROOT ? BACKUP_ROOT.length + 1 : 0;
  const folderFor = (parts: string[]): string | null => {
    let parent = into;
    for (const raw of parts) {
      const name = M.cleanName(raw, M.DEFAULT_FOLDER_NAME);
      const existing = lib.folders.find((f) => f.parent === parent && f.name.toLocaleLowerCase() === name.toLocaleLowerCase());
      if (existing) { parent = existing.id; continue; }
      const r = M.addFolder(lib, { parent, name, now });
      lib = r.lib;
      parent = r.folder.id;
    }
    return parent;
  };
  files.forEach((file, i) => {
    const path = paths[i].slice(strip);
    const parts = path.split('/').filter(Boolean);
    if (file.path.endsWith('/')) { folderFor(parts); return; }
    const fileName = parts.pop() ?? '';
    let raw: unknown;
    try {
      raw = JSON.parse(file.text);
    } catch {
      skipped.push(fileName);
      return;
    }
    if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { elements?: unknown }).elements)) {
      skipped.push(fileName);
      return;
    }
    const { design } = normalizeDesign(raw);
    const fromFile = fileName.replace(/\.dialed\.json$|\.json$/i, '');
    const name = typeof (raw as { name?: unknown }).name === 'string' && (raw as { name: string }).name.trim() ? design.name : fromFile;
    const folder = folderFor(parts);
    const r = M.addFace(lib, { name, folder, deviceId, now });
    lib = r.lib;
    faces.push({ meta: r.face, design: { ...design, name: r.face.name } });
  });
  return { lib, faces, skipped };
}
