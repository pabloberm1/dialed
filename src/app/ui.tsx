// Dialed's UI primitives. Tokens live in styles.css (CSS variables, both appearances);
// these components are the only place that knows how a control is built, so new screens
// (onboarding included) look and behave the same by composing them.

import {
  createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState,
  type CSSProperties, type ReactNode, type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { TriangleExclamationPoint as AlertTriangle, ChevronRight, Minus, Plus, Check } from 'lucide-static';
import { AMOLED_SWATCHES, isMipSafe, snapMip, SWATCHES } from '../core/palette';
import { iconSvg } from '../core/icons';
import {
  APPEARANCE_KEY, DETENTS, parseAppearance, placePopover, resolveAppearance, snapDetent,
  type Appearance, type Scheme,
} from './design';
import { getItem, removeItem, setItem } from './storage';

/** Render a lucide-static SVG string. */
export function I({ svg, className }: { svg: string; className?: string }) {
  return <span className={'i ' + (className ?? '')} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** One of the watch icons (the same set the face can show). */
export function WatchIcon({ id, size = 16 }: { id: string; size?: number }) {
  return <span className="wicon" style={{ display: 'inline-flex', width: size, height: size }} dangerouslySetInnerHTML={{ __html: iconSvg(id, size, 2, false, 'currentColor') }} />;
}

// ---------- environment ----------

export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const h = () => setOn(m.matches);
    h();
    m.addEventListener('change', h);
    return () => m.removeEventListener('change', h);
  }, [query]);
  return on;
}

export const PHONE_QUERY = '(max-width: 900px)';

/** Light/dark: follows the system unless the user picks one. Sets data-theme on <html>. */
export function useAppearance(): { choice: Appearance; scheme: Scheme; setChoice: (a: Appearance) => void } {
  const [choice, setChoice] = useState<Appearance>(() => parseAppearance(getItem(APPEARANCE_KEY)));
  const systemDark = useMedia('(prefers-color-scheme: dark)');
  const scheme = resolveAppearance(choice, systemDark);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = scheme;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', scheme === 'dark' ? '#07090d' : '#f3f4f7');
  }, [scheme]);
  useEffect(() => {
    if (choice === 'system') removeItem(APPEARANCE_KEY);
    else setItem(APPEARANCE_KEY, choice);
  }, [choice]);
  return { choice, scheme, setChoice };
}

// ---------- fields ----------

/** The visible label of the Field a control sits in, so controls get an accessible name. */
const FieldLabel = createContext<string | null>(null);

export function Field({ label, children, title, stack }: { label: string; children: ReactNode; title?: string; stack?: boolean }) {
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  // Name every unnamed control in the row by the field's visible label.
  useEffect(() => {
    row.current?.querySelectorAll('input:not([type=hidden]), select, textarea').forEach((el) => {
      if (!el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby')) el.setAttribute('aria-labelledby', id);
    });
  });
  return (
    <div className={'field' + (stack ? ' stack' : '')} title={title} role="group" aria-labelledby={id}>
      <span className="label" id={id}>{label}</span>
      <FieldLabel.Provider value={label}>
        <div className="row" ref={row}>{children}</div>
      </FieldLabel.Provider>
    </div>
  );
}

const round = (v: number) => Math.round(v * 100) / 100;
const fmt = (v: number) => String(round(v));

/**
 * Number field. A leading tag (X, Y, W…) scrubs the value when dragged, like design tools;
 * `stepper` adds −/+ buttons (an Apple stepper) for counts and sizes.
 */
export function Num({
  value, onChange, tag, step = 1, min, max, title, stepper, unit,
}: {
  value: number; onChange: (v: number) => void; tag?: string; step?: number; min?: number; max?: number; title?: string;
  stepper?: boolean; unit?: string;
}) {
  const [text, setText] = useState(fmt(value));
  const fieldLabel = useContext(FieldLabel);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmt(value));
  }, [value]);
  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const commit = (s: string) => {
    const v = parseFloat(s);
    if (Number.isFinite(v)) onChange(clamp(v));
    else setText(fmt(value));
  };
  const bump = (dir: number, big = false) => {
    const v = clamp(round(value + dir * step * (big ? 10 : 1)));
    onChange(v);
    setText(fmt(v));
  };
  const scrub = (e: React.PointerEvent) => {
    const x0 = e.clientX;
    const v0 = value;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const d = Math.round((ev.clientX - x0) / 2) * step * (ev.shiftKey ? 10 : 1);
      onChange(clamp(round(v0 + d)));
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };
  const name = `${fieldLabel ?? ''} ${tag ? (tag === '°' ? 'degrees' : tag) : ''}`.trim();
  return (
    <div className={'num grow' + (tag ? ' tagged' : '') + (stepper ? ' stepped' : '')} title={title}>
      {tag && <span className="tag" onPointerDown={scrub} aria-hidden>{tag}</span>}
      <input
        className="input data"
        aria-label={tag ? name : undefined}
        value={text}
        inputMode="decimal"
        onFocus={(e) => { focused.current = true; e.currentTarget.select(); }}
        onBlur={(e) => { focused.current = false; commit(e.target.value); }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            bump(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey);
          }
        }}
      />
      {unit && <span className="unit" aria-hidden>{unit}</span>}
      {stepper && (
        <span className="stepper">
          <button type="button" tabIndex={-1} aria-label={`Decrease ${name}`} disabled={min !== undefined && value <= min} onClick={(e) => bump(-1, e.shiftKey)}><I svg={Minus} /></button>
          <button type="button" tabIndex={-1} aria-label={`Increase ${name}`} disabled={max !== undefined && value >= max} onClick={(e) => bump(1, e.shiftKey)}><I svg={Plus} /></button>
        </span>
      )}
    </div>
  );
}

