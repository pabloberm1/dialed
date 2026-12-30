// What the "Install on my watch" panel shows, as a pure function of what Dialed knows about
// the helper, so every state (and every error's one fix) is unit tested.

import { getDevice, DEVICE_BY_ID } from '../../core/devices';
import type { HelperStatus, JobSnap, Problem } from './client';

/** Where the conversation with the helper is. */
export type Phase =
  | { k: 'idle' }
  | { k: 'pairing'; code: string }
  | { k: 'pair-denied' }
  | { k: 'setup'; job?: JobSnap }
  | { k: 'installing'; job?: JobSnap; device: string }
  | { k: 'done'; name: string; device: string }
  | { k: 'failed'; problem: Problem };

export type Found = 'probing' | 'missing' | 'handoff' | 'found';

export type Action =
  | 'get-helper' | 'check-again' | 'pair' | 'setup' | 'accept-license' | 'open-sdk-manager'
  | 'install' | 'install-for' | 'retry' | 'handoff-install' | 'done';

export interface Screen {
  kind: 'probing' | 'missing' | 'handoff' | 'pair' | 'pairing' | 'setup' | 'license' | 'device-files' | 'no-watch' | 'watch-problem' | 'ready' | 'installing' | 'done' | 'error';
  title: string;
  sub: string;
  primary?: { label: string; action: Action; device?: string };
  secondary?: { label: string; action: Action };
  ring: { value: number; spin?: boolean; tone: 'accent' | 'good' | 'warn' | 'bad' | 'idle' };
  steps?: { title: string; state: string; detail?: string; progress?: number }[];
  problem?: Problem;
}

const short = (id?: string) => (id && Object.hasOwn(DEVICE_BY_ID, id) ? getDevice(id).short : id ?? 'your watch');

/** Bytes to "1.2 GB". */
export function fmtFree(n?: number): string {
  if (!n) return '';
  if (n >= 1 << 30) return `${(n / (1 << 30)).toFixed(1)} GB free`;
  if (n >= 1 << 20) return `${Math.round(n / (1 << 20))} MB free`;
  return `${Math.max(1, Math.round(n / 1024))} KB free`;
}

/** The steps of a running or finished install, in the words the panel shows. */
function installSteps(j?: JobSnap): Screen['steps'] {
  const titles: Record<string, string> = { check: 'Checking', build: 'Building', copy: 'Copying' };
  const base = j?.steps ?? [{ id: 'check', title: '', state: 'running' }, { id: 'build', title: '', state: 'pending' }, { id: 'copy', title: '', state: 'pending' }];
  return base.map((s) => ({ title: titles[s.id] ?? s.title, state: s.state, detail: s.detail }));
}

