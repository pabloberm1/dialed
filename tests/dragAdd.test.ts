import { describe, expect, it } from 'vitest';
import { createElement } from '../src/core/schema';
import { takeAddDrop } from '../src/app/dragAdd';
import * as mod from '../src/app/dragAdd';

const fakeDrag = (make: () => ReturnType<typeof createElement>[]) => {
  const dt = { setData() {}, types: [mod.DRAG_MIME], effectAllowed: '' };
  mod.startAddDrag({ dataTransfer: dt } as never, make as never, 'x');
};

describe('drag from Add onto the watch', () => {
  it('centers a single element on the drop point', () => {
    fakeDrag(() => [createElement('text', { x: 500, y: 300 })]);
    const [e] = takeAddDrop(250, 800)!;
    expect([e.x, e.y]).toEqual([250, 800]);
  });
  it('keeps an icon + value pair together, centered on the drop', () => {
    fakeDrag(() => [createElement('icon', { icon: 'heart', x: 490, y: 400 }), createElement('data', { field: 'heartRate', x: 540, y: 400 })]);
    const [i, v] = takeAddDrop(500, 700)!;
    expect(v.x - i.x).toBe(50);
    expect((i.x + v.x) / 2).toBe(500);
    expect([i.y, v.y]).toEqual([700, 700]);
  });
  it('leaves centered elements (hands, rings) where they are', () => {
    fakeDrag(() => [createElement('hands')]);
    const [h] = takeAddDrop(100, 100)!;
    expect([h.x, h.y]).toEqual([500, 500]);
  });
  it('returns null with nothing being dragged', () => {
    expect(takeAddDrop(1, 1)).toBeNull();
  });
});

describe('touch drag onto the watch', () => {
  const rect = { left: 100, top: 200, width: 300, height: 300 };
  it('maps a finger over the round screen to design units', () => {
    expect(mod.screenPoint(rect, 250, 350)).toEqual([500, 500]);
    expect(mod.screenPoint(rect, 250, 230)).toEqual([500, 100]);
  });
  it('ignores the corners outside the round screen and anything off it', () => {
    expect(mod.screenPoint(rect, 105, 205)).toBeNull();
    expect(mod.screenPoint(rect, 50, 350)).toBeNull();
    expect(mod.screenPoint({ ...rect, width: 0, height: 0 }, 100, 200)).toBeNull();
  });
  it('a finished touch drag swallows the click that follows, once', () => {
    expect(mod.consumeTouchDragClick()).toBe(false);
  });
});

describe('clicked-in elements go to a free row', async () => {
  const { toFreeSpot } = await import('../src/app/LeftPanel');
  it('moves new text off a row that is taken', () => {
    const existing = [createElement('data', { field: 'heartRate', x: 540, y: 700 })];
    const [t] = toFreeSpot(existing, [createElement('text', { y: 700 })]);
    expect(Math.abs(t.y - 700)).toBeGreaterThanOrEqual(70);
  });
  it('keeps an icon + value pair together when moving it', () => {
    const existing = [createElement('text', { y: 300 })];
    const [i, v] = toFreeSpot(existing, [createElement('icon', { icon: 'heart', x: 490, y: 300 }), createElement('data', { field: 'heartRate', x: 540, y: 300 })]);
    expect(i.y).toBe(v.y);
    expect(Math.abs(i.y - 300)).toBeGreaterThanOrEqual(70);
  });
  it('leaves things alone when the spot is free, and never moves rings or hands', () => {
    const [t] = toFreeSpot([], [createElement('text', { y: 650 })]);
    expect(t.y).toBe(650);
    const [h] = toFreeSpot([createElement('text', { y: 500 })], [createElement('hands')]);
    expect(h.y).toBe(500);
  });
});

describe('a crowded face', async () => {
  const { toFreeSpot } = await import('../src/app/LeftPanel');
  it('puts a new circle where it covers the least, not on the time', () => {
    const existing = [createElement('time', { y: 450, size: 300 }), createElement('date', { y: 255, size: 60 }), createElement('data', { field: 'heartRate', y: 655, size: 72 }), createElement('data', { field: 'steps', y: 868, size: 40 })];
    const [c] = toFreeSpot(existing, [createElement('circle', { y: 500 })]);
    expect(c.y < 300 || c.y > 600).toBe(true);
  });
});
