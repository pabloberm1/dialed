// Garmin devices Dialed can build for. Data comes from each device's compiler.json
// in the Connect IQ SDK (resolution, display type, bits per pixel, launcher icon size).

export type DisplayType = 'amoled' | 'mip';

export interface Device {
  id: string; // Connect IQ product id, used in manifest.xml
  name: string;
  short: string;
  size: number; // round screen diameter in pixels
  display: DisplayType;
  bpp: number;
  launcher: number; // launcher icon size in pixels
  solar?: boolean;
  buttons: 5 | 4; // for the bezel drawing
  family: 'forerunner' | 'fenix' | 'epix' | 'venu' | 'vivoactive' | 'marq' | 'd2';
}

const d = (
  id: string, name: string, short: string, size: number, display: DisplayType,
  launcher: number, family: Device['family'], extra: Partial<Device> = {},
): Device => ({ id, name, short, size, display, bpp: display === 'amoled' ? 16 : 8, launcher, family, buttons: 5, ...extra });

export const DEVICES: Device[] = [
  d('fr265', 'Forerunner 265', 'FR 265', 416, 'amoled', 60, 'forerunner'),
  d('fr265s', 'Forerunner 265S', 'FR 265S', 360, 'amoled', 60, 'forerunner'),
  d('fr965', 'Forerunner 965', 'FR 965', 454, 'amoled', 65, 'forerunner'),
  d('fr165', 'Forerunner 165', 'FR 165', 390, 'amoled', 54, 'forerunner'),
  d('fr165m', 'Forerunner 165 Music', 'FR 165M', 390, 'amoled', 54, 'forerunner'),
  d('fr255', 'Forerunner 255', 'FR 255', 260, 'mip', 40, 'forerunner'),
  d('fr255m', 'Forerunner 255 Music', 'FR 255M', 260, 'mip', 40, 'forerunner'),
  d('fr255s', 'Forerunner 255S', 'FR 255S', 218, 'mip', 40, 'forerunner'),
  d('fr255sm', 'Forerunner 255S Music', 'FR 255SM', 218, 'mip', 40, 'forerunner'),
  d('fr955', 'Forerunner 955 / Solar', 'FR 955', 260, 'mip', 40, 'forerunner', { solar: true }),
  d('fenix7', 'fēnix 7 / quatix 7', 'fēnix 7', 260, 'mip', 40, 'fenix', { solar: true }),
  d('fenix7s', 'fēnix 7S', 'fēnix 7S', 240, 'mip', 40, 'fenix', { solar: true }),
  d('fenix7x', 'fēnix 7X / tactix 7 / Enduro 2', 'fēnix 7X', 280, 'mip', 40, 'fenix', { solar: true }),
  d('fenix7pro', 'fēnix 7 Pro', 'fēnix 7 Pro', 260, 'mip', 40, 'fenix', { solar: true }),
  d('fenix7spro', 'fēnix 7S Pro', 'fēnix 7S Pro', 240, 'mip', 40, 'fenix', { solar: true }),
  d('fenix7xpro', 'fēnix 7X Pro', 'fēnix 7X Pro', 280, 'mip', 40, 'fenix', { solar: true }),
  d('fenix7pronowifi', 'fēnix 7 Pro Solar (no Wi-Fi)', 'fēnix 7 Pro S', 260, 'mip', 40, 'fenix', { solar: true }),
  d('fenix7xpronowifi', 'fēnix 7X Pro Solar (no Wi-Fi)', 'fēnix 7X Pro S', 280, 'mip', 40, 'fenix', { solar: true }),
  d('epix2', 'epix (Gen 2) / quatix 7 Sapphire', 'epix 2', 416, 'amoled', 60, 'epix'),
  d('epix2pro42mm', 'epix Pro (Gen 2) 42mm', 'epix Pro 42', 390, 'amoled', 60, 'epix'),
  d('epix2pro47mm', 'epix Pro (Gen 2) 47mm', 'epix Pro 47', 416, 'amoled', 60, 'epix'),
  d('epix2pro51mm', 'epix Pro (Gen 2) 51mm', 'epix Pro 51', 454, 'amoled', 60, 'epix'),
  d('venu3', 'Venu 3', 'Venu 3', 454, 'amoled', 70, 'venu', { buttons: 4 }),
  d('venu3s', 'Venu 3S', 'Venu 3S', 390, 'amoled', 70, 'venu', { buttons: 4 }),
  d('vivoactive5', 'vívoactive 5', 'vívoactive 5', 390, 'amoled', 56, 'vivoactive', { buttons: 4 }),
  d('marq2', 'MARQ (Gen 2)', 'MARQ 2', 390, 'amoled', 60, 'marq'),
  d('marq2aviator', 'MARQ (Gen 2) Aviator', 'MARQ 2 Aviator', 390, 'amoled', 60, 'marq'),
  d('d2mach1', 'D2 Mach 1', 'D2 Mach 1', 416, 'amoled', 60, 'd2'),
  d('d2mach2', 'D2 Mach 2', 'D2 Mach 2', 454, 'amoled', 65, 'd2'),
];

export const DEVICE_BY_ID: Record<string, Device> = Object.fromEntries(DEVICES.map((x) => [x.id, x]));

export function getDevice(id: string): Device {
  return (Object.hasOwn(DEVICE_BY_ID, id) && DEVICE_BY_ID[id]) || DEVICE_BY_ID.fr265;
}

/** Distinct screen sizes among the given devices (resources are generated once per size). */
export function sizesFor(ids: string[]): number[] {
  return [...new Set(ids.map((id) => getDevice(id).size))].sort((a, b) => b - a);
}

/** Devices commonly picked together; the export dialog offers these as presets. */
export const DEFAULT_PRODUCTS = ['fr265', 'fr265s', 'fr965', 'fr165', 'fr255', 'fr955', 'fenix7', 'epix2pro47mm', 'venu3', 'vivoactive5'];
