// A three-step coach-mark tour after onboarding: Add, tap to edit, Export.

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import './onboarding.css';

interface Mark { targets: string[]; title: string; body: string; mobileBody?: string }

const MARKS: Mark[] = [
  {
    targets: ['.tabbar button:first-child', '.main > aside.panel:not(.right)'],
    title: 'Add anything',
    body: 'Drag time, data or a goal ring from Add onto the watch. Drag something off the watch to remove it.',
    mobileBody: 'Tap Add for time, data and goal rings. Drag something off the watch to remove it.',
  },
  {
    targets: ['.stage .screen'],
    title: 'Tap anything to edit it',
    body: 'Colors, fonts, data and always-on settings open on the right. ⌘Z undoes anything.',
    mobileBody: 'Then tap Edit for its colors, font and data. Undo is at the top.',
  },
  {
    targets: ['.toolbar .btn.primary'],
    title: 'Export when ready',
    body: 'You get a project you own and the exact steps to put it on your watch over USB.',
  },
];

const visible = (el: Element | null): el is HTMLElement => !!el && (el as HTMLElement).offsetParent !== null && el.getBoundingClientRect().width > 0;

export function Coach({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [mobile, setMobile] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean }>({ left: 0, top: 0, above: false });
  const titleId = useId();
  const mark = MARKS[i];

  const measure = useCallback(() => {
    const el = mark.targets.map((s) => document.querySelector(s)).find(visible) ?? null;
    setMobile(visible(document.querySelector('.tabbar')));
    setRect(el ? el.getBoundingClientRect() : null);
  }, [mark]);

  useLayoutEffect(() => { measure(); }, [measure]);
  useEffect(() => {
    window.addEventListener('resize', measure);
    const t = setInterval(measure, 500); // layout settles after the design loads
    return () => { window.removeEventListener('resize', measure); clearInterval(t); };
  }, [measure]);

  // Place the card beside, below or above the target, inside the viewport.
  useLayoutEffect(() => {
    const c = card.current;
    if (!c) return;
    const vw = window.innerWidth, vh = window.innerHeight, cw = c.offsetWidth, ch = c.offsetHeight, gap = 14;
    if (!rect) { setPos({ left: (vw - cw) / 2, top: (vh - ch) / 2, above: false }); return; }
    // Tall targets (a side panel): to their right.
    if (rect.height > vh * 0.5 && rect.right + gap + cw < vw) {
      setPos({ left: rect.right + gap, top: Math.min(vh - ch - 12, Math.max(12, rect.top + 80)), above: false });
      return;
    }
    const below = rect.bottom + gap + ch < vh - 8;
    // Always fully on screen: above a bottom target (the phone tab bar), clamped to the viewport.
    const top = Math.max(8, Math.min(vh - ch - 8, below ? rect.bottom + gap : rect.top - gap - ch));
    const left = Math.max(12, Math.min(vw - cw - 12, rect.left + rect.width / 2 - cw / 2));
    setPos({ left, top, above: !below });
  }, [rect, i, mobile]);

  // The card's height changes with its text (phone copy, fonts loading): place it again when it does.
  useEffect(() => {
    const c = card.current;
    if (!c) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(c);
    return () => ro.disconnect();
  }, [i, measure]);

  const next = () => (i < MARKS.length - 1 ? setI(i + 1) : onDone());

  useEffect(() => {
    card.current?.querySelector<HTMLElement>('.ob-coach-next')?.focus();
  }, [i]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onDone(); }
      if (e.key === 'Tab' && card.current) {
        const b = [...card.current.querySelectorAll<HTMLElement>('button')];
        const j = b.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        b[(j + (e.shiftKey ? b.length - 1 : 1)) % b.length]?.focus();
      }
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onDone]);

  const pad = 6;
  return (
    <div className="ob-coach" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      {rect
        ? <div className="ob-spot" style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, borderRadius: rect.width > 200 && rect.height > 200 && Math.abs(rect.width - rect.height) < 8 ? '50%' : undefined }} />
        : <div className="ob-scrim" />}
      <div className={'ob-coach-card' + (pos.above ? ' above' : '')} ref={card} style={{ left: pos.left, top: pos.top }} key={i}>
        <div className="ob-coach-step">{i + 1} of {MARKS.length}</div>
        <h3 id={titleId}>{mark.title}</h3>
        <p>{mobile && mark.mobileBody ? mark.mobileBody : mark.body}</p>
        <div className="ob-coach-row">
          <button className="ob-btn ghost small" onClick={onDone}>Skip tour</button>
          <button className="ob-btn primary small ob-coach-next" onClick={next}>{i < MARKS.length - 1 ? 'Next' : 'Got it'}</button>
        </div>
      </div>
    </div>
  );
}