export function Select<T extends string>({ value, onChange, options, title }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string; group?: string }[]; title?: string;
}) {
  const groups = [...new Set(options.map((o) => o.group ?? ''))];
  return (
    <select className="select" value={value} title={title} onChange={(e) => onChange(e.target.value as T)}>
      {groups.map((g) =>
        g ? (
          <optgroup key={g} label={g}>
            {options.filter((o) => o.group === g).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </optgroup>
        ) : (
          options.filter((o) => !o.group).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)
        ),
      )}
    </select>
  );
}

/**
 * Segmented control with a sliding selection thumb. `tabs` makes it a tablist (for switching
 * panes); otherwise its buttons are toggle buttons (aria-pressed). Arrow keys move the choice.
 */
export function Segmented<T extends string>({ value, onChange, options, tabs, label, size, className }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; title?: string; badge?: ReactNode }[];
  tabs?: boolean; label?: string; size?: 'sm' | 'md' | 'lg'; className?: string;
}) {
  const i = Math.max(0, options.findIndex((o) => o.value === value));
  const box = useRef<HTMLDivElement>(null);
  const key = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const n = options[(i + (e.key === 'ArrowRight' ? 1 : options.length - 1)) % options.length];
    onChange(n.value);
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('[data-on=true]')?.focus());
  };
  return (
    <div ref={box} className={'seg grow' + (size ? ' seg-' + size : '') + (className ? ' ' + className : '')} role={tabs ? 'tablist' : 'group'} aria-label={label}
      style={{ '--n': options.length, '--i': i } as CSSProperties} onKeyDown={key}>
      <span className="seg-thumb" aria-hidden />
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" data-on={on} className={on ? 'on' : ''} title={o.title}
            aria-label={o.title}
            {...(tabs ? { role: 'tab', 'aria-selected': on, tabIndex: on ? 0 : -1 } : { 'aria-pressed': on })}
            onClick={() => onChange(o.value)}>
            {o.label}{o.badge}
          </button>
        );
      })}
    </div>
  );
}
/** @deprecated name kept for older call sites; use Segmented. */
export const Seg = Segmented;

export function Toggle({ value, onChange, label, sub }: { value: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) {
  return (
    <div className="toggle" onClick={() => onChange(!value)} role="switch" aria-checked={value} aria-label={label} tabIndex={0}
      onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), onChange(!value))}>
      <div>
        <div className="t-label">{label}</div>
        {sub && <div className="t-sub">{sub}</div>}
      </div>
      <div className={'switch' + (value ? ' on' : '')} />
    </div>
  );
}

