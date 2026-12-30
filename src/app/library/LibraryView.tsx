// My Faces: every face, in folders, like a document browser. Live thumbnails on each face's own
// watch (or a list), breadcrumbs, search, sort, inline rename, duplicate, move (drag onto a folder or
// the Move menu), Recently Deleted with restore, and a backup zip. Loaded on demand.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight, Copy, Download, Folder as FolderIcon, FolderInput, FolderPlus, Ellipsis, LayoutGrid, List, Pencil, Plus, RotateCcw,
  Search, Trash2, Upload, WandSparkles, X, TriangleExclamationPoint, Undo2, FolderOpen,
} from 'lucide-static';
import { getDevice } from '../../core/devices';
import type { Design } from '../../core/schema';
import { FaceThumb } from '../FaceThumb';
import { download } from '../files';
import { gridKeys } from '../onboarding/state';
import { getItem, setItem } from '../storage';
import { Dialog, I, MenuItem, Popover, Segmented, toast, useMedia, PHONE_QUERY } from '../ui';
import { filesFromZip, type IncomingFile } from './backup';
import type { Library, SaveState } from './library';
import * as M from './model';
import './library.css';

type Item = { kind: 'folder'; folder: M.Folder } | { kind: 'face'; face: M.FaceMeta };
const FACE_MIME = 'application/x-dialed-face';
const FOLDER_MIME = 'application/x-dialed-folder';

