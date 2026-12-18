import React from 'react';
import { useSettingsStore } from '../stores/useSettingsStore';
import { getUiCopy } from '../i18n/uiCopy';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || '' };
  }

  componentDidCatch(error: Error): void {
    console.error('EASYCHESS ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      const c = getUiCopy(useSettingsStore.getState().language);
      return (
        <div className="min-h-screen bg-[#090B12] text-[#F4F5FA] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#171C2B] border border-white/10 rounded-xl p-8 text-center">
            <h1 className="text-xl font-bold mb-2">{c.common.somethingWentWrong}</h1>
            <p className="text-sm text-[#9299AD] mb-6 break-words">{c.common.unexpectedError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white transition-colors"
            >
              {c.common.reloadPage}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
