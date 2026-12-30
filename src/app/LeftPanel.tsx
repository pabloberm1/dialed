import { useRef, useState } from 'react';
import {
  CaseSensitive, Circle, Clock, Eye, EyeOff, Image as ImageIcon, Lock, LockOpen, Minus, Square, Calendar, Search,
  Watch, CircleDashed, ChartBarBig, Star, Sparkles, Timer, Upload, LayoutTemplate, Layers, Plus, Spline, GitPullRequest, Trash2, WandSparkles,
} from 'lucide-static';
import { formatValue, unitText } from '../core/format';
import type { FieldDef } from '../core/fields';
import { FIELD_GROUPS, FIELDS, type FieldId } from '../core/fields';
import { createElement, TYPE_LABELS, type Design, type Element } from '../core/schema';
import { ICON_IDS, iconLabel } from '../core/icons';
import type { Editor } from './store';
import { TEMPLATES } from './templates';
import { I, Segmented, toast, Toggle, useMedia, WatchIcon } from './ui';
import { FaceThumb } from './FaceThumb';
import { startAddDrag, endAddDrag, touchAddDrag, consumeTouchDragClick } from './dragAdd';
import { fileToImage, imageError } from './images';

type Tab = 'add' | 'layers' | 'templates';

export function LeftPanel({ editor, tab, setTab, onSubmit, onGuided }: {
  editor: Editor; tab: Tab; setTab: (t: Tab) => void; onSubmit: () => void; onGuided?: () => void;
}) {
  const n = editor.design.elements.length;
  return (
    <aside className="panel" aria-label="Library">
      <div className="side-top">
        <Segmented tabs label="Library" value={tab} onChange={setTab} options={[
          { value: 'add', label: 'Add' },
          { value: 'layers', label: 'Layers', badge: n ? <span className="count" aria-label={`, ${n}`}>{n}</span> : undefined },
          { value: 'templates', label: 'Templates' },
        ]} />
      </div>
      <div className="scroll" role="tabpanel" aria-label={tab === 'add' ? 'Add' : tab === 'layers' ? 'Layers' : 'Templates'}>
        <div key={tab} className="lib-anim">
          {tab === 'add' && <AddPanel editor={editor} />}
          {tab === 'layers' && <LayersPanel editor={editor} />}
          {tab === 'templates' && <TemplatesPanel editor={editor} onSubmit={onSubmit} onGuided={onGuided} />}
        </div>
      </div>
    </aside>
  );
}

// ---------- Add ----------

const nextY = (d: Design) => 500 + ((d.elements.length * 37) % 200) - 100;

export function addElements(editor: Editor, els: Element[]): void {
  const placed = toFreeSpot(editor.design.elements, els);
  editor.update((d) => ({ ...d, elements: [...d.elements, ...placed] }));
  const last = placed[placed.length - 1];
  editor.select(last.id);
  // Words and text: put the cursor in the text box so they can type straight away.
  if (last.type === 'text') {
    setTimeout(() => {
      const box = document.querySelector<HTMLInputElement>('input[aria-label="Text"]');
      if (box) { box.focus(); box.select(); }
    }, 60);
  }
}

/** Types that always sit around the watch center (rings, hands, ticks): placement doesn't apply. */
const CENTERED_TYPES = new Set(['hands', 'ticks', 'gaugeArc', 'arc']);
/** Rows a new element can go to, best first: lower middle, upper middle, then the edges. */
const FREE_ROWS = [700, 760, 300, 640, 240, 820, 360, 580, 180, 860];