/** Slider with its value beside it. The filled part of the track shows the value. */
export function Slider({ value, onChange, min, max, step = 1, label, display, color }: {
  value: number; onChange: (v: number) => void; min: number; max: number; step?: number; label?: string;
  display?: ReactNode; color?: string;
}) {
  const f = max > min ? (value - min) / (max - min) : 0;
  return (
    <div className="slider grow">
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label}
        style={{ '--f': `${Math.min(1, Math.max(0, f)) * 100}%`, ...(color ? { '--range-fill': color } : {}) } as CSSProperties}
        onChange={(e) => onChange(+e.target.value)} />
      {display !== undefined && <span className="slider-val data">{display}</span>}
    </div>
  );
}

/** Ring gauge, like a watch's goal ring. value 0..1; `spin` draws a turning arc while busy. */
export function RingGauge({ value, size = 44, width = 5, color = 'var(--accent)', spin, children, label }: {
  value: number; size?: number; width?: number; color?: string; spin?: boolean; children?: ReactNode; label?: string;
}) {
  const r = (size - width) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.min(1, Math.max(0, value));
  return (
    <span className={'ring' + (spin ? ' spin' : '')} style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ring-track)" strokeWidth={width} />
        <circle className="ring-arc" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round"
          strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - (spin ? 0.28 : v))} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      {children && <span className="ring-c">{children}</span>}
    </span>
  );
}

// ---------- popover ----------

const PopoverDepth = createContext(0);

/**
 * A popover anchored to an element: scales and fades out of its anchor, closes on Escape or a
 * click outside (focus goes back to the anchor). `menu` adds arrow-key movement between items.
 */
export function Popover({ anchor, open, onClose, children, align = 'center', className, label, menu, width, role = 'dialog' }: {
  anchor: RefObject<HTMLElement | null>; open: boolean; onClose: () => void; children: ReactNode;
  align?: 'start' | 'center' | 'end'; className?: string; label: string; menu?: boolean; width?: number; role?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const depth = useContext(PopoverDepth);
  const close = useRef(onClose);
  close.current = onClose;
  const [pos, setPos] = useState<{ left: number; top: number; origin: string; side: string } | null>(null);
  const [shown, setShown] = useState(open);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (open) { setShown(true); setLeaving(false); }
    else if (shown) {
      setLeaving(true);
      const t = setTimeout(() => { setShown(false); setLeaving(false); setPos(null); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 140);
      return () => clearTimeout(t);
    }
  }, [open, shown]);

  const place = useCallback(() => {
    const a = anchor.current, p = box.current;
    if (!a || !p) return;
    const r = a.getBoundingClientRect();
    const pl = placePopover({ left: r.left, top: r.top, width: r.width, height: r.height }, { width: p.offsetWidth, height: p.offsetHeight }, { width: innerWidth, height: innerHeight }, align);
    setPos({ left: pl.left, top: pl.top, origin: `${pl.originX}px ${pl.originY}px`, side: pl.side });
  }, [anchor, align]);

  useLayoutEffect(() => {
    if (!shown || leaving) return;
    place();
    const ro = new ResizeObserver(place);
    if (box.current) ro.observe(box.current);
    addEventListener('resize', place);
    addEventListener('scroll', place, true);
    return () => { ro.disconnect(); removeEventListener('resize', place); removeEventListener('scroll', place, true); };
  }, [shown, leaving, place]);

  useEffect(() => {
    // Runs once the popover is in the DOM (shown), not just when asked to open.
    if (!open || !shown) return;
    const el = box.current;
    const first = el?.querySelector<HTMLElement>(menu ? '[role=menuitem]' : '[data-autofocus], input:not([type=range]):not([type=color]), button, [tabindex="0"]');
    (first ?? el)?.focus({ preventScroll: true });
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (el?.contains(t) || anchor.current?.contains(t)) return;
      // A click inside a popover opened from this one isn't outside it.
      const inner = (t as HTMLElement).closest?.('.popover') as HTMLElement | null;
      if (inner && Number(inner.dataset.depth) > depth + 1) return;
      close.current();
    };
    const key = (e: KeyboardEvent) => {
      if (!el) return;
      if (e.key === 'Escape') {
        if (document.querySelector('.popover[data-depth="' + (depth + 2) + '"]')) return; // the inner one closes first
        e.stopPropagation(); e.preventDefault(); close.current(); anchor.current?.focus(); return;
      }
      if (e.key === 'Tab' && !el.contains(document.activeElement)) return;
      if (e.key === 'Tab') {
        // Tab past the end closes, like a macOS popover, and moves on from the anchor.
        const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
        const i = items.indexOf(document.activeElement as HTMLElement);
        if ((!e.shiftKey && i === items.length - 1) || (e.shiftKey && i === 0)) { e.preventDefault(); close.current(); anchor.current?.focus(); }
        return;
      }
      if (menu && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        const items = [...el.querySelectorAll<HTMLElement>('[role=menuitem]')];
        const i = items.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
      }
    };
    addEventListener('pointerdown', down, true);
    addEventListener('keydown', key, true);
    return () => { removeEventListener('pointerdown', down, true); removeEventListener('keydown', key, true); };
  }, [open, shown, menu, anchor, depth]);

  if (!shown) return null;
  return createPortal(
    <PopoverDepth.Provider value={depth + 1}>
      <div ref={box} className={'popover' + (leaving ? ' leaving' : '') + (pos ? ' placed' : '') + (className ? ' ' + className : '')}
        data-depth={depth + 1} data-side={pos?.side}
        role={menu ? 'menu' : role} aria-label={label} tabIndex={-1}
        style={{ left: pos?.left ?? -9999, top: pos?.top ?? 0, transformOrigin: pos?.origin, width }}>
        {children}
      </div>
    </PopoverDepth.Provider>,
    document.body,
  );
}

