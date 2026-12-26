import React, { useState } from 'react';
import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useWorkspace } from '../context/WorkspaceContext';
import { useAuth } from '../context/AuthContext';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { data, forceSyncV2Now } = useHeimdalV2();
  const { setActiveRoute, forceSyncV1Now } = useWorkspace();
  const { user, emailVerified, supabaseConfigured } = useAuth();
  const [retrying, setRetrying] = useState(false);

  const pendingCount = data.syncQueue.filter((q) => q.status === 'pending').length;
  const conflictCount = data.syncConflicts.filter((c) => !c.resolved).length;
  const canRetryCloud = Boolean(isOnline && user && emailVerified && supabaseConfigured);

  if (isOnline && pendingCount === 0 && conflictCount === 0) return null;

  const openSyncSettings = () => {
    setActiveRoute('settings');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('heimdal:open-settings-tab', { detail: 'sync' }));
    }
  };

  const handleQuickRetry = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canRetryCloud || retrying) return;
    setRetrying(true);
    try {
      await Promise.all([forceSyncV1Now(), forceSyncV2Now()]);
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-4 left-3 sm:left-4 z-40 flex items-center gap-1.5 rounded-xl glass-tint-amber px-3 py-2 text-body-sm font-label text-on-warning-container shadow-lg max-w-[calc(100vw-1.5rem)]"
    >
      <button
        type="button"
        onClick={openSyncSettings}
        className="flex items-center gap-2 text-left cursor-pointer min-w-0"
        title="Open Sync & Local Storage settings"
      >
        {!isOnline ? (
          <WifiOff className="w-4 h-4 text-warning shrink-0" />
        ) : conflictCount > 0 ? (
          <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
        ) : (
          <RefreshCw className={`w-4 h-4 text-primary shrink-0 ${retrying ? 'animate-spin' : ''}`} />
        )}
        <span className="truncate text-xs sm:text-body-sm">
          {!isOnline
            ? `Saved on device${pendingCount > 0 ? ` · ${pendingCount} queued` : ''}`
            : conflictCount > 0
            ? `${conflictCount} sync conflict${conflictCount === 1 ? '' : 's'} — review`
            : `${pendingCount} change${pendingCount === 1 ? '' : 's'} pending sync`}
        </span>
      </button>
      {canRetryCloud && pendingCount > 0 && conflictCount === 0 && (
        <button
          type="button"
          onClick={handleQuickRetry}
          disabled={retrying}
          aria-label="Retry cloud sync"
          className="ml-1 px-2 py-1 rounded-lg glass-btn text-[11px] font-label text-on-surface cursor-pointer shrink-0 disabled:opacity-60"
        >
          {retrying ? 'Syncing…' : 'Retry'}
        </button>
      )}
    </div>
  );
};
