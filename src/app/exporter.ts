// Browser side of export: the project zip, the social-media mockup PNG, and design files.

import { strToU8, zipSync, type Zippable } from 'fflate';
import { exportProject, slug } from '../core/codegen';
import { download } from './files';
export { downloadJson, downloadText } from './files';
import { getDevice, type Device } from '../core/devices';
import { defaultSamples, type SampleData } from '../core/fields';
import { render } from '../core/render';
import type { Design } from '../core/schema';
import appMc from '../../engine/source/DialedApp.mc?raw';
import viewMc from '../../engine/source/DialedView.mc?raw';
import dataMc from '../../engine/source/DialedData.mc?raw';
import formatMc from '../../engine/source/DialedFormat.mc?raw';
import buildSh from '../../engine/build.sh?raw';
import buildPs1 from '../../engine/build.ps1?raw';
import installMd from '../../engine/INSTALL.md?raw';
import { atlases, AD_TIME, envAt } from './preview';
import { readyAtlases } from '../core/atlasCache';
import type { ImageLike } from '../core/canvas';
import { loadScaledImage } from '../core/codegen';
import { unit } from '../core/render';

export const ASSETS = {
  engine: { 'DialedApp.mc': appMc, 'DialedView.mc': viewMc, 'DialedData.mc': dataMc, 'DialedFormat.mc': formatMc },
  buildSh, buildPs1, installMd,
};

/** The project zip in memory: what Download saves and what Dialed Helper builds. */
export async function buildZip(design: Design, products: string[]): Promise<{ name: string; zip: Uint8Array }> {
  const files = await exportProject(design, products, ASSETS);
  const z: Zippable = {};
  for (const [path, data] of Object.entries(files)) {
    const bytes = typeof data === 'string' ? strToU8(data) : data;
    // Keep build.sh executable after unzipping (unix permissions in the zip).
    z[path] = path.endsWith('.sh') ? [bytes, { os: 3, attrs: 0o100755 << 16 }] : bytes;
  }
  return { name: `${slug(design.name)}-garmin.zip`, zip: zipSync(z, { level: 6 }) };
}

export async function exportZip(design: Design, products: string[]): Promise<{ name: string; bytes: number }> {
  const { name, zip } = await buildZip(design, products);
  download(name, new Blob([zip as BlobPart], { type: 'application/zip' }));
  return { name, bytes: zip.length };
}

async function imagesFor(design: Design, device: Device): Promise<Map<string, ImageLike>> {
  const W = device.size;
  const mip = device.display === 'mip';
  const m = new Map<string, ImageLike>();
  if (design.bg.image) m.set('__bg', (await loadScaledImage(design.bg.image, W, W, mip, design.bg.imageDim ?? 0)) as unknown as ImageLike);
  for (const e of design.elements) {
    if (e.type === 'image' && e.src) m.set(e.id, (await loadScaledImage(e.src, unit(e.w, W), unit(e.h, W), mip)) as unknown as ImageLike);
  }
  return m;
}

/** Render the face on its own (exact device pixels). */
export async function renderScreen(design: Design, device: Device, opts: { aod?: boolean; time?: Date; samples?: SampleData; is24?: boolean; metric?: boolean } = {}): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  c.width = c.height = device.size;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const images = await imagesFor(design, device);
  const env = envAt(opts.time ?? AD_TIME, opts.is24 ?? true, opts.metric ?? true);
  await readyAtlases(atlases, () => !render(ctx, design, { device, env, samples: opts.samples ?? defaultSamples(), lowPower: !!opts.aod, atlases, images }).missing, 200);
  return c;
}

