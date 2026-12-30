// Screenshot the simulator's current face next to the web preview of a template at the same moment.
//   npx tsx scripts/sim-shot.ts tempo fr265 [--aod]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalizeDesign } from '../src/core/schema';
import { ROOT } from './node-platform';
import { renderToPng } from './render-face';
import { capture } from './sim';

const [t, d, ...rest] = process.argv.slice(2);
const aod = rest.includes('--aod');
const tag = `${t}-${d}${aod ? '-aod' : ''}`;
const dir = join(ROOT, 'docs/verification');
const when = new Date();
await capture(d, join(dir, `${tag}-sim.png`));
const { design } = normalizeDesign(JSON.parse(readFileSync(join(ROOT, 'templates', `${t}.json`), 'utf8')));
writeFileSync(join(dir, `${tag}-preview.png`), await renderToPng(design, d, { aod, env: { hour: when.getHours(), min: when.getMinutes(), sec: when.getSeconds() } }));
console.log(tag);
