// Drag a tile from the Add panel onto the watch. HTML5 drag data can't carry functions,
// so the pending "make" lives here while the drag is in flight.
import type { Element } from '../core/schema';

export const DRAG_MIME = 'application/x-dialed-add';
let pending: (() => Element[]) | null = null;

export function startAddDrag(ev: React.DragEvent, make: () => Element[], label: string): void {
  pending = make;
  ev.dataTransfer.setData(DRAG_MIME, label);
  ev.dataTransfer.setData('text/plain', label);
  ev.dataTransfer.effectAllowed = 'copy';
}
export function endAddDrag(): void { pending = null; }
export function hasAddDrag(ev: React.DragEvent): boolean {
  return pending !== null && ev.dataTransfer.types.includes(DRAG_MIME);
}

/** Elements for the drop, moved so the group is centered on (x, y) in design units (0..1000). */
export function takeAddDrop(x: number, y: number): Element[] | null {
  const make = pending;
  pending = null;
  if (!make) return null;
  const els = make();
  const movable = els.filter((e) => !CENTERED.has(e.type));
  if (!movable.length) return els; // dials, hands, rings: centered by design
  // Center the group (e.g. icon + value) on the drop point.
  const cx = movable.reduce((a, e) => a + e.x, 0) / movable.length;
  const cy = movable.reduce((a, e) => a + e.y, 0) / movable.length;
  const dx = Math.round(x - cx), dy = Math.round(y - cy);
  return els.map((e) => {
    if (CENTERED.has(e.type)) return e;
    const m = { ...e, x: e.x + dx, y: e.y + dy } as Element;
    if ('x2' in m && 'y2' in m) Object.assign(m, { x2: (m as { x2: number }).x2 + dx, y2: (m as { y2: number }).y2 + dy });
    return m;
  });
}

/** Types that always sit on the watch center (rings around the edge, hands, ticks). */
const CENTERED = new Set<string>(['hands', 'ticks', 'gaugeArc', 'arc']);

// ---------- touch ----------
// HTML5 drag and drop never starts from a finger. On touch, press and hold a tile, then drag it
// onto the watch; a quick swipe still scrolls the library and a tap still adds.

export const HOLD_MS = 280;
const SLOP = 10; // px a finger may wander during the hold before it counts as a scroll

/** Drop point in design units if (x, y) is over the watch screen element, else null. */
export function screenPoint(rect: { left: number; top: number; width: number; height: number }, x: number, y: number): [number, number] | null {
  const dx = x - rect.left, dy = y - rect.top;
  if (rect.width <= 0 || dx < 0 || dy < 0 || dx > rect.width || dy > rect.height) return null;
  const r = rect.width / 2;
  if (Math.hypot(dx - r, dy - r) > r) return null; // round screen
  return [Math.round((dx / rect.width) * 1000), Math.round((dy / rect.height) * 1000)];
}

let suppressClick = false;
/** True once after a touch drag ends, so the tile's click doesn't add a second copy. */
export function consumeTouchDragClick(): boolean {
  const s = suppressClick;
  suppressClick = false;
  return s;
}

export function touchAddDrag(ev: React.PointerEvent, make: () => Element[], label: string, onDrop: (els: Element[]) => void): void {
  if (ev.pointerType !== 'touch') return;
  const startX = ev.clientX, startY = ev.clientY, id = ev.pointerId;
  let dragging = false;
  let ghost: HTMLDivElement | null = null;
  let over: HTMLElement | null = null;
  const screen = () => document.querySelector<HTMLElement>('.screen');
  const blockScroll = (e: TouchEvent) => { if (dragging) e.preventDefault(); };
  const timer = window.setTimeout(() => {
    dragging = true;
    navigator.vibrate?.(10);
    ghost = document.createElement('div');
    ghost.className = 'add-ghost';
    ghost.textContent = label;
    document.body.appendChild(ghost);
    place(startX, startY);
    document.body.classList.add('touch-dragging');
  }, HOLD_MS);
  const place = (x: number, y: number) => {
    if (ghost) { ghost.style.left = x + 'px'; ghost.style.top = y + 'px'; }
    const s = screen();
    const hit = s && screenPoint(s.getBoundingClientRect(), x, y) ? s : null;
    if (hit !== over) { over?.classList.remove('dropping'); hit?.classList.add('dropping'); over = hit; }
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    if (!dragging) {
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > SLOP) end(); // a scroll
      return;
    }
    place(e.clientX, e.clientY);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    if (dragging) {
      suppressClick = true;
      const s = screen();
      const p = s && e.type === 'pointerup' ? screenPoint(s.getBoundingClientRect(), e.clientX, e.clientY) : null;
      if (p) {
        pending = make;
        const els = takeAddDrop(p[0], p[1]);
        if (els?.length) onDrop(els);
      }
    }
    end();
  };
  const end = () => {
    clearTimeout(timer);
    ghost?.remove();
    over?.classList.remove('dropping');
    document.body.classList.remove('touch-dragging');
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    window.removeEventListener('touchmove', blockScroll);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  window.addEventListener('touchmove', blockScroll, { passive: false });
}