/** A watch mockup for posts: face on a stylized watch, on a dark gradient, with the name. */
export async function exportMockup(design: Design, deviceId: string, samples?: SampleData): Promise<void> {
  const device = getDevice(deviceId);
  const screen = await renderScreen(design, device, { samples });
  const W = 1600, H = 1200;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(W / 2, H * 0.45, 50, W / 2, H * 0.45, W * 0.75);
  g.addColorStop(0, '#1b1b21');
  g.addColorStop(1, '#060607');
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  const cx = W / 2, cy = 560, S = 860; // watch box
  drawWatch(x, cx, cy, S, device);
  const sr = (S * 0.66) / 2;
  x.save();
  x.beginPath();
  x.arc(cx, cy, sr, 0, Math.PI * 2);
  x.clip();
  x.imageSmoothingEnabled = device.display !== 'mip';
  x.imageSmoothingQuality = 'high';
  x.drawImage(screen, cx - sr, cy - sr, sr * 2, sr * 2);
  x.restore();
  // glass reflection
  const gl = x.createLinearGradient(cx - sr, cy - sr, cx + sr, cy + sr);
  gl.addColorStop(0, 'rgba(255,255,255,0.07)');
  gl.addColorStop(0.45, 'rgba(255,255,255,0)');
  x.fillStyle = gl;
  x.beginPath();
  x.arc(cx, cy, sr, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#ededf0';
  x.textAlign = 'left';
  x.font = '600 44px "Dialed Display", -apple-system, sans-serif';
  x.fillText(design.name, 72, H - 92);
  x.fillStyle = '#8b8b95';
  x.font = '26px -apple-system, sans-serif';
  x.fillText(`${device.name}${design.author ? ' · by ' + design.author : ''}`, 72, H - 52);
  x.textAlign = 'right';
  x.fillStyle = '#d4ff3a';
  x.font = '600 34px "Dialed Display", -apple-system, sans-serif';
  x.fillText('Dialed', W - 72, H - 92);
  x.fillStyle = '#8b8b95';
  x.font = '24px -apple-system, sans-serif';
  x.fillText('Free, open-source Garmin faces', W - 72, H - 52);
  const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
  download(`${slug(design.name)}-${device.id}.png`, blob);
}

/** Canvas version of the stage bezel (Stage.tsx Bezel). */
export function drawWatch(x: CanvasRenderingContext2D, cx: number, cy: number, S: number, device: Device): void {
  const k = S / 1000;
  const X = (v: number) => cx + (v - 500) * k;
  const Y = (v: number) => cy + (v - 500) * k;
  const strap = x.createLinearGradient(0, Y(-20), 0, Y(1020));
  strap.addColorStop(0, '#141417');
  strap.addColorStop(0.5, '#1d1d22');
  strap.addColorStop(1, '#141417');
  x.fillStyle = strap;
  rr(x, X(318), Y(-140), 364 * k, 380 * k, 40 * k);
  rr(x, X(318), Y(760), 364 * k, 380 * k, 40 * k);
  const buttons = device.buttons === 4 ? [[1, -40], [1, 40]] : [[-1, -48], [-1, 0], [-1, 48], [1, -40], [1, 40]];
  x.fillStyle = '#2b2b31';
  for (const [side, deg] of buttons) {
    const a = (deg * Math.PI) / 180;
    x.save();
    x.translate(X(500 + side * 432 * Math.cos(a)), Y(500 + 432 * Math.sin(a)));
    x.rotate((side * deg * Math.PI) / 180);
    rr(x, -22 * k, -28 * k, 44 * k, 56 * k, 14 * k);
    x.restore();
  }
  const metal = device.family === 'fenix' || device.family === 'marq';
  const cg = x.createRadialGradient(X(380), Y(300), 0, X(380), Y(300), 800 * k);
  cg.addColorStop(0, metal ? '#5a5a62' : '#3a3a41');
  cg.addColorStop(0.55, metal ? '#2e2e33' : '#222227');
  cg.addColorStop(1, '#111114');
  circ(x, cx, cy, 440 * k, cg);
  const bg = x.createLinearGradient(X(100), Y(100), X(900), Y(900));
  bg.addColorStop(0, '#2a2a30');
  bg.addColorStop(1, '#0c0c0e');
  circ(x, cx, cy, 404 * k, bg);
  circ(x, cx, cy, 346 * k, '#000');
}

function rr(x: CanvasRenderingContext2D, a: number, b: number, w: number, h: number, r: number) {
  x.beginPath();
  x.roundRect(a, b, w, h, r);
  x.fill();
}
function circ(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill: string | CanvasGradient) {
  x.fillStyle = fill;
  x.beginPath();
  x.arc(cx, cy, r, 0, Math.PI * 2);
  x.fill();
}