export function MenuItem({ icon, title, sub, onClick }: { icon: string; title: string; sub?: string; onClick: () => void }) {
  return (
    <button role="menuitem" className="menu-item" onClick={onClick}>
      <I svg={icon} />
      <span className="mi-text"><span>{title}</span>{sub && <span className="m2">{sub}</span>}</span>
    </button>
  );
}

// ---------- color well ----------

const HEX = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i;
export function normalizeHex(s: string): string | null {
  const m = HEX.exec(s.trim());
  if (!m) return null;
  return '#' + (m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]).toLowerCase();
}

const NONE_BG = 'repeating-conic-gradient(#8a8a93 0 25%, #d6d6dc 0 50%) 50%/8px 8px';

/**
 * Color well: a swatch button that opens a palette popover (MIP-safe colors first), with a hex
 * field and the system color picker. Warns, with a one-click fix, when MIP watches can't show it.
 */
export function ColorWell({ value, onChange, mip, allowNone, label: own, compact }: {
  value: string | null; onChange: (v: string | null) => void; mip: boolean; allowNone?: boolean; label?: string;
  /** Just the well, no hex text beside it (rules, tight rows). */
  compact?: boolean;
  /** @deprecated swatches now live in the popover */
  swatches?: boolean;
}) {
  const fieldLabel = useContext(FieldLabel);
  const label = own ?? fieldLabel ?? 'Color';
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const [hex, setHex] = useState(value ?? '');
  useEffect(() => setHex(value ?? ''), [value]);
  const unsafe = value && !isMipSafe(value) && !(allowNone && snapMip(value) === '#000000');
  const sets: { name: string; colors: string[] }[] = [
    { name: 'Every watch (64-color safe)', colors: SWATCHES },
    ...(!mip ? [{ name: 'AMOLED', colors: AMOLED_SWATCHES }] : []),
  ];
  const commitHex = () => {
    if (!hex.trim() && allowNone) return onChange(null);
    const h = normalizeHex(hex);
    if (!h) return setHex(value ?? '');
    onChange(h);
  };
  return (
    <div className="grow colorwell">
      <div className="row">
        <button ref={btn} type="button" className={'well' + (open ? ' open' : '')} aria-haspopup="dialog" aria-expanded={open}
          aria-label={`${label}: ${value ?? 'none'}`} title={value ?? 'None'}
          onClick={() => setOpen((o) => !o)}>
          <span style={{ background: value ?? NONE_BG }} />
        </button>
        {!compact && <span className="well-hex data" aria-hidden>{value ? value.toUpperCase() : 'None'}</span>}
      </div>
      {unsafe && !compact && (
        <div className="warn-line" style={{ marginTop: 6 }}>
          <I svg={AlertTriangle} />
          <span>
            64-color watches (FR 255, fēnix 7) show {snapMip(value!)}.{' '}
            <button type="button" className="link-btn" onClick={() => onChange(snapMip(value!))}>Snap</button>
          </span>
        </div>
      )}
      <Popover anchor={btn} open={open} onClose={() => setOpen(false)} label={`${label} colors`} align="end" className="color-pop" width={264}>
        {sets.map((s) => (
          <div key={s.name} className="cp-set">
            <div className="cp-title">{s.name}</div>
            <div className="swatches" role="group" aria-label={s.name}>
              {s.colors.map((c) => (
                <button key={c} type="button" className={c === value ? 'on' : ''} style={{ background: c }} title={c} aria-label={c} aria-pressed={c === value}
                  onClick={() => onChange(c)}>{c === value && <I svg={Check} />}</button>
              ))}
            </div>
          </div>
        ))}
        <div className="cp-row">
          <label className="cp-custom" title="Any color">
            <span style={{ background: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }} />
            <input type="color" aria-label={`${label}: any color`} value={value ?? '#000000'} onChange={(e) => onChange(e.target.value)} />
          </label>
          <input className="input data" aria-label={`${label} hex`} value={hex} placeholder={allowNone ? 'none' : '#ffffff'} spellCheck={false}
            onChange={(e) => setHex(e.target.value)} onBlur={commitHex}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), commitHex())} />
          {allowNone && <button type="button" className="btn small" onClick={() => onChange(null)} aria-pressed={value === null}>None</button>}
        </div>
        {unsafe && <p className="note">64-color watches show this as {snapMip(value!)}.</p>}
      </Popover>
    </div>
  );
}
/** @deprecated name kept for older call sites; use ColorWell. */
export const ColorInput = ColorWell;

