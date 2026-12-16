import React, { useRef } from 'react';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';

export interface PendingGoogleConfirmation {
  title: string;
  description: string;
  confirmLabel: string;
  tone?: 'warning' | 'primary';
  onConfirm: () => Promise<void> | void;
}

interface GoogleConfirmDialogProps {
  confirmation: PendingGoogleConfirmation | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const GoogleConfirmDialog: React.FC<GoogleConfirmDialogProps> = ({
  confirmation,
  busy,
  onCancel,
  onConfirm,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, Boolean(confirmation), {
    onEscape: () => {
      if (!busy) onCancel();
    },
  });

  if (!confirmation) return null;

  const isWarning = confirmation.tone !== 'primary';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#020614]/55 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-confirm-title"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-md glass-modal rounded-2xl p-5 flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                isWarning
                  ? 'glass-tint-amber text-warning'
                  : 'glass-tint-cyan text-primary'
              }`}
            >
              {isWarning ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <ShieldAlert className="w-4 h-4" />
              )}
            </div>
            <div>
              <h2 id="google-confirm-title" className="font-headline text-headline-md text-on-surface">
                {confirmation.title}
              </h2>
              <p className="text-body-sm text-on-surface-variant mt-1">
                {confirmation.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Cancel confirmation"
            className="w-8 h-8 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-outline-variant">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[40px] px-4 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface font-label text-label-sm cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`min-h-[40px] px-4 rounded-lg font-label text-label-lg cursor-pointer ${
              isWarning
                ? 'glass-btn-amber'
                : 'glass-btn-primary text-on-primary'
            }`}
          >
            {busy ? 'Applying...' : confirmation.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
