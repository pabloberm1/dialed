import { useEffect, useState } from 'react';
import type { Library, SaveState } from './library';
import type { LibraryIndex } from './model';

/** Re-render when the library changes; its index and whether it's saving. */
export function useLibrary(library: Library): { index: LibraryIndex; state: SaveState } {
  const [snap, setSnap] = useState(() => ({ index: library.index, state: library.state }));
  useEffect(() => {
    const on = () => setSnap({ index: library.index, state: library.state });
    on();
    return library.subscribe(on);
  }, [library]);
  return snap;
}
