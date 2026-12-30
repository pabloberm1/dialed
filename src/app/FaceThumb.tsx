// A live thumbnail of a design on its own watch: the same renderer and bitmap glyphs as the stage,
// at the watch's real resolution, inside the watch case.

import { memo, useEffect, useRef } from 'react';
import { getDevice } from '../core/devices';
import { defaultSamples } from '../core/fields';
import { render } from '../core/render';
import type { Design } from '../core/schema';
import { atlases, AD_TIME, envAt, useAtlasTick, useImages } from './preview';
import { Bezel } from './Stage';

export const FaceThumb = memo(function FaceThumb({ design, deviceId, bezel = true }: { design: Design | null | undefined; deviceId: string; bezel?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const tick = useAtlasTick();
  const device = getDevice(deviceId);
  const images = useImages(design ?? EMPTY, device);
  useEffect(() => {
    const c = ref.current;
    if (!c || !design) return;
    c.width = device.size;
    c.height = device.size;
    try {
      render(c.getContext('2d', { willReadFrequently: true })!, design, {
        device, env: envAt(AD_TIME, design.settings.hour12 !== '12', design.settings.units !== 'statute'), samples: defaultSamples(), lowPower: false, atlases, images,
      });
    } catch {
      /* a thumbnail never takes the library down */
    }
  }, [design, device, tick, images]);
  const canvas = <canvas ref={ref} className={device.display === 'mip' ? 'mip' : ''} aria-hidden />;
  if (!bezel) return canvas;
  return (
    <span className="fthumb">
      <Bezel device={device} className="bezel" />
      <span className="fthumb-screen">{design ? canvas : <span className="fthumb-loading" />}</span>
    </span>
  );
});

const EMPTY: Design = { v: 1, id: '', name: '', bg: { color: '#000000' }, settings: { hour12: 'system', units: 'system', aodShift: true, aodGrid: false, lowPowerSeconds: false }, elements: [] };
