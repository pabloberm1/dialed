import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Undo2, Redo2, Moon, Sun, Share, Download, Link, ImageDown, Braces, Upload, GitPullRequest, Keyboard, Bot,
  Play, Pause, SlidersHorizontal, ChevronDown, CirclePlus, Layers, SlidersVertical, Watch, Check, TriangleExclamationPoint,
  LayoutGrid, Plus, X,
} from 'lucide-static';
import { DEVICES, getDevice } from '../core/devices';
import { defaultSamples, FIELD_BY_ID, FIELDS, type FieldId, type SampleData } from '../core/fields';
import { formatValue } from '../core/format';
import { getFace } from './library/model';
import type { Library } from './library/library';
import { useLibrary } from './library/useLibrary';
import { TabBar } from './TabBar';
import { NewFaceDialog } from './NewFaceDialog';
import { validDevice, bootOk, type Boot } from './boot';
import { boundField, normalizeDesign, newId, type Design, type Element } from '../core/schema';
import { track } from './analytics';
import { linkHash, designFromHash } from '../core/share';
import { aiPrompt } from '../core/aiPrompt';
import { Inspector } from './Inspector';
import { LeftPanel } from './LeftPanel';
import { MiniWatch, Stage } from './Stage';
import { limitStatus, zoneFor } from './design';
import { BROKEN_KEY, EditorDoc, setFlushSaves, starterDesign, useEditor, type Editor } from './store';
import { getItem, setItem } from './storage';
import {
  copyText, Dialog, I, Logo, MenuItem, PHONE_QUERY, Popover, RingGauge, Segmented, Sheet, Slider, Toasts, toast, useAppearance, useMedia,
} from './ui';
import { downloadJson, downloadText } from './files';
import { AD_TIME } from './preview';
import type { OnboardingResult } from './onboarding/Onboarding';
import { setOnboarding, shouldOnboard } from './onboarding/state';

export const REPO = 'pabloberm1/dialed';

// Loaded when first needed: most visits never open them, and first paint shouldn't wait.
const Onboarding = lazy(() => import('./onboarding/Onboarding').then((m) => ({ default: m.Onboarding })));
const Coach = lazy(() => import('./onboarding/Coach').then((m) => ({ default: m.Coach })));
const ExportDialog = lazy(() => import('./ExportDialog'));
const LibraryView = lazy(() => import('./library/LibraryView'));

/** Download the saved design that couldn't be opened. */
function downloadBroken(): void {
  const raw = getItem(BROKEN_KEY);
  if (raw) downloadText('dialed-recovered.dialed.json', raw);
}

/** Stand-in while no face is open (the library is showing): never saved. */
const NO_FACE = new EditorDoc('', { ...starterDesign(), name: 'No face open', elements: [] }, 'fr265');

