import { describe, expect, it } from 'vitest';
import * as M from '../src/app/library/model';
import { Library, LEGACY_BROKEN_KEY, LEGACY_KEY } from '../src/app/library/library';
import { MemoryKV, type KV, type Store } from '../src/app/library/db';
import { exportLibraryZip, filesFromZip, importFiles, safeFileName } from '../src/app/library/backup';
import { createDesign, createElement, type Design } from '../src/core/schema';
import type { StoreLike } from '../src/app/storage';

const T0 = Date.UTC(2027, 0, 1);
const DAY = 86400000;

function memLS(init: Record<string, string> = {}): StoreLike & { data: Record<string, string> } {
  const data = { ...init };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } };
}
/** A persistent store that can be told to run out of space. */
class FakeIdb extends MemoryKV implements KV {
  override readonly persistent = true as unknown as false;
  full = false;
  override async put(store: Store, key: string, value: unknown) {
    if (this.full) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    return super.put(store, key, value);
  }
}
const design = (name: string, n = 1): Design => createDesign({ name, elements: Array.from({ length: n }, () => createElement('time')) });

describe('names', () => {
  it('defaults and suffixes within a folder, case-insensitively', () => {
    expect(M.uniqueName('', [])).toBe('Untitled face');
    expect(M.uniqueName('  ', ['Untitled face'])).toBe('Untitled face 2');
    expect(M.uniqueName('tempo', ['Tempo', 'Tempo 2'])).toBe('tempo 3');
    expect(M.uniqueName('Tempo 2', ['Tempo 2'])).toBe('Tempo 3');
  });
  it('cleans control characters and keeps within the length limit, even when suffixed', () => {
    expect(M.cleanName('a\nb\t c', 'x')).toBe('a b c');
    const long = 'x'.repeat(60);
    const u = M.uniqueName(long, ['x'.repeat(40)]);
    expect([...u].length).toBeLessThanOrEqual(M.MAX_NAME);
    expect(u.endsWith(' 2')).toBe(true);
  });
  it('a face and a folder in the same folder can’t share a name', () => {
    let lib = M.emptyLibrary();
    lib = M.addFolder(lib, { parent: null, name: 'Races', now: T0 }).lib;
    const { face } = M.addFace(lib, { name: 'Races', deviceId: 'fr265', now: T0 });
    expect(face.name).toBe('Races 2');
  });
});

