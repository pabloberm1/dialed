// Social image (public/og.png), touch icon, and the README hero from real template renders.
//   npm run gen:assets
import { createCanvas, loadImage, type SKRSContext2D } from '@napi-rs/canvas';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDevice } from '../src/core/devices';
import { normalizeDesign } from '../src/core/schema';
import { ROOT } from './node-platform';
import { renderToPng } from './render-face';

const tpl = (n: string) => normalizeDesign(JSON.parse(readFileSync(join(ROOT, 'templates', n + '.json'), 'utf8'))).design;
const T = { hour: 10, min: 8, sec: 36 };

async function watch(x: SKRSContext2D, name: string, cx: number, cy: number, S: number, device = 'fr265') {
  const k = S / 1000;
  const X = (v: number) => cx + (v - 500) * k, Y = (v: number) => cy + (v - 500) * k;
  const strap = x.createLinearGradient(0, Y(-140), 0, Y(1140));
  strap.addColorStop(0, '#121215'); strap.addColorStop(0.5, '#1c1c21'); strap.addColorStop(1, '#121215');
  x.fillStyle = strap;
  x.beginPath(); x.roundRect(X(318), Y(-160), 364 * k, 400 * k, 40 * k); x.fill();
  x.beginPath(); x.roundRect(X(318), Y(760), 364 * k, 400 * k, 40 * k); x.fill();
  x.fillStyle = '#2b2b31';
  for (const [side, deg] of [[-1, -48], [-1, 0], [-1, 48], [1, -40], [1, 40]]) {
    const a = (deg * Math.PI) / 180;
    x.save(); x.translate(X(500 + side * 432 * Math.cos(a)), Y(500 + 432 * Math.sin(a))); x.rotate((side * deg * Math.PI) / 180);
    x.beginPath(); x.roundRect(-22 * k, -28 * k, 44 * k, 56 * k, 14 * k); x.fill(); x.restore();
  }
  const cg = x.createRadialGradient(X(380), Y(300), 0, X(380), Y(300), 800 * k);
  cg.addColorStop(0, '#3a3a41'); cg.addColorStop(0.55, '#222227'); cg.addColorStop(1, '#111114');
  x.fillStyle = cg; x.beginPath(); x.arc(cx, cy, 440 * k, 0, Math.PI * 2); x.fill();
  const bg = x.createLinearGradient(X(100), Y(100), X(900), Y(900));
  bg.addColorStop(0, '#2a2a30'); bg.addColorStop(1, '#0c0c0e');
  x.fillStyle = bg; x.beginPath(); x.arc(cx, cy, 404 * k, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#000'; x.beginPath(); x.arc(cx, cy, 346 * k, 0, Math.PI * 2); x.fill();
  const img = await loadImage(await renderToPng(tpl(name), device, { env: T }));
  const r = 330 * k;
  x.save(); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.clip();
  x.imageSmoothingEnabled = getDevice(device).display !== 'mip'; x.imageSmoothingQuality = 'high';
  x.drawImage(img, cx - r, cy - r, 2 * r, 2 * r); x.restore();
}

function logo(x: SKRSContext2D, cx: number, cy: number, s: number) {
  const k = s / 64;
  x.lineWidth = 8 * k; x.strokeStyle = '#2c2c33';
  x.beginPath(); x.arc(cx, cy, 26 * k, 0, Math.PI * 2); x.stroke();
  x.strokeStyle = '#d4ff3a'; x.lineCap = 'round';
  x.beginPath(); x.arc(cx, cy, 26 * k, -Math.PI / 2, Math.atan2(8, 24.7)); x.stroke();
  x.fillStyle = '#ededf0'; x.beginPath(); x.arc(cx, cy, 6 * k, 0, Math.PI * 2); x.fill();
}

function backdrop(x: SKRSContext2D, W: number, H: number) {
  const g = x.createRadialGradient(W * 0.62, H * 0.5, 40, W * 0.62, H * 0.5, W * 0.7);
  g.addColorStop(0, '#1c1c22'); g.addColorStop(1, '#060607');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
}

// OG image 1200x630
{
  const W = 1200, H = 630, c = createCanvas(W, H), x = c.getContext('2d');
  backdrop(x, W, H);
  await watch(x, 'goals', 690, 330, 430);
  await watch(x, 'tempo', 960, 330, 470);
  logo(x, 92, 118, 64);
  x.fillStyle = '#ededf0'; x.font = '64px "dialed-barlowc-semibold"'; x.fillText('Dialed', 138, 140);
  x.font = '600 50px "dialed-barlowc-semibold"'; x.fillStyle = '#ededf0';
  x.fillText('Get your watch', 64, 300); x.fillText('face dialed.', 64, 356);
  x.font = '26px "dialed-barlow-medium"'; x.fillStyle = '#8b8b95';
  x.fillText('Free, open-source Garmin faces.', 64, 420); x.fillText('Design it, export it, wear it.', 64, 456);
  writeFileSync(join(ROOT, 'public/og.png'), c.toBuffer('image/png'));
}
// apple-touch-icon 180
{
  const c = createCanvas(180, 180), x = c.getContext('2d');
  x.fillStyle = '#09090b'; x.fillRect(0, 0, 180, 180);
  logo(x, 90, 90, 150);
  writeFileSync(join(ROOT, 'public/apple-touch-icon.png'), c.toBuffer('image/png'));
}
// Gallery strip for the README
{
  const names = ['tempo', 'modular', 'classic', 'goals', 'summit', 'gameday', 'chrono', 'minimal', 'data', 'bold', 'contour', 'pixel', 'split', 'aviator', 'race', 'serif', 'night'];
  const cols = 6, S = 300, rows = Math.ceil(names.length / cols);
  const c = createCanvas(cols * S, rows * (S + 40) + 20), x = c.getContext('2d');
  x.fillStyle = '#09090b'; x.fillRect(0, 0, c.width, c.height);
  for (const [i, n] of names.entries()) {
    const cx = (i % cols) * S + S / 2, cy = Math.floor(i / cols) * (S + 40) + S / 2 + 10;
    const img = await loadImage(await renderToPng(tpl(n), 'fr265', { env: T }));
    x.save(); x.beginPath(); x.arc(cx, cy, S * 0.44, 0, Math.PI * 2); x.clip();
    x.drawImage(img, cx - S * 0.44, cy - S * 0.44, S * 0.88, S * 0.88); x.restore();
    x.strokeStyle = '#26262c'; x.lineWidth = 3; x.beginPath(); x.arc(cx, cy, S * 0.44 + 2, 0, Math.PI * 2); x.stroke();
    x.fillStyle = '#8b8b95'; x.font = '22px "dialed-barlow-medium"'; x.textAlign = 'center';
    x.fillText(tpl(n).name, cx, cy + S * 0.44 + 30);
  }
  writeFileSync(join(ROOT, 'docs/images/gallery.png'), c.toBuffer('image/png'));
}
console.log('wrote public/og.png, public/apple-touch-icon.png, docs/images/gallery.png');
