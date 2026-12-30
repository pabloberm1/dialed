// localStorage that never throws. Safari with cookies blocked, sandboxed iframes and some
// private modes throw on any access to localStorage; a full quota throws on setItem. Dialed must
// keep working in all of them (the design just lives in the tab), so every read and write goes here.

export interface StoreLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

/** window.localStorage, or null where touching it throws. */
export function safeLocalStorage(): StoreLike | null {
  return backing();
}

function backing(): StoreLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // SecurityError on access
  }
}

/** Read a key; null when missing or when storage is unavailable. */
export function getItem(k: string, s: StoreLike | null = backing()): string | null {
  try {
    return s ? s.getItem(k) : null;
  } catch {
    return null;
  }
}

/** Write a key; false when storage is unavailable or full. */
export function setItem(k: string, v: string, s: StoreLike | null = backing()): boolean {
  try {
    if (!s) return false;
    s.setItem(k, v);
    return true;
  } catch {
    return false;
  }
}

export function removeItem(k: string, s: StoreLike | null = backing()): void {
  try {
    s?.removeItem(k);
  } catch {
    /* unavailable */
  }
}

/** Parse a JSON value; the fallback when it's missing, corrupt, or fails the check. */
export function getJson<T>(k: string, ok: (v: unknown) => v is T, fallback: T, s: StoreLike | null = backing()): T {
  const raw = getItem(k, s);
  if (raw == null) return fallback;
  try {
    const v = JSON.parse(raw) as unknown;
    return ok(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

export const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