export default function LibraryView({ library, index, state, openTabs, canClose, onClose, onOpen, onNew, onGuided }: {
  library: Library; index: M.LibraryIndex; state: SaveState; openTabs: string[]; canClose: boolean;
  onClose: () => void; onOpen: (id: string) => void; onNew: (folder: string | null) => void; onGuided: () => void;
}) {
  const phone = useMedia(PHONE_QUERY);
  const [folder, setFolder] = useState<string | null>(null);
  const [trashMode, setTrashMode] = useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<M.SortKey>(() => (getItem('dialed:lib-sort') === 'name' ? 'name' : 'updated'));
  const [view, setView] = useState<'grid' | 'list'>(() => (getItem('dialed:lib-view') === 'list' ? 'list' : 'grid'));
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ item: Item; anchor: HTMLElement } | null>(null);
  const [moving, setMoving] = useState<M.FaceMeta | M.Folder | null>(null);
  const [confirm, setConfirm] = useState<null | { title: string; body: string; ok: string; run: () => void }>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const menuAnchor = useRef<HTMLElement | null>(null);
  useEffect(() => { setItem('dialed:lib-sort', sort); }, [sort]);
  useEffect(() => { setItem('dialed:lib-view', view); }, [view]);
  // The folder we're in was deleted (here or in another tab): go up.
  useEffect(() => { if (folder && !M.getFolder(index, folder)) setFolder(null); }, [index, folder]);
  // Focus lands inside on open; Escape closes (when there's a face to go back to).
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    (box.current?.querySelector<HTMLElement>('.lv-body [data-nav]') ?? box.current?.querySelector<HTMLElement>('.lv-search input'))?.focus();
    // Back to where you were (or the My Faces button) when it closes.
    return () => { (opener?.isConnected && opener !== document.body ? opener : document.querySelector<HTMLElement>('.faces-btn'))?.focus(); };
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !renaming && !menu && !moving && !confirm && !document.querySelector('.backdrop')) {
        if (query) setQuery('');
        else if (canClose) onClose();
      }
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [renaming, menu, moving, confirm, query, canClose, onClose]);

  const searching = query.trim().length > 0 && !trashMode;
  const { folders, faces } = useMemo(() => {
    if (trashMode) return { folders: [] as M.Folder[], faces: M.trash(index) };
    if (searching) return { folders: [] as M.Folder[], faces: M.search(index, query, sort) };
    return M.children(index, folder, sort);
  }, [index, folder, sort, query, trashMode, searching]);
  const items: Item[] = [...folders.map((f) => ({ kind: 'folder' as const, folder: f })), ...faces.map((f) => ({ kind: 'face' as const, face: f }))];
  const crumbs = M.breadcrumbs(index, folder);
  const trashCount = M.trash(index).length;
  const liveCount = index.faces.filter((f) => !f.deletedAt).length;

  // ---------- actions ----------
  const go = (f: string | null) => { setTrashMode(false); setQuery(''); setFolder(f); };
  const del = (f: M.FaceMeta) => {
    library.deleteFace(f.id);
    toast(`Moved “${f.name}” to Recently Deleted.`, { label: 'Undo', run: () => library.restoreFace(f.id) });
  };
  const delFolder = (f: M.Folder) => {
    const inside = index.faces.filter((x) => !x.deletedAt && x.folder && M.descendants(index, f.id).has(x.folder)).length;
    const run = () => {
      const moved = library.deleteFolder(f.id);
      toast(moved.length ? `Deleted “${f.name}”. Its ${moved.length} face${moved.length > 1 ? 's are' : ' is'} in Recently Deleted.` : `Deleted “${f.name}”.`);
    };
    if (!inside) return run();
    setConfirm({ title: `Delete “${f.name}”?`, body: `The ${inside} face${inside > 1 ? 's' : ''} in it go to Recently Deleted for ${M.TRASH_DAYS} days, so you can restore them.`, ok: 'Delete folder', run });
  };
  const dup = async (f: M.FaceMeta) => {
    const c = await library.duplicateFace(f.id);
    if (c) { toast(`Made “${c.name}”.`); setRenaming(c.id); }
  };
  const newFolder = () => {
    const f = library.addFolder(folder);
    setRenaming(f.id);
  };
  const exportAll = async () => {
    try {
      const zip = await library.exportZip();
      const day = new Date().toISOString().slice(0, 10);
      download(`Dialed faces ${day}.zip`, new Blob([zip as BlobPart], { type: 'application/zip' }));
      toast(`Exported ${liveCount} face${liveCount === 1 ? '' : 's'}. Keep the zip somewhere safe.`);
    } catch (e) {
      toast('Couldn’t export the library: ' + (e as Error).message);
    }
  };
  const importPicked = async (list: FileList | null) => {
    if (!list?.length) return;
    const files: IncomingFile[] = [];
    const bad: string[] = [];
    for (const f of [...list]) {
      try {
        if (/\.zip$/i.test(f.name) || f.type === 'application/zip') files.push(...filesFromZip(new Uint8Array(await f.arrayBuffer())));
        else files.push({ path: f.name, text: await f.text() });
      } catch {
        bad.push(f.name);
      }
    }
    const into = trashMode || searching ? null : folder;
    const r = library.importFiles(files, into, openTabs.length ? (M.getFace(index, openTabs[0])?.deviceId ?? 'fr265') : 'fr265');
    const skipped = [...bad, ...r.skipped];
    toast(r.faces.length
      ? `Imported ${r.faces.length} face${r.faces.length === 1 ? '' : 's'}${skipped.length ? `; skipped ${skipped.length} file${skipped.length === 1 ? '' : 's'} that weren’t designs` : ''}.`
      : `Nothing to import: ${skipped.length ? 'those files aren’t Dialed designs' : 'no designs found'}.`);
    if (fileInput.current) fileInput.current.value = '';
  };

  // ---------- drag to move ----------
  const dragProps = (it: Item) => ({
    draggable: !trashMode && renaming !== (it.kind === 'face' ? it.face.id : it.folder.id),
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(it.kind === 'face' ? FACE_MIME : FOLDER_MIME, it.kind === 'face' ? it.face.id : it.folder.id);
      e.dataTransfer.effectAllowed = 'move';
    },
  });
  const dropProps = (target: string | null, key = target ?? 'root') => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(FACE_MIME) && !e.dataTransfer.types.includes(FOLDER_MIME)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (dropOn !== key) setDropOn(key);
    },
    onDragLeave: () => setDropOn((d) => (d === key ? null : d)),
    onDrop: (e: React.DragEvent) => {
      setDropOn(null);
      const face = e.dataTransfer.getData(FACE_MIME);
      const dir = e.dataTransfer.getData(FOLDER_MIME);
      if (!face && !dir) return;
      e.preventDefault();
      const where = target === null ? 'My Faces' : M.getFolder(index, target)?.name;
      if (face) {
        const f = M.getFace(index, face);
        if (!f || f.folder === target) return;
        library.moveFace(face, target);
        toast(`Moved “${f.name}” to ${where}.`);
      } else if (dir && dir !== target) {
        const before = M.getFolder(index, dir);
        library.moveFolder(dir, target);
        if (before && M.getFolder(library.index, dir)?.parent !== before.parent) toast(`Moved “${before.name}” to ${where}.`);
      }
    },
  });

  // ---------- rendering ----------
  const tree = (parent: string | null, depth: number): React.ReactNode =>
    M.children(index, parent, 'name').folders.map((f) => (
      <div key={f.id}>
        <button className={'lv-side-item' + (!trashMode && !searching && folder === f.id ? ' on' : '') + (dropOn === 'side:' + f.id ? ' drop' : '')}
          style={{ paddingLeft: 12 + depth * 14 }} onClick={() => go(f.id)} {...dropProps(f.id, 'side:' + f.id)}>
          <I svg={FolderIcon} /><span>{f.name}</span>
        </button>
        {tree(f.id, depth + 1)}
      </div>
    ));

  const title = trashMode ? 'Recently Deleted' : searching ? 'Search' : crumbs.length ? crumbs[crumbs.length - 1].name : 'My Faces';

  return (
    <div className="lib-view" role="dialog" aria-modal="true" aria-label="My Faces" ref={box}>
      {!phone && (
        <aside className="lv-side" aria-label="Places">
          <div className="lv-side-title">My Faces</div>
          <button className={'lv-side-item' + (!trashMode && !searching && folder === null ? ' on' : '') + (dropOn === 'side:root' ? ' drop' : '')}
            onClick={() => go(null)} {...dropProps(null, 'side:root')}>
            <I svg={LayoutGrid} /><span>All faces</span><span className="lv-count">{liveCount}</span>
          </button>
          {tree(null, 0)}
          <button className="lv-side-item lv-side-new" onClick={() => { go(folder); newFolder(); }}><I svg={FolderPlus} /><span>New folder</span></button>
          <div className="lv-side-spacer" />
          <button className={'lv-side-item' + (trashMode ? ' on' : '')} onClick={() => { setTrashMode(true); setQuery(''); }}>
            <I svg={Trash2} /><span>Recently Deleted</span>{trashCount > 0 && <span className="lv-count">{trashCount}</span>}
          </button>
        </aside>
      )}
      <section className="lv-main">
        <header className="lv-head">
          <div className="lv-title-row">
            {canClose && (
              <button className="btn icon ghost lv-close" onClick={onClose} aria-label="Back to the editor" title="Back to the editor (Esc)"><I svg={X} /></button>
            )}
            <nav className="lv-crumbs" aria-label="Folder path">
              {trashMode ? (
                <>
                  <button className="lv-crumb" onClick={() => go(null)}>My Faces</button>
                  <I svg={ChevronRight} className="lv-sep" /><span className="lv-crumb cur" aria-current="page">Recently Deleted</span>
                </>
              ) : (
                <>
                  <button className={'lv-crumb' + (dropOn === 'crumb:root' ? ' drop' : '') + (!crumbs.length ? ' cur' : '')} aria-current={!crumbs.length ? 'page' : undefined}
                    onClick={() => go(null)} {...dropProps(null, 'crumb:root')}>My Faces</button>
                  {crumbs.map((c, i) => (
                    <span key={c.id} className="lv-crumb-wrap">
                      <I svg={ChevronRight} className="lv-sep" />
                      <button className={'lv-crumb' + (dropOn === 'crumb:' + c.id ? ' drop' : '') + (i === crumbs.length - 1 ? ' cur' : '')} aria-current={i === crumbs.length - 1 ? 'page' : undefined}
                        onClick={() => go(c.id)} {...dropProps(c.id, 'crumb:' + c.id)}>{c.name}</button>
                    </span>
                  ))}
                </>
              )}
            </nav>
            <div className="lv-spacer" />
            {!trashMode && <button className="btn primary capsule" onClick={() => onNew(searching ? null : folder)} title="New face (⌥N)"><I svg={Plus} /><span>New face</span></button>}
          </div>
          <div className="lv-tools">
            <label className="lv-search search">
              <I svg={Search} />
              <input className="input" type="search" placeholder="Search all faces" aria-label="Search all faces" value={query}
                onChange={(e) => { setQuery(e.target.value); if (trashMode) setTrashMode(false); }} />
            </label>
            {!trashMode && <button className="btn ghost small" onClick={newFolder} title="New folder"><I svg={FolderPlus} /><span className="hide-sm">New folder</span></button>}
            {phone && !trashMode && (
              <button className="btn ghost small" onClick={() => { setTrashMode(true); setQuery(''); }}><I svg={Trash2} />{trashCount > 0 ? trashCount : ''}<span className="sr-only">Recently Deleted</span></button>
            )}
            <div className="lv-spacer" />
            {!trashMode && (
              <Segmented label="Sort by" value={sort} onChange={setSort} options={[{ value: 'updated', label: phone ? 'Edited' : 'Last edited', title: 'Last edited' }, { value: 'name', label: 'Name' }]} />
            )}
            <Segmented label="View" value={view} onChange={setView} options={[
              { value: 'grid', label: <I svg={LayoutGrid} />, title: 'Grid' }, { value: 'list', label: <I svg={List} />, title: 'List' },
            ]} />
          </div>
          {trashMode && trashCount > 0 && (
            <div className="lv-trash-bar">
              <span className="note">Faces stay here for {M.TRASH_DAYS} days, then they’re gone for good.</span>
              <button className="btn small" onClick={() => setConfirm({
                title: 'Empty Recently Deleted?', body: `${trashCount} face${trashCount > 1 ? 's' : ''} will be gone for good. This can’t be undone.`, ok: 'Empty',
                run: () => { const n = library.emptyTrash(); toast(`Deleted ${n} face${n === 1 ? '' : 's'} for good.`); },
              })}>Empty</button>
            </div>
          )}
          {state !== 'saved' && (
            <div className="lv-warn" role="alert">
              <I svg={TriangleExclamationPoint} />
              {state === 'memory' ? 'This browser isn’t letting Dialed save (private mode or storage turned off). Export your library before you close the tab.'
                : state === 'full' ? 'Browser storage is full: recent changes aren’t saved. Empty Recently Deleted, delete faces you don’t need, or export your library.'
                  : 'Couldn’t save recent changes. Export your library to be safe.'}
            </div>
          )}
        </header>

        <div className="lv-body" {...(!trashMode && !searching ? dropProps(folder, 'body') : {})}>
          {items.length === 0 ? (
            <Empty trash={trashMode} search={searching ? query : ''} root={folder === null} onNew={() => onNew(folder)} onGuided={onGuided} />
          ) : (
            <div className={view === 'grid' ? 'lv-grid' : 'lv-list'} role="list" aria-label={title} onKeyDown={gridKeys}>
              {items.map((it) => it.kind === 'folder' ? (
                <FolderCard key={it.folder.id} folder={it.folder} index={index} view={view} renaming={renaming === it.folder.id} drop={dropOn === it.folder.id}
                  onOpen={() => go(it.folder.id)} onRename={(n) => { if (n !== null) library.renameFolder(it.folder.id, n); setRenaming(null); }}
                  onStartRename={() => setRenaming(it.folder.id)} onMenu={(el) => { menuAnchor.current = el; setMenu({ item: it, anchor: el }); }}
                  drag={dragProps(it)} dropProps={dropProps(it.folder.id)} />
              ) : (
                <FaceCard key={it.face.id} face={it.face} library={library} index={index} view={view} trash={trashMode} showPath={searching} open={openTabs.includes(it.face.id)}
                  renaming={renaming === it.face.id}
                  onOpen={() => (trashMode ? undefined : onOpen(it.face.id))}
                  onRename={(n) => { if (n !== null) { const final = library.renameFace(it.face.id, n); if (final !== M.cleanName(n, M.DEFAULT_FACE_NAME)) toast(`Named it “${final}”: that name is taken in this folder.`); } setRenaming(null); }}
                  onStartRename={() => setRenaming(it.face.id)} onMenu={(el) => { menuAnchor.current = el; setMenu({ item: it, anchor: el }); }}
                  onRestore={() => { const f = library.restoreFace(it.face.id); if (f) toast(`Restored “${f.name}” to ${M.folderPath(library.index, f.folder)}.`); }}
                  onPurge={() => setConfirm({ title: `Delete “${it.face.name}” for good?`, body: 'This can’t be undone.', ok: 'Delete', run: () => library.purge([it.face.id]) })}
                  drag={dragProps(it)} />
              ))}
            </div>
          )}
        </div>

        <footer className="lv-foot">
          <p className="note"><I svg={TriangleExclamationPoint} />Faces are saved in this browser only. Clearing browsing data erases them, so export your library now and then.</p>
          <div className="lv-foot-btns">
            <button className="btn small" onClick={() => fileInput.current?.click()}><I svg={Upload} /> Import</button>
            <button className="btn small" onClick={exportAll} disabled={!liveCount}><I svg={Download} /> Export library</button>
          </div>
          <input ref={fileInput} type="file" hidden multiple accept=".zip,.json,application/zip,application/json" onChange={(e) => importPicked(e.target.files)} />
        </footer>
      </section>

      <Popover anchor={menuAnchor} open={!!menu} onClose={() => setMenu(null)} label="Face actions" menu align="end" className="menu">
        {menu?.item.kind === 'face' && (() => {
          const f = menu.item.face;
          return (
            <>
              <MenuItem icon={FolderOpen} title="Open" onClick={() => { setMenu(null); onOpen(f.id); }} />
              <MenuItem icon={Pencil} title="Rename" sub="Enter" onClick={() => { setMenu(null); setRenaming(f.id); }} />
              <MenuItem icon={Copy} title="Duplicate" onClick={() => { setMenu(null); void dup(f); }} />
              <MenuItem icon={FolderInput} title="Move to…" onClick={() => { setMenu(null); setMoving(f); }} />
              <hr />
              <MenuItem icon={Trash2} title="Delete" sub={`Kept in Recently Deleted for ${M.TRASH_DAYS} days`} onClick={() => { setMenu(null); del(f); }} />
            </>
          );
        })()}
        {menu?.item.kind === 'folder' && (() => {
          const f = menu.item.folder;
          return (
            <>
              <MenuItem icon={FolderOpen} title="Open" onClick={() => { setMenu(null); go(f.id); }} />
              <MenuItem icon={Pencil} title="Rename" sub="Enter" onClick={() => { setMenu(null); setRenaming(f.id); }} />
              <MenuItem icon={FolderInput} title="Move to…" onClick={() => { setMenu(null); setMoving(f); }} />
              <hr />
              <MenuItem icon={Trash2} title="Delete folder" sub="Its faces go to Recently Deleted" onClick={() => { setMenu(null); delFolder(f); }} />
            </>
          );
        })()}
      </Popover>

      {moving && <MoveDialog index={index} item={moving} onClose={() => setMoving(null)} onMove={(to) => {
        const isFace = 'deviceId' in moving;
        if (isFace) library.moveFace(moving.id, to); else library.moveFolder(moving.id, to);
        toast(`Moved “${moving.name}” to ${to === null ? 'My Faces' : M.getFolder(index, to)?.name}.`);
        setMoving(null);
      }} />}
      {confirm && (
        <Dialog title={confirm.title} onClose={() => setConfirm(null)} width={420}>
          <p>{confirm.body}</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => setConfirm(null)}>Cancel</button>
            <button className="btn danger" onClick={() => { confirm.run(); setConfirm(null); }}>{confirm.ok}</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

// ---------- cards ----------

/**
 * Enter renames, like Finder. It starts on key up: started on key down, the rest of that key
 * press lands in the new name field and closes it again.
 */
function renameOnEnter(start: (() => void) | null) {
  let down = false;
  return {
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' && start) { e.preventDefault(); down = true; } },
    onKeyUp: (e: React.KeyboardEvent) => { if (e.key === 'Enter' && down && start) { e.preventDefault(); down = false; start(); } },
  };
}

function ago(t: number, now = Date.now()): string {
  const s = (now - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 2 * 86400) return 'yesterday';
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(now - t > 300 * 86400000 ? { year: 'numeric' } : {}) });
}

