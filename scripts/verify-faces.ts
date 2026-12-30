// Export every template, compile it with Garmin's monkeyc for each device, and optionally run it
// in the Connect IQ simulator and capture screenshots next to the web preview.
//
//   npm run verify:faces                         # compile all templates for fr265 + fr255
//   npm run verify:faces -- --devices fr265,fenix7,venu3
//   npm run verify:faces -- --sim                # also screenshot the simulator (macOS)
//   npm run verify:faces -- --only tempo --sim --aod
//
// Needs the Connect IQ SDK and Java (see INSTALL.md). Uses DIALED_KEY or ~/.dialed/developer_key.der.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { normalizeDesign } from '../src/core/schema';
import { exportTo } from './export-face';
import { ROOT } from './node-platform';
import { renderToPng } from './render-face';
import { capture } from './sim';

const args = process.argv.slice(2);
const get = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const devices = (get('--devices') ?? 'fr265,fr255').split(',');
const only = get('--only')?.split(',');
const sim = args.includes('--sim');
const aod = args.includes('--aod');
const out = get('--out') ?? '/tmp/dialed-verify';
const shots = get('--shots') ?? join(ROOT, 'docs/verification');

import { GARMIN } from './sim';
function findSdk(): string {
  if (process.env.CIQ_SDK && existsSync(join(process.env.CIQ_SDK, 'bin/monkeyc'))) return process.env.CIQ_SDK;
  const cfg = join(GARMIN, 'current-sdk.cfg');
  if (existsSync(cfg)) {
    const p = readFileSync(cfg, 'utf8').split('\n')[0].trim().replace(/\/+$/, '');
    if (existsSync(join(p, 'bin/monkeyc'))) return p;
  }
  const dir = join(GARMIN, 'Sdks');
  const all = existsSync(dir) ? readdirSync(dir).filter((d) => existsSync(join(dir, d, 'bin/monkeyc'))).sort() : [];
  if (!all.length) throw new Error('Connect IQ SDK not found. Install it with the SDK Manager or set CIQ_SDK.');
  return join(dir, all[all.length - 1]);
}
const SDK = findSdk();
const KEY = process.env.DIALED_KEY ?? join(homedir(), '.dialed/developer_key.der');
if (!existsSync(KEY)) throw new Error(`No developer key at ${KEY}. Set DIALED_KEY.`);
const env = { ...process.env, PATH: ['/opt/homebrew/opt/openjdk/bin', '/usr/local/opt/openjdk/bin', process.env.PATH].join(':') };

const templates = readdirSync(join(ROOT, 'templates')).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')).filter((t) => !only || only.includes(t));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
if (sim) mkdirSync(shots, { recursive: true });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const results: { t: string; d: string; ok: boolean; ms: number; size?: number; err?: string }[] = [];

for (const t of templates) {
  const root = await exportTo(join(ROOT, 'templates', `${t}.json`), join(out, t), devices);
  for (const d of devices) {
    const prg = join(root, 'bin', `${t}-${d}.prg`);
    const t0 = Date.now();
    try {
      execFileSync(join(SDK, 'bin/monkeyc'), ['-d', d, '-f', join(root, 'monkey.jungle'), '-o', prg, '-y', KEY, '-r'], { env, stdio: 'pipe', cwd: root });
      results.push({ t, d, ok: existsSync(prg), ms: Date.now() - t0, size: existsSync(prg) ? readFileSync(prg).length : 0 });
    } catch (e) {
      const err = String((e as { stdout?: Buffer }).stdout ?? '') + String((e as { stderr?: Buffer }).stderr ?? '');
      results.push({ t, d, ok: false, ms: Date.now() - t0, err: err.split('\n').filter((l) => /ERROR/.test(l)).slice(0, 5).join('\n') || err.slice(-800) });
      continue;
    }
    console.log(`✓ ${t} ${d} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    if (sim) {
      const p = spawn(join(SDK, 'bin/monkeydo'), [prg, d], { env, stdio: 'ignore' });
      await sleep(aod ? 16000 : 6500);
      const tag = `${t}-${d}${aod ? '-aod' : ''}`;
      const when = new Date();
      await capture(d, join(shots, `${tag}-sim.png`));
      const { design } = normalizeDesign(JSON.parse(readFileSync(join(ROOT, 'templates', `${t}.json`), 'utf8')));
      writeFileSync(join(shots, `${tag}-preview.png`), await renderToPng(design, d, {
        aod, env: { hour: when.getHours(), min: when.getMinutes(), sec: when.getSeconds() },
      }));
      p.kill();
    }
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} builds passed (SDK ${SDK.split('/').pop()})`);
for (const f of failed) console.log(`✗ ${f.t} ${f.d}\n${f.err}`);
writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 2));
process.exit(failed.length ? 1 : 0);
