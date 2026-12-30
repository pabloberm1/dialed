// Render a design with the preview renderer (the same code the editor uses) to a PNG.
//   npx tsx scripts/render-face.ts design.json fr265 out.png [--aod] [--time 10:08:36] [--samples '{"heartRate":115}']
import { createCanvas } from '@napi-rs/canvas';
import { readFileSync, writeFileSync } from 'node:fs';
import { AtlasCache, readyAtlases } from '../src/core/atlasCache';
import { loadScaledImage } from '../src/core/codegen';
import { getDevice } from '../src/core/devices';
import { defaultSamples, type SampleData } from '../src/core/fields';
import type { Env } from '../src/core/format';
import { render } from '../src/core/render';
import { normalizeDesign, type Design } from '../src/core/schema';
import type { ImageLike } from '../src/core/canvas';
import { FONTS } from '../src/core/fonts';
import { useNodePlatform } from './node-platform';

export async function renderToPng(design: Design, deviceId: string, opts: { aod?: boolean; env?: Partial<Env>; samples?: Partial<SampleData> } = {}): Promise<Buffer> {
  useNodePlatform();
  const device = getDevice(deviceId);
  const W = device.size;
  const images = new Map<string, ImageLike>();
  const mip = device.display === 'mip';
  if (design.bg.image) images.set('__bg', (await loadScaledImage(design.bg.image, W, W, mip, design.bg.imageDim ?? 0)) as unknown as ImageLike);
  for (const el of design.elements) {
    if (el.type === 'image' && el.src) {
      images.set(el.id, (await loadScaledImage(el.src, Math.floor((el.w * W) / 1000 + 0.5), Math.floor((el.h * W) / 1000 + 0.5), mip)) as unknown as ImageLike);
    }
  }
  const now = new Date();
  const env: Env = {
    hour: now.getHours(), min: now.getMinutes(), sec: now.getSeconds(), dow: now.getDay(), day: now.getDate(),
    month: now.getMonth() + 1, year: now.getFullYear(),
    is24: design.settings.hour12 !== '12', metric: design.settings.units !== 'statute', ...opts.env,
  };
  const c = createCanvas(W, W);
  const ctx = c.getContext('2d') as unknown as CanvasRenderingContext2D;
  const cache = new AtlasCache(() => {}, FONTS.map((f) => f.id));
  const samples = { ...defaultSamples(), ...opts.samples } as SampleData;
  await readyAtlases(cache, () => !render(ctx, design, { device, env, samples, lowPower: !!opts.aod, atlases: cache, images }).missing, 100);
  return c.toBuffer('image/png');
}

if (process.argv[1]?.includes('render-face')) {
  const [file, dev, out, ...rest] = process.argv.slice(2);
  const get = (k: string) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : undefined; };
  const t = get('--time')?.split(':').map(Number);
  const { design } = normalizeDesign(JSON.parse(readFileSync(file, 'utf8')));
  const png = await renderToPng(design, dev, {
    aod: rest.includes('--aod'),
    env: t ? { hour: t[0], min: t[1], sec: t[2] ?? 0 } : {},
    samples: get('--samples') ? JSON.parse(get('--samples')!) : {},
  });
  writeFileSync(out, png);
  console.log(out);
}
