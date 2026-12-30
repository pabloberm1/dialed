import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { Device } from '../core/devices';
import type { SampleData } from '../core/fields';
import { render, unit, type Rect } from '../core/render';
import type { Element } from '../core/schema';
import { atlases, envAt, useAtlasTick, useImages } from './preview';
import type { Editor } from './store';
import { hasAddDrag, takeAddDrop } from './dragAdd';
import { playSwoosh } from './swoosh';
import { toast } from './ui';
import { elementLabel } from './LeftPanel';

/** The watch hero: a rugged case with lit metal, a marked bezel on outdoor models, screws and buttons. */
export function Bezel({ device, className = 'bezel' }: { device: Device; className?: string }) {
  const fam = device.family;
  const uid = useId().replace(/:/g, '');
  const id = (n: string) => `${n}-${uid}`;
  const metal = fam === 'fenix' || fam === 'marq' || fam === 'd2' || fam === 'epix';
  const marked = fam === 'fenix' || fam === 'd2' || fam === 'marq';
  const buttons = device.buttons === 4
    ? [[1, -40], [1, 40]]
    : [[-1, -48], [-1, 0], [-1, 48], [1, -40], [1, 40]];
  return (
    <svg className={className} viewBox="0 0 1000 1000" aria-hidden>
      <defs>
        <linearGradient id={id('strap')} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#0f1217" />
          <stop offset="0.5" stopColor="#1c2129" />
          <stop offset="1" stopColor="#0f1217" />
        </linearGradient>
        <radialGradient id={id('case')} cx="0.34" cy="0.26" r="0.85">
          <stop offset="0" stopColor={metal ? '#8a919c' : '#4a515c'} />
          <stop offset="0.35" stopColor={metal ? '#4a5059' : '#2b3038'} />
          <stop offset="0.75" stopColor={metal ? '#24282f' : '#171a20'} />
          <stop offset="1" stopColor="#0b0d10" />
        </radialGradient>
        <linearGradient id={id('rim')} x1="0.2" x2="0.8" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0.04" />
          <stop offset="0.8" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#9db4ff" stopOpacity="0.18" />
        </linearGradient>
        <linearGradient id={id('bez')} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor={metal ? '#3a4049' : '#262b33'} />
          <stop offset="0.5" stopColor="#15181d" />
          <stop offset="1" stopColor="#08090b" />
        </linearGradient>
        <linearGradient id={id('btn')} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#5c636e" />
          <stop offset="0.5" stopColor="#30353d" />
          <stop offset="1" stopColor="#15181c" />
        </linearGradient>
        <radialGradient id={id('screw')} cx="0.35" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#a9b0ba" />
          <stop offset="1" stopColor="#3a3f47" />
        </radialGradient>
      </defs>
      {/* strap with grooves */}
      <rect x="322" y="-20" width="356" height="262" rx="36" fill={`url(#${id('strap')})`} />
      <rect x="322" y="758" width="356" height="262" rx="36" fill={`url(#${id('strap')})`} />
      {[30, 80, 130, 870, 920, 970].map((y) => <rect key={y} x="352" y={y} width="296" height="6" rx="3" fill="#07090b" opacity="0.55" />)}
      {buttons.map(([side, deg], i) => {
        const a = (deg * Math.PI) / 180;
        const x = 500 + side * 434 * Math.cos(a);
        const y = 500 + 434 * Math.sin(a);
        return (
          <g key={i} transform={`rotate(${side * deg} ${x} ${y})`}>
            <rect x={x - 24} y={y - 30} width="48" height="60" rx="14" fill={`url(#${id('btn')})`} />
            {[-14, -5, 4, 13].map((o) => <rect key={o} x={x + side * 12 - 2} y={y + o} width="4" height="3" rx="1" fill="#0b0d10" opacity="0.6" />)}
          </g>
        );
      })}
      <circle cx="500" cy="500" r="442" fill={`url(#${id('case')})`} />
      <circle cx="500" cy="500" r="439" fill="none" stroke={`url(#${id('rim')})`} strokeWidth="5" />
      <circle cx="500" cy="500" r="406" fill={`url(#${id('bez')})`} />
      <circle cx="500" cy="500" r="405" fill="none" stroke="#000" strokeOpacity="0.6" strokeWidth="3" />
      {marked && Array.from({ length: 60 }, (_, i) => {
        const a = (i * 6 - 90) * (Math.PI / 180);
        const major = i % 5 === 0;
        const r1 = major ? 366 : 376, r2 = 392;
        return <line key={i} x1={500 + r1 * Math.cos(a)} y1={500 + r1 * Math.sin(a)} x2={500 + r2 * Math.cos(a)} y2={500 + r2 * Math.sin(a)}
          stroke={i === 0 ? '#e9edf2' : '#b8c0cc'} strokeOpacity={major ? 0.75 : 0.32} strokeWidth={major ? 5 : 2.2} strokeLinecap="round" />;
      })}
      {marked && [45, 135, 225, 315].map((d) => {
        const a = (d * Math.PI) / 180;
        const cx = 500 + 423 * Math.cos(a), cy = 500 + 423 * Math.sin(a);
        return (
          <g key={d}>
            <circle cx={cx} cy={cy} r="11" fill={`url(#${id('screw')})`} stroke="#14171b" strokeWidth="2.5" />
            <path d={`M${cx - 7} ${cy} h14 M${cx} ${cy - 7} v14`} stroke="#1d2126" strokeWidth="2.4" strokeLinecap="round" transform={`rotate(${d / 3} ${cx} ${cy})`} />
          </g>
        );
      })}
      <circle cx="500" cy="500" r="352" fill="#020304" />
      <circle cx="500" cy="500" r="349" fill="none" stroke="#2a3038" strokeOpacity="0.8" strokeWidth="2" />
      {className === 'mini-watch' && (
        // A lit face so the thumbnail reads as a watch: a goal ring and the time.
        <g>
          <path d="M 260 640 A 280 280 0 1 1 740 640" fill="none" stroke="#d4ff3a" strokeWidth="44" strokeLinecap="round" opacity={device.display === 'mip' ? 0.75 : 1} />
          <rect x="360" y="455" width="280" height="90" rx="45" fill="#eef2f7" opacity="0.9" />
        </g>
      )}
    </svg>
  );
}