export function App({ library, boot }: { library: Library; boot: Boot }) {
  const lib = useLibrary(library);
  const docs = useRef(new Map<string, EditorDoc>());
  const docFor = (id: string): EditorDoc | null => {
    let d = docs.current.get(id);
    if (!d) {
      const meta = getFace(library.index, id);
      const design = library.peekDesign(id);
      if (!meta || !design) return null;
      d = new EditorDoc(id, design, validDevice(meta.deviceId) ?? 'fr265');
      docs.current.set(id, d);
    }
    return d;
  };
  const [tabs, setTabs] = useState<string[]>(() => boot.tabs.filter((id) => docFor(id)));
  const [active, setActive] = useState<string | null>(() => (boot.active && docFor(boot.active) ? boot.active : null));
  const doc = (active && docFor(active)) || NO_FACE;
  const [libraryOpen, setLibraryOpen] = useState(() => boot.problem === 'crashed' || !active);
  const editor = useEditor(doc,
    (d) => { if (d !== NO_FACE) library.saveDesign(d.faceId, d.design); },
    (d) => {
      if (d === NO_FACE) return;
      const final = library.renameFace(d.faceId, d.design.name);
      if (final !== d.design.name) { d.design = { ...d.design, name: final }; lastRender((x) => x + 1); }
    });
  const [, lastRender] = useState(0);
  const [onboarding, setOnboardingOpen] = useState(() => shouldOnboard(!!boot.shared, !boot.starter));
  const [tour, setTour] = useState(false);
  const [savedDevice] = useState(() => validDevice(getItem('dialed:device')));
  const appearance = useAppearance();
  const phone = useMedia(PHONE_QUERY);
  const deviceId = doc.deviceId;
  const setDeviceId = (id: string) => {
    doc.deviceId = id;
    if (doc !== NO_FACE) library.setDevice(doc.faceId, id);
    setItem('dialed:device', id);
    lastRender((x) => x + 1);
  };
  const device = getDevice(deviceId);
  const samples = doc.samples;
  const setSamples = (s: SampleData) => { doc.samples = s; lastRender((x) => x + 1); };
  const [aod, setAod] = useState(false);
  const [live, setLive] = useState(true);
  const [time, setTime] = useState(() => new Date());
  const [fixed, setFixed] = useState(AD_TIME);
  const [lit, setLit] = useState<number | undefined>();
  const [dialog, setDialog] = useState<null | 'export' | 'import' | 'keys' | 'submit' | 'new'>(null);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [pop, setPop] = useState<null | 'share' | 'watch' | 'appearance' | 'samples' | 'switcher'>(null);
  const [leftTab, setLeftTab] = useState<'add' | 'layers' | 'templates'>('add');
  const [mobile, setMobile] = useState<null | 'left' | 'right'>(null);
  const [sheetH, setSheetH] = useState(0);
  const clipboard = useRef<Element | null>(null);
  const shareBtn = useRef<HTMLButtonElement>(null);
  const watchBtn = useRef<HTMLButtonElement>(null);
  const appearanceBtn = useRef<HTMLButtonElement>(null);
  const switcherBtn = useRef<HTMLButtonElement>(null);
  const closePop = useCallback(() => setPop(null), []);

  // ---------- tabs ----------
  useEffect(() => { library.saveSession({ tabs, active }); }, [library, tabs, active]);
  const openFace = useCallback(async (id: string) => {
    if (!getFace(library.index, id)) return;
    await library.loadDesign(id);
    if (!docFor(id)) return;
    setTabs((t) => (t.includes(id) ? t : [...t, id]));
    setActive(id);
    setLibraryOpen(false);
    setMobile(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [library]);
  const closeTab = useCallback((id: string) => {
    setTabs((t) => {
      const i = t.indexOf(id);
      const next = t.filter((x) => x !== id);
      if (id === active) {
        const n = next[Math.min(i, next.length - 1)] ?? null;
        setActive(n);
        if (!n) setLibraryOpen(true);
      }
      return next;
    });
    docs.current.delete(id);
  }, [active]);
  // A face deleted from the library closes its tab; a renamed one shows its new name.
  useEffect(() => {
    const gone = tabs.filter((id) => { const f = getFace(lib.index, id); return !f || f.deletedAt; });
    for (const id of gone) closeTab(id);
    for (const id of tabs) {
      const d = docs.current.get(id);
      const f = getFace(lib.index, id);
      if (d && f && d.design.name !== f.name && document.activeElement?.getAttribute('aria-label') !== 'Face name') d.design = { ...d.design, name: f.name };
    }
  }, [lib.index, tabs, closeTab]);
  /** Make a face from a design and open it. */
  const newFace = useCallback((design: Design, opts: { name?: string; folder?: string | null; newAppId?: boolean; deviceId?: string } = {}) => {
    const face = library.createFace(design, { name: opts.name ?? design.name, folder: opts.folder ?? null, deviceId: opts.deviceId ?? doc.deviceId, newAppId: opts.newAppId ?? true });
    void openFace(face.id);
    return face;
  }, [library, openFace, doc]);

  // This load drew without crashing: a reload may reopen these tabs.
  useEffect(() => {
    setFlushSaves(() => library.flush());
    const t = setTimeout(() => bootOk(), 1500);
    const save = () => { void library.flush(); };
    addEventListener('pagehide', save);
    return () => { clearTimeout(t); removeEventListener('pagehide', save); };
  }, [library]);
  // Say once what happened on load.
  useEffect(() => {
    const { problem, warnings, shared } = boot;
    if (problem === 'link' || problem === 'newer' || shared) history.replaceState(null, '', location.pathname + location.search);
    if (problem === 'newer') toast('That link was made with a newer version of Dialed. Reload the page to update, then open it again.');
    else if (problem === 'link') toast('That link didn’t open (it may be cut off). Ask for the link again.');
    else if (problem === 'crashed') toast('Dialed crashed last time, so nothing reopened by itself. Your faces are all here.');
    else if (shared) toast(warnings?.length ? `Added “${shared.name}” to your faces. ${warnings[0]}` : `Added “${shared.name}” to your faces. It’s yours to edit.`);
    if (library.migrated) toast(`Your design is now “${library.migrated.name}” in My Faces (⌘O), next to any new ones.`);
    if (getItem(BROKEN_KEY) && !library.index.faces.length) toast('Your saved design was damaged, so it couldn’t be opened. It’s kept.', { label: 'Download it', run: downloadBroken });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Storage trouble: say so once per kind, with a way to keep the work.
  const warned = useRef(new Set<string>());
  useEffect(() => {
    const st = lib.state;
    if (st === 'saved' || warned.current.has(st)) return;
    warned.current.add(st);
    const keep = { label: 'Save file', run: () => downloadJson(editor.design) };
    if (st === 'memory') toast('This browser isn’t letting Dialed save (private mode or storage turned off). Your faces last until you close the tab.', keep);
    else if (st === 'full') toast('Browser storage is full, so the latest changes aren’t saved. Delete faces you don’t need, or save this one as a file.', keep);
    else toast('Couldn’t save your latest changes. Keep working; save this face as a file to be safe.', keep);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib.state]);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, [live]);
  // A link opened while Dialed is already open becomes a new face too.
  useEffect(() => {
    const onHash = () => {
      const r = designFromHash(location.hash);
      if (r) {
        const f = newFace(r.design, { name: `Shared: ${r.design.name}`, deviceId: validDevice(/[#&]w=([a-z0-9]+)/.exec(location.hash)?.[1]) ?? undefined });
        toast(r.warnings.length ? `Added “${f.name}” to your faces. ${r.warnings[0]}` : `Added “${f.name}” to your faces.`);
      } else if (/[#&]d=/.test(location.hash)) {
        toast('That link is broken or cut off. Ask for the link again.');
      } else return;
      history.replaceState(null, '', location.pathname + location.search);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [newFace]);
  useEffect(() => { if (!phone) { setMobile(null); setSheetH(0); } }, [phone]);

  const s = editor.design.settings;
  const is24 = s.hour12 !== '12'; // "Watch" previews as 24h
  const metric = s.units !== 'statute';
  const onLit = useCallback((v: number | undefined) => setLit(v), []);
  const shownTime = live ? time : fixed;

  // Library and tab shortcuts. Browsers keep some (⌘N, ⌘W, ⌘1–9, ⌃Tab) for their own tabs, so
  // ⌥ versions work everywhere; the ⌘ ones work where the browser lets the page have them.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (onboarding || dialog) return;
      const mod = e.metaKey || e.ctrlKey;
      const alt = e.altKey && !mod;
      if (alt && (e.target as HTMLElement).closest?.('input, textarea, [contenteditable]')) return;
      // ⌘ shortcuts follow the letter typed (any keyboard layout); ⌥ ones the physical key, since
      // ⌥ turns letters into symbols on a Mac.
      const is = (letter: string) => (mod && !e.altKey && e.key.toLowerCase() === letter) || (alt && e.code === 'Key' + letter.toUpperCase());
      const code = e.code;
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'o') { e.preventDefault(); setLibraryOpen(!libraryOpen || !active); return; }
      if (!e.shiftKey && is('n')) { e.preventDefault(); setNewFolder(null); setDialog('new'); return; }
      if (!e.shiftKey && is('w') && active && !libraryOpen) { e.preventDefault(); closeTab(active); return; }
      const digit = mod && /^[1-9]$/.test(e.key) ? Number(e.key) : alt && /^Digit[1-9]$/.test(code) ? Number(code.slice(5)) : 0;
      if (digit && tabs.length) {
        const id = digit === 9 ? tabs[tabs.length - 1] : tabs[digit - 1];
        if (id) { e.preventDefault(); void openFace(id); }
        return;
      }
      if (e.ctrlKey && code === 'Tab' && tabs.length > 1) {
        e.preventDefault();
        const i = tabs.indexOf(active ?? '');
        void openFace(tabs[(i + (e.shiftKey ? tabs.length - 1 : 1)) % tabs.length]);
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onboarding, dialog, libraryOpen, active, tabs, closeTab, openFace]);

  // keyboard shortcuts
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = (e.target instanceof Element ? e.target : document.body) as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]')) return;
      if (dialog || onboarding || libraryOpen || !active) return;
      const mod = e.metaKey || e.ctrlKey;
      const sel = editor.sel;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? editor.redo() : editor.undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); editor.redo(); return; }
      if (mod && e.key.toLowerCase() === 'e') { e.preventDefault(); setPop(null); setDialog('export'); return; }
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); downloadJson(editor.design); return; }
      if (t.closest('.popover')) return;
      if (mod && e.key.toLowerCase() === 'c' && sel) { clipboard.current = structuredClone(sel); toast('Copied element'); return; }
      if (mod && e.key.toLowerCase() === 'v' && clipboard.current) {
        e.preventDefault();
        const c = { ...structuredClone(clipboard.current), id: newId(clipboard.current.type), x: clipboard.current.x + 20, y: clipboard.current.y + 20 } as Element;
        editor.update((d) => ({ ...d, elements: [...d.elements, c] }));
        editor.select(c.id);
        return;
      }
      if (mod && e.key.toLowerCase() === 'd' && sel) {
        e.preventDefault();
        const c = { ...structuredClone(sel), id: newId(sel.type), x: sel.x + 20, y: sel.y + 20 } as Element;
        editor.update((d) => ({ ...d, elements: [...d.elements, c] }));
        editor.select(c.id);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault();
        editor.update((d) => ({ ...d, elements: d.elements.filter((x) => x.id !== sel.id) }));
        editor.select(null);
        return;
      }
      if (e.key === 'Escape') { editor.select(null); setPop(null); if (phone) setMobile(null); return; }
      if (sel && e.key.startsWith('Arrow') && !t.closest('[role=tablist], .seg, .layer')) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const patch: Record<string, number> = { x: sel.x + dx, y: sel.y + dy };
        if (sel.type === 'line') Object.assign(patch, { x2: sel.x2 + dx, y2: sel.y2 + dy });
        editor.updateEl(sel.id, patch as Partial<Element>, `nudge:${sel.id}`);
        return;
      }
      if (sel && (e.key === ']' || e.key === '[')) {
        editor.update((d) => {
          const els = [...d.elements];
          const i = els.findIndex((x) => x.id === sel.id);
          const j = e.key === ']' ? Math.min(els.length - 1, i + 1) : Math.max(0, i - 1);
          [els[i], els[j]] = [els[j], els[i]];
          return { ...d, elements: els };
        });
        return;
      }
      if (!mod && e.key.toLowerCase() === 'a') { setAod((x) => !x); return; }
      if (!mod && e.key === '?') { setDialog('keys'); return; }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [editor, dialog, phone, onboarding, libraryOpen, active]);

  const finishOnboarding = (r: OnboardingResult, how: 'done' | 'skipped') => {
    setOnboarding(how);
    track(how === 'done' ? 'setup-finished' : 'setup-skipped');
    setOnboardingOpen(false);
    if (r.deviceId) {
      setItem('dialed:device', r.deviceId);
      setItem('dialed:products', JSON.stringify([r.deviceId])); // export defaults to their watch
    }
    if (r.design) {
      // Their pick becomes a face of its own, named after the template. The starter face made
      // for a first visit goes, if they never touched it.
      const starter = boot.starter ? getFace(library.index, boot.starter) : undefined;
      const face = library.createFace(r.design, { name: r.design.name, deviceId: r.deviceId ?? deviceId, newAppId: true });
      setLeftTab('add');
      setMobile(null);
      // Open their pick first, then drop the untouched starter, so closing its tab never
      // leaves them with no face open (which shows the library instead of the editor).
      void openFace(face.id).then(() => {
        if (starter && !starter.deletedAt && starter.updated === starter.created) {
          setTabs((t) => t.filter((x) => x !== starter.id));
          docs.current.delete(starter.id);
          library.deleteFace(starter.id);
          library.purge([starter.id]);
          // Now the name is free again: "Tempo", not "Tempo 2".
          library.renameFace(face.id, r.design!.name);
        }
        setActive(face.id);
        setLibraryOpen(false);
        setTour(true);
      });
    } else {
      if (r.deviceId) setDeviceId(r.deviceId);
      if (r.browse) {
        setLeftTab('templates');
        setMobile('left');
      }
    }
  };

  const copyLink = async () => {
    const { hash, droppedImages } = linkHash(editor.design);
    const url = location.origin + location.pathname + hash + '&w=' + deviceId;
    setPop(null);
    if (!(await copyText(url))) {
      // No clipboard (plain http, or refused): show the link to copy by hand.
      window.prompt('Copy this link:', url);
      return;
    }
    track('share-link');
    toast(droppedImages ? 'Link copied, without images (too big for a link). Share the .json file to keep them.' : 'Link copied');
  };

  const modeSeg = (
    <Segmented label="Preview mode" value={aod ? 'aod' : 'active'} onChange={(v) => setAod(v === 'aod')} size="lg" className="mode-seg" options={[
      { value: 'active', label: <><I svg={Sun} /><span className="hide-sm">Active</span></>, title: 'Active (wrist up)' },
      { value: 'aod', label: <><I svg={Moon} /><span className="hide-sm">Always-on</span></>, title: 'Always-on (A)' },
    ]} />
  );

  const left = <LeftPanel editor={editor} tab={leftTab} setTab={setLeftTab} onSubmit={() => setDialog('submit')} onGuided={() => { setTour(false); setMobile(null); setOnboardingOpen(true); }} />;
  const right = <Inspector editor={editor} device={device} lit={aod ? lit : undefined} />;
  const openSheet = (which: 'left' | 'right', tab?: 'add' | 'layers' | 'templates') => {
    if (tab) setLeftTab(tab);
    setMobile(mobile === which && (!tab || tab === leftTab) ? null : which);
  };

  return (
    <div className="app">
      <header className="toolbar" inert={libraryOpen || onboarding}>
        <h1 className="sr-only">Dialed watch face editor</h1>
        <div className="tb-lead">
          <a className="brand" href="https://github.com/pabloberm1/dialed" target="_blank" rel="noreferrer" title="Dialed on GitHub" aria-label="Dialed on GitHub">
            <Logo /><span className="wordmark">Dialed</span>
          </a>
          <span className="tb-sep hide-sm" />
          <button className="btn ghost tool faces-btn" onClick={() => setLibraryOpen(true)} title="My Faces (⌘O)" aria-label="My Faces" aria-keyshortcuts="Meta+O">
            <I svg={LayoutGrid} /><span className="hide-sm">My Faces</span>
          </button>
          {phone ? (
            <button ref={switcherBtn} className="btn ghost tool switcher" aria-haspopup="dialog" aria-expanded={pop === 'switcher'} aria-label={`Face: ${editor.design.name}. Switch face`}
              onClick={() => setPop(pop === 'switcher' ? null : 'switcher')} disabled={!active}>
              <span className="switcher-name">{active ? editor.design.name : 'No face open'}</span><I svg={ChevronDown} className="chev" />
            </button>
          ) : (
            <input className="name-input" value={editor.design.name} maxLength={40} aria-label="Face name" spellCheck={false} disabled={!active}
              title="The face’s name, also its file name in My Faces"
              onChange={(e) => editor.update((d) => ({ ...d, name: e.target.value }), 'name')}
              onBlur={editor.commitName}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur(); }} />
          )}
        </div>
        <div className="tb-center">{modeSeg}</div>
        <div className="tb-trail">
          <button className="btn icon ghost tool" title="Undo (⌘Z)" aria-label="Undo" disabled={!editor.canUndo} onClick={editor.undo}><I svg={Undo2} /></button>
          <button className="btn icon ghost tool hide-sm" title="Redo (⇧⌘Z)" aria-label="Redo" disabled={!editor.canRedo} onClick={editor.redo}><I svg={Redo2} /></button>
          <span className="tb-sep hide-sm" />
          <button ref={appearanceBtn} className="btn icon ghost tool hide-sm" title="Appearance" aria-label="Appearance" aria-haspopup="dialog" aria-expanded={pop === 'appearance'}
            onClick={() => setPop(pop === 'appearance' ? null : 'appearance')}><I svg={appearance.scheme === 'dark' ? Moon : Sun} /></button>
          <button className="btn icon ghost tool hide-sm hide-md" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts" onClick={() => setDialog('keys')}><I svg={Keyboard} /></button>
          <button ref={shareBtn} className="btn ghost tool share-btn" onClick={() => setPop(pop === 'share' ? null : 'share')} aria-label="Share" aria-haspopup="menu" aria-expanded={pop === 'share'}>
            <I svg={Share} /><span className="hide-sm">Share</span>
          </button>
          <button className="btn primary capsule" onClick={() => setDialog('export')} title="Export (⌘E)" aria-label="Export"><I svg={Download} /><span className="lbl">Export</span></button>
        </div>
      </header>

      {!phone && tabs.length > 0 && (
        <TabBar inert={libraryOpen || onboarding} tabs={tabs} active={libraryOpen ? null : active} names={(id) => (docs.current.get(id)?.design.name ?? getFace(lib.index, id)?.name ?? '')}
          onPick={(id) => void openFace(id)} onClose={closeTab} onNew={() => { setNewFolder(null); setDialog('new'); }} />
      )}
      <Popover anchor={switcherBtn} open={pop === 'switcher'} onClose={closePop} label="Open faces" align="start" className="menu switcher-pop">
        {tabs.map((id) => (
          <div key={id} className={'sw-row' + (id === active ? ' on' : '')}>
            <button className="menu-item" onClick={() => { setPop(null); void openFace(id); }} aria-current={id === active || undefined}>
              <I svg={id === active ? Check : Watch} /><span className="mi-text"><span>{docs.current.get(id)?.design.name ?? getFace(lib.index, id)?.name}</span></span>
            </button>
            <button className="btn icon small ghost" aria-label={`Close ${docs.current.get(id)?.design.name ?? ''}`} onClick={() => closeTab(id)}><I svg={X} /></button>
          </div>
        ))}
        <hr />
        <MenuItem icon={LayoutGrid} title="All faces" sub="My Faces: folders, search, Recently Deleted" onClick={() => { setPop(null); setLibraryOpen(true); }} />
        <MenuItem icon={Plus} title="New face" sub="From a template, or blank" onClick={() => { setPop(null); setNewFolder(null); setDialog('new'); }} />
      </Popover>
      <Popover anchor={shareBtn} open={pop === 'share'} onClose={closePop} label="Share" menu align="end" className="menu">
        <MenuItem icon={Link} title="Copy link" sub="The design lives in the link" onClick={copyLink} />
        <MenuItem icon={ImageDown} title="Download image" sub="Watch mockup PNG for posts" onClick={async () => {
          setPop(null);
          toast('Rendering…');
          try { await (await import('./exporter')).exportMockup(editor.design, deviceId, samples); } catch (e) { toast('Couldn’t make the image: ' + (e as Error).message); }
        }} />
        <MenuItem icon={Braces} title="Save design file" sub=".dialed.json, with images" onClick={() => { downloadJson(editor.design); setPop(null); }} />
        <MenuItem icon={Upload} title="Import design" sub="Paste JSON, a link, or AI output" onClick={() => { setDialog('import'); setPop(null); }} />
        <hr />
        <MenuItem icon={GitPullRequest} title="Submit to gallery" sub="Opens a prefilled GitHub pull request" onClick={() => { setDialog('submit'); setPop(null); }} />
      </Popover>
      <Popover anchor={appearanceBtn} open={pop === 'appearance'} onClose={closePop} label="Appearance" align="end" className="appearance-pop">
        <strong>Appearance</strong>
        <Segmented label="Appearance" value={appearance.choice} onChange={appearance.setChoice} options={[
          { value: 'system', label: 'Auto' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
        ]} />
        <p className="note">Auto follows your system. The watch always shows on a dark stage.</p>
      </Popover>

      <main className="main" inert={libraryOpen || onboarding}>
        {!phone && left}
        <section className="stage" aria-label="Watch preview" style={phone ? { paddingBottom: sheetH } : undefined}>
          <div className="stage-top">
            <button ref={watchBtn} className="chip" aria-haspopup="dialog" aria-expanded={pop === 'watch'} aria-label={`Watch: ${device.name}, ${device.size} pixels, ${device.display === 'amoled' ? 'AMOLED' : 'MIP 64 colors'}. Change watch`}
              onClick={() => setPop(pop === 'watch' ? null : 'watch')}>
              <MiniWatch device={device} />
              <span>{device.short}</span>
              <span className="spec hide-sm">{device.size} · {device.display === 'amoled' ? 'AMOLED' : 'MIP'}</span>
              <I svg={ChevronDown} className="chev" />
            </button>
            <div className="spacer hide-sm" />
            {aod && device.display === 'amoled' && lit !== undefined && <AodBadge lit={lit} />}
            {phone && modeSeg}
          </div>
          <Stage editor={editor} device={device} aod={aod} samples={samples} time={shownTime} is24={is24} metric={metric} onLit={onLit} />
          <SamplesHud design={editor.design} samples={samples} setSamples={setSamples} live={live} setLive={setLive}
            time={shownTime} fixed={fixed} setFixed={setFixed} open={pop === 'samples'} setOpen={(o) => setPop(o ? 'samples' : null)} metric={metric} is24={is24} />
        </section>
        <WatchPicker anchor={watchBtn} open={pop === 'watch'} onClose={closePop} current={deviceId}
          onPick={(id) => { setDeviceId(id); setPop(null); }} />
        {!phone && right}
        {phone && (
          <>
            <Sheet open={mobile === 'left'} onClose={() => setMobile(null)} label="Library" onHeight={setSheetH}>{left}</Sheet>
            <Sheet open={mobile === 'right'} onClose={() => setMobile(null)} label="Inspector" onHeight={setSheetH}>{right}</Sheet>
          </>
        )}
      </main>

      {phone && (
        <nav className="tabbar" aria-label="Panels" inert={libraryOpen || onboarding}>
          <button aria-pressed={mobile === 'left' && leftTab === 'add'} className={mobile === 'left' && leftTab === 'add' ? 'on' : ''} onClick={() => openSheet('left', 'add')}><I svg={CirclePlus} />Add</button>
          <button aria-pressed={mobile === 'left' && leftTab !== 'add'} className={mobile === 'left' && leftTab !== 'add' ? 'on' : ''} onClick={() => openSheet('left', leftTab === 'add' ? 'layers' : leftTab)}><I svg={Layers} />Layers</button>
          <button aria-pressed={mobile === null} className={mobile === null ? 'on' : ''} onClick={() => setMobile(null)}><I svg={Watch} />Watch</button>
          <button aria-pressed={mobile === 'right'} className={mobile === 'right' ? 'on' : ''} onClick={() => openSheet('right')}><I svg={SlidersVertical} />{editor.sel ? 'Edit' : 'Face'}</button>
        </nav>
      )}

      <Suspense fallback={null}>
        {dialog === 'export' && <ExportDialog design={editor.design} current={deviceId} lit={lit} onClose={() => setDialog(null)} />}
        {tour && !onboarding && <Coach onDone={() => setTour(false)} />}
      </Suspense>
      {/* A plain cover while guided setup loads, so the editor doesn't flash first. */}
      {onboarding && <Suspense fallback={<div className="ob-boot" aria-busy="true" />}><Onboarding initialDevice={savedDevice} onFinish={finishOnboarding} /></Suspense>}
      {dialog === 'import' && <ImportDialog onImport={(d, keepId) => newFace(d, { newAppId: !keepId })} onClose={() => setDialog(null)} />}
      {dialog === 'new' && <NewFaceDialog onClose={() => setDialog(null)} onGuided={() => { setDialog(null); setTour(false); setOnboardingOpen(true); }}
        onPick={(d, name) => { setDialog(null); newFace(d, { name, folder: newFolder }); }} />}
      {libraryOpen && (
        <Suspense fallback={<div className="lib-boot" aria-busy="true" />}>
          <LibraryView library={library} index={lib.index} state={lib.state} openTabs={tabs} canClose={!!active}
            onClose={() => setLibraryOpen(false)} onOpen={(id) => void openFace(id)}
            onNew={(folder) => { setNewFolder(folder); setDialog('new'); }} onGuided={() => { setOnboardingOpen(true); }} />
        </Suspense>
      )}
      {dialog === 'keys' && <KeysDialog onClose={() => setDialog(null)} />}
      {dialog === 'submit' && <SubmitDialog design={editor.design} onClose={() => setDialog(null)} />}
      <Toasts />
    </div>
  );
}

