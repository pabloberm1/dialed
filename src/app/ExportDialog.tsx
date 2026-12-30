// The Export dialog: pick watches, pre-flight checks, build the project zip. Loaded on demand with
// the exporter (zip writer, engine sources, build scripts), which first paint doesn't need.

import { track } from './analytics';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Download, Check, TriangleExclamationPoint } from 'lucide-static';
import { DEVICES, getDevice, DEFAULT_PRODUCTS } from '../core/devices';
import { isMipSafe } from '../core/palette';
import { plan } from '../core/codegen';
import { litShare } from '../core/render';
import type { Design } from '../core/schema';
import { Dialog, I, RingGauge, toast } from './ui';
import { exportZip, renderScreen } from './exporter';
import { InstallSteps } from './onboarding/InstallSteps';
import { HelperInstall } from './helper/HelperInstall';
import { helperOS } from './helper/client';
import { getJson, isStringArray, setItem } from './storage';


export function ExportDialog({ design, current, lit, onClose }: { design: Design; current: string; lit?: number; onClose: () => void }) {
  const [picked, setPicked] = useState<string[]>(() => {
    const base = getJson('dialed:products', isStringArray, DEFAULT_PRODUCTS);
    return [...new Set([current, ...base])].filter((id) => DEVICES.some((d) => d.id === id));
  });
  const [showDevices, setShowDevices] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [aodLit, setAodLit] = useState<number | null>(null);
  useEffect(() => { setItem('dialed:products', JSON.stringify(picked)); }, [picked]);
  useEffect(() => {
    // Measure always-on on the largest AMOLED watch picked.
    const am = picked.map(getDevice).filter((d) => d.display === 'amoled').sort((a, b) => b.size - a.size)[0];
    if (!am) return setAodLit(null);
    let live = true;
    renderScreen(design, am, { aod: true }).then((c) => {
      if (live) setAodLit(litShare(c.getContext('2d')!.getImageData(0, 0, c.width, c.width).data, c.width));
    }, () => { /* an unreadable image: the export reports it */ });
    return () => { live = false; };
  }, [design, picked]);
  void lit;
  const p = useMemo(() => plan(design), [design]);
  const mipPicked = picked.some((id) => getDevice(id).display === 'mip');
  const unsafe = new Set<string>();
  for (const e of design.elements) for (const c of [e.color, ...(e.rules ?? []).map((r) => r.color)]) if (!isMipSafe(c)) unsafe.add(c);
  const checks: { ok: boolean; text: string }[] = [
    { ok: design.elements.length > 0, text: design.elements.length ? `${design.elements.length} elements, ${p.fonts.length} bitmap font${p.fonts.length === 1 ? '' : 's'}` : 'The face is empty' },
    { ok: design.elements.some((e) => e.type === 'time' || e.type === 'hands'), text: design.elements.some((e) => e.type === 'time' || e.type === 'hands') ? 'Shows the time' : 'No time element: are you sure?' },
    aodLit === null
      ? { ok: true, text: 'No AMOLED watch picked: always-on check skipped' }
      : { ok: aodLit <= 0.1, text: `Always-on uses ${Math.round(aodLit * 1000) / 10}% of screen brightness${aodLit <= 0.1 ? ' (limit 10%)' : ': over the 10% limit, the watch will blank it. Hide or dim elements, or turn on Pixel grid.'}` },
    ...(mipPicked && unsafe.size ? [{ ok: false, text: `${unsafe.size} color${unsafe.size > 1 ? 's' : ''} will shift on MIP watches (64 colors). Fine, just less exact.` }] : []),
    ...(p.fonts.length > 8 ? [{ ok: false, text: `${p.fonts.length} font sizes: each uses watch memory. Reuse sizes where you can.` }] : []),
  ];
  const running = useRef(false);
  const go = async () => {
    if (running.current) return; // a double click builds once
    running.current = true;
    setBusy(true);
    try {
      const r = await exportZip(design, picked);
      setDone(r.name);
    } catch (e) {
      toast('Export failed: ' + (e as Error).message);
    }
    running.current = false;
    setBusy(false);
  };
  const one = picked.includes(current) ? current : picked.includes('fr265') ? 'fr265' : picked[0];
  const ready = !!picked.length && !!design.elements.length;
  return (
    <Dialog title="Export for your watch" onClose={onClose} width={760}>
      <p>You get a complete Connect IQ project: readable Monkey C, your bitmap fonts and images, and a one-command build script. It’s yours, no account needed.</p>
      <div>
        <div className="row" style={{ marginBottom: showDevices ? 8 : 0 }}>
          <strong>Watches <span className="data" style={{ color: 'var(--label-3)', fontSize: 15, marginLeft: 2 }}>{picked.length}</span></strong>
          <span className="note grow">{picked.length <= 3 ? picked.map((id) => getDevice(id).short).join(', ') : `${getDevice(picked[0]).short} and ${picked.length - 1} more`}</span>
          {showDevices && <button className="btn small ghost" onClick={() => setPicked(DEVICES.map((d) => d.id))}>All</button>}
          {showDevices && <button className="btn small ghost" onClick={() => setPicked([current])}>Only {getDevice(current).short}</button>}
          <button className="btn small" aria-expanded={showDevices} onClick={() => setShowDevices(!showDevices)}>{showDevices ? 'Done' : 'Change'}</button>
        </div>
        {showDevices && (
          <div className="devgroups">
            {(['amoled', 'mip'] as const).map((kind) => (
              <div key={kind}>
                <div className="group-label">{kind === 'amoled' ? 'AMOLED' : 'MIP (64 colors)'}</div>
                <div className="devgrid">
                  {DEVICES.filter((d) => d.display === kind).map((d) => {
                    const on = picked.includes(d.id);
                    return (
                      <label key={d.id} className={'devopt' + (on ? ' on' : '')}>
                        <input type="checkbox" checked={on} onChange={() => setPicked(on ? picked.filter((x) => x !== d.id) : [...picked, d.id])} />
                        <span className="dn">{d.name}</span><span className="dt">{d.size}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="checks">
        {checks.map((c, i) => (
          <div key={i} className={'check ' + (c.ok ? 'ok' : 'warn')}><I svg={c.ok ? Check : TriangleExclamationPoint} /><span>{c.text}</span></div>
        ))}
      </div>
      <HelperInstall design={design} current={current} picked={picked} />
      <Fallback>
      <InstallSteps name={design.name} deviceId={one ?? 'fr265'} download={
        <div className="export-go">
          <RingGauge value={done ? 1 : 0} spin={busy} size={44} width={5} color={done ? 'var(--good)' : 'var(--accent-text)'}
            label={busy ? 'Building' : done ? 'Done' : undefined}>
            {done ? <I svg={Check} /> : <span style={{ fontSize: 15 }}>{picked.length}</span>}
          </RingGauge>
          <div className="eg-text" role="status">
            <strong>{busy ? 'Building your project…' : done ? 'Saved to Downloads' : !picked.length ? 'Pick at least one watch' : !design.elements.length ? 'Add something to the face first' : 'Ready to build'}</strong>
            <span className="note">{done ? done : `${picked.length} watch${picked.length === 1 ? '' : 'es'} · ${p.fonts.length} font${p.fonts.length === 1 ? '' : 's'} · ${design.elements.length} elements`}</span>
          </div>
          <button className="btn primary" disabled={busy || !ready} onClick={() => { track('export-zip'); go(); }}>
            <I svg={Download} /> {busy ? 'Building…' : done ? 'Download again' : 'Download .zip'}
          </button>
        </div>
      } />
      </Fallback>
    </Dialog>
  );
}

/** The zip + build.sh path, folded under the one-click install where the helper can run. */
function Fallback({ children }: { children: ReactNode }) {
  if (helperOS() === 'other') return <>{children}</>;
  return (
    <details className="export-fallback">
      <summary>Prefer doing it yourself? Download the project and build it with one command</summary>
      {children}
    </details>
  );
}

export default ExportDialog;
