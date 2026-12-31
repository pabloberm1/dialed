// "Install on my watch": the Export dialog's one-click install through Dialed Helper.
// Finds the helper, pairs once, runs its setup, shows the plugged-in watch, then builds and
// copies the face with live progress. The zip + build.sh path stays below it as the fallback.

import { track } from '../analytics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, TriangleExclamationPoint, Download, Watch } from 'lucide-static';
import type { Design } from '../../core/schema';
import { I, RingGauge, toast } from '../ui';
import { buildZip } from '../exporter';
import { blocksLoopback, DOWNLOAD, findHelper, Helper, HelperError, helperOS, type HelperStatus, type JobSnap } from './client';
import { handoff } from './handoff';
import { screen, type Action, type Found, type Phase } from './machine';
import './helper.css';

const errProblem = (e: unknown) => {
  const h = e instanceof HelperError ? e : null;
  return { code: h?.code ?? 'error', title: h?.status === 0 ? 'Dialed Helper isn’t answering' : 'Something went wrong', fix: (e as Error).message || 'Try again.', action: 'retry' };
};

export function HelperInstall({ design, current, picked }: { design: Design; current: string; picked: string[] }) {
  const os = helperOS();
  const [found, setFound] = useState<Found>(() => (blocksLoopback() ? 'handoff' : 'probing'));
  const [status, setStatus] = useState<HelperStatus | null>(null);
  const [phase, setPhase] = useState<Phase>({ k: 'idle' });
  const [showGet, setShowGet] = useState(false);
  const helper = useRef<Helper | null>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  // Set in the effect too: StrictMode (and a remount) runs cleanup, then the effect again.
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const probe = useCallback(async () => {
    const r = await findHelper();
    if (!alive.current) return;
    if (r) {
      if (!helper.current || helper.current.base !== r.base) helper.current = new Helper(r.base);
      setStatus(r.status);
      setFound('found');
    } else {
      helper.current = null;
      setStatus(null);
      setFound('missing');
    }
  }, []);

  // Look for the helper now and keep the watch status live: every 2 s when found, 3 s when not.
  useEffect(() => {
    if (found === 'handoff' || os === 'other') return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (!busy.current) {
        if (helper.current && found === 'found') {
          try {
            const s = await helper.current.status();
            if (!stop) setStatus(s);
          } catch {
            if (!stop) await probe();
          }
        } else await probe();
      }
      if (!stop) timer = setTimeout(tick, found === 'found' ? 2000 : 3000);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [found, probe, os]);

  const view = useMemo(() => screen(found, status, phase, current, design.name), [found, status, phase, current, design.name]);

  const follow = async (id: string, onSnap: (j: JobSnap) => void) => helper.current!.follow(id, (j) => alive.current && onSnap(j));

  const install = async (device: string) => {
    const h = helper.current;
    if (!h || busy.current) return;
    busy.current = true;
    setPhase({ k: 'installing', device });
    try {
      const { zip } = await buildZip(design, [device]);
      const { job } = await h.install(zip, device);
      const j = await follow(job, (snap) => setPhase({ k: 'installing', job: snap, device }));
      if (j.state === 'done') {
        track('install-on-watch');
        setPhase({ k: 'done', name: j.result?.name ?? design.name, device });
      } else setPhase({ k: 'failed', problem: j.problem! });
    } catch (e) {
      setPhase({ k: 'failed', problem: errProblem(e) });
    }
    busy.current = false;
    h.status().then((s) => alive.current && setStatus(s), () => {});
  };

  const runSetup = async (acceptLicense: boolean) => {
    const h = helper.current;
    if (!h) return;
    setPhase({ k: 'setup' });
    try {
      const { job } = await h.setup({ acceptLicense, device: status?.watch?.supported ? status.watch.id : undefined });
      const j = await follow(job, (snap) => setPhase({ k: 'setup', job: snap }));
      setStatus(await h.status());
      setPhase(j.problem && j.problem.code !== 'device_files' ? { k: 'failed', problem: j.problem } : { k: 'idle' });
    } catch (e) {
      setPhase({ k: 'failed', problem: errProblem(e) });
    }
  };

  const pair = async () => {
    const h = helper.current;
    if (!h) return;
    try {
      const r = await h.pair();
      if (r.state === 'paired') { setStatus(await h.status()); return; }
      setPhase({ k: 'pairing', code: r.code! });
      const until = Date.now() + 5 * 60_000;
      while (alive.current && Date.now() < until) {
        await new Promise((res) => setTimeout(res, 700));
        const st = await h.pairState(r.id!);
        if (st === 'approved') { setStatus(await h.status()); setPhase({ k: 'idle' }); return; }
        if (st === 'denied') { setPhase({ k: 'pair-denied' }); return; }
      }
      setPhase({ k: 'idle' });
    } catch (e) {
      setPhase({ k: 'failed', problem: errProblem(e) });
    }
  };

  const doHandoff = async () => {
    setPhase({ k: 'installing', device: current });
    const products = [...new Set([current, ...picked])];
    try {
      const { zip } = await buildZip(design, products);
      handoff(zip, design.name, undefined, {
        onProgress: (j, state) => {
          if (!j) return;
          if (state === 'done') {
            track('install-on-watch');
            setPhase({ k: 'done', name: j.result?.name ?? design.name, device: j.result?.device ?? current });
          } else if (state === 'failed' && j.problem) setPhase({ k: 'failed', problem: j.problem });
          else setPhase({ k: 'installing', job: j, device: j.result?.device ?? current });
        },
        onMissing: () => setPhase({ k: 'failed', problem: { code: 'helper_missing', title: 'Dialed Helper isn’t open', fix: 'Open Dialed Helper (or get it below), then try again. If Safari blocked the window, allow pop-ups for this site.', action: 'retry' } }),
      });
    } catch (e) {
      setPhase({ k: 'failed', problem: errProblem(e) });
    }
  };

  const act = (a: Action, device?: string) => {
    switch (a) {
      case 'get-helper':
        setShowGet(true);
        window.open(os === 'win' ? DOWNLOAD.win : DOWNLOAD.mac, '_blank', 'noopener');
        return;
      case 'check-again':
        setPhase({ k: 'idle' });
        if (helper.current) helper.current.refreshWatch().catch(() => {}).finally(() => probe());
        else probe();
        return;
      case 'pair': return void pair();
      case 'setup': return void runSetup(false);
      case 'accept-license': return void runSetup(true);
      case 'open-sdk-manager':
        helper.current?.openSdkManager().then(() => toast('Garmin’s SDK Manager is opening. Sign in, then download your watch under Devices.'), (e) => toast((e as Error).message));
        return;
      case 'install':
      case 'install-for':
        return void install(device ?? status?.watch?.id ?? current);
      case 'handoff-install': return void doHandoff();
      case 'retry':
      case 'done':
        setPhase({ k: 'idle' });
        if (found === 'found') probe();
    }
  };

  if (os === 'other') return null;
  const tone = { accent: 'var(--accent-text)', good: 'var(--good)', warn: 'var(--warn)', bad: 'var(--bad)', idle: 'var(--label-3)' }[view.ring.tone];
  const icon = view.ring.tone === 'good' ? Check : view.ring.tone === 'bad' || view.ring.tone === 'warn' ? TriangleExclamationPoint : view.kind === 'missing' ? Download : Watch;
  const get = view.kind === 'missing' || (showGet && found !== 'found');
  return (
    <section className={'hx hx-' + view.kind} aria-labelledby="hx-title">
      <div className="hx-main">
        <RingGauge value={view.ring.value} spin={view.ring.spin} size={48} width={5} color={tone}>
          <span style={{ color: tone }}><I svg={icon} /></span>
        </RingGauge>
        <div className="hx-text" role="status" aria-live="polite">
          <strong id="hx-title">{view.title}</strong>
          {view.sub && <span className="note">{view.sub}</span>}
        </div>
        <div className="hx-actions">
          {view.secondary && <button className="btn" onClick={() => act(view.secondary!.action)}>{view.secondary.label}</button>}
          {view.primary && <button className="btn primary" onClick={() => act(view.primary!.action, view.primary!.device)}>{view.primary.label}</button>}
        </div>
      </div>
      {view.steps && (
        <ol className="hx-steps">
          {view.steps.map((s, i) => (
            <li key={i} className={'hx-step ' + s.state}>
              <span className="hx-dot" aria-hidden>{s.state === 'done' || s.state === 'skipped' ? <I svg={Check} /> : null}</span>
              <span>{s.title}{s.detail ? <span className="note"> · {s.detail}</span> : null}</span>
              {s.state === 'running' && s.progress ? <span className="hx-bar"><i style={{ width: `${Math.round(s.progress * 100)}%` }} /></span> : null}
            </li>
          ))}
        </ol>
      )}
      {view.problem?.log && (
        <details className="hx-log"><summary>Details</summary><pre>{view.problem.log}</pre></details>
      )}
      {get && (
        <ol className="hx-get">
          <li><strong>Download Dialed Helper</strong> for {os === 'win' ? 'Windows (preview)' : 'Mac'} and open the zip{os === 'mac' ? '; drag Dialed Helper into Applications' : ''}.</li>
          <li><strong>Open it.</strong> {os === 'mac' ? <>The first time, macOS says it can’t verify it (it isn’t signed by Apple yet): click <em>Done</em>, then open System Settings › Privacy &amp; Security, scroll down and click <em>Open Anyway</em>.</> : <>If Windows SmartScreen warns, choose <em>More info</em> › <em>Run anyway</em>.</>}</li>
          <li><strong>Its page opens in your browser:</strong> click Set up. Then come back here; Dialed finds it by itself.</li>
        </ol>
      )}
    </section>
  );
}

export default HelperInstall;
