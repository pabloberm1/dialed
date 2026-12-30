// Safari's way in: open Dialed Helper's own page (http://127.0.0.1) in a window and hand it the
// project with postMessage. The person confirms the install there, with a click in the helper's
// page, so a site can send a face but never install one on its own.

import { PORTS, type JobSnap } from './client';

export interface HandoffEvents {
  onReady?: () => void;
  onProgress?: (j: JobSnap | null, state: string) => void;
  onMissing?: () => void;
}

/** Opens the helper page and sends the zip once it says it's ready. Call from a click. */
export function handoff(zip: Uint8Array, name: string, device: string | undefined, ev: HandoffEvents, waitMs = 6000): () => void {
  const port = PORTS[0];
  const origin = `http://127.0.0.1:${port}`;
  const win = window.open(`${origin}/handoff`, 'dialed-helper', 'width=560,height=720');
  let ready = false;
  const onMsg = (e: MessageEvent) => {
    if (e.origin !== origin || e.source !== win || !e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'dialed-helper:ready' && !ready) {
      ready = true;
      ev.onReady?.();
      const buf = zip.slice().buffer;
      win!.postMessage({ type: 'dialed-helper:install', zip: buf, name, device }, origin, [buf]);
    } else if (e.data.type === 'dialed-helper:progress') {
      ev.onProgress?.(e.data.job ?? null, String(e.data.state));
    }
  };
  window.addEventListener('message', onMsg);
  const timer = setTimeout(() => {
    if (ready) return;
    try { win?.close(); } catch { /* already closed */ }
    ev.onMissing?.();
  }, waitMs);
  return () => { clearTimeout(timer); window.removeEventListener('message', onMsg); };
}
