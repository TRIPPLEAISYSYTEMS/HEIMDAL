import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-md bg-[#341F00]/95 border border-warning/60 px-3 py-2 text-body-sm font-label text-on-warning-container shadow-lg"
    >
      <WifiOff className="w-4 h-4 text-warning shrink-0" />
      <span>Offline Mode — Cached workspace active</span>
    </div>
  );
};
