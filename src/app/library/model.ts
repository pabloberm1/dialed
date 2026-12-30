// My Faces: the library's file system, as pure functions over a small index. Each face's design is
// stored separately (db.ts); the index holds names, folders, dates and the trash. Kept free of
// React, the DOM and storage so every rule here is unit tested.

export const DEFAULT_FACE_NAME = 'Untitled face';
export const DEFAULT_FOLDER_NAME = 'New folder';
export const TRASH_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
export const MAX_NAME = 40;

export interface Folder {
  id: string;
  name: string;
  parent: string | null; // null = My Faces (the root)
  created: number;
}

export interface FaceMeta {
  id: string; // storage key of the design; also the tab id
  name: string; // the file name; mirrors design.name
  folder: string | null;
  created: number;
  updated: number;
  deviceId: string; // the watch this face was last previewed on
  /** Set while in Recently Deleted. */
  deletedAt?: number;
}

export interface LibraryIndex {
  v: 1;
  folders: Folder[];
  faces: FaceMeta[];
}

export const emptyLibrary = (): LibraryIndex => ({ v: 1, folders: [], faces: [] });

let n = 0;
export function newLibId(prefix: string): string {
  n = (n + 1) % 1e6;
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}${n}`;
}

// ---------- names ----------

/** A name as people would type it: one line, no runs of spaces, not empty, not too long. */
export function cleanName(name: string, fallback: string): string {
  // eslint-disable-next-line no-control-regex
  const s = [...name.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, MAX_NAME).join('').trim();
  return s || fallback;
}

/** "Name", or "Name 2", "Name 3"… — the first that none of `taken` uses (case-insensitive). */
export function uniqueName(name: string, taken: Iterable<string>, fallback = DEFAULT_FACE_NAME): string {
  const base = cleanName(name, fallback);
  const used = new Set([...taken].map((t) => t.toLocaleLowerCase()));
  if (!used.has(base.toLocaleLowerCase())) return base;
  // "Tempo 2" asked for again becomes "Tempo 3", not "Tempo 2 2".
  const m = /^(.*\S) (\d+)$/.exec(base);
  const stem = m ? m[1] : base;
  for (let i = m ? parseInt(m[2], 10) + 1 : 2; ; i++) {
    const suffix = ` ${i}`;
    const s = [...stem].slice(0, MAX_NAME - suffix.length).join('') + suffix;
    if (!used.has(s.toLocaleLowerCase())) return s;
  }
}

const liveFaces = (lib: LibraryIndex) => lib.faces.filter((f) => !f.deletedAt);

/** Names already used in a folder by faces and folders (a face and a folder can't share a name). */
export function namesIn(lib: LibraryIndex, folder: string | null, except?: string): string[] {
  return [
    ...liveFaces(lib).filter((f) => f.folder === folder && f.id !== except).map((f) => f.name),
    ...lib.folders.filter((f) => f.parent === folder && f.id !== except).map((f) => f.name),
  ];
}

// ---------- queries ----------

export function getFace(lib: LibraryIndex, id: string): FaceMeta | undefined {
  return lib.faces.find((f) => f.id === id);
}
export function getFolder(lib: LibraryIndex, id: string | null): Folder | undefined {
  return id === null ? undefined : lib.folders.find((f) => f.id === id);
}

export type SortKey = 'updated' | 'name';

const collator = typeof Intl !== 'undefined' ? new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }) : null;
const byName = (a: { name: string }, b: { name: string }) => (collator ? collator.compare(a.name, b.name) : a.name.localeCompare(b.name));

/** A folder's contents: subfolders (by name) then faces (by the chosen order). */
export function children(lib: LibraryIndex, folder: string | null, sort: SortKey = 'updated'): { folders: Folder[]; faces: FaceMeta[] } {
  const folders = lib.folders.filter((f) => f.parent === folder).sort(byName);
  const faces = liveFaces(lib).filter((f) => f.folder === folder).sort(sort === 'name' ? byName : (a, b) => b.updated - a.updated);
  return { folders, faces };
}

/** From My Faces down to this folder. Broken parent links (a cycle, a missing folder) stop the walk. */
export function breadcrumbs(lib: LibraryIndex, folder: string | null): Folder[] {
  const out: Folder[] = [];
  const seen = new Set<string>();
  let f = getFolder(lib, folder);
  while (f && !seen.has(f.id)) {
    seen.add(f.id);
    out.unshift(f);
    f = getFolder(lib, f.parent);
  }
  return out;
}

export function folderPath(lib: LibraryIndex, folder: string | null): string {
  return ['My Faces', ...breadcrumbs(lib, folder).map((f) => f.name)].join(' / ');
}

/** Faces whose name (or folder) matches, across every folder. */
export function search(lib: LibraryIndex, query: string, sort: SortKey = 'updated'): FaceMeta[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return [];
  return liveFaces(lib)
    .filter((f) => f.name.toLocaleLowerCase().includes(q) || folderPath(lib, f.folder).toLocaleLowerCase().includes(q))
    .sort(sort === 'name' ? byName : (a, b) => b.updated - a.updated);
}

export function trash(lib: LibraryIndex): FaceMeta[] {
  return lib.faces.filter((f) => f.deletedAt).sort((a, b) => b.deletedAt! - a.deletedAt!);
}

/** Days until a deleted face is gone for good (at least 0). */
export function daysLeft(f: FaceMeta, now: number): number {
  return Math.max(0, Math.ceil((f.deletedAt! + TRASH_DAYS * DAY - now) / DAY));
}

/** Folder and every folder inside it. */
export function descendants(lib: LibraryIndex, folder: string): Set<string> {
  const out = new Set<string>([folder]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of lib.folders) if (f.parent && out.has(f.parent) && !out.has(f.id)) { out.add(f.id); grew = true; }
  }
  return out;
}

// ---------- changes (each returns a new index) ----------

export function addFace(lib: LibraryIndex, opts: { id?: string; name?: string; folder?: string | null; deviceId: string; now: number }): { lib: LibraryIndex; face: FaceMeta } {
  const folder = opts.folder !== undefined && (opts.folder === null || getFolder(lib, opts.folder)) ? opts.folder : null;
  const face: FaceMeta = {
    id: opts.id ?? newLibId('face'),
    name: uniqueName(opts.name ?? DEFAULT_FACE_NAME, namesIn(lib, folder)),
    folder,
    created: opts.now,
    updated: opts.now,
    deviceId: opts.deviceId,
  };
  return { lib: { ...lib, faces: [...lib.faces, face] }, face };
}

function patchFace(lib: LibraryIndex, id: string, patch: Partial<FaceMeta>): LibraryIndex {
  return { ...lib, faces: lib.faces.map((f) => (f.id === id ? { ...f, ...patch } : f)) };
}

/** Rename a face; the name it ends up with (suffixed if a sibling has it). */
export function renameFace(lib: LibraryIndex, id: string, name: string): { lib: LibraryIndex; name: string } {
  const f = getFace(lib, id);
  if (!f) return { lib, name };
  const final = uniqueName(name, namesIn(lib, f.folder, id));
  return { lib: patchFace(lib, id, { name: final }), name: final };
}

/** Record an edit: the face's latest name (as typed) and time. */
export function touchFace(lib: LibraryIndex, id: string, patch: { name?: string; deviceId?: string }, now: number): LibraryIndex {
  const f = getFace(lib, id);
  if (!f) return lib;
  const p: Partial<FaceMeta> = { updated: now };
  if (patch.name !== undefined) p.name = cleanName(patch.name, DEFAULT_FACE_NAME);
  if (patch.deviceId) p.deviceId = patch.deviceId;
  return patchFace(lib, id, p);
}

export function moveFace(lib: LibraryIndex, id: string, folder: string | null): { lib: LibraryIndex; name: string } {
  const f = getFace(lib, id);
  if (!f) return { lib, name: '' };
  if (folder !== null && !getFolder(lib, folder)) folder = null;
  if (f.folder === folder) return { lib, name: f.name };
  const name = uniqueName(f.name, namesIn(lib, folder, id));
  return { lib: patchFace(lib, id, { folder, name }), name };
}

export function duplicateFace(lib: LibraryIndex, id: string, newId: string, now: number): { lib: LibraryIndex; face: FaceMeta } | null {
  const f = getFace(lib, id);
  if (!f) return null;
  const stem = /^(.*) copy( \d+)?$/.exec(f.name)?.[1] ?? f.name;
  return addFace(lib, { id: newId, name: `${[...stem].slice(0, MAX_NAME - 5).join('')} copy`, folder: f.folder, deviceId: f.deviceId, now });
}

export function deleteFace(lib: LibraryIndex, id: string, now: number): LibraryIndex {
  return patchFace(lib, id, { deletedAt: now });
}

/** Back where it was (or My Faces, if that folder is gone), renamed if its name was taken since. */
export function restoreFace(lib: LibraryIndex, id: string): { lib: LibraryIndex; face?: FaceMeta } {
  const f = getFace(lib, id);
  if (!f?.deletedAt) return { lib, face: f };
  const folder = f.folder !== null && getFolder(lib, f.folder) ? f.folder : null;
  const face: FaceMeta = { ...f, folder, name: uniqueName(f.name, namesIn(lib, folder, id)) };
  delete face.deletedAt;
  return { lib: { ...lib, faces: lib.faces.map((x) => (x.id === id ? face : x)) }, face };
}

/** Remove for good: the given faces, or with `olderThan` every face deleted before that time. */
export function purge(lib: LibraryIndex, ids: string[] | { olderThan: number }): { lib: LibraryIndex; removed: string[] } {
  const gone = Array.isArray(ids)
    ? new Set(ids.filter((id) => getFace(lib, id)?.deletedAt))
    : new Set(lib.faces.filter((f) => f.deletedAt && f.deletedAt < ids.olderThan).map((f) => f.id));
  return { lib: { ...lib, faces: lib.faces.filter((f) => !gone.has(f.id)) }, removed: [...gone] };
}

export function expireTrash(lib: LibraryIndex, now: number) {
  return purge(lib, { olderThan: now - TRASH_DAYS * DAY });
}

export function addFolder(lib: LibraryIndex, opts: { id?: string; name?: string; parent: string | null; now: number }): { lib: LibraryIndex; folder: Folder } {
  const parent = opts.parent !== null && getFolder(lib, opts.parent) ? opts.parent : null;
  const folder: Folder = { id: opts.id ?? newLibId('dir'), name: uniqueName(opts.name ?? DEFAULT_FOLDER_NAME, namesIn(lib, parent), DEFAULT_FOLDER_NAME), parent, created: opts.now };
  return { lib: { ...lib, folders: [...lib.folders, folder] }, folder };
}

export function renameFolder(lib: LibraryIndex, id: string, name: string): { lib: LibraryIndex; name: string } {
  const f = getFolder(lib, id);
  if (!f) return { lib, name };
  const final = uniqueName(name, namesIn(lib, f.parent, id), DEFAULT_FOLDER_NAME);
  return { lib: { ...lib, folders: lib.folders.map((x) => (x.id === id ? { ...x, name: final } : x)) }, name: final };
}

/** Move a folder (not into itself or its own subfolders). */
export function moveFolder(lib: LibraryIndex, id: string, parent: string | null): LibraryIndex {
  const f = getFolder(lib, id);
  if (!f || f.parent === parent) return lib;
  if (parent !== null && (descendants(lib, id).has(parent) || !getFolder(lib, parent))) return lib;
  const name = uniqueName(f.name, namesIn(lib, parent, id), DEFAULT_FOLDER_NAME);
  return { ...lib, folders: lib.folders.map((x) => (x.id === id ? { ...x, parent, name } : x)) };
}

/**
 * Delete a folder and the folders in it. Their faces go to Recently Deleted, each remembering
 * nothing of the folder (restored, they land in My Faces), so nothing is lost with the folder.
 */
export function deleteFolder(lib: LibraryIndex, id: string, now: number): { lib: LibraryIndex; faces: string[] } {
  if (!getFolder(lib, id)) return { lib, faces: [] };
  const gone = descendants(lib, id);
  const faces = liveFaces(lib).filter((f) => f.folder && gone.has(f.folder)).map((f) => f.id);
  return {
    lib: {
      ...lib,
      folders: lib.folders.filter((f) => !gone.has(f.id)),
      faces: lib.faces.map((f) => (f.folder && gone.has(f.folder) ? { ...f, folder: null, ...(f.deletedAt ? {} : { deletedAt: now }) } : f)),
    },
    faces,
  };
}

/**
 * Repair an index read from storage: drop malformed entries, re-home faces whose folder is gone,
 * break folder cycles, and fix duplicate names. Never throws.
 */
export function repairIndex(raw: unknown): LibraryIndex {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { folders?: unknown; faces?: unknown };
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const num = (v: unknown, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
  const now = Date.now();
  const seenIds = new Set<string>();
  const folders: Folder[] = [];
  for (const x of Array.isArray(r.folders) ? r.folders : []) {
    if (!x || typeof x !== 'object') continue;
    const id = str((x as Folder).id);
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    folders.push({ id, name: cleanName(str((x as Folder).name), DEFAULT_FOLDER_NAME), parent: str((x as Folder).parent) || null, created: num((x as Folder).created, now) });
  }
  const ids = new Set(folders.map((f) => f.id));
  for (const f of folders) if (f.parent && !ids.has(f.parent)) f.parent = null;
  // Break cycles: walk up from each folder; if it comes back around, hang it off the root.
  for (const f of folders) {
    const seen = new Set<string>([f.id]);
    let p = f.parent;
    while (p) {
      if (seen.has(p)) { f.parent = null; break; }
      seen.add(p);
      p = folders.find((x) => x.id === p)?.parent ?? null;
    }
  }
  const faces: FaceMeta[] = [];
  for (const x of Array.isArray(r.faces) ? r.faces : []) {
    if (!x || typeof x !== 'object') continue;
    const id = str((x as FaceMeta).id);
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    const folder = str((x as FaceMeta).folder) || null;
    const deletedAt = (x as FaceMeta).deletedAt;
    faces.push({
      id,
      name: cleanName(str((x as FaceMeta).name), DEFAULT_FACE_NAME),
      folder: folder && ids.has(folder) ? folder : null,
      created: num((x as FaceMeta).created, now),
      updated: num((x as FaceMeta).updated, now),
      deviceId: str((x as FaceMeta).deviceId) || 'fr265',
      ...(typeof deletedAt === 'number' && Number.isFinite(deletedAt) ? { deletedAt } : {}),
    });
  }
  let lib: LibraryIndex = { v: 1, folders: [], faces: [] };
  // Re-add in order so names come out unique, parents before children.
  const ordered: Folder[] = [];
  const placed = new Set<string | null>([null]);
  while (ordered.length < folders.length) {
    const next = folders.filter((f) => !ordered.includes(f) && placed.has(f.parent));
    if (!next.length) break;
    for (const f of next) { ordered.push(f); placed.add(f.id); }
  }
  for (const f of ordered) lib = { ...lib, folders: [...lib.folders, { ...f, name: uniqueName(f.name, namesIn(lib, f.parent), DEFAULT_FOLDER_NAME) }] };
  for (const f of faces) {
    lib = { ...lib, faces: [...lib.faces, f.deletedAt ? f : { ...f, name: uniqueName(f.name, namesIn(lib, f.folder)) }] };
  }
  return lib;
}
