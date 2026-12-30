// Tile PNGs into one image: npx tsx scripts/contact-sheet.ts out.png cols a.png b.png …
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
const [out, colsS, ...files] = process.argv.slice(2);
const cols = +colsS, T = 360, rows = Math.ceil(files.length / cols);
const c = createCanvas(cols * T, rows * (T + 28));
const x = c.getContext('2d');
x.fillStyle = '#111'; x.fillRect(0, 0, c.width, c.height);
for (const [i, f] of files.entries()) {
  const img = await loadImage(readFileSync(f));
  const cx = (i % cols) * T, cy = Math.floor(i / cols) * (T + 28);
  x.drawImage(img, cx + 10, cy + 10, T - 20, T - 20);
  x.fillStyle = '#aaa'; x.font = '18px sans-serif'; x.fillText(basename(f, '.png'), cx + 12, cy + T + 14);
}
writeFileSync(out, c.toBuffer('image/png'));
