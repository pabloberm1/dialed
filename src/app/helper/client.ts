// Talking to Dialed Helper, the small app on the person's computer that compiles a face with
// Garmin's compiler and copies it to the watch (helper/ in this repo, docs/helper.md).
//
// It's plain fetch to http://127.0.0.1:<port>. Chrome and Firefox allow that from an https
// page (loopback counts as secure); Safari blocks it as mixed content, so in Safari Dialed
// opens the helper's own page and hands the project over with postMessage (handoff.ts).

import { getItem, removeItem, setItem } from '../storage';

export const PORTS = [47265, 47266, 47267, 47268, 47269, 47270, 47271, 47272];
export const DOWNLOAD = {
  mac: 'https://github.com/pabloberm1/dialed/releases/latest/download/Dialed-Helper-mac.zip',
  win: 'https://github.com/pabloberm1/dialed/releases/latest/download/Dialed-Helper-windows.zip',
};

export type StepState = 'pending' | 'running' | 'done' | 'skipped' | 'failed' | 'needs_user';
export interface Step { id: string; title: string; state: StepState; detail?: string; progress?: number }
export interface Problem { code: string; title: string; fix: string; action?: string; data?: Record<string, string>; log?: string }
export interface JobSnap {
  id: string; kind: 'setup' | 'install'; state: 'running' | 'done' | 'failed' | 'needs_user';
  steps: Step[]; problem?: Problem; result?: Record<string, string>; finished?: string;
}
export interface Part { ok: boolean; version?: string; path?: string; source?: string }
export interface SetupStatus { java: Part; sdk: Part; key: Part; devices: string[]; sdkManager: Part; ready: boolean; licenseAccepted: boolean }
export interface WatchInfo { connected: boolean; id?: string; name?: string; short?: string; model?: string; supported: boolean; freeBytes?: number; via?: string; problem?: Problem }
export interface HelperStatus {
  helper: 'dialed-helper'; version: string; port: number; paired: boolean;
  setup?: SetupStatus; watch?: WatchInfo; setupJob?: string; licenseUrl?: string;
}

export class HelperError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

type Fetch = typeof fetch;
const tokenKey = (port: number) => `dialed:helper-token:${port}`;

/** Looks for the helper on its ports at once; the lowest port that answers wins. */
export async function findHelper(f: Fetch = fetch, timeoutMs = 900): Promise<{ base: string; status: HelperStatus } | null> {
  const probes = PORTS.map(async (port) => {
    const base = `http://127.0.0.1:${port}`;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const token = getItem(tokenKey(port));
      const r = await f(`${base}/api/status`, { signal: ctl.signal, headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!r.ok) return null;
      const s = (await r.json()) as HelperStatus;
      return s && s.helper === 'dialed-helper' ? { base, status: s } : null;
    } catch {
      return null;
    } finally {
      clearTimeout(t);
    }
  });
  for (const r of await Promise.all(probes)) if (r) return r;
  return null;
}

export class Helper {
  readonly port: number;
  private f: Fetch;
  constructor(public base: string, f?: Fetch) {
    this.port = Number(new URL(base).port);
    // Never call fetch as a method of this object: browsers throw "Illegal invocation".
    this.f = f ?? ((input, init) => fetch(input, init));
  }

  get token(): string | null { return getItem(tokenKey(this.port)); }
  private set token(v: string | null) { if (v) setItem(tokenKey(this.port), v); else removeItem(tokenKey(this.port)); }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
    const tok = this.token;
    if (tok) headers.Authorization = `Bearer ${tok}`;
    let r: Response;
    try {
      r = await this.f(this.base + path, { ...init, headers });
    } catch {
      throw new HelperError(0, 'unreachable', 'Dialed Helper stopped answering. Is it still open?');
    }
    const body = await r.json().catch(() => ({} as Record<string, string>));
    if (!r.ok) {
      if (r.status === 401) this.token = null; // revoked or never paired: pair again
      throw new HelperError(r.status, body.error ?? 'error', body.message ?? r.statusText);
    }
    return body as T;
  }

  status() { return this.call<HelperStatus>('/api/status'); }

  /** Starts pairing: the helper asks the person (a native dialog) to allow this site. */
  pair() { return this.call<{ id?: string; code?: string; state: string }>('/api/pair', { method: 'POST' }); }

  /** Polls a pairing request; an approval hands over this site's token, which is kept. */
  async pairState(id: string): Promise<'pending' | 'approved' | 'denied'> {
    const r = await this.call<{ state: 'pending' | 'approved' | 'denied'; token?: string }>(`/api/pair/${encodeURIComponent(id)}`);
    if (r.state === 'approved' && r.token) this.token = r.token;
    return r.state;
  }

  setup(body: { device?: string; acceptLicense?: boolean }) {
    return this.call<{ job: string }>('/api/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }

  openSdkManager() { return this.call<{ ok: boolean }>('/api/sdkmanager/open', { method: 'POST' }); }

  refreshWatch() { return this.call<WatchInfo>('/api/watch/refresh', { method: 'POST' }); }

  /** Sends the exported project; the helper builds it for the plugged-in watch and copies it. */
  install(zip: Uint8Array, device?: string) {
    const q = device ? `?device=${encodeURIComponent(device)}` : '';
    return this.call<{ job: string }>(`/api/install${q}`, { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: zip as BodyInit });
  }

  job(id: string) { return this.call<JobSnap>(`/api/jobs/${encodeURIComponent(id)}`); }

  /** Polls a job until it finishes, reporting each snapshot. */
  async follow(id: string, onSnap: (j: JobSnap) => void, everyMs = 400, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))): Promise<JobSnap> {
    for (;;) {
      const j = await this.job(id);
      onSnap(j);
      if (j.finished) return j;
      await sleep(everyMs);
    }
  }
}

/** Safari blocks fetch from https to http://127.0.0.1; it gets the handoff instead. */
export function blocksLoopback(ua: string = typeof navigator !== 'undefined' ? navigator.userAgent : '', https = typeof location !== 'undefined' && location.protocol === 'https:'): boolean {
  const safari = /Safari\//.test(ua) && !/(Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS)\//.test(ua);
  return safari && https;
}

export function helperOS(ua: string = typeof navigator !== 'undefined' ? navigator.userAgent : ''): 'mac' | 'win' | 'other' {
  if (/Windows/.test(ua)) return 'win';
  if (/Mac OS X|Macintosh/.test(ua) && !/iPhone|iPad/.test(ua)) return 'mac';
  return 'other';
}