// ---------- stage chrome ----------

function AodBadge({ lit }: { lit: number }) {
  const st = limitStatus(lit, 0.1);
  const color = st === 'good' ? 'var(--good)' : st === 'warn' ? 'var(--warn)' : 'var(--bad)';
  const pct = Math.round(lit * 1000) / 10;
  return (
    <span className="aod-badge" role="status" title="Garmin blanks always-on faces that light more than 10% of the screen">
      <RingGauge value={lit / 0.1} size={26} width={3.5} color={color} />
      <span className="v" style={{ color }}>{pct}%</span><span className="l">lit · limit 10%</span>
    </span>
  );
}

function WatchPicker({ anchor, open, onClose, current, onPick }: {
  anchor: React.RefObject<HTMLElement | null>; open: boolean; onClose: () => void; current: string; onPick: (id: string) => void;
}) {
  return (
    <Popover anchor={anchor} open={open} onClose={onClose} label="Choose a watch" align="start" className="picker">
      {(['amoled', 'mip'] as const).map((kind) => (
        <div key={kind}>
          <h4>{kind === 'amoled' ? 'AMOLED · full color, always-on' : 'MIP · 64 colors, sunlight readable'}</h4>
          <div className="picker-grid">
            {DEVICES.filter((d) => d.display === kind).map((d) => (
              <button key={d.id} className={'pick' + (d.id === current ? ' on' : '')} aria-pressed={d.id === current} onClick={() => onPick(d.id)}
                data-autofocus={d.id === current ? '' : undefined}>
                <MiniWatch device={d} />
                <span className="pn">{d.name}</span>
                <span className="ps">{d.size}</span>
                {d.id === current && <I svg={Check} />}
              </button>
            ))}
          </div>
        </div>
      ))}
    </Popover>
  );
}

