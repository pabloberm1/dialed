// Saving files from the browser: designs, recovered designs, text.

import { slug } from '../core/codegen';
import type { Design } from '../core/schema';

export function download(name: string, data: Blob): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function downloadText(name: string, text: string): void {
  download(name, new Blob([text], { type: name.endsWith('.json') ? 'application/json' : 'text/plain' }));
}

export function downloadJson(design: Design): void {
  download(`${slug(design.name)}.dialed.json`, new Blob([JSON.stringify(design, null, 2)], { type: 'application/json' }));
}
