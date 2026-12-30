// ⌘N: a new face from a template, blank, or guided setup from a photo of your current face.

import { Plus, WandSparkles } from 'lucide-static';
import { createDesign, uuid, type Design } from '../core/schema';
import { DEFAULT_FACE_NAME } from './library/model';
import { FaceThumb } from './FaceThumb';
import { TEMPLATES } from './templates';
import { Dialog, I } from './ui';
import { gridKeys } from './onboarding/state';

export function NewFaceDialog({ onPick, onClose, onGuided }: { onPick: (d: Design, name: string) => void; onClose: () => void; onGuided: () => void }) {
  return (
    <Dialog title="New face" onClose={onClose} width={760}>
      <p>Pick a starting point. It opens in a new tab and saves as you go.</p>
      <div className="newface-grid tgrid" onKeyDown={gridKeys}>
        <button data-nav className="tcard" onClick={() => onPick(createDesign({ name: DEFAULT_FACE_NAME }), DEFAULT_FACE_NAME)}>
          <span className="tthumb newface-blank"><I svg={Plus} /></span>
          <div className="tn">Blank</div>
          <div className="ta">An empty face</div>
        </button>
        <button data-nav className="tcard" onClick={onGuided}>
          <span className="tthumb newface-blank"><I svg={WandSparkles} /></span>
          <div className="tn">From your current face</div>
          <div className="ta">Guided setup, from a photo</div>
        </button>
        {TEMPLATES.map((t) => (
          <button key={t.slug} data-nav className="tcard" onClick={() => onPick({ ...structuredClone(t.design), id: uuid() }, t.design.name)}>
            <span className="tthumb"><FaceThumb design={t.design} deviceId="fr265" bezel={false} /></span>
            <div className="tn">{t.design.name}</div>
            {t.design.author && t.design.author !== 'Dialed' && <div className="ta">{t.design.author}</div>}
          </button>
        ))}
      </div>
    </Dialog>
  );
}
