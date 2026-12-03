import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card' | 'mobile-action';
  onAction?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  onAction,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    onAction?.();
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const guideModal = showGuide ? (
    <div
      className="fixed inset-0 z-50 bg-[#020614]/88 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
      onClick={() => setShowGuide(false)}
    >
      <div
        className="w-full max-w-sm bg-[#0B1533] border border-primary/45 rounded-xl p-5 shadow-2xl flex flex-col gap-3.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-primary-container border border-primary/40 flex items-center justify-center text-primary shrink-0">
              {isIOS ? <Share className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
            </div>
            <h3
              id="pwa-install-guide-title"
              className="font-headline text-headline-md text-on-surface"
            >
              {isIOS ? 'Install on iPhone / iPad' : 'Install Heimdal App'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowGuide(false)}
            aria-label="Close install instructions"
            className="p-1 rounded text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <ol className="text-body-sm text-on-surface-variant flex flex-col gap-2 list-decimal list-inside">
            <li>
              Tap the <strong className="text-on-surface">Share</strong> button in Safari&apos;s toolbar.
            </li>
            <li>
              Scroll down and tap <strong className="text-on-surface">Add to Home Screen</strong>.
            </li>
            <li>
              Tap <strong className="text-on-surface">Add</strong> to launch Heimdal as a standalone app.
            </li>
          </ol>
        ) : (
          <div className="text-body-sm text-on-surface-variant flex flex-col gap-2">
            <p>
              Open the app in its own Chrome, Edge, or mobile browser tab to enable one-click installation, then select{' '}
              <strong className="text-on-surface">Install App</strong> from the address bar or browser menu.
            </p>
            <p className="text-[12px] text-primary">
              Offline caching is active so your workspace continues working without a connection.
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowGuide(false)}
          className="mt-1 w-full min-h-[40px] rounded-lg bg-primary text-on-primary font-label text-label-sm hover:bg-on-primary-container transition-colors cursor-pointer"
        >
          Got it
        </button>
      </div>
    </div>
  ) : null;

  if (variant === 'card') {
    return (
      <>
        <div className="bg-surface-container-low border border-primary/35 rounded-md p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <span className="block font-title text-title-sm text-on-surface">
              Downloadable App (PWA)
            </span>
            <span className="block text-body-sm text-on-surface-variant">
              {isInstallable
                ? 'Ready to install on this device with offline support.'
                : isIOS
                ? 'Add Heimdal to your iPhone or iPad Home Screen for standalone launch.'
                : 'Installable in standalone browser tabs with full offline asset caching.'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleInstallClick}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-primary text-on-primary font-label text-label-sm hover:bg-on-primary-container transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>
          </button>
        </div>
        {guideModal}
      </>
    );
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  if (variant === 'mobile-action') {
    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          className="col-span-2 min-h-[46px] px-3 rounded-lg bg-success text-on-success font-label text-label-lg inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>{isIOS ? 'Install App on iOS' : 'Install App'}</span>
        </button>
        {guideModal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        title="Install Heimdal as an app"
        className="inline-flex items-center gap-1.5 h-10 lg:h-8 px-2.5 sm:px-3 rounded bg-primary-container border border-primary/50 text-primary hover:bg-primary hover:text-on-primary font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">{isIOS ? 'Install iOS' : 'Install App'}</span>
      </button>
      {guideModal}
    </>
  );
};
