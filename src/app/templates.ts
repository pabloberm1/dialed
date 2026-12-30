// The starter gallery: every templates/*.json in the repo. Add one with a pull request
// (see CONTRIBUTING.md); it shows up here automatically.
import { normalizeDesign, type Design } from '../core/schema';

export interface Template {
  slug: string;
  design: Design;
}

const files = import.meta.glob('../../templates/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;

const ORDER = ['tempo', 'modular', 'classic', 'goals', 'summit', 'gameday', 'chrono', 'minimal', 'data', 'bold', 'contour', 'pixel', 'split', 'aviator', 'race', 'serif', 'night'];

export const TEMPLATES: Template[] = Object.entries(files)
  .map(([path, json]) => ({ slug: path.split('/').pop()!.replace(/\.json$/, ''), design: normalizeDesign(json).design }))
  .sort((a, b) => {
    const ia = ORDER.indexOf(a.slug), ib = ORDER.indexOf(b.slug);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.slug.localeCompare(b.slug);
  });