// ---------- disclosure ----------

const disclosureKey = (id: string) => 'dialed:open:' + id;

/** A titled inspector group that folds away, remembering whether it was open. */
export function Disclosure({ title, children, extra, id, defaultOpen = true, icon }: {
  title: string; children: ReactNode; extra?: ReactNode; id?: string; defaultOpen?: boolean; icon?: ReactNode;
}) {
  const key = disclosureKey(id ?? title);
  const [open, setOpen] = useState(() => {
    const v = getItem(key);
    return v === null ? defaultOpen : v === '1';
  });
  const bodyId = useId();
  return (
    <section className={'group' + (open ? ' open' : '')}>
      <div className="group-head">
        <button type="button" className="disclose" aria-expanded={open} aria-controls={bodyId}
          onClick={() => { setOpen(!open); setItem(key, open ? '0' : '1'); }}>
          <I svg={ChevronRight} className="chev" />{icon}<span>{title}</span>
        </button>
        {extra}
      </div>
      <div className="group-body" id={bodyId} inert={!open}>
        <div><div className="fields">{children}</div></div>
      </div>
    </section>
  );
}

// ---------- sheets (phone) ----------

/**
 * A bottom sheet with a grabber and two detents (medium, large), like iOS. Drag the grabber to
 * resize; flick or drag it down to dismiss. Reports its height so the stage can make room.
 */
