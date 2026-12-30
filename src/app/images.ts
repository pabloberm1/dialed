// Reading images people upload: downscaled so designs and links stay small, and a clear
// message when a file can't be read (HEIC in Chrome, a renamed non-image, a damaged file).

/** What to tell someone whose image couldn't be read. */
export function imageError(f: File): string {
  if (/\.(heic|heif)$/i.test(f.name) || /hei[cf]/i.test(f.type)) {
    return 'This browser can’t open HEIC photos (the iPhone format). Share it as a JPG or take a screenshot of it, then try again.';
  }
  if (f.type && !f.type.startsWith('image/')) return 'That file isn’t a picture. Use a PNG, JPG, WebP or GIF.';
  return 'Couldn’t read that picture. It may be damaged or in a format this browser can’t open; try a PNG or JPG.';
}

/** Read an image file, downscale it so designs (and links) stay small. */
export async function fileToImage(f: File, max: number): Promise<{ src: string; w: number; h: number }> {
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('unreadable image'));
      i.src = url;
    });
    const s = Math.min(1, max / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')!.drawImage(img, 0, 0, w, h);
    const png = c.toDataURL('image/png');
    const jpg = c.toDataURL('image/jpeg', 0.86);
    const hasAlpha = (() => {
      const d = c.getContext('2d')!.getImageData(0, 0, w, h).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
      return false;
    })();
    return { src: hasAlpha || png.length < jpg.length ? png : jpg, w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}