/** Moves a clicked-in element (or icon + value pair) to the first row nothing else sits on. */
export function toFreeSpot(existing: Element[], els: Element[]): Element[] {
  const movable = els.filter((e) => !CENTERED_TYPES.has(e.type));
  if (!movable.length) return els;
  // Vertical extent of each thing on the face, from its size (text is drawn centered on y).
  const half = (e: Element) => {
    const o = e as unknown as { size?: number; h?: number; r?: number; type: string };
    if (o.type === 'circle') return o.r ?? 40;
    if (o.h) return o.h / 2;
    return (o.size ?? 50) / 2;
  };
  const taken = existing
    .filter((e) => !e.hidden && !CENTERED_TYPES.has(e.type) && !(e.type === 'circle' && (e as { r?: number }).r! > 150) && e.type !== 'image')
    .map((e) => [e.y - half(e), e.y + half(e)] as const);
  const cy = movable.reduce((a, e) => a + e.y, 0) / movable.length;
  const need = Math.max(...movable.map(half)) + 14;
  const free = (y: number) => y - need > 90 && y + need < 910 && taken.every(([a, b]) => y + need <= a || y - need >= b);
  if (free(cy)) return els;
  let row = FREE_ROWS.find(free);
  if (row === undefined) {
    // A full face: take the spot that covers the least of what's there (fine grid, inside the screen).
    const overlap = (y: number) => taken.reduce((a, [lo, hi]) => a + Math.max(0, Math.min(hi, y + need) - Math.max(lo, y - need)), 0);
    let best = cy, bestO = overlap(cy);
    for (let y = 120 + need; y <= 880 - need; y += 10) {
      const o = overlap(y);
      if (o < bestO - 0.5 || (Math.abs(o - bestO) <= 0.5 && Math.abs(y - 700) < Math.abs(best - 700))) { best = y; bestO = o; }
    }
    row = best;
  }
  const dy = Math.round(row - cy);
  return els.map((e) => {
    if (CENTERED_TYPES.has(e.type)) return e;
    const m = { ...e, y: e.y + dy } as Element;
    if ('y2' in m) Object.assign(m, { y2: (m as { y2: number }).y2 + dy });
    return m;
  });
}

/** Zone color per data group, like a sport watch's widget glance. */
const GROUP_ZONE: Record<FieldDef['group'], number> = { Health: 5, Activity: 3, Training: 4, 'Weather & sun': 2, Watch: 1 };

/** The sample value as a widget shows it: number big, unit small. */
function metricValue(f: FieldDef): { v: string; u: string } {
  const v = formatValue(f.id, f.sample, { metric: true, is24: true, unit: false, fmt: f.kind === 'count' ? 'short' : 'plain' });
  return { v, u: f.kind === 'string' || f.kind === 'condition' ? '' : unitText(f.id, true).trim() };
}

/** Long-pressing a tile on touch drags it: no context menu or text callout. */
const noTouchMenu = (e: React.MouseEvent) => { if ((e.nativeEvent as PointerEvent).pointerType !== 'mouse') e.preventDefault(); };

