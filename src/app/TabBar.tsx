// Open faces as tabs, like Safari or Keynote: click to switch, × or middle-click to close, + for a
// new face. Each tab keeps its own undo history, watch and sample data (EditorDoc).

import { useRef } from 'react';
import { Plus, X } from 'lucide-static';
import { I } from './ui';

export function TabBar({ tabs, active, names, onPick, onClose, onNew, inert }: {
  inert?: boolean; tabs: string[]; active: string | null; names: (id: string) => string;
  onPick: (id: string) => void; onClose: (id: string) => void; onNew: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const keys = (e: React.KeyboardEvent, i: number) => {
    const all = [...(box.current?.querySelectorAll<HTMLElement>('.ftab-main') ?? [])];
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length]?.focus();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onClose(tabs[i]);
    }
  };
  return (
    <nav className="facetabs" aria-label="Open faces" ref={box} inert={inert}>
      <div className="ftabs-scroll" role="tablist" aria-label="Open faces">
        {tabs.map((id, i) => (
          <div key={id} className={'ftab' + (id === active ? ' on' : '')} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); onClose(id); } }}>
            <button className="ftab-main" role="tab" aria-selected={id === active} title={`${names(id)}${i < 9 ? `  (⌥${i + 1})` : ''}`}
              tabIndex={id === active || (!active && i === 0) ? 0 : -1}
              onClick={() => onPick(id)} onKeyDown={(e) => keys(e, i)}>
              <span className="ftab-name">{names(id)}</span>
            </button>
            <button className="ftab-x" aria-label={`Close ${names(id)}`} title="Close tab (⌥W)" onClick={() => onClose(id)}><I svg={X} /></button>
          </div>
        ))}
      </div>
      <button className="btn icon ghost small ftab-new" aria-label="New face" title="New face (⌥N)" onClick={onNew}><I svg={Plus} /></button>
    </nav>
  );
}
