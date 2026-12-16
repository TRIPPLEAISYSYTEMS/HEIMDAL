import React, { useRef } from 'react';
import { AlertTriangle, Inbox, X } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="glass-tint-slate rounded-xl p-6 text-center flex flex-col items-center justify-center gap-2.5 border-dashed">
    <div className="w-10 h-10 rounded-lg bg-surface-container-highest flex items-center justify-center text-on-surface-variant">
      <Inbox className="w-5 h-5" />
    </div>
    <h3 className="font-title text-title-sm text-on-surface">{title}</h3>
    <p className="text-body-sm text-on-surface-variant max-w-md">{description}</p>
    {action && <div className="mt-1">{action}</div>}
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
}> = ({ title = 'Something went wrong', message, onRetry }) => (
  <div
    role="alert"
    className="glass-tint-rose rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
  >
    <div className="flex items-start gap-2.5 min-w-0">
      <AlertTriangle className="w-4 h-4 text-error shrink-0 mt-0.5" />
      <div className="min-w-0">
        <p className="font-title text-title-sm text-on-surface">{title}</p>
        <p className="text-body-sm text-on-surface-variant">{message}</p>
      </div>
    </div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="glass-btn px-3 py-1.5 rounded-lg font-label text-label-sm cursor-pointer shrink-0"
      >
        Retry
      </button>
    )}
  </div>
);

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-20' }) => (
  <div
    aria-hidden="true"
    className={`w-full rounded-xl bg-surface-container-highest/60 animate-pulse ${className}`}
  />
);

export const ConfirmDialogModal: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  danger = false,
  onConfirm,
  onCancel,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open, { onEscape: onCancel });

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={onCancel}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-md glass-modal rounded-2xl p-5 flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="confirm-dialog-title" className="font-headline text-headline-md text-on-surface">{title}</h2>
            <p className="text-body-sm text-on-surface-variant mt-1">{description}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="w-8 h-8 rounded-lg glass-btn inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[38px] px-4 rounded-lg glass-btn font-label text-label-sm cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-[38px] px-4 rounded-lg font-label text-label-sm cursor-pointer ${
              danger ? 'glass-btn-rose' : 'glass-btn-primary'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
