import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Atlas render error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.hash = '';
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-dvh w-full items-center justify-center bg-[var(--bg)] px-6 text-[var(--text)]">
        <div className="surface-static flex w-full max-w-sm flex-col items-center rounded-2xl p-6 text-center">
          <h1 className="text-lg font-semibold tracking-tight">Something went wrong</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
            Your progress is stored locally. Reload Atlas to recover cleanly.
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="btn-press mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={2} />
            Reload Atlas
          </button>
        </div>
      </div>
    );
  }
}
