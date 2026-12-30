// Connect IQ simulator helpers (macOS): find its window, screenshot just the watch screen.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { ROOT } from './node-platform';

export const GARMIN = process.platform === 'darwin' ? join(homedir(), 'Library/Application Support/Garmin/ConnectIQ') : join(homedir(), '.Garmin/ConnectIQ');

function simWindow(): string | null {
  try {
    const o = execFileSync('swift', [join(ROOT, 'scripts/sim-window.swift')], { encoding: 'utf8' }).trim();
    return o ? o.split('\t')[0] : null;
  } catch {
    return null;
  }
}

export async function capture(device: string, file: string): Promise<void> {
  const id = simWindow();
  if (!id) throw new Error('Simulator window not found');
  const raw = '/tmp/dialed-sim-raw.png';
  execFileSync('screencapture', ['-x', '-o', '-l', id, raw]);
  const simCfg = JSON.parse(readFileSync(join(GARMIN, 'Devices', device, 'simulator.json'), 'utf8'));
  const devImg = await loadImage(readFileSync(join(GARMIN, 'Devices', device, simCfg.image)));
  const img = await loadImage(readFileSync(raw));
  const scale = img.width / devImg.width;
  const bars = img.height - devImg.height * scale; // title bar + status bar
  const loc = simCfg.display.location;
  const c = createCanvas(loc.width, loc.height);
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  x.drawImage(img, loc.x * scale, bars / 2 + loc.y * scale, loc.width * scale, loc.height * scale, 0, 0, loc.width, loc.height);
  writeFileSync(file, c.toBuffer('image/png'));
}

