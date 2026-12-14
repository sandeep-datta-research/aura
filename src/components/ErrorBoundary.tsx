import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as {
          error?: string;
          operationType?: string;
        };
        if (parsed.error) {
          friendlyMessage = `${parsed.error} (${parsed.operationType || 'sync'})`;
        }
      } catch {
        // Use raw message
      }

      return (
        <div className="min-h-screen bg-[#070709] text-[#F4F4F6] flex items-center justify-center p-6">
          <div className="max-w-md w-full border border-white/10 bg-[#111114] rounded-xl p-6 space-y-4">
            <h1 className="font-display text-lg font-semibold tracking-tight">
              AURA encountered an error
            </h1>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">{friendlyMessage}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium bg-[#F4F4F6] text-[#070709] rounded-lg hover:bg-white transition-colors"
            >
              Reload AURA
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
