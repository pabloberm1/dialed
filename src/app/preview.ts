// Shared preview plumbing: one glyph cache for the whole app, scaled-image cache, env helpers.

import { useEffect, useState } from 'react';
import { AtlasCache } from '../core/atlasCache';
import type { ImageLike } from '../core/canvas';
import { loadScaledImage } from '../core/codegen';
import type { Device } from '../core/devices';
import type { Env } from '../core/format';
import { unit } from '../core/render';
import type { Design } from '../core/schema';

const listeners = new Set<() => void>();
export const atlases = new AtlasCache(() => listeners.forEach((l) => l()));

/** Re-render when fonts or icon atlases finish loading. */
export function useAtlasTick(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const l = () => setN((x) => x + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return n;
}

const imageCache = new Map<string, Promise<ImageLike>>();
function scaled(src: string, w: number, h: number, mip: boolean, dim: number): Promise<ImageLike> {
  const key = `${w}x${h}:${mip}:${dim}:${src.length}:${src.slice(-64)}`;
  let p = imageCache.get(key);
  if (!p) {
    p = loadScaledImage(src, w, h, mip, dim).then((c) => c as unknown as ImageLike);
    imageCache.set(key, p);
    if (imageCache.size > 60) imageCache.delete(imageCache.keys().next().value!);
  }
  return p;
}

/** Bitmaps for a design at a device's size, dithered for MIP like the export. */
export function useImages(design: Design, device: Device): Map<string, ImageLike> {
  const [map, setMap] = useState(new Map<string, ImageLike>());
  useEffect(() => {
    let live = true;
    const W = device.size;
    const mip = device.display === 'mip';
    const jobs: Promise<[string, ImageLike]>[] = [];
    if (design.bg.image) jobs.push(scaled(design.bg.image, W, W, mip, design.bg.imageDim ?? 0).then((i) => ['__bg', i]));
    for (const e of design.elements) {
      if (e.type === 'image' && e.src) jobs.push(scaled(e.src, unit(e.w, W), unit(e.h, W), mip, 0).then((i) => [e.id, i]));
    }
    Promise.all(jobs).then((r) => live && setMap(new Map(r)), () => {});
    return () => { live = false; };
  }, [design.bg.image, design.bg.imageDim, device, design.elements]);
  return map;
}

export function envAt(d: Date, is24: boolean, metric: boolean): Env {
  return {
    hour: d.getHours(), min: d.getMinutes(), sec: d.getSeconds(), dow: d.getDay(), day: d.getDate(),
    month: d.getMonth() + 1, year: d.getFullYear(), is24, metric,
  };
}

/** The classic watch-ad time. */
export const AD_TIME = (() => {
  const d = new Date();
  d.setHours(10, 8, 36, 0);
  return d;
})();
