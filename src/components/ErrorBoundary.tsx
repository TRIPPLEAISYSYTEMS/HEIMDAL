import React from 'react';
import * as Sentry from '@sentry/react';
import { AlertTriangle, RotateCcw, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  variant?: 'page' | 'view';
  title?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable =
      'Heimdal encountered an unexpected error while rendering this section. You can retry without losing local changes.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed && typeof parsed.error === 'string') {
        readable = 'Unable to sync your workspace data. Please verify your sign-in and try again.';
      }
    } catch {
      // Do not expose raw runtime error strings in the UI
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    try {
      Sentry.captureException(error, {
        extra: {
          componentStack: info.componentStack,
        },
      });
    } catch {
      // Never block error boundary recovery on telemetry failures
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      const isView = this.props.variant === 'view';
      if (isView) {
        return (
          <div
            role="alert"
            className="flex-1 min-w-0 p-4 sm:p-6 flex items-center justify-center"
          >
            <div className="w-full max-w-md bg-[#0B1533] border border-warning/45 rounded-md p-5 flex flex-col gap-3.5 shadow-xl">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-md bg-warning-container border border-warning/40 flex items-center justify-center text-warning shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-headline text-headline-md text-on-surface truncate">
                    {this.props.title ?? 'Section Interrupted'}
                  </h2>
                  <p className="text-body-sm text-on-surface-variant">
                    Your workspace state remains safely saved.
                  </p>
                </div>
              </div>
              <p className="text-body-sm text-on-surface-variant bg-surface-container-low border border-outline-variant rounded p-3">
                {this.state.message}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={this.handleReset}
                  className="flex-1 min-h-[40px] rounded bg-primary text-on-primary font-label text-label-sm inline-flex items-center justify-center gap-2 hover:bg-on-primary-container cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Section</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="min-h-[40px] px-3 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-on-surface font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reload</span>
                </button>
              </div>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-screen w-full bg-[#040816] text-on-surface flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0B1533] border border-warning/45 rounded-lg p-6 flex flex-col gap-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-md bg-warning-container border border-warning/40 flex items-center justify-center text-warning shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-headline text-headline-md text-on-surface">
                  Workspace Sync Interrupted
                </h1>
                <p className="text-body-sm text-on-surface-variant">
                  Heimdal encountered an unexpected state.
                </p>
              </div>
            </div>
            <p className="text-body-md text-on-surface-variant bg-surface-container-low border border-outline-variant rounded p-3">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] w-full rounded bg-primary text-on-primary font-label text-label-lg inline-flex items-center justify-center gap-2 hover:bg-on-primary-container cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reload Workspace</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