describe('library model', () => {
  const setup = () => {
    let lib = M.emptyLibrary();
    const a = M.addFolder(lib, { parent: null, name: 'Running', now: T0 }); lib = a.lib;
    const b = M.addFolder(lib, { parent: a.folder.id, name: 'Races', now: T0 }); lib = b.lib;
    const f1 = M.addFace(lib, { name: 'Tempo', deviceId: 'fr265', now: T0 }); lib = f1.lib;
    const f2 = M.addFace(lib, { name: 'Tempo', folder: a.folder.id, deviceId: 'fr265', now: T0 + 1 }); lib = f2.lib;
    return { lib, running: a.folder, races: b.folder, f1: f1.face, f2: f2.face };
  };

  it('names are unique per folder, not across folders', () => {
    const { f1, f2 } = setup();
    expect([f1.name, f2.name]).toEqual(['Tempo', 'Tempo']);
  });

  it('nests folders with breadcrumbs', () => {
    const { lib, races } = setup();
    expect(M.breadcrumbs(lib, races.id).map((f) => f.name)).toEqual(['Running', 'Races']);
    expect(M.folderPath(lib, races.id)).toBe('My Faces / Running / Races');
  });

  it('moving into a folder with the same name suffixes it', () => {
    const { lib, f1, running } = setup();
    const r = M.moveFace(lib, f1.id, running.id);
    expect(r.name).toBe('Tempo 2');
    expect(M.children(r.lib, running.id).faces.map((f) => f.name).sort()).toEqual(['Tempo', 'Tempo 2']);
  });

  it('renames to a sibling’s name get suffixed; renaming to itself is a no-op', () => {
    let { lib, f1 } = setup();
    lib = M.addFace(lib, { name: 'Gameday', deviceId: 'fr265', now: T0 }).lib;
    expect(M.renameFace(lib, f1.id, 'gameday').name).toBe('gameday 2');
    expect(M.renameFace(lib, f1.id, 'Tempo').name).toBe('Tempo');
  });

  it('delete, restore (renamed if taken since) and purge', () => {
    let { lib, f1 } = setup();
    lib = M.deleteFace(lib, f1.id, T0 + DAY);
    expect(M.children(lib, null).faces).toHaveLength(0);
    expect(M.trash(lib).map((f) => f.id)).toEqual([f1.id]);
    lib = M.addFace(lib, { name: 'Tempo', deviceId: 'fr265', now: T0 }).lib; // name taken meanwhile
    const r = M.restoreFace(lib, f1.id);
    expect(r.face?.name).toBe('Tempo 2');
    expect(r.face?.deletedAt).toBeUndefined();
    lib = M.deleteFace(r.lib, f1.id, T0);
    expect(M.expireTrash(lib, T0 + 29 * DAY).removed).toEqual([]);
    expect(M.expireTrash(lib, T0 + 31 * DAY).removed).toEqual([f1.id]);
    expect(M.daysLeft(M.getFace(lib, f1.id)!, T0 + 10 * DAY)).toBe(20);
  });

  it('deleting a folder sends its faces (and its subfolders’ faces) to Recently Deleted; restore puts them in My Faces', () => {
    let { lib, running, races } = setup();
    const inner = M.addFace(lib, { name: 'Boston', folder: races.id, deviceId: 'fr265', now: T0 }); lib = inner.lib;
    const r = M.deleteFolder(lib, running.id, T0 + 5);
    expect(r.faces).toHaveLength(2);
    expect(r.lib.folders).toHaveLength(0);
    const back = M.restoreFace(r.lib, inner.face.id);
    expect(back.face?.folder).toBeNull();
  });

  it('a folder can’t move into itself or its subfolders', () => {
    const { lib, running, races } = setup();
    expect(M.moveFolder(lib, running.id, races.id)).toBe(lib);
    expect(M.moveFolder(lib, running.id, running.id)).toBe(lib);
  });

  it('search spans folders; sort by name is natural', () => {
    let { lib } = setup();
    lib = M.addFace(lib, { name: 'Face 10', deviceId: 'fr265', now: T0 }).lib;
    lib = M.addFace(lib, { name: 'Face 9', deviceId: 'fr265', now: T0 }).lib;
    expect(M.search(lib, 'tempo')).toHaveLength(2);
    expect(M.search(lib, 'running').map((f) => f.name)).toEqual(['Tempo']);
    expect(M.children(lib, null, 'name').faces.map((f) => f.name)).toEqual(['Face 9', 'Face 10', 'Tempo']);
  });

  it('repairs a damaged index: junk entries, missing folders, cycles, duplicate names', () => {
    const lib = M.repairIndex({
      folders: [{ id: 'a', name: 'A', parent: 'b' }, { id: 'b', name: 'B', parent: 'a' }, { id: 'c', name: 'C', parent: 'gone' }, null, 5],
      faces: [{ id: 'f1', name: 'X', folder: 'gone' }, { id: 'f2', name: 'x', folder: null }, { id: 'f1', name: 'dupe id' }, 'junk', { name: 'no id' }],
    });
    expect(lib.folders.map((f) => f.id).sort()).toEqual(['a', 'b', 'c']);
    for (const f of lib.folders) expect(M.breadcrumbs(lib, f.id).length).toBeLessThanOrEqual(3);
    expect(lib.faces.map((f) => [f.id, f.folder, f.name])).toEqual([['f1', null, 'X'], ['f2', null, 'x 2']]);
    expect(M.repairIndex('garbage')).toEqual(M.emptyLibrary());
  });
});

