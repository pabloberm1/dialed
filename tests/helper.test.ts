import { beforeEach, describe, expect, it } from 'vitest';
import { blocksLoopback, findHelper, Helper, HelperError, helperOS, PORTS, type HelperStatus, type JobSnap } from '../src/app/helper/client';
import { fmtFree, problemScreen, screen } from '../src/app/helper/machine';

// A tiny localStorage for the token.
const mem = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) };

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const ready: HelperStatus = {
  helper: 'dialed-helper', version: '0.1.0', port: 47265, paired: true,
  setup: { java: { ok: true }, sdk: { ok: true, version: '9.3.1' }, key: { ok: true }, devices: ['fr265', 'fr255'], sdkManager: { ok: true }, ready: true, licenseAccepted: true },
  watch: { connected: true, id: 'fr265', name: 'Forerunner 265', short: 'FR 265', supported: true, freeBytes: 1.2 * (1 << 30) },
};
const unpaired: HelperStatus = { helper: 'dialed-helper', version: '0.1.0', port: 47265, paired: false };

beforeEach(() => mem.clear());

describe('finding the helper', () => {
  it('takes the lowest port that answers as Dialed Helper', async () => {
    const seen: string[] = [];
    const f = (async (url: string) => {
      seen.push(url);
      if (url.includes(':47265')) return json(200, { helper: 'something-else' });
      if (url.includes(':47267') || url.includes(':47268')) return json(200, { ...unpaired, port: Number(url.split(':')[2].slice(0, 5)) });
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    const r = await findHelper(f, 100);
    expect(r?.base).toBe('http://127.0.0.1:47267');
    expect(seen).toHaveLength(PORTS.length);
  });

  it('reports nothing when nothing answers, without waiting past the timeout', async () => {
    const f = ((_: string, init?: RequestInit) => new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))) as typeof fetch;
    const t = Date.now();
    expect(await findHelper(f, 50)).toBeNull();
    expect(Date.now() - t).toBeLessThan(1000);
  });
});

describe('pairing and calls', () => {
  it('keeps the token from an approval and sends it after', async () => {
    const auths: (string | null)[] = [];
    let polls = 0;
    const f = (async (url: string, init: RequestInit = {}) => {
      auths.push(new Headers(init.headers).get('Authorization'));
      if (url.endsWith('/api/pair')) return json(202, { id: 'abc', code: '4821', state: 'pending' });
      if (url.endsWith('/api/pair/abc')) return json(200, ++polls < 2 ? { state: 'pending' } : { state: 'approved', token: 'tok123' });
      return json(200, ready);
    }) as typeof fetch;
    const h = new Helper('http://127.0.0.1:47265', f);
    const p = await h.pair();
    expect(p.code).toBe('4821');
    expect(await h.pairState('abc')).toBe('pending');
    expect(await h.pairState('abc')).toBe('approved');
    expect(h.token).toBe('tok123');
    await h.status();
    expect(auths.at(-1)).toBe('Bearer tok123');
  });

  it('forgets a token the helper no longer accepts', async () => {
    mem.set('dialed:helper-token:47265', 'old');
    const h = new Helper('http://127.0.0.1:47265', (async () => json(401, { error: 'not_paired', message: 'Connect this site first.' })) as typeof fetch);
    await expect(h.install(new Uint8Array([1]), 'fr265')).rejects.toMatchObject({ status: 401, code: 'not_paired' });
    expect(h.token).toBeNull();
  });

  it('says the helper stopped answering when fetch fails', async () => {
    const h = new Helper('http://127.0.0.1:47265', (async () => { throw new TypeError('Load failed'); }) as typeof fetch);
    const e = await h.status().catch((x) => x);
    expect(e).toBeInstanceOf(HelperError);
    expect(e.code).toBe('unreachable');
  });

  it('sends the zip with the device and follows the job to the end', async () => {
    let body: unknown, url = '';
    const snaps: JobSnap[] = [
      { id: 'j', kind: 'install', state: 'running', steps: [{ id: 'build', title: 'Building', state: 'running' }] },
      { id: 'j', kind: 'install', state: 'done', steps: [{ id: 'build', title: 'Building', state: 'done' }], result: { name: 'Tempo' }, finished: 'now' },
    ];
    const f = (async (u: string, init: RequestInit = {}) => {
      if (u.includes('/api/install')) { url = u; body = init.body; return json(202, { job: 'j' }); }
      return json(200, snaps.shift());
    }) as typeof fetch;
    const h = new Helper('http://127.0.0.1:47265', f);
    const { job } = await h.install(new Uint8Array([80, 75]), 'fr265');
    expect(url).toContain('device=fr265');
    expect(body).toBeInstanceOf(Uint8Array);
    const seen: string[] = [];
    const end = await h.follow(job, (j) => seen.push(j.state), 0, async () => {});
    expect(seen).toEqual(['running', 'done']);
    expect(end.result?.name).toBe('Tempo');
  });
});

