// Export a design JSON to a Connect IQ project folder (what the web app's Export button zips).
//   npm run export:face -- templates/runner.json --out /tmp/face --devices fr265,fr255
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { exportProject } from '../src/core/codegen';
import { normalizeDesign } from '../src/core/schema';
import { exportAssets, useNodePlatform } from './node-platform';

export async function exportTo(file: string, out: string, devices: string[]): Promise<string> {
  useNodePlatform();
  const { design, warnings } = normalizeDesign(JSON.parse(readFileSync(file, 'utf8')));
  for (const w of warnings) console.warn('warning:', w);
  const files = await exportProject(design, devices, exportAssets());
  let root = '';
  for (const [path, data] of Object.entries(files)) {
    const p = join(out, path);
    root = join(out, path.split('/')[0]);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, data);
    if (p.endsWith('.sh')) (await import('node:fs')).chmodSync(p, 0o755);
  }
  return root;
}

if (process.argv[1] && resolve(process.argv[1]).includes('export-face')) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--'));
  const get = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  if (!file) { console.error('usage: export-face <design.json> [--out dir] [--devices fr265,fr255]'); process.exit(2); }
  const root = await exportTo(file, get('--out') ?? 'out', (get('--devices') ?? 'fr265,fr255').split(','));
  console.log(root);
}
