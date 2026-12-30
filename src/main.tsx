import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { ErrorBoundary } from './app/ErrorBoundary';
import { boot, type Boot } from './app/boot';
import { Library } from './app/library/library';
import { safeLocalStorage } from './app/storage';
import { setFontBase } from './core/canvas';
import './styles.css';

setFontBase(import.meta.env.BASE_URL + 'fonts/');

// Open the library (IndexedDB, or memory where that's blocked) and decide what opens, once, before
// the editor draws. Started at module load so it overlaps with React starting up.
const ready: Promise<{ library: Library; boot: Boot }> = (async () => {
  const ls = safeLocalStorage();
  const library = await Library.open({ ls });
  return { library, boot: await boot(library, location.hash, ls) };
})();

function Root() {
  const [state, setState] = useState<{ library: Library; boot: Boot } | Error | null>(null);
  useEffect(() => { ready.then(setState, (e: Error) => setState(e)); }, []);
  if (state instanceof Error) throw state; // the error screen takes it from here
  if (!state) return <div className="app-boot" aria-busy="true" />;
  return <App library={state.library} boot={state.boot} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  </StrictMode>,
);
