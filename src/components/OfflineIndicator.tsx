import React from 'react';
import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useWorkspace } from '../context/WorkspaceContext';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { data } = useHeimdalV2();
  const { setActiveRoute } = useWorkspace();

  const pendingCount = data.syncQueue.filter((q) => q.status === 'pending').length;
  const conflictCount = data.syncConflicts.filter((c) => !c.resolved).length;

  if (isOnline && pendingCount === 0 && conflictCount === 0) return null;

  return (
    <button
      type="button"
      onClick={() => setActiveRoute('settings')}
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg glass-tint-amber px-3 py-2 text-body-sm font-label text-on-warning-container shadow-lg cursor-pointer"
    >
      {!isOnline ? (
        <WifiOff className="w-4 h-4 text-warning shrink-0" />
      ) : conflictCount > 0 ? (
        <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
      ) : (
        <RefreshCw className="w-4 h-4 text-primary shrink-0 animate-spin" />
      )}
      <span>
        {!isOnline
          ? `Offline Mode${pendingCount > 0 ? ` · ${pendingCount} queued` : ''}`
          : conflictCount > 0
          ? `${conflictCount} sync conflict${conflictCount === 1 ? '' : 's'} — review`
          : `${pendingCount} syncing`}
      </span>
    </button>
  );
};
