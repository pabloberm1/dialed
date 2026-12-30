// Editor state for one open face (a tab): the design with undo/redo and the selection, plus the
// watch and sample data it's previewed with. Every open tab keeps its own EditorDoc in memory, so
// switching tabs keeps each face's undo history; edits are handed to the library to autosave.

import { useCallback, useRef, useState } from 'react';
import { defaultSamples, type SampleData } from '../core/fields';
import { MAX_ELEMENTS, uuid, type Design, type Element } from '../core/schema';
import { toast } from './ui';
import { TEMPLATES } from './templates';

/** A saved design that couldn't be opened, kept so it can be downloaded rather than lost. */
export const BROKEN_KEY = 'dialed:design:broken';
/** "pending" from page load until the editor has drawn once; still set on load = the last load crashed. */
export const BOOT_KEY = 'dialed:boot';
const HISTORY = 100;

export interface Editor {
  design: Design;
  selected: string | null;
  sel: Element | null;
  canUndo: boolean;
  canRedo: boolean;
  /** Apply a change. Changes with the same mergeKey within a moment become one undo step. */
  update(fn: (d: Design) => Design, mergeKey?: string): void;
  updateEl(id: string, patch: Partial<Element>, mergeKey?: string): void;
  replace(d: Design): void;
  select(id: string | null): void;
  undo(): void;
  redo(): void;
  /** Done typing the face's name: make it unique in its folder. */
  commitName(): void;
}

/** One open face. Lives as long as its tab. */
export class EditorDoc {
  past: Design[] = [];
  future: Design[] = [];
  last: { key?: string; at: number } = { at: 0 };
  selected: string | null = null;
  samples: SampleData = defaultSamples();
  constructor(readonly faceId: string, public design: Design, public deviceId: string) {}
}

export function starterDesign(): Design {
  const t = TEMPLATES.find((x) => x.slug === 'tempo') ?? TEMPLATES[0];
  return { ...structuredClone(t.design), id: uuid() };
}

/** The design as of the last change, for the error screen. */
export let lastDesign: Design | null = null;
/** Write pending saves now; set by the app once the library is open (used by the error screen). */
export let flushSaves: (() => Promise<unknown>) | null = null;
export function setFlushSaves(f: () => Promise<unknown>): void {
  flushSaves = f;
}

/**
 * The editor for a doc. `onChange` gets every new design (to autosave); `onCommitName` runs when
 * the name field loses focus.
 */
export function useEditor(doc: EditorDoc, onChange: (doc: EditorDoc) => void, onCommitName: (doc: EditorDoc) => void): Editor {
  const [, force] = useState(0);
  const cur = useRef(doc);
  cur.current = doc;
  lastDesign = doc.design;
  const changed = useRef(onChange);
  changed.current = onChange;
  const naming = useRef(onCommitName);
  naming.current = onCommitName;

  const set = useCallback((d: EditorDoc, next: Design) => {
    d.design = next;
    lastDesign = next;
    changed.current(d);
    force((x) => x + 1);
  }, []);

  const commit = useCallback((next: Design, mergeKey?: string) => {
    const d = cur.current;
    if (next.elements.length > MAX_ELEMENTS && next.elements.length > d.design.elements.length) {
      toast(`A face can have up to ${MAX_ELEMENTS} elements: watches can’t draw more in time. Remove some first.`);
      return;
    }
    const now = Date.now();
    const merge = mergeKey && d.last.key === mergeKey && now - d.last.at < 800;
    if (!merge) {
      d.past.push(d.design);
      if (d.past.length > HISTORY) d.past.shift();
    }
    d.future = [];
    d.last = { key: mergeKey, at: now };
    set(d, next);
  }, [set]);

  const update = useCallback((fn: (d: Design) => Design, mergeKey?: string) => commit(fn(cur.current.design), mergeKey), [commit]);

  const updateEl = useCallback(
    (id: string, patch: Partial<Element>, mergeKey?: string) =>
      update((d) => ({ ...d, elements: d.elements.map((e) => (e.id === id ? ({ ...e, ...patch } as Element) : e)) }), mergeKey ?? `${id}:${Object.keys(patch).join(',')}`),
    [update],
  );

  const undo = useCallback(() => {
    const d = cur.current;
    const p = d.past.pop();
    if (!p) return;
    d.future.push(d.design);
    d.last = { at: 0 };
    set(d, p);
  }, [set]);
  const redo = useCallback(() => {
    const d = cur.current;
    const f = d.future.pop();
    if (!f) return;
    d.past.push(d.design);
    d.last = { at: 0 };
    set(d, f);
  }, [set]);
  const replace = useCallback((next: Design) => { commit(next); cur.current.selected = null; force((x) => x + 1); }, [commit]);
  const select = useCallback((id: string | null) => {
    if (cur.current.selected === id) return;
    cur.current.selected = id;
    force((x) => x + 1);
  }, []);
  const commitName = useCallback(() => naming.current(cur.current), []);

  const design = doc.design;
  const sel = design.elements.find((e) => e.id === doc.selected) ?? null;
  return {
    design, selected: sel ? doc.selected : null, sel, canUndo: doc.past.length > 0, canRedo: doc.future.length > 0,
    update, updateEl, replace, select, undo, redo, commitName,
  };
}