/** A small watch for pickers and menus: the same case, a dark screen. */
export function MiniWatch({ device }: { device: Device }) {
  return <Bezel device={device} className="mini-watch" />;
}

interface StageProps {
  editor: Editor;
  device: Device;
  aod: boolean;
  samples: SampleData;
  time: Date;
  is24: boolean;
  metric: boolean;
  onLit?: (lit: number | undefined) => void;
}

const SCREEN = 0.66; // screen diameter / watch box

export function Stage({ editor, device, aod, samples, time, is24, metric, onLit }: StageProps) {
  const { design, selected } = editor;
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bounds = useRef(new Map<string, Rect>());
  const [size, setSize] = useState(520);
  const [hover, setHover] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const [offWatch, setOffWatch] = useState(false); // dragging an element past the edge removes it
  const [ghost, setGhost] = useState<{ x: number; y: number; label: string } | null>(null);
  const [poof, setPoof] = useState<{ x: number; y: number; n: number } | null>(null);
  const [guides, setGuides] = useState<{ v: boolean; h: boolean }>({ v: false, h: false });
  const [dragging, setDragging] = useState(false);
  const [, setTick] = useState(0);
  const tick = useAtlasTick();
  const images = useImages(design, device);
  const W = device.size;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const s = Math.min(e.contentRect.width, e.contentRect.height) * 0.94;
      setSize(Math.max(220, Math.min(780, s)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    c.width = W;
    c.height = W;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const r = render(ctx, design, { device, env: envAt(time, is24, metric), samples, lowPower: aod, atlases, images });
    bounds.current = r.bounds;
    onLit?.(r.lit);
    setTick((x) => x + 1);
  }, [design, device, aod, samples, time, is24, metric, images, tick, W, onLit]);

  const screenPx = size * SCREEN;
  const k = screenPx / W; // css px per device px

  const toDevice = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect();
    return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * W) / r.height] as const;
  };

  const hit = (x: number, y: number): string | null => {
    let best: { id: string; area: number } | null = null;
    for (let i = design.elements.length - 1; i >= 0; i--) {
      const el = design.elements[i];
      if (el.hidden || el.locked) continue;
      const b = bounds.current.get(el.id);
      if (!b || x < b.x - 4 || x > b.x + b.w + 4 || y < b.y - 4 || y > b.y + b.h + 4) continue;
      if (!ringHit(el, x, y, W)) continue;
      const area = b.w * b.h;
      if (!best || area < best.area * 0.6) best = { id: el.id, area };
    }
    return best?.id ?? null;
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const [x, y] = toDevice(e);
    const id = hit(x, y);
    editor.select(id);
    if (!id) return;
    const el = design.elements.find((q) => q.id === id)!;
    const start = { x: e.clientX, y: e.clientY, ex: el.x, ey: el.y, x2: 'x2' in el ? el.x2 : 0, y2: 'y2' in el ? el.y2 : 0 };
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    setDragging(true);
    const units = 1000 / (W * k); // design units per css px
    const outside = (ev: PointerEvent) => {
      const r = target.getBoundingClientRect();
      return Math.hypot(ev.clientX - (r.left + r.width / 2), ev.clientY - (r.top + r.height / 2)) > r.width / 2 + 14;
    };
    let out = false;
    const move = (ev: PointerEvent) => {
      if (outside(ev) !== out) { out = !out; setOffWatch(out); if (!out) setGhost(null); }
      if (out) setGhost({ x: ev.clientX, y: ev.clientY, label: elementLabel(el) });
      let dx = (ev.clientX - start.x) * units;
      let dy = (ev.clientY - start.y) * units;
      if (ev.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      let nx = Math.round(start.ex + dx);
      let ny = Math.round(start.ey + dy);
      const v = Math.abs(nx - 500) < 8 && !ev.altKey;
      const h = Math.abs(ny - 500) < 8 && !ev.altKey;
      if (v) nx = 500;
      if (h) ny = 500;
      setGuides({ v, h });
      const patch: Partial<Element> = { x: nx, y: ny } as Partial<Element>;
      if (el.type === 'line') Object.assign(patch, { x2: start.x2 + (nx - start.ex), y2: start.y2 + (ny - start.ey) });
      editor.updateEl(id, patch, `drag:${id}`);
    };
    const up = (ev: PointerEvent) => {
      setGuides({ v: false, h: false });
      setDragging(false);
      if (out) {
        // Put it back first (same undo step as the drag), then remove: ⌘Z restores it where it was.
        const back: Partial<Element> = { x: start.ex, y: start.ey } as Partial<Element>;
        if (el.type === 'line') Object.assign(back, { x2: start.x2, y2: start.y2 });
        editor.updateEl(id, back, `drag:${id}`);
        editor.update((d) => ({ ...d, elements: d.elements.filter((q) => q.id !== id) }));
        editor.select(null);
        setOffWatch(false);
        setGhost(null);
        setPoof({ x: ev.clientX, y: ev.clientY, n: Date.now() });
        playSwoosh();
        toast(`Removed ${elementLabel(el)}. Undo (⌘Z) to bring it back.`);
      }
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
  };

  const onMove = (e: React.PointerEvent) => {
    if (e.buttons) return;
    const [x, y] = toDevice(e);
    const id = hit(x, y);
    if (id !== hover) setHover(id);
  };

  const box2css = (b: Rect) => ({ left: b.x * k - 3, top: b.y * k - 3, width: b.w * k + 6, height: b.h * k + 6 });
  const selB = selected ? bounds.current.get(selected) : undefined;
  const hovB = hover && hover !== selected ? bounds.current.get(hover) : undefined;

  return (
    <div className={'stage-center' + (offWatch ? ' removing' : '')} ref={box} onPointerDown={(e) => e.target === e.currentTarget && editor.select(null)}>
      {offWatch && <div className="remove-hint" role="status">Release to remove</div>}
      {ghost && <div className="remove-ghost" style={{ left: ghost.x, top: ghost.y }} aria-hidden>{ghost.label}</div>}
      {poof && <div key={poof.n} className="poof" style={{ left: poof.x, top: poof.y }} onAnimationEnd={() => setPoof(null)} aria-hidden />}
      <div className="watch" style={{ width: size, height: size }}>
        <Bezel device={device} />
        <div className={'screen' + (dropping ? ' dropping' : '')} style={{ width: screenPx, height: screenPx, left: (size - screenPx) / 2, top: (size - screenPx) / 2 }}
          onPointerDown={onDown} onPointerMove={onMove} onPointerLeave={() => setHover(null)}
          onDragOver={(e) => { if (!hasAddDrag(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDropping(true); }}
          onDragLeave={() => setDropping(false)}
          onDrop={(e) => {
            setDropping(false);
            if (!hasAddDrag(e)) return;
            e.preventDefault();
            const [dx, dy] = toDevice(e);
            const els = takeAddDrop((dx / W) * 1000, (dy / W) * 1000);
            if (!els?.length) return;
            editor.update((d) => ({ ...d, elements: [...d.elements, ...els] }));
            editor.select(els[els.length - 1].id);
          }}>
          <canvas ref={canvas} className={device.display === 'mip' ? 'mip' : ''} aria-label={`Preview of ${design.name} on ${device.name}`} />
        </div>
        <div className="overlay" style={{ width: screenPx, height: screenPx, left: (size - screenPx) / 2, top: (size - screenPx) / 2 }}>
          {guides.v && <div className="guide" style={{ left: screenPx / 2, top: 0, width: 1, height: screenPx }} />}
          {guides.h && <div className="guide" style={{ top: screenPx / 2, left: 0, height: 1, width: screenPx }} />}
          {hovB && <div className="hoverbox" style={box2css(hovB)} />}
          {selB && <div key={selected} className={'selbox' + (offWatch ? ' removing' : '') + (dragging ? ' dragging' : '')} style={box2css(selB)} />}
        </div>
      </div>
    </div>
  );
}

/** Rings, arcs and dials are only "hit" near their stroke, so you can click through them. */
function ringHit(el: Element, x: number, y: number, W: number): boolean {
  const ring = el.type === 'arc' || el.type === 'gaugeArc' || el.type === 'ticks' || (el.type === 'circle' && el.stroke > 0);
  if (!ring) return true;
  const cx = unit(el.x, W), cy = unit(el.y, W);
  const d = Math.hypot(x - cx, y - cy);
  const r = unit(el.r, W);
  const tol = el.type === 'ticks' ? unit(el.majorLength, W) + 6 : unit('width' in el ? el.width : 'stroke' in el ? el.stroke : 10, W) / 2 + 8;
  return el.type === 'ticks' ? d > r - tol && d < r + 6 : Math.abs(d - r) < tol;
}
