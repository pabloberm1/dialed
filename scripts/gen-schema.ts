// Writes docs/ai.md, public/llms.txt and public/schema.json from the code, so they never drift.
//   npm run gen:schema
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { aiPrompt } from '../src/core/aiPrompt';
import { FIELDS } from '../src/core/fields';
import { FONTS } from '../src/core/fonts';
import { ICON_IDS } from '../src/core/icons';
import { DEFAULTS, TYPE_LABELS, type ElementType } from '../src/core/schema';
import { ROOT } from './node-platform';

const ENUMS: Record<string, string[]> = {
  align: ['left', 'center', 'right'], case: ['none', 'upper', 'lower'], aod: ['hide', 'show', 'dim'], cap: ['round', 'butt'],
  part: ['hm', 'h', 'm', 's', 'ampm'], fmt: ['plain', 'short', 'commas'], style: ['stick', 'baton', 'needle'], shape: ['dot', 'star', 'square'],
  font: FONTS.map((f) => f.id), field: FIELDS.map((f) => f.id), icon: [...ICON_IDS, 'weather'],
};
const color = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' };
const rule = {
  type: 'object', required: ['when', 'color'],
  properties: { when: { enum: ['below', 'above', 'goal'] }, value: { type: 'number' }, color },
};

function elementSchema(t: ElementType) {
  const props: Record<string, unknown> = {
    type: { const: t }, id: { type: 'string' }, name: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' },
    hidden: { type: 'boolean' }, locked: { type: 'boolean' }, rules: { type: 'array', items: rule }, ruleField: { enum: ENUMS.field },
  };
  for (const [k, v] of Object.entries(DEFAULTS[t])) {
    if (ENUMS[k]) props[k] = { enum: ENUMS[k], default: v };
    else if (k === 'track') props[k] = { oneOf: [color, { type: 'null' }], default: v };
    else if (typeof v === 'string' && v.startsWith('#')) props[k] = { ...color, default: v };
    else props[k] = { type: typeof v, default: v };
  }
  if (t === 'gaugeArc' || t === 'gaugeBar' || t === 'gaugeDots') props.goal = { type: 'number', description: 'Canonical units (meters, minutes, steps…). Omit for the watch goal.' };
  return { title: TYPE_LABELS[t], type: 'object', required: ['type'], properties: props };
}

const schema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://github.com/pabloberm1/dialed/blob/main/public/schema.json',
  title: 'Dialed watch face design',
  description: 'A Garmin watch face for Dialed. Screen is 1000x1000 design units, center 500,500. Angles clockwise from 12 o\'clock.',
  type: 'object',
  required: ['elements'],
  properties: {
    v: { const: 1 }, id: { type: 'string' }, name: { type: 'string', maxLength: 40 }, author: { type: 'string' }, description: { type: 'string' },
    bg: { type: 'object', properties: { color, image: { type: 'string', description: 'data:image/png;base64,…' }, imageDim: { type: 'number', minimum: 0, maximum: 0.9 } } },
    settings: {
      type: 'object',
      properties: {
        hour12: { enum: ['system', '12', '24'] }, units: { enum: ['system', 'metric', 'statute'] },
        aodShift: { type: 'boolean' }, aodGrid: { type: 'boolean' }, lowPowerSeconds: { type: 'boolean' },
      },
    },
    elements: { type: 'array', maxItems: 64, items: { oneOf: (Object.keys(DEFAULTS) as ElementType[]).map(elementSchema) } },
  },
};

writeFileSync(join(ROOT, 'public/schema.json'), JSON.stringify(schema, null, 2) + '\n');
const prompt = aiPrompt();
writeFileSync(join(ROOT, 'public/llms.txt'), `# Dialed\n\n> Free, open-source Garmin watch face designer. Designs are JSON; this file tells an AI assistant how to write one.\n> JSON Schema: https://github.com/pabloberm1/dialed/blob/main/public/schema.json\n\n${prompt}`);
writeFileSync(join(ROOT, 'docs/ai.md'), `# Design a face with AI

Dialed has no AI built in and no backend: it doesn't need one. Any assistant (ChatGPT, Claude, Gemini, a local model) can
write a Dialed design, because a design is a small JSON file with a published format.

1. In Dialed, open **Share > Import design** and click **Copy AI prompt** (or copy the prompt below).
2. Paste it into your assistant and add what you want: *"BYU colors, the next game, my weekly miles as five stars"*.
3. Paste the answer back into **Import design**. Dialed fixes small mistakes (unknown fonts, bad colors) and tells you what it changed.
4. Tweak it by hand, then **Export**.

The machine-readable format is [public/schema.json](../public/schema.json) (JSON Schema), and the same prompt is served
as [/llms.txt](../public/llms.txt). Both are generated from the code with \`npm run gen:schema\`.

## The prompt

\`\`\`text
${prompt}\`\`\`
`);
console.log('wrote public/schema.json, public/llms.txt, docs/ai.md');