/** The design behind a card, loaded as it's shown and refreshed when the face is edited. */
function useDesign(library: Library, id: string, updated: number): Design | undefined {
  const [d, setD] = useState<Design | undefined>(() => library.peekDesign(id));
  useEffect(() => {
    let live = true;
    const now = library.peekDesign(id);
    if (now) setD(now);
    else void library.loadDesign(id).then((x) => { if (live && x) setD(x); });
    return () => { live = false; };
  }, [library, id, updated]);
  return d;
}

function NameField({ value, onDone, label }: { value: string; onDone: (v: string | null) => void; label: string }) {
  const [v, setV] = useState(value);
  const done = useRef(false);
  const finish = (x: string | null) => { if (done.current) return; done.current = true; onDone(x); };
  return (
    <input className="input lv-rename" value={v} autoFocus maxLength={M.MAX_NAME} aria-label={label} spellCheck={false}
      onFocus={(e) => e.currentTarget.select()} onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(v);
        if (e.key === 'Escape') finish(null);
      }}
      // Leaving the window mid-rename (another app) keeps the field open, as in Finder.
      onBlur={() => { if (document.hasFocus()) finish(v); }} onClick={(e) => e.stopPropagation()} />
  );
}

function FaceCard({ face, library, index, view, trash, showPath, open, renaming, onOpen, onRename, onStartRename, onMenu, onRestore, onPurge, drag }: {
  face: M.FaceMeta; library: Library; index: M.LibraryIndex; view: 'grid' | 'list'; trash: boolean; showPath: boolean; open: boolean; renaming: boolean;
  onOpen: () => void; onRename: (n: string | null) => void; onStartRename: () => void; onMenu: (el: HTMLElement) => void;
  onRestore: () => void; onPurge: () => void; drag: object;
}) {
  const design = useDesign(library, face.id, face.updated);
  const device = getDevice(face.deviceId);
  const sub = trash
    ? `${M.daysLeft(face, Date.now())} day${M.daysLeft(face, Date.now()) === 1 ? '' : 's'} left`
    : showPath ? M.folderPath(index, face.folder) : `${ago(face.updated)} · ${device.short}`;
  return (
    <div className={'lv-item lv-face' + (open ? ' is-open' : '')} role="listitem" {...drag}
      onContextMenu={(e) => { if (trash) return; e.preventDefault(); onMenu(e.currentTarget.querySelector('.lv-more') as HTMLElement); }}>
      <button className="lv-open" data-nav aria-label={`${face.name}${open ? ', open in a tab' : ''}. ${trash ? sub : 'Open'}`} disabled={trash && false}
        onClick={onOpen} {...renameOnEnter(trash ? null : onStartRename)}
        title={trash ? undefined : 'Open (Space) · Rename (Enter)'}>
        <FaceThumb design={design} deviceId={face.deviceId} bezel={view === 'grid'} />
      </button>
      <div className="lv-text">
        {renaming ? <NameField value={face.name} onDone={onRename} label="Face name" /> : (
          <div className="lv-name" onDoubleClick={() => !trash && onStartRename()} title={face.name}>{face.name}{open && <span className="lv-dot" title="Open in a tab" />}</div>
        )}
        <div className="lv-sub">{sub}</div>
      </div>
      {trash ? (
        <div className="lv-trash-actions">
          <button className="btn small" onClick={onRestore}><I svg={RotateCcw} /> Restore</button>
          <button className="btn small ghost" onClick={onPurge} aria-label={`Delete ${face.name} for good`}><I svg={Trash2} /></button>
        </div>
      ) : (
        <button className="btn icon ghost small lv-more" aria-label={`More for ${face.name}`} aria-haspopup="menu" onClick={(e) => onMenu(e.currentTarget)}><I svg={Ellipsis} /></button>
      )}
    </div>
  );
}

