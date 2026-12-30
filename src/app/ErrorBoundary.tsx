// The last line of defense: a render crash shows a calm screen instead of a blank page.
// The design is written to storage first, and if the crash happened while loading, the next
// load opens a starter face and keeps the bad design downloadable (see store.ts loadInitial).

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { flushSaves, lastDesign } from './store';
import { copyText } from './ui';

interface State { error: Error | null; info: string; copied: boolean | null }

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, info: '', copied: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    void flushSaves?.().catch(() => {});
    this.setState({ info: info.componentStack ?? '' });
    console.error(error);
  }

  details(): string {
    const e = this.state.error;
    return [
      'Dialed crash',
      `URL: ${location.origin + location.pathname}`,
      `Browser: ${navigator.userAgent}`,
      `Error: ${e?.name}: ${e?.message}`,
      e?.stack ?? '',
      this.state.info.trim(),
    ].join('\n');
  }

  download(): void {
    if (!lastDesign) return;
    const json = JSON.stringify(lastDesign, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = 'dialed-design.dialed.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    const hasDesign = !!lastDesign;
    return (
      <main className="crash" role="alert">
        <div className="crash-card">
          <h1>Something broke. Your design is safe.</h1>
          <p>Dialed hit a bug. Your faces are saved in this browser, so reloading picks up where you left off.
            If it happens again, Dialed opens your library instead of the face, so you can still get to everything.</p>
          <div className="row">
            <button className="btn primary" onClick={() => location.reload()} autoFocus>Reload</button>
            <button className="btn" onClick={async () => this.setState({ copied: await copyText(this.details()) })}>
              {this.state.copied === true ? 'Copied' : 'Copy details'}
            </button>
            {hasDesign && <button className="btn" onClick={() => this.download()}>Download design</button>}
          </div>
          {this.state.copied === false && <textarea className="input" readOnly rows={6} value={this.details()} aria-label="Crash details" />}
          <p className="note">Help fix it: paste the details into an issue at github.com/pabloberm1/dialed/issues.</p>
        </div>
      </main>
    );
  }
}
