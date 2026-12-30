// The library controller: the index and face designs in memory, written through to storage.
// Every change is saved right away (designs debounced per face); when storage is blocked or full
// the library keeps working in memory and says so, and nothing in memory is dropped.

import { normalizeDesign, uuid, type Design } from '../../core/schema';
import { DEVICES } from '../../core/devices';
import { getItem, removeItem, setItem, type StoreLike } from '../storage';
import { IdbKV, isQuotaError, MemoryKV, type KV } from './db';
import * as M from './model';
import { exportLibraryZip, importFiles, type IncomingFile } from './backup';

export const LEGACY_KEY = 'dialed:design';
export const LEGACY_BROKEN_KEY = 'dialed:design:broken';

export type SaveState = 'saved' | 'memory' | 'full' | 'error';

export interface Session {
  tabs: string[];
  active: string | null;
}

const looksLikeDesign = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Array.isArray((v as { elements?: unknown }).elements);

export class Library {
  index: M.LibraryIndex;
  private designs = new Map<string, Design>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private pendingDesigns = new Map<string, Design>();
  private chain: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();
  state: SaveState;
  /** Set when the old single autosaved design was moved into the library on this load. */
  migrated: M.FaceMeta | null = null;

  constructor(readonly kv: KV, index: M.LibraryIndex, private ls: StoreLike | null, readonly now: () => number = Date.now) {
    this.index = index;
    this.state = kv.persistent ? 'saved' : 'memory';
  }

  /**
   * Open the library: IndexedDB if it works, else memory. On the first run, the design from
   * before the library existed (localStorage) becomes the first face; the old key is removed
   * only once the face is safely written.
   */
  static async open(opts: { kv?: KV; ls: StoreLike | null; now?: () => number; idbTimeoutMs?: number }): Promise<Library> {
    const now = opts.now ?? Date.now;
    let kv: KV;
    if (opts.kv) kv = opts.kv;
    else {
      try {
        kv = await IdbKV.open(opts.idbTimeoutMs);
      } catch {
        kv = new MemoryKV();
      }
    }
    let raw: unknown;
    try {
      raw = await kv.get('meta', 'index');
    } catch {
      kv = new MemoryKV();
      raw = undefined;
    }
    const lib = new Library(kv, raw === undefined ? M.emptyLibrary() : M.repairIndex(raw), opts.ls, now);
    const { lib: fresh, removed } = M.expireTrash(lib.index, now());
    lib.index = fresh;
    for (const id of removed) void lib.kv.del('faces', id).catch(() => {});
    if (raw === undefined) await lib.migrateLegacy();
    else if (removed.length) await lib.writeIndex();
    lib.listenToOtherTabs();
    return lib;
  }

  // Dialed open in two browser tabs: each tells the other when it writes the index, and the other
  // reads it back, so one tab's stale copy never overwrites faces the other just made.
  private channel: BroadcastChannel | null = null;
  private listenToOtherTabs(): void {
    if (!this.kv.persistent || typeof BroadcastChannel === 'undefined') return;
    try {
      this.channel = new BroadcastChannel('dialed-library');
      this.channel.onmessage = async () => {
        try {
          const raw = await this.kv.get('meta', 'index');
          if (raw === undefined) return;
          const fresh = M.repairIndex(raw);
          // Keep this tab's newer edit times and names for faces it's editing right now.
          for (const id of this.pendingDesigns.keys()) {
            const mine = M.getFace(this.index, id);
            if (mine) fresh.faces = fresh.faces.map((f) => (f.id === id ? { ...f, name: mine.name, updated: Math.max(f.updated, mine.updated) } : f));
          }
          this.index = fresh;
          this.emit();
        } catch {
          /* keep ours */
        }
      };
    } catch {
      this.channel = null;
    }
  }

  private async migrateLegacy(): Promise<void> {
    const saved = getItem(LEGACY_KEY, this.ls);
    if (!saved) return;
    let design: Design | null = null;
    try {
      const raw = JSON.parse(saved) as unknown;
      if (looksLikeDesign(raw)) design = normalizeDesign(raw).design;
    } catch {
      /* corrupt */
    }
    if (!design) {
      setItem(LEGACY_BROKEN_KEY, saved, this.ls);
      return;
    }
    const dev = getItem('dialed:device', this.ls);
    const deviceId = dev && DEVICES.some((d) => d.id === dev) ? dev : 'fr265';
    const face = this.addFaceToIndex(design, { name: design.name, deviceId });
    this.migrated = face;
    const ok = await this.write(async () => {
      await this.kv.put('faces', face.id, this.designs.get(face.id));
      await this.kv.put('meta', 'index', this.index);
    });
    // Keep the old key as the backup until the library has the face for real.
    if (ok && this.kv.persistent) removeItem(LEGACY_KEY, this.ls);
  }