describe('Library: storage, migration, quota', () => {
  it('migrates the old single autosaved design into the first face, then removes the old key', async () => {
    const ls = memLS({ [LEGACY_KEY]: JSON.stringify(design('My race face', 3)), 'dialed:device': 'fr255' });
    const kv = new FakeIdb();
    const lib = await Library.open({ kv, ls, now: () => T0 });
    expect(lib.migrated?.name).toBe('My race face');
    expect(lib.index.faces).toHaveLength(1);
    expect(lib.index.faces[0].deviceId).toBe('fr255');
    expect(ls.data[LEGACY_KEY]).toBeUndefined();
    // Survives a reload, and doesn't migrate twice.
    const again = await Library.open({ kv, ls: memLS({ [LEGACY_KEY]: JSON.stringify(design('Other')) }), now: () => T0 });
    expect(again.index.faces.map((f) => f.name)).toEqual(['My race face']);
    expect((await again.loadDesign(again.index.faces[0].id))?.elements).toHaveLength(3);
  });

  it('keeps the old key when the migration can’t be written', async () => {
    const ls = memLS({ [LEGACY_KEY]: JSON.stringify(design('Keep me')) });
    const kv = new FakeIdb();
    kv.full = true;
    const lib = await Library.open({ kv, ls, now: () => T0 });
    expect(lib.state).toBe('full');
    expect(ls.data[LEGACY_KEY]).toBeDefined();
    expect(lib.index.faces).toHaveLength(1); // still editable in memory
  });

  it('a corrupt old design is kept aside, not migrated', async () => {
    const ls = memLS({ [LEGACY_KEY]: '{broken' });
    const lib = await Library.open({ kv: new FakeIdb(), ls, now: () => T0 });
    expect(lib.index.faces).toHaveLength(0);
    expect(ls.data[LEGACY_BROKEN_KEY]).toBe('{broken');
  });

  it('autosaves each face; a full disk is reported and the edit kept in memory, then saved once there’s room', async () => {
    const kv = new FakeIdb();
    const lib = await Library.open({ kv, ls: memLS(), now: () => T0 });
    const f = lib.createFace(design('A'), { deviceId: 'fr265' });
    await lib.flush();
    kv.full = true;
    lib.saveDesign(f.id, design('A', 5), 0);
    await lib.flush();
    expect(lib.state).toBe('full');
    expect((await lib.loadDesign(f.id))?.elements).toHaveLength(5);
    kv.full = false;
    lib.saveDesign(f.id, design('A', 6), 0);
    await lib.flush();
    expect(lib.state).toBe('saved');
    const reopened = await Library.open({ kv, ls: memLS(), now: () => T0 });
    expect((await reopened.loadDesign(f.id))?.elements).toHaveLength(6);
  });

  it('falls back to memory when storage is blocked, and still saves the face being edited to localStorage', async () => {
    const ls = memLS();
    const blocked: KV = { persistent: true, get: async () => { throw new DOMException('blocked', 'SecurityError'); }, put: async () => {}, del: async () => {} };
    const lib = await Library.open({ kv: blocked, ls, now: () => T0 });
    expect(lib.state).toBe('memory');
    const f = lib.createFace(design('Here'), { deviceId: 'fr265' });
    await lib.flush();
    expect(JSON.parse(ls.data[LEGACY_KEY]).name).toBe(f.name);
  });

  it('renaming updates the design name; duplicate gets its own app id', async () => {
    const lib = await Library.open({ kv: new FakeIdb(), ls: memLS(), now: () => T0 });
    const f = lib.createFace(design('Tempo'), { deviceId: 'fr265' });
    lib.createFace(design('Gameday'), { deviceId: 'fr265' });
    expect(lib.renameFace(f.id, 'Gameday')).toBe('Gameday 2');
    expect((await lib.loadDesign(f.id))?.name).toBe('Gameday 2');
    const copy = (await lib.duplicateFace(f.id))!;
    expect(copy.name).toBe('Gameday 2 copy');
    expect((await lib.loadDesign(copy.id))!.id).not.toBe((await lib.loadDesign(f.id))!.id);
  });

  it('remembers open tabs, dropping ones that were deleted', async () => {
    const kv = new FakeIdb();
    const lib = await Library.open({ kv, ls: memLS(), now: () => T0 });
    const a = lib.createFace(design('A'), { deviceId: 'fr265' });
    const b = lib.createFace(design('B'), { deviceId: 'fr265' });
    lib.saveSession({ tabs: [a.id, b.id, 'ghost'], active: b.id });
    lib.deleteFace(b.id);
    await lib.flush();
    const again = await Library.open({ kv, ls: memLS(), now: () => T0 });
    expect(await again.loadSession()).toEqual({ tabs: [a.id], active: a.id });
  });
});

