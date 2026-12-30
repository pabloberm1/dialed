// Curated, open-licensed (SIL OFL 1.1) fonts. Files live in public/fonts with their licenses.
// At export they are rasterized to bitmap fonts, only the glyphs a face needs, per screen size.

export interface FontDef {
  id: string;
  name: string;
  file: string; // file name in public/fonts
  family: string; // CSS family name we register it under
  style: 'Grotesk' | 'Condensed' | 'Display' | 'Mono' | 'Serif' | 'Pixel';
  /** Some fonts ship uppercase only; the editor warns if you use lowercase. */
  caps?: boolean;
}

const f = (id: string, name: string, file: string, style: FontDef['style'], extra: Partial<FontDef> = {}): FontDef => ({
  id, name, file, family: `dialed-${id}`, style, ...extra,
});

export const FONTS: FontDef[] = [
  f('barlow-light', 'Barlow Light', 'Barlow-Light.ttf', 'Grotesk'),
  f('barlow-medium', 'Barlow Medium', 'Barlow-Medium.ttf', 'Grotesk'),
  f('barlow-bold', 'Barlow Bold', 'Barlow-Bold.ttf', 'Grotesk'),
  f('barlowc-light', 'Barlow Condensed Light', 'BarlowCondensed-Light.ttf', 'Condensed'),
  f('barlowc-semibold', 'Barlow Condensed SemiBold', 'BarlowCondensed-SemiBold.ttf', 'Condensed'),
  f('barlowc-bold', 'Barlow Condensed Bold', 'BarlowCondensed-Bold.ttf', 'Condensed'),
  f('fira-light', 'Fira Sans Condensed Light', 'FiraSansCondensed-Light.ttf', 'Condensed'),
  f('saira-semibold', 'Saira Condensed SemiBold', 'SairaCondensed-SemiBold.ttf', 'Condensed'),
  f('bebas', 'Bebas Neue', 'BebasNeue-Regular.ttf', 'Display', { caps: true }),
  f('anton', 'Anton', 'Anton-Regular.ttf', 'Display'),
  f('archivo-black', 'Archivo Black', 'ArchivoBlack-Regular.ttf', 'Display'),
  f('chakra', 'Chakra Petch SemiBold', 'ChakraPetch-SemiBold.ttf', 'Display'),
  f('michroma', 'Michroma', 'Michroma-Regular.ttf', 'Display'),
  f('rubik-mono', 'Rubik Mono One', 'RubikMonoOne-Regular.ttf', 'Display', { caps: true }),
  f('space-mono', 'Space Mono', 'SpaceMono-Regular.ttf', 'Mono'),
  f('space-mono-bold', 'Space Mono Bold', 'SpaceMono-Bold.ttf', 'Mono'),
  f('plex-mono-light', 'IBM Plex Mono Light', 'IBMPlexMono-Light.ttf', 'Mono'),
  f('share-tech', 'Share Tech Mono', 'ShareTechMono-Regular.ttf', 'Mono'),
  f('major-mono', 'Major Mono Display', 'MajorMonoDisplay-Regular.ttf', 'Mono'),
  f('dm-serif', 'DM Serif Display', 'DMSerifDisplay-Regular.ttf', 'Serif'),
  f('instrument', 'Instrument Serif', 'InstrumentSerif-Regular.ttf', 'Serif'),
  f('press-start', 'Press Start 2P', 'PressStart2P-Regular.ttf', 'Pixel'),
  f('silkscreen', 'Silkscreen', 'Silkscreen-Regular.ttf', 'Pixel'),
  f('vt323', 'VT323', 'VT323-Regular.ttf', 'Pixel'),
];

export const FONT_BY_ID: Record<string, FontDef> = Object.fromEntries(FONTS.map((x) => [x.id, x]));
export const DEFAULT_FONT = 'barlowc-semibold';

export function getFont(id: string): FontDef {
  return (Object.hasOwn(FONT_BY_ID, id) && FONT_BY_ID[id]) || FONT_BY_ID[DEFAULT_FONT];
}