describe('the default fetch', () => {
  it('calls fetch as a plain function (browsers throw "Illegal invocation" otherwise)', async () => {
    const real = globalThis.fetch;
    globalThis.fetch = function (this: unknown) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
      return Promise.resolve(json(200, ready));
    } as typeof fetch;
    try {
      expect((await new Helper('http://127.0.0.1:47265').status()).paired).toBe(true);
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe('browsers', () => {
  const safari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15';
  const chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36';
  const firefox = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0';
  it('hands off only in Safari on https', () => {
    expect(blocksLoopback(safari, true)).toBe(true);
    expect(blocksLoopback(safari, false)).toBe(false); // http://localhost dev server can fetch
    expect(blocksLoopback(chrome, true)).toBe(false);
    expect(blocksLoopback(firefox, true)).toBe(false);
  });
  it('offers the helper on Mac and Windows only', () => {
    expect(helperOS(safari)).toBe('mac');
    expect(helperOS('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('win');
    expect(helperOS('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)')).toBe('other');
  });
});

describe('the panel', () => {
  const idle = { k: 'idle' } as const;
  it('walks from missing to ready', () => {
    expect(screen('probing', null, idle, 'fr265', 'Tempo').kind).toBe('probing');
    const missing = screen('missing', null, idle, 'fr265', 'Tempo');
    expect(missing.kind).toBe('missing');
    expect(missing.primary?.action).toBe('get-helper');
    expect(screen('found', unpaired, idle, 'fr265', 'Tempo').primary?.action).toBe('pair');
    expect(screen('found', unpaired, { k: 'pairing', code: '4821' }, 'fr265', 'Tempo').sub).toContain('4821');
    const r = screen('found', ready, idle, 'fr265', 'Tempo');
    expect(r.kind).toBe('ready');
    expect(r.title).toBe('FR 265 connected');
    expect(r.sub).toContain('1.2 GB free');
    expect(r.primary).toMatchObject({ action: 'install', device: 'fr265', label: 'Install on my watch' });
  });

  it('asks for Garmin’s license before downloading the SDK', () => {
    const s = { ...ready, setup: { ...ready.setup!, sdk: { ok: false }, licenseAccepted: false, ready: false } };
    const v = screen('found', s, idle, 'fr265', 'Tempo');
    expect(v.kind).toBe('license');
    expect(v.primary?.action).toBe('accept-license');
    const s2 = { ...s, setup: { ...s.setup, licenseAccepted: true } };
    expect(screen('found', s2, idle, 'fr265', 'Tempo').primary?.action).toBe('setup');
  });

  it('sends the person to Garmin’s SDK Manager for missing watch files', () => {
    const s = { ...ready, setup: { ...ready.setup!, devices: ['fr255'] } };
    const v = screen('found', s, idle, 'fr265', 'Tempo');
    expect(v.kind).toBe('device-files');
    expect(v.primary?.action).toBe('open-sdk-manager');
    expect(v.sub).toContain('Forerunner 265');
  });

  it('asks to plug in, and fits the design to another plugged-in watch', () => {
    expect(screen('found', { ...ready, watch: { connected: false, supported: false } }, idle, 'fr265', 'Tempo').kind).toBe('no-watch');
    const other = { ...ready, watch: { ...ready.watch!, id: 'fr255', name: 'Forerunner 255', short: 'FR 255' } };
    const v = screen('found', other, idle, 'fr265', 'Tempo');
    expect(v.primary).toMatchObject({ device: 'fr255', label: 'Install on my FR 255' });
    expect(v.sub).toContain('Designed on the FR 265');
  });

  it('shows progress, then where to find the face', () => {
    const job: JobSnap = { id: 'j', kind: 'install', state: 'running', steps: [{ id: 'check', title: '', state: 'done' }, { id: 'build', title: '', state: 'done' }, { id: 'copy', title: '', state: 'running' }] };
    const v = screen('found', ready, { k: 'installing', job, device: 'fr265' }, 'fr265', 'Tempo');
    expect(v.title).toBe('Copying to your FR 265…');
    expect(v.steps?.map((s) => s.title)).toEqual(['Checking', 'Building', 'Copying']);
    const d = screen('found', ready, { k: 'done', name: 'Tempo', device: 'fr265' }, 'fr265', 'Tempo');
    expect(d.sub).toBe('On the watch: hold UP › Watch Face › pick “Tempo”.');
  });

  it('gives each error one fix and one button', () => {
    const cases: [string, string | undefined, string | undefined][] = [
      ['watch_busy', 'retry', 'retry'],
      ['watch_locked', 'retry', 'retry'],
      ['no_space', 'retry', 'retry'],
      ['model_mismatch', 'install_for', 'install-for'],
      ['device_files', 'open_sdk_manager', 'open-sdk-manager'],
      ['watch_not_found', 'retry', 'retry'],
      ['watch_unsupported', undefined, undefined],
    ];
    for (const [code, action, button] of cases) {
      const v = problemScreen({ code, title: 'T', fix: 'F', action, data: { device: 'fr255' } }, 'fr265');
      expect(v.primary?.action, code).toBe(button);
      expect(v.sub).toBe('F');
    }
    expect(problemScreen({ code: 'model_mismatch', title: '', fix: '', action: 'install_for', data: { device: 'fr255' } }, 'fr265').primary).toMatchObject({ label: 'Install for the FR 255', device: 'fr255' });
    // A watch problem while idle shows the same fix.
    const busy = { ...ready, watch: { ...ready.watch!, problem: { code: 'watch_busy', title: 'Garmin Express is using your watch', fix: 'Quit Garmin Express.', action: 'retry' } } };
    expect(screen('found', busy, idle, 'fr265', 'Tempo')).toMatchObject({ kind: 'watch-problem', title: 'Garmin Express is using your watch' });
  });

  it('formats free space', () => {
    expect(fmtFree(0)).toBe('');
    expect(fmtFree(300 << 20)).toBe('300 MB free');
    expect(fmtFree(5000)).toBe('5 KB free');
  });
});