describe('backup', () => {
  it('round-trips folders, nested folders, empty folders and odd names through a zip', () => {
    let lib = M.emptyLibrary();
    const run = M.addFolder(lib, { parent: null, name: 'Running/Trail', now: T0 }); lib = run.lib;
    const races = M.addFolder(lib, { parent: run.folder.id, name: 'Races', now: T0 }); lib = races.lib;
    lib = M.addFolder(lib, { parent: null, name: 'Empty', now: T0 }).lib;
    const designs = new Map<string, Design>();
    const add = (name: string, folder: string | null) => {
      const r = M.addFace(lib, { name, folder, deviceId: 'fr265', now: T0 }); lib = r.lib;
      designs.set(r.face.id, design(name, 2));
    };
    add('Café ☕: "best"?', null);
    add('Boston', races.folder.id);
    add('Tempo', run.folder.id);
    const gone = M.addFace(lib, { name: 'Deleted', deviceId: 'fr265', now: T0 }); lib = M.deleteFace(gone.lib, gone.face.id, T0);
    const zip = exportLibraryZip(lib, (id) => designs.get(id));
    const files = filesFromZip(zip);
    expect(files.map((f) => f.path).sort()).toEqual([
      'Dialed faces/Café ☕- -best--.dialed.json', 'Dialed faces/Empty/', 'Dialed faces/Running-Trail/',
      'Dialed faces/Running-Trail/Races/', 'Dialed faces/Running-Trail/Races/Boston.dialed.json', 'Dialed faces/Running-Trail/Tempo.dialed.json',
    ]);
    // Into a fresh library: same structure.
    const r = importFiles(M.emptyLibrary(), files, null, 'fr265', T0);
    expect(r.faces.map((f) => f.meta.name).sort()).toEqual(['Boston', 'Café ☕: "best"?', 'Tempo']);
    expect(r.lib.folders.map((f) => M.folderPath(r.lib, f.id)).sort()).toEqual(['My Faces / Empty', 'My Faces / Running-Trail', 'My Faces / Running-Trail / Races']);
    expect(r.faces.every((f) => f.design.elements.length === 2)).toBe(true);
    // Into the same library again: merged, nothing overwritten.
    const twice = importFiles(r.lib, files, null, 'fr265', T0);
    expect(twice.lib.folders).toHaveLength(3);
    expect(M.children(twice.lib, null).faces.map((f) => f.name).sort()).toEqual(['Café ☕: "best"?', 'Café ☕: "best"? 2']);
  });

  it('skips files that aren’t designs', () => {
    const r = importFiles(M.emptyLibrary(), [{ path: 'notes.json', text: '{"hello":1}' }, { path: 'bad.dialed.json', text: '{oops' }, { path: 'ok.dialed.json', text: '{"elements":[]}' }], null, 'fr265', T0);
    expect(r.skipped).toEqual(['notes.json', 'bad.dialed.json']);
    expect(r.faces.map((f) => f.meta.name)).toEqual(['ok']); // named after the file when the design has no name
  });

  it('safe file names', () => {
    expect(safeFileName('a/b\\c:d*e?f"g<h>i|j')).toBe('a-b-c-d-e-f-g-h-i-j');
    expect(safeFileName('...')).toBe('Untitled');
    expect(safeFileName(' .hidden. ')).toBe('hidden');
  });
});