export function Sheet({ open, onClose, children, label, onHeight, detent: wanted = 0 }: {
  open: boolean; onClose: () => void; children: ReactNode; label: string; onHeight?: (px: number) => void; detent?: number;
}) {
  const [detent, setDetent] = useState(wanted);
  const [drag, setDrag] = useState<number | null>(null);
  const [vh, setVh] = useState(() => innerHeight);
  useEffect(() => {
    const r = () => setVh(innerHeight);
    addEventListener('resize', r);
    return () => removeEventListener('resize', r);
  }, []);
  useEffect(() => { if (open) setDetent(wanted); }, [open, wanted]);
  const target = open ? DETENTS[detent] * vh : 0;
  const height = drag ?? target;
  useEffect(() => { onHeight?.(open ? Math.min(height, DETENTS[0] * vh) : 0); }, [open, height, vh, onHeight]);

  const start = (e: React.PointerEvent) => {
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const y0 = e.clientY, h0 = target;
    let last = { y: e.clientY, t: performance.now() }, v = 0;
    const move = (ev: PointerEvent) => {
      const now = performance.now();
      v = (ev.clientY - last.y) / Math.max(1, now - last.t);
      last = { y: ev.clientY, t: now };
      setDrag(Math.max(80, Math.min(vh * 0.96, h0 - (ev.clientY - y0))));
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      const moved = Math.abs(ev.clientY - y0) > 4;
      const h = Math.max(80, Math.min(vh * 0.96, h0 - (ev.clientY - y0)));
      setDrag(null);
      if (!moved) { setDetent(detent === 0 ? 1 : 0); return; } // tap the grabber: toggle size
      const d = snapDetent(h, v, vh);
      if (d < 0) onClose();
      else setDetent(d);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  return (
    <div className={'sheet' + (open ? ' open' : '') + (drag !== null ? ' dragging' : '')} style={{ height: Math.max(height, 1) }}
      role="region" aria-label={label} aria-hidden={!open} inert={!open}>
      <div className="sheet-grab" onPointerDown={start}>
        <button type="button" className="grabber" aria-label={detent === 0 ? `Expand ${label}` : `Shrink ${label}`}
          onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
          onClick={(e) => { if (e.detail === 0) setDetent(detent === 0 ? 1 : 0); }} />
      </div>
      <div className="sheet-body">{children}</div>
    </div>
  );
}

// ---------- dialog ----------

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Dialog({ title, onClose, children, width, icon }: { title: ReactNode; onClose: () => void; children: ReactNode; width?: number; icon?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
  // Focus moves in on open, Tab stays inside, Escape closes, focus returns to the opener.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const el = box.current!;
    const items = () => [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
    // A text field gets focus straight away; otherwise the dialog itself, so Tab starts at its first control.
    (items().find((x) => x.matches('input:not([type=checkbox]), textarea') && x.closest('.body')) ?? el).focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.querySelector('.popover')) return;
        e.stopPropagation(); close.current(); return;
      }
      if (e.key !== 'Tab') return;
      const list = items();
      if (!list.length) return;
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey && (document.activeElement === first || !el.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !el.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', k, true);
    return () => {
      window.removeEventListener('keydown', k, true);
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" ref={box} tabIndex={-1} style={width ? { width: `min(${width}px, 100%)` } : undefined} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <span className="dialog-grabber" aria-hidden />
        <header>
          {icon}
          <h2 id={titleId}>{title}</h2>
          <button className="btn ghost icon round close" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden><path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          </button>
        </header>
        <div className="body">{children}</div>
      </div>
    </div>
  );
}

// ---------- toasts ----------

export interface ToastAction { label: string; run: () => void }

/** Show a message. With an action it stays longer and has a button. */
export function toast(msg: string, action?: ToastAction): void {
  window.dispatchEvent(new CustomEvent('dialed-toast', { detail: { text: msg, action } }));
}

/**
 * Copy text. navigator.clipboard is missing on plain http and can be refused (Safari outside a
 * click, Firefox permissions); fall back to a hidden textarea and execCommand. False if both fail.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
    const prev = document.activeElement as HTMLElement | null;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    prev?.focus?.();
    return ok;
  } catch {
    return false;
  }
}

export function Toasts() {
  const [msg, setMsg] = useState<{ text: string; action?: ToastAction; n: number } | null>(null);
  useEffect(() => {
    let t = 0;
    const h = (e: Event) => {
      const d = (e as CustomEvent).detail as { text: string; action?: ToastAction };
      setMsg({ ...d, n: Date.now() });
      clearTimeout(t);
      t = window.setTimeout(() => setMsg(null), d.action ? 12000 : Math.max(2600, d.text.length * 45));
    };
    window.addEventListener('dialed-toast', h);
    return () => window.removeEventListener('dialed-toast', h);
  }, []);
  // The live region stays mounted so screen readers announce each message.
  return <div className="toast-region" role="status" aria-live="polite">{msg && (
    <div key={msg.n} className="toast">{msg.text}{msg.action && (
      <button type="button" className="btn small toast-action" onClick={() => { msg.action!.run(); setMsg(null); }}>{msg.action.label}</button>
    )}</div>
  )}</div>;
}

export function Code({ children }: { children: string }) {
  return (
    <div className="code">
      {children}
      <button className="btn small copy" onClick={async () => toast((await copyText(children)) ? 'Copied' : 'Couldn’t copy. Select the text and copy it yourself.')}>Copy</button>
    </div>
  );
}

export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden className="logo">
      <circle cx="32" cy="32" r="26" fill="none" stroke="var(--logo-track)" strokeWidth="8" />
      <path d="M32 6 A26 26 0 0 1 56.7 40" fill="none" stroke="var(--logo-arc)" strokeWidth="8" strokeLinecap="round" />
      <circle cx="32" cy="32" r="6" fill="var(--label)" />
    </svg>
  );
}