  // ---------- events ----------

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    for (const l of this.listeners) l();
  }

  // ---------- writing ----------

  /** Run writes one after another; track whether storage is keeping up. */
  private write(fn: () => Promise<void>): Promise<boolean> {
    const p = this.chain.then(fn).then(
      () => {
        if (this.kv.persistent && this.state !== 'saved') { this.state = 'saved'; this.emit(); }
        try { this.channel?.postMessage('index'); } catch { /* closed */ }
        return true;
      },
      (e) => {
        const s: SaveState = isQuotaError(e) ? 'full' : 'error';
        if (this.state !== s) { this.state = s; this.emit(); }
        return false;
      },
    );
    this.chain = p;
    return p;
  }

  private writeIndex(): Promise<boolean> {
    const snapshot = this.index;
    return this.write(() => this.kv.put('meta', 'index', snapshot));
  }

  private setIndex(next: M.LibraryIndex): void {
    this.index = next;
    this.emit();
    void this.writeIndex();
  }

  /** Save a face's design soon (edits arrive many times a second while dragging). */
  saveDesign(id: string, design: Design, delay = 300): void {
    if (!M.getFace(this.index, id)) return;
    this.designs.set(id, design);
    this.pendingDesigns.set(id, design);
    const f = M.getFace(this.index, id)!;
    const nameChanged = M.cleanName(design.name, M.DEFAULT_FACE_NAME) !== f.name;
    this.index = M.touchFace(this.index, id, { name: design.name }, this.now());
    if (nameChanged) this.emit();
    clearTimeout(this.timers.get(id));
    this.timers.set(id, setTimeout(() => void this.flushDesign(id), delay));
  }

  private flushDesign(id: string): Promise<boolean> {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    const d = this.pendingDesigns.get(id);
    if (!d) return Promise.resolve(true);
    this.pendingDesigns.delete(id);
    const index = this.index;
    // Without IndexedDB, the face being edited still goes to localStorage, as before the library.
    if (!this.kv.persistent) {
      const ok = setItem(LEGACY_KEY, JSON.stringify(d), this.ls);
      if (!ok && this.state !== 'full') { this.state = 'full'; this.emit(); }
      return Promise.resolve(ok);
    }
    return this.write(async () => {
      await this.kv.put('faces', id, d);
      await this.kv.put('meta', 'index', index);
    }).then((ok) => {
      if (!ok) this.pendingDesigns.set(id, this.pendingDesigns.get(id) ?? d); // retry with the next save
      return ok;
    });
  }

  /** Write everything now (before unload, export, tests). */
  async flush(): Promise<boolean> {
    const ids = [...this.pendingDesigns.keys()];
    const results = await Promise.all(ids.map((id) => this.flushDesign(id)));
    const ok = await this.writeIndex();
    return ok && results.every(Boolean);
  }

  // ---------- faces ----------

  private addFaceToIndex(design: Design, opts: { name?: string; folder?: string | null; deviceId: string }): M.FaceMeta {
    const { lib, face } = M.addFace(this.index, { name: opts.name ?? design.name, folder: opts.folder, deviceId: opts.deviceId, now: this.now() });
    this.index = lib;
    this.designs.set(face.id, { ...design, name: face.name });
    return face;
  }

  /**
   * A new face from a design. `newAppId` gives it its own Connect IQ app id, so a copy installs
   * next to the original on the watch instead of replacing it.
   */
  createFace(design: Design, opts: { name?: string; folder?: string | null; deviceId: string; newAppId?: boolean }): M.FaceMeta {
    const d = opts.newAppId ? { ...design, id: uuid() } : design;
    const face = this.addFaceToIndex(d, opts);
    this.emit();
    const stored = this.designs.get(face.id)!;
    if (this.kv.persistent) {
      const index = this.index;
      void this.write(async () => {
        await this.kv.put('faces', face.id, stored);
        await this.kv.put('meta', 'index', index);
      });
    } else {
      this.saveDesign(face.id, stored, 0);
    }
    return face;
  }

  /** The face's design: from memory, else storage. A damaged one opens as an empty face. */
  async loadDesign(id: string): Promise<Design | null> {
    const cached = this.designs.get(id);
    if (cached) return cached;
    if (!M.getFace(this.index, id)) return null;
    let raw: unknown;
    try {
      raw = await this.kv.get('faces', id);
    } catch {
      raw = undefined;
    }
    const f = M.getFace(this.index, id)!;
    const d = looksLikeDesign(raw) ? normalizeDesign(raw).design : normalizeDesign({ name: f.name, elements: [] }).design;
    const design = { ...d, name: f.name };
    this.designs.set(id, design);
    return design;
  }

  /** A design already in memory (open tabs, thumbnails drawn). */
  peekDesign(id: string): Design | undefined {
    return this.designs.get(id);
  }

  renameFace(id: string, name: string): string {
    const r = M.renameFace(this.index, id, name);
    const d = this.designs.get(id);
    if (d && d.name !== r.name) this.designs.set(id, { ...d, name: r.name });
    this.setIndex(r.lib);
    if (d) this.saveDesign(id, this.designs.get(id)!, 0);
    return r.name;
  }

  setDevice(id: string, deviceId: string): void {
    const f = M.getFace(this.index, id);
    if (!f || f.deviceId === deviceId) return;
    this.setIndex({ ...this.index, faces: this.index.faces.map((x) => (x.id === id ? { ...x, deviceId } : x)) });
  }

  moveFace(id: string, folder: string | null): void {
    const r = M.moveFace(this.index, id, folder);
    const d = this.designs.get(id);
    if (d && d.name !== r.name) this.saveDesign(id, { ...d, name: r.name }, 0);
    this.setIndex(r.lib);
  }

  async duplicateFace(id: string): Promise<M.FaceMeta | null> {
    const d = await this.loadDesign(id);
    const f = M.getFace(this.index, id);
    if (!d || !f) return null;
    const stem = /^(.*) copy( \d+)?$/.exec(f.name)?.[1] ?? f.name;
    return this.createFace(structuredClone(d), { name: `${[...stem].slice(0, M.MAX_NAME - 5).join('')} copy`, folder: f.folder, deviceId: f.deviceId, newAppId: true });
  }

  deleteFace(id: string): void {
    this.setIndex(M.deleteFace(this.index, id, this.now()));
  }

  restoreFace(id: string): M.FaceMeta | undefined {
    const r = M.restoreFace(this.index, id);
    if (r.face) {
      const d = this.designs.get(id);
      if (d && d.name !== r.face.name) this.designs.set(id, { ...d, name: r.face.name });
    }
    this.setIndex(r.lib);
    return r.face;
  }

  purge(ids: string[]): void {
    const r = M.purge(this.index, ids);
    for (const id of r.removed) {
      this.designs.delete(id);
      this.pendingDesigns.delete(id);
      void this.write(() => this.kv.del('faces', id));
    }
    this.setIndex(r.lib);
  }

  emptyTrash(): number {
    const ids = M.trash(this.index).map((f) => f.id);
    this.purge(ids);
    return ids.length;
  }

  // ---------- folders ----------

  addFolder(parent: string | null, name?: string): M.Folder {
    const r = M.addFolder(this.index, { parent, name, now: this.now() });
    this.setIndex(r.lib);
    return r.folder;
  }
  renameFolder(id: string, name: string): string {
    const r = M.renameFolder(this.index, id, name);
    this.setIndex(r.lib);
    return r.name;
  }
  moveFolder(id: string, parent: string | null): void {
    this.setIndex(M.moveFolder(this.index, id, parent));
  }
  deleteFolder(id: string): string[] {
    const r = M.deleteFolder(this.index, id, this.now());
    this.setIndex(r.lib);
    return r.faces;
  }

  // ---------- backup ----------

  /** Every live face as a zip, folders and all. */
  async exportZip(): Promise<Uint8Array> {
    await this.flush();
    for (const f of this.index.faces) if (!f.deletedAt) await this.loadDesign(f.id);
    return exportLibraryZip(this.index, (id) => this.designs.get(id));
  }

  /** Add .dialed.json files (from a zip or picked one by one) under a folder; nothing is overwritten. */
  importFiles(files: IncomingFile[], into: string | null, deviceId: string): { faces: M.FaceMeta[]; skipped: string[] } {
    const r = importFiles(this.index, files, into, deviceId, this.now());
    this.index = r.lib;
    for (const f of r.faces) this.designs.set(f.meta.id, f.design);
    this.emit();
    const index = this.index;
    void this.write(async () => {
      for (const f of r.faces) await this.kv.put('faces', f.meta.id, f.design);
      await this.kv.put('meta', 'index', index);
    });
    return { faces: r.faces.map((f) => f.meta), skipped: r.skipped };
  }

  // ---------- open tabs ----------

  async loadSession(): Promise<Session> {
    try {
      const s = await this.kv.get<Session>('meta', 'session');
      const live = new Set(this.index.faces.filter((f) => !f.deletedAt).map((f) => f.id));
      const tabs = Array.isArray(s?.tabs) ? s!.tabs.filter((t) => typeof t === 'string' && live.has(t)) : [];
      const active = s?.active && tabs.includes(s.active) ? s.active : tabs[0] ?? null;
      return { tabs: [...new Set(tabs)], active };
    } catch {
      return { tabs: [], active: null };
    }
  }
  saveSession(s: Session): void {
    void this.write(() => this.kv.put('meta', 'session', s));
  }
}
