import React from 'react';
import { errorService } from '../../services/errorService';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    errorService.report('UI', error, info.componentStack || undefined);
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 24, maxWidth: 560, margin: '40px auto' }}>
          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Application Recovery</h2>
                <p className="card-subtitle">
                  A component encountered an unhandled error. Your IndexedDB data remains safe.
                </p>
              </div>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <code
                className="mono"
                style={{
                  padding: 10,
                  borderRadius: 6,
                  background: 'var(--market-down-bg)',
                  color: 'var(--market-down)',
                  fontSize: 12,
                  wordBreak: 'break-word',
                }}
              >
                {this.state.errorMessage}
              </code>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-primary" onClick={this.handleReset}>
                  Try Recovering View
                </button>
                <button type="button" className="btn" onClick={() => window.location.reload()}>
                  Reload Workstation
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