// ---------- time and sample data HUD ----------

function SamplesHud({ design, samples, setSamples, live, setLive, time, fixed, setFixed, open, setOpen, metric, is24 }: {
  design: Design; samples: SampleData; setSamples: (s: SampleData) => void; live: boolean; setLive: (v: boolean) => void;
  time: Date; fixed: Date; setFixed: (d: Date) => void; open: boolean; setOpen: (v: boolean) => void; metric: boolean; is24: boolean;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const used = useMemo(() => {
    const ids = new Set<FieldId>();
    for (const e of design.elements) {
      const f = boundField(e);
      if (f) ids.add(f);
      if (f === 'nextSun') { ids.add('sunrise'); ids.add('sunset'); }
    }
    return FIELDS.filter((f) => ids.has(f.id) && f.kind !== 'string');
  }, [design.elements]);
  const mins = fixed.getHours() * 60 + fixed.getMinutes();
  const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return (
    <div className="hud-wrap">
      <div className="hud" role="toolbar" aria-label="Preview time and sample data">
        <button className={'btn icon' + (live ? '' : ' on')} onClick={() => setLive(!live)} title={live ? 'Freeze time to scrub it' : 'Back to live time'} aria-label={live ? 'Freeze time' : 'Live time'} aria-pressed={!live}>
          <I svg={live ? Pause : Play} />
        </button>
        <span className={'hud-time' + (live ? ' live' : '')} aria-hidden>{hhmm(time)}</span>
        {live && <span className="live-dot" title="Live" aria-hidden />}
        <span className={'hud-scrub' + (live ? ' off' : '')} aria-hidden={live}>
          {!live && (
            <Slider min={0} max={1439} value={mins} label="Time of day"
              onChange={(v) => { const d = new Date(fixed); d.setHours(Math.floor(v / 60), v % 60, 36); setFixed(d); }} />
          )}
        </span>
        <span className="hud-sep" />
        <button ref={btn} className="btn" onClick={() => setOpen(!open)} aria-haspopup="dialog" aria-expanded={open}>
          <I svg={SlidersHorizontal} /> <span>Sample data</span>{used.length > 0 && <span className="data" style={{ color: 'var(--label-3)', fontSize: 14 }}>{used.length}</span>}
        </button>
      </div>
      <Popover anchor={btn} open={open} onClose={() => setOpen(false)} label="Sample data" className="samples-pop" width={340}>
        <div className="sp-head">
          <strong>Sample data</strong>
          {used.length > 0 && <button className="btn small ghost" onClick={() => setSamples(defaultSamples())}>Reset</button>}
        </div>
        <div className="sample-list">
          {used.length === 0 && <p className="note" style={{ paddingBottom: 8 }}>Add data or a goal to scrub its value here.</p>}
          {used.map((f) => {
            const v = samples[f.id] as number;
            const val = typeof v === 'number' ? v : f.min;
            const zone = zoneFor((val - f.min) / Math.max(1, f.max - f.min));
            return (
              <label key={f.id} className="sample">
                <span className="sl"><span>{f.label}</span><span className="sv" style={{ color: `var(--z${zone})` }}>{formatValue(f.id, v, { metric, is24, unit: true, fmt: 'commas' })}</span></span>
                <Slider min={f.min} max={f.max} step={f.step ?? 1} value={val} label={f.label} color={`var(--z${zone})`}
                  onChange={(nv) => setSamples({ ...samples, [f.id]: nv })} />
              </label>
            );
          })}
        </div>
      </Popover>
    </div>
  );
}

// ---------- import ----------

function ImportDialog({ onImport, onClose }: { onImport: (d: Design, keepId: boolean) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<string[]>([]);
  const doImport = () => {
    const t = text.trim();
    try {
      const fromLink = designFromHash(t.includes('#') ? t.slice(t.indexOf('#')) : '#d=' + t);
      if (fromLink && !t.startsWith('{')) {
        onImport(fromLink.design, false);
        toast(`Imported as a new face, “${fromLink.design.name}”`);
        return onClose();
      }
      const m = /\{[\s\S]*\}/.exec(t); // tolerate prose or ``` fences around AI output
      if (!m) throw new Error('No JSON found');
      const r = normalizeDesign(JSON.parse(m[0]));
      if (!r.design.elements.length) throw new Error('That design has no elements');
      const raw = JSON.parse(m[0]);
      onImport(r.design, typeof raw.id === 'string');
      toast(r.warnings.length ? `Imported as a new face, with ${r.warnings.length} fix${r.warnings.length > 1 ? 'es' : ''}` : `Imported as a new face, “${r.design.name}”`);
      if (r.warnings.length) setMsg(r.warnings);
      else onClose();
    } catch (e) {
      setMsg([`Couldn’t read that: ${(e as Error).message}`]);
    }
  };
  return (
    <Dialog title="Import a design" onClose={onClose}>
      <p>Paste a Dialed link, a .dialed.json file’s contents, or what an AI assistant wrote. Or drop a file here.</p>
      <textarea className="input" rows={10} value={text} placeholder='{"v":1,"name":"My face","elements":[…]}'
        aria-label="Design to import" aria-describedby={msg.length ? 'import-msg' : undefined} aria-invalid={msg.length > 0 && msg[0].startsWith('Couldn')}
        onChange={(e) => { setText(e.target.value); if (msg.length) setMsg([]); }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={async (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) setText(await f.text()); }} />
      <div id="import-msg" role="alert">{msg.map((m, i) => <div key={i} className="warn-line"><I svg={TriangleExclamationPoint} />{m}</div>)}</div>
      <div className="row">
        <button className="btn primary" disabled={!text.trim()} onClick={doImport}>Import</button>
        <label className="btn" tabIndex={0} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), e.currentTarget.querySelector('input')?.click())}><I svg={Upload} /> Choose file<input type="file" accept=".json,application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} /></label>
        <div className="spacer" />
      </div>
      <div className="card">
        <h3><I svg={Bot} /> Design it with AI</h3>
        <p>Copy this prompt into ChatGPT, Claude or Gemini, add what you want (“BYU colors, next game, weekly miles as stars”), and paste the answer above. No account or API key here.</p>
        <div className="row">
          <button className="btn" onClick={async () => {
            if (await copyText(aiPrompt())) toast('Prompt copied');
            else downloadText('dialed-ai-prompt.txt', aiPrompt());
          }}>Copy AI prompt</button>
          <a className="btn ghost" href={`https://github.com/${REPO}/blob/main/docs/ai.md`} target="_blank" rel="noreferrer">docs/ai.md</a>
        </div>
      </div>
    </Dialog>
  );
}