function FolderCard({ folder, index, view, renaming, drop, onOpen, onRename, onStartRename, onMenu, drag, dropProps }: {
  folder: M.Folder; index: M.LibraryIndex; view: 'grid' | 'list'; renaming: boolean; drop: boolean;
  onOpen: () => void; onRename: (n: string | null) => void; onStartRename: () => void; onMenu: (el: HTMLElement) => void; drag: object; dropProps: object;
}) {
  const kids = M.children(index, folder.id);
  const n = kids.faces.length, k = kids.folders.length;
  const sub = [n ? `${n} face${n > 1 ? 's' : ''}` : '', k ? `${k} folder${k > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ') || 'Empty';
  return (
    <div className={'lv-item lv-folder' + (drop ? ' drop' : '')} role="listitem" {...drag} {...dropProps}
      onContextMenu={(e) => { e.preventDefault(); onMenu(e.currentTarget.querySelector('.lv-more') as HTMLElement); }}>
      <button className="lv-open" data-nav aria-label={`Folder ${folder.name}, ${sub}. Open`} onClick={onOpen}
        {...renameOnEnter(onStartRename)} title="Open (Space) · Rename (Enter)">
        <span className={'lv-folder-icon' + (view === 'list' ? ' small' : '')}><I svg={FolderIcon} /></span>
      </button>
      <div className="lv-text">
        {renaming ? <NameField value={folder.name} onDone={onRename} label="Folder name" /> : (
          <div className="lv-name" onDoubleClick={onStartRename} title={folder.name}>{folder.name}</div>
        )}
        <div className="lv-sub">{sub}</div>
      </div>
      <button className="btn icon ghost small lv-more" aria-label={`More for folder ${folder.name}`} aria-haspopup="menu" onClick={(e) => onMenu(e.currentTarget)}><I svg={Ellipsis} /></button>
    </div>
  );
}

function Empty({ trash, search, root, onNew, onGuided }: { trash: boolean; search: string; root: boolean; onNew: () => void; onGuided: () => void }) {
  if (trash) return <div className="lv-empty"><I svg={Trash2} /><h2>Nothing in Recently Deleted</h2><p>Deleted faces stay here for {M.TRASH_DAYS} days, then they’re gone.</p></div>;
  if (search) return <div className="lv-empty"><I svg={Search} /><h2>No faces match “{search}”</h2><p>Search looks at face and folder names in every folder.</p></div>;
  if (root) {
    return (
      <div className="lv-empty">
        <I svg={LayoutGrid} />
        <h2>No faces yet.</h2>
        <p>Start from a template or your current face.</p>
        <div className="row">
          <button className="btn primary" data-nav onClick={onNew}><I svg={Plus} /> Start from a template</button>
          <button className="btn" data-nav onClick={onGuided}><I svg={WandSparkles} /> Start from your current face</button>
        </div>
      </div>
    );
  }
  return (
    <div className="lv-empty">
      <I svg={FolderIcon} />
      <h2>This folder is empty.</h2>
      <p>Drag faces onto it, use Move in a face’s menu, or make a new one here.</p>
      <button className="btn primary" data-nav onClick={onNew}><I svg={Plus} /> New face here</button>
    </div>
  );
}

function MoveDialog({ index, item, onClose, onMove }: { index: M.LibraryIndex; item: M.FaceMeta | M.Folder; onClose: () => void; onMove: (to: string | null) => void }) {
  const isFace = 'deviceId' in item;
  const here = isFace ? (item as M.FaceMeta).folder : (item as M.Folder).parent;
  const blocked = isFace ? new Set<string>() : M.descendants(index, item.id);
  const rows: { id: string | null; name: string; depth: number }[] = [{ id: null, name: 'My Faces', depth: 0 }];
  const walk = (parent: string | null, depth: number) => {
    for (const f of M.children(index, parent, 'name').folders) {
      if (blocked.has(f.id)) continue;
      rows.push({ id: f.id, name: f.name, depth });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 1);
  return (
    <Dialog title={`Move “${item.name}” to…`} onClose={onClose} width={420}>
      <div className="lv-move" role="list" onKeyDown={gridKeys}>
        {rows.map((r) => (
          <button key={r.id ?? 'root'} data-nav className={'lv-move-row' + (r.id === here ? ' here' : '')} style={{ paddingLeft: 12 + r.depth * 16 }}
            disabled={r.id === here} onClick={() => onMove(r.id)}>
            <I svg={r.id === null ? LayoutGrid : FolderIcon} /><span>{r.name}</span>{r.id === here && <span className="note">(here now)</span>}
          </button>
        ))}
        {rows.length === 1 && <p className="note">No folders yet. Make one with New folder in My Faces.</p>}
      </div>
    </Dialog>
  );
}

void Undo2;