export function screen(found: Found, status: HelperStatus | null, phase: Phase, current: string, name: string): Screen {
  if (found === 'probing') return { kind: 'probing', title: 'Looking for Dialed Helper…', sub: '', ring: { value: 0, spin: true, tone: 'idle' } };
  if (found === 'missing') {
    return {
      kind: 'missing', title: 'Install with one click', sub: 'Dialed Helper builds the face and copies it to your watch over USB. Set it up once, about 5 minutes.',
      primary: { label: 'Get Dialed Helper', action: 'get-helper' }, secondary: { label: 'Check again', action: 'check-again' }, ring: { value: 0, tone: 'idle' },
    };
  }

  // Phases that look the same whatever the status says.
  if (phase.k === 'installing') {
    const j = phase.job;
    const copying = j?.steps.find((s) => s.id === 'copy')?.state === 'running';
    const building = j?.steps.find((s) => s.id === 'build')?.state === 'running';
    return {
      kind: 'installing', title: copying ? `Copying to your ${short(phase.device)}…` : building ? 'Building…' : 'Getting ready…',
      sub: 'Keep the watch plugged in. Usually about 20 seconds.', steps: installSteps(j), ring: { value: copying ? 0.8 : building ? 0.45 : 0.1, spin: true, tone: 'accent' },
    };
  }
  if (phase.k === 'done') {
    return {
      kind: 'done', title: `On your ${short(phase.device)}`, sub: `On the watch: hold UP › Watch Face › pick “${phase.name}”.`,
      primary: { label: 'Done', action: 'done' }, ring: { value: 1, tone: 'good' },
      steps: [{ title: 'Built', state: 'done' }, { title: 'Copied', state: 'done' }, { title: 'Pick it on the watch', state: 'needs_user' }],
    };
  }
  if (phase.k === 'failed') return problemScreen(phase.problem, current);

  if (found === 'handoff') {
    return {
      kind: 'handoff', title: 'Install on my watch', sub: 'Safari opens Dialed Helper in a small window to finish. Make sure it’s open, then plug in your watch.',
      primary: { label: 'Install on my watch', action: 'handoff-install' }, secondary: { label: 'Get Dialed Helper', action: 'get-helper' }, ring: { value: 0, tone: 'accent' },
    };
  }
  if (!status) return { kind: 'probing', title: 'Looking for Dialed Helper…', sub: '', ring: { value: 0, spin: true, tone: 'idle' } };

  if (!status.paired) {
    if (phase.k === 'pairing') {
      return {
        kind: 'pairing', title: 'Allow Dialed in the helper', sub: `Dialed Helper is asking whether this site may install faces. Check it shows ${phase.code}, then click Allow.`,
        ring: { value: 0, spin: true, tone: 'accent' },
      };
    }
    return {
      kind: 'pair', title: 'Dialed Helper is running', sub: phase.k === 'pair-denied' ? 'It wasn’t allowed. Connect again and choose Allow in the helper.' : 'Connect it once: the helper asks you to allow this site.',
      primary: { label: 'Connect', action: 'pair' }, ring: { value: 0, tone: 'accent' },
    };
  }

  const setup = status.setup!;
  const watch = status.watch ?? { connected: false, supported: false };
  if (phase.k === 'setup' && phase.job && !phase.job.finished) {
    const running = phase.job.steps.find((s) => s.state === 'running');
    return {
      kind: 'setup', title: running ? running.detail || running.title : 'Setting up…', sub: 'One time only. Dialed Helper downloads what Garmin’s compiler needs.',
      steps: phase.job.steps.map((s) => ({ title: s.title, state: s.state, detail: s.detail, progress: s.progress })), ring: { value: 0, spin: true, tone: 'accent' },
    };
  }
  if (!setup.ready) {
    if (!setup.sdk.ok && !setup.licenseAccepted) {
      return {
        kind: 'license', title: 'Finish setting up Dialed Helper', sub: 'It downloads Java and Garmin’s free compiler for you. Garmin asks you to accept its Connect IQ license first.',
        primary: { label: 'Accept and set up', action: 'accept-license' }, ring: { value: 0.25, tone: 'warn' }, steps: setupSteps(status),
      };
    }
    return {
      kind: 'setup', title: 'Finish setting up Dialed Helper', sub: 'It downloads what Garmin’s compiler needs. About 5 minutes, once.',
      primary: { label: 'Set up', action: 'setup' }, ring: { value: 0.25, tone: 'warn' }, steps: setupSteps(status),
    };
  }
  if (!watch.connected) {
    return {
      kind: 'no-watch', title: 'Plug in your watch', sub: 'Use its Garmin cable, straight into the computer. Dialed notices it.',
      secondary: { label: 'Check again', action: 'check-again' }, ring: { value: 0, tone: 'idle' },
    };
  }
  if (watch.problem) return { ...problemScreen(watch.problem, current), kind: 'watch-problem' };
  if (!watch.supported) {
    return {
      kind: 'watch-problem', title: `Dialed doesn’t support the ${watch.name} yet`, sub: 'Ask for it on GitHub, or install on a supported watch.',
      ring: { value: 0, tone: 'warn' },
    };
  }
  const id = watch.id!;
  if (!setup.devices.includes(id)) {
    return {
      kind: 'device-files', title: `One step for your ${short(id)}`, sub: `Garmin hands out its ${getDevice(id).name} files only to signed-in developers. In Garmin’s SDK Manager: sign in, open Devices, download ${getDevice(id).name}. Dialed notices by itself.`,
      primary: { label: 'Open Garmin’s SDK Manager', action: 'open-sdk-manager' }, ring: { value: 0.75, tone: 'warn' },
    };
  }
  const other = id !== current;
  return {
    kind: 'ready', title: `${short(id)} connected`, sub: [fmtFree(watch.freeBytes), other ? `Designed on the ${short(current)}; Dialed fits it to the ${short(id)}` : `Installs “${name}”`].filter(Boolean).join(' · '),
    primary: { label: other ? `Install on my ${short(id)}` : 'Install on my watch', action: 'install', device: id }, ring: { value: 1, tone: 'good' },
  };
}

function setupSteps(s: HelperStatus): Screen['steps'] {
  const st = s.setup!;
  return [
    { title: 'Java', state: st.java.ok ? 'done' : 'pending' },
    { title: 'Garmin’s SDK', state: st.sdk.ok ? 'done' : 'pending' },
    { title: 'Developer key', state: st.key.ok ? 'done' : 'pending' },
  ];
}

/** Each problem has one fix and, where Dialed can do it, one button. */
export function problemScreen(p: Problem, current: string): Screen {
  void current;
  const base: Screen = { kind: 'error', title: p.title, sub: p.fix, problem: p, ring: { value: 0, tone: 'bad' } };
  switch (p.action) {
    case 'install_for':
      return { ...base, ring: { value: 0, tone: 'warn' }, primary: { label: `Install for the ${short(p.data?.device)}`, action: 'install-for', device: p.data?.device } };
    case 'open_sdk_manager':
      return { ...base, kind: 'device-files', ring: { value: 0.75, tone: 'warn' }, primary: { label: 'Open Garmin’s SDK Manager', action: 'open-sdk-manager' } };
    case 'accept_license':
      return { ...base, kind: 'license', ring: { value: 0.25, tone: 'warn' }, primary: { label: 'Accept and set up', action: 'accept-license' } };
    case 'open_setup':
      return { ...base, primary: { label: 'Set up', action: 'setup' } };
    case 'retry':
      return { ...base, primary: { label: 'Try again', action: 'retry' } };
  }
  return { ...base, secondary: { label: 'Check again', action: 'check-again' } };
}