function AddPanel({ editor }: { editor: Editor }) {
  const d = editor.design;
  const coarse = useMedia('(pointer: coarse)');
  const [withIcon, setWithIcon] = useState(true);
  const [q, setQ] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const add = (...els: Element[]) => addElements(editor, els);
  const query = q.trim().toLowerCase();
  const match = (...words: (string | undefined)[]) => !query || words.some((w) => w?.toLowerCase().includes(query));

  type Item = { icon: string; t1: string; t2?: string; name?: string; make: () => Element[] };
  const tiles: Item[] = [
    { icon: Clock, t1: 'Time', t2: 'Digital hours and minutes', make: () => [createElement('time', { y: 470 })] },
    { icon: Watch, t1: 'Hands', t2: 'Analog hour, minute, second', make: () => [createElement('hands')] },
    { icon: CircleDashed, t1: 'Dial ticks', t2: 'Minute and hour marks', make: () => [createElement('ticks')] },
    { icon: Timer, t1: 'Seconds', t2: 'Ticks in active mode', make: () => [createElement('time', { part: 's', size: 70, x: 790, y: 470, color: '#d4ff3a', aod: 'hide' })] },
    { icon: Calendar, t1: 'Date', t2: 'Day, month, year', make: () => [createElement('date', { y: 300 })] },
    { icon: CaseSensitive, t1: 'Text', t2: 'Your name, a motto, a team', make: () => [createElement('text', { y: nextY(d) })] },
  ];
  const goals: Item[] = [
    { icon: Circle, t1: 'Ring', name: 'Goal ring', t2: 'Goal ring around the edge', make: () => [createElement('gaugeArc', { field: 'steps', r: 468, start: -150, end: 150, width: 18 })] },
    { icon: Spline, t1: 'Segments', name: 'Segmented ring', t2: 'Segmented goal ring, lights up in steps', make: () => [createElement('gaugeArc', { field: 'activeMinutes', r: 468, start: 30, end: 150, width: 18, segments: 6, gap: 4, color: '#ff8a3d' })] },
    { icon: ChartBarBig, t1: 'Bar', name: 'Goal bar', t2: 'Goal bar, straight progress', make: () => [createElement('gaugeBar', { field: 'steps', y: 720, w: 320, h: 18 })] },
    { icon: Star, t1: 'Stars', name: 'Goal stars', t2: 'Goal stars: weekly mileage, one by one', make: () => [createElement('gaugeDots', { field: 'weeklyRun', y: 800 })] },
  ];
  const shapes: Item[] = [
    { icon: Circle, t1: 'Circle', make: () => [createElement('circle', { y: nextY(d) })] },
    { icon: CircleDashed, t1: 'Ring', make: () => [createElement('circle', { r: 420, stroke: 8, color: '#2a2a2e' })] },
    { icon: Spline, t1: 'Arc', make: () => [createElement('arc')] },
    { icon: Square, t1: 'Rectangle', make: () => [createElement('rect', { y: nextY(d) })] },
    { icon: Minus, t1: 'Line', make: () => [createElement('line', { x: 300, y: 600, x2: 700, y2: 600 })] },
  ];
  const yours: Item[] = [
    { icon: Sparkles, t1: 'Your words', t2: 'Name, team, mantra', make: () => [createElement('text', { text: 'Your name', y: 700, font: 'michroma', size: 36, case: 'upper', tracking: 6 })] },
  ];

  const makeField = (f: FieldId): Element[] => {
    const def = FIELDS.find((x) => x.id === f)!;
    const y = nextY(d);
    const v = createElement('data', { field: f, y, x: withIcon ? 540 : 500, align: withIcon ? 'left' : 'center', size: 60, name: def.label });
    if (!withIcon) return [v];
    return [createElement('icon', { icon: f === 'weather' ? 'weather' : def.icon, x: 490, y, size: 52, color: '#9aa0a6', name: def.label + ' icon' }), v];
  };

  const onFile = async (fl: FileList | null) => {
    const f = fl?.[0];
    if (!f) return;
    try {
      const { src, w, h } = await fileToImage(f, 454);
      // Fit in 360 units, but never thinner than 24 so a sliver of a banner can still be grabbed
      // (the watch crops it to the box, like the preview).
      const scale = 360 / Math.max(w, h);
      const iw = Math.max(24, Math.round(w * scale)), ih = Math.max(24, Math.round(h * scale));
      add(createElement('image', { src, w: iw, h: ih, name: f.name.replace(/\.\w+$/, '').slice(0, 30) }));
      toast('Image added. On 64-color watches it is dithered.');
    } catch {
      toast(imageError(f));
    }
    if (file.current) file.current.value = '';
  };

  const grid = (items: Item[], cols = 3) => {
    const shown = items.filter((t) => match(t.t1, t.t2, t.name));
    if (!shown.length) return null;
    return (
      <div className={'libgrid' + (cols === 4 ? ' cols-4' : '')}>
        {shown.map((t) => (
          <button key={t.t1} className="libitem" draggable onDragStart={(ev) => startAddDrag(ev, t.make, t.t1)} onDragEnd={endAddDrag}
            onPointerDown={(ev) => touchAddDrag(ev, t.make, t.t1, (els) => add(...els))} onContextMenu={noTouchMenu}
            onClick={() => { if (!consumeTouchDragClick()) add(...t.make()); }} title={(t.t2 ? t.t2 + '. ' : '') + 'Click to add, or drag onto the watch'} aria-label={`Add ${t.name ?? t.t1}`}>
            <I svg={t.icon} className="li-ico" /><span className="li-label">{t.t1}</span>
          </button>
        ))}
      </div>
    );
  };
  const section = (title: string, body: React.ReactNode, extra?: React.ReactNode) => body && (
    <><h2 className="lib-h">{title}{extra}</h2>{body}</>
  );

  const icons = ICON_IDS.filter((i) => match(i, iconLabel(i)));
  const fields = FIELDS.filter((f) => match(f.label, f.group, f.short));
  const imageShown = match('image', 'logo', 'photo', 'crest');

  return (
    <div className="lib">
      <div className="search" style={{ marginTop: 10 }}>
        <I svg={Search} />
        <input className="input" type="search" placeholder="Search elements, data, icons" aria-label="Search the library" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!query && <p className="lib-hint">{coarse ? 'Tap to add. Or touch and hold, then drag onto the watch.' : 'Click to add, or drag onto the watch.'}</p>}
      {section('Time & Text', grid(tiles))}
      {section('Goals', grid(goals, 4))}
      {fields.length > 0 && section('Data', (
        <>
          {FIELD_GROUPS.map((g) => {
            const list = fields.filter((f) => f.group === g);
            if (!list.length) return null;
            return (
              <div key={g} style={{ marginBottom: 10 }}>
                <div className="group-label" style={{ margin: '6px 2px' }}>{g}</div>
                <div className="metrics">
                  {list.map((f) => {
                    const m = metricValue(f);
                    return (
                      <button key={f.id} className="metric" data-zone={GROUP_ZONE[f.group]} draggable
                        onDragStart={(ev) => startAddDrag(ev, () => makeField(f.id), f.label)} onDragEnd={endAddDrag}
                        onPointerDown={(ev) => touchAddDrag(ev, () => makeField(f.id), f.label, (els) => add(...els))} onContextMenu={noTouchMenu}
                        onClick={() => { if (!consumeTouchDragClick()) add(...makeField(f.id)); }} title={f.note ?? 'Click to add, or drag onto the watch'} aria-label={`Add ${f.label}${f.solarOnly ? ' (solar watches)' : ''}`}>
                        <span className="m-ico"><WatchIcon id={f.icon} size={16} /></span>
                        <span className="m-val">{m.v}{m.u && <small>{m.u}</small>}</span>
                        <span className="m-label">{f.label}{f.solarOnly ? ' · solar' : ''}</span>
                        <span className="m-add"><I svg={Plus} /></span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </>
      ), <span className="chk"><Toggle value={withIcon} onChange={setWithIcon} label="With icon" /></span>)}
      {(imageShown || yours.some((t) => match(t.t1, t.t2))) && section('Make It Yours', (
        <div className="libgrid">
          {imageShown && (
            <button className="libitem" onClick={() => file.current?.click()} title="PNG or JPG: a team crest, a logo, art" aria-label="Add image or logo">
              <I svg={Upload} className="li-ico" /><span className="li-label">Image</span>
            </button>
          )}
          {yours.filter((t) => match(t.t1, t.t2)).map((t) => (
            <button key={t.t1} className="libitem" draggable onDragStart={(ev) => startAddDrag(ev, t.make, t.t1)} onDragEnd={endAddDrag}
              onPointerDown={(ev) => touchAddDrag(ev, t.make, t.t1, (els) => add(...els))} onContextMenu={noTouchMenu}
              onClick={() => { if (!consumeTouchDragClick()) add(...t.make()); }} title={t.t2} aria-label={`Add ${t.t1}`}>
              <I svg={t.icon} className="li-ico" /><span className="li-label">{t.t1}</span>
            </button>
          ))}
        </div>
      ))}
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => onFile(e.target.files)} />
      {section('Shapes', grid(shapes))}
      {(icons.length > 0 || match('weather')) && section('Icons', (
        <div className="icongrid">
          {match('weather', 'cloud', 'sun') && (
            <button title="Weather (changes with the weather)" aria-label="Add weather icon" onClick={() => add(createElement('icon', { icon: 'weather', y: nextY(d), color: '#38bdf8' }))}>
              <WatchIcon id="cloud-sun" size={18} />
            </button>
          )}
          {icons.map((i) => (
            <button key={i} title={iconLabel(i)} aria-label={`Add ${iconLabel(i)} icon`} onClick={() => add(createElement('icon', { icon: i, y: nextY(d) }))}>
              <WatchIcon id={i} size={18} />
            </button>
          ))}
        </div>
      ))}
      {query && !fields.length && !icons.length && !tiles.concat(goals, shapes).some((t) => match(t.t1, t.t2)) && <div className="empty">Nothing matches “{q}”.</div>}
    </div>
  );
}

// ---------- Layers ----------

const TYPE_ICON: Partial<Record<Element['type'], string>> = {
  time: Clock, date: Calendar, text: CaseSensitive, circle: Circle, arc: Spline, rect: Square, line: Minus,
  gaugeArc: Circle, gaugeBar: ChartBarBig, gaugeDots: Star, ticks: CircleDashed, hands: Watch, image: ImageIcon,
};

export function elementLabel(e: Element): string {
  if (e.name) return e.name;
  if (e.type === 'data' || e.type === 'gaugeArc' || e.type === 'gaugeBar' || e.type === 'gaugeDots') {
    const f = FIELDS.find((x) => x.id === e.field);
    return `${f?.label ?? e.field}${e.type === 'data' ? '' : ' ' + TYPE_LABELS[e.type].toLowerCase()}`;
  }
  if (e.type === 'text') return `“${e.text}”`;
  if (e.type === 'time') return { hm: 'Time', h: 'Hours', m: 'Minutes', s: 'Seconds', ampm: 'AM/PM' }[e.part];
  if (e.type === 'icon') return e.icon === 'weather' ? 'Weather icon' : iconLabel(e.icon) + ' icon';
  return TYPE_LABELS[e.type];
}

function LayersPanel({ editor }: { editor: Editor }) {
  const { design, selected } = editor;
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const list = [...design.elements].reverse();
  if (!list.length) return <div className="empty">Nothing here yet. Add time, data or a goal ring from the Add tab, or start from a template.</div>;
  const move = (id: string, beforeId: string) => {
    editor.update((d) => {
      const els = d.elements.filter((e) => e.id !== id);
      const moving = d.elements.find((e) => e.id === id)!;
      const idx = els.findIndex((e) => e.id === beforeId);
      els.splice(idx + 1, 0, moving); // list is reversed: "above" in the panel = later in the array
      return { ...d, elements: els };
    });
  };
  return (
    <div className="layers" role="list" aria-label="Layers, top first">
      {list.map((e) => (
        <div
          key={e.id}
          className={'layer' + (e.id === selected ? ' sel' : '') + (over === e.id && drag !== e.id ? ' drop' : '')}
          onClick={() => editor.select(e.id)}
          tabIndex={0}
          role="listitem"
          aria-current={e.id === selected || undefined}
          aria-label={elementLabel(e) + (e.hidden ? ', hidden' : '') + (e.locked ? ', locked' : '')}
          onKeyDown={(ev) => {
            if (ev.target !== ev.currentTarget) return;
            if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); editor.select(e.id); }
            if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
              ev.preventDefault();
              const rows = [...(ev.currentTarget.parentElement?.querySelectorAll<HTMLElement>('.layer') ?? [])];
              rows[rows.indexOf(ev.currentTarget) + (ev.key === 'ArrowDown' ? 1 : -1)]?.focus();
            }
          }}
          draggable
          onDragStart={() => setDrag(e.id)}
          onDragOver={(ev) => { ev.preventDefault(); setOver(e.id); }}
          onDragEnd={() => { setDrag(null); setOver(null); }}
          onDrop={() => { if (drag && drag !== e.id) move(drag, e.id); setDrag(null); setOver(null); }}
        >
          {e.type === 'data' || e.type === 'icon' ? <WatchIcon id={e.type === 'icon' ? (e.icon === 'weather' ? 'cloud-sun' : e.icon) : FIELDS.find((f) => f.id === e.field)!.icon} size={15} /> : <span className="ico"><I svg={TYPE_ICON[e.type] ?? Layers} /></span>}
          <span className={'lname' + (e.hidden ? ' hid' : '')}>{elementLabel(e)}</span>
          {e.aod !== 'hide' && <span className="aod-dot" title={e.aod === 'dim' ? 'Dimmed in always-on mode' : 'Shows in always-on mode'} style={e.aod === 'dim' ? { opacity: 0.5 } : undefined} />}
          <button className={'lbtn' + (e.locked ? ' on' : '')} title={e.locked ? 'Unlock' : 'Lock (can’t be dragged)'} aria-label={`Lock ${elementLabel(e)}`} aria-pressed={!!e.locked} onClick={(ev) => { ev.stopPropagation(); editor.updateEl(e.id, { locked: !e.locked }); }}>
            <I svg={e.locked ? Lock : LockOpen} />
          </button>
          <button className={'lbtn' + (e.hidden ? ' on' : '')} title={e.hidden ? 'Show' : 'Hide'} aria-label={`Hide ${elementLabel(e)}`} aria-pressed={!!e.hidden} onClick={(ev) => { ev.stopPropagation(); editor.updateEl(e.id, { hidden: !e.hidden }); }}>
            <I svg={e.hidden ? EyeOff : Eye} />
          </button>
          <button className="lbtn danger" title="Delete" aria-label={`Delete ${elementLabel(e)}`} onClick={(ev) => {
            ev.stopPropagation();
            editor.update((d) => ({ ...d, elements: d.elements.filter((x) => x.id !== e.id) }));
            if (selected === e.id) editor.select(null);
            toast(`Deleted ${elementLabel(e)}. Undo (⌘Z) to bring it back.`);
          }}>
            <I svg={Trash2} />
          </button>
        </div>
      ))}
      <p className="note" style={{ padding: '12px 8px 4px' }}>Drag to reorder, or select and press [ / ]. The top of the list draws on top. <span className="aod-dot" style={{ display: 'inline-block', verticalAlign: 'middle' }} /> shows in always-on.</p>
    </div>
  );
}

// ---------- Templates ----------

function Thumb({ design }: { design: Design }) {
  return <FaceThumb design={design} deviceId="fr265" bezel={false} />;
}

function TemplatesPanel({ editor, onSubmit, onGuided }: { editor: Editor; onSubmit: () => void; onGuided?: () => void }) {
  return (
    <div className="lib" style={{ paddingTop: 14 }}>
      {onGuided && (
        <button className="btn guided" onClick={onGuided}>
          <I svg={WandSparkles} className="li-ico" /> Start over with guided setup
        </button>
      )}
      <div className="tgrid">
        {TEMPLATES.map((t) => (
          <button key={t.slug} className="tcard" onClick={() => {
            // The face keeps its name (it's the file name); only the design changes.
            editor.replace({ ...structuredClone(t.design), id: editor.design.id, name: editor.design.name });
            toast(`Loaded the “${t.design.name}” template. Undo (⌘Z) to go back.`);
          }}>
            <span className="tthumb"><Thumb design={t.design} /></span>
            <div className="tn">{t.design.name}</div>
            {t.design.author && t.design.author !== 'Dialed' && <div className="ta">{t.design.author}</div>}
          </button>
        ))}
      </div>
      <button className="btn" style={{ width: '100%', marginTop: 20 }} onClick={onSubmit}><I svg={GitPullRequest} /> Submit yours to the gallery</button>
      <p className="note" style={{ marginTop: 8, textAlign: 'center' }}>Templates are JSON files in the repo’s templates/ folder, added by pull request.</p>
      <button className="btn ghost small" style={{ marginTop: 6, width: '100%' }} onClick={() => editor.replace({ ...editor.design, elements: [] })}>
        <I svg={LayoutTemplate} /> Start blank
      </button>
    </div>
  );
}