// ---------- submit to gallery ----------

function SubmitDialog({ design, onClose }: { design: Design; onClose: () => void }) {
  const slugName = design.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my-face';
  const json = JSON.stringify({ ...design, author: design.author ?? '' }, null, 2) + '\n';
  const prUrl = `https://github.com/${REPO}/new/main/templates?filename=${encodeURIComponent(slugName + '.json')}&value=${encodeURIComponent(json)}`;
  const { hash } = linkHash(design);
  const link = location.origin + location.pathname + hash;
  const body = `**Name:** ${design.name}\n**Author:** ${design.author ?? ''}\n**Tested on:** (e.g. Forerunner 265, or simulator only)\n\n**Link:** ${link}\n\nDescribe it, and drag a screenshot here (Share > Download image).\n`;
  const issueUrl = `https://github.com/${REPO}/issues/new?labels=template&title=${encodeURIComponent('Template: ' + design.name)}&body=${encodeURIComponent(body)}`;
  const tooLong = prUrl.length > 7500;
  const hasImages = !!design.bg.image || design.elements.some((e) => e.type === 'image' && e.src);
  return (
    <Dialog title="Submit to the gallery" onClose={onClose}>
      <p>The gallery is the templates/ folder of the Dialed repo. Submitting opens GitHub with your design filled in; a maintainer reviews it and it ships in the next release. You need a free GitHub account.</p>
      {!design.author && <div className="warn-line"><I svg={TriangleExclamationPoint} />Add your name as Author in face settings (click an empty spot on the stage) so you get credit.</div>}
      {hasImages && <div className="warn-line"><I svg={TriangleExclamationPoint} />Your face has images. Keep them small, and only use art you own or that’s free to share.</div>}
      <div className="steps">
        <div><div><strong>Pull request</strong> (best): GitHub opens a new file <code>templates/{slugName}.json</code> with your design in it. Click “Commit changes”, then “Create pull request”.
          <div className="row" style={{ marginTop: 8 }}>
            {tooLong ? (
              <>
                <button className="btn" onClick={() => downloadJson(design)}><I svg={Braces} /> Save design file</button>
                <a className="btn" href={`https://github.com/${REPO}/upload/main/templates`} target="_blank" rel="noreferrer">Upload it on GitHub</a>
              </>
            ) : (
              <a className="btn primary" href={prUrl} target="_blank" rel="noreferrer"><I svg={GitPullRequest} /> Open pull request</a>
            )}
          </div>
        </div></div>
        <div><div><strong>Or an issue</strong> with a link to your design, if you’d rather not make a pull request.
          <div className="row" style={{ marginTop: 8 }}><a className="btn" href={issueUrl} target="_blank" rel="noreferrer">Open issue</a></div>
        </div></div>
      </div>
    </Dialog>
  );
}

function KeysDialog({ onClose }: { onClose: () => void }) {
  const rows: [string, string][] = [
    ['⌘Z / ⇧⌘Z', 'Undo / redo'], ['⌫', 'Delete selected'], ['⌘D', 'Duplicate'], ['⌘C / ⌘V', 'Copy / paste element'],
    ['Arrows', 'Nudge 1 unit (⇧ for 10)'], ['[ / ]', 'Send backward / bring forward'], ['A', 'Toggle always-on preview'],
    ['Esc', 'Deselect'], ['⌘O', 'My Faces'], ['⌥N', 'New face (⌘N where the browser allows)'], ['⌥W', 'Close tab (or ⌘W)'],
    ['⌥1–9', 'Switch tab (or ⌘1–9)'], ['⌃Tab', 'Next tab'], ['⌘E', 'Export'], ['⌘S', 'Save design file'], ['Shift-drag', 'Move in a straight line'], ['Alt-drag', 'Move without snapping to center'],
  ];
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose} width={460}>
      <div className="keys">
        {rows.map(([k, v]) => <div key={k} className="row"><span className="grow">{v}</span><kbd className="kbd">{k}</kbd></div>)}
      </div>
    </Dialog>
  );
}

export type { Editor };
void FIELD_BY_ID;
