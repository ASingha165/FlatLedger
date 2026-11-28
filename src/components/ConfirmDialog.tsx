import React from 'react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-gutter-md"
    >
      <div className="w-full max-w-md rounded-md border border-light-outline-variant bg-light-surface p-gutter-xl flex flex-col gap-gutter-lg">
        <h2
          id="confirm-dialog-title"
          className="font-headline text-headline-md text-light-on-surface"
        >
          {title}
        </h2>
        <p className="font-body text-body-lg text-light-on-surface-variant">{message}</p>
        <div className="flex flex-wrap justify-end gap-gutter-sm">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-12 px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-body text-label-lg hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`min-h-12 px-gutter-lg py-gutter-sm rounded font-body text-label-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
              destructive
                ? 'bg-light-error text-light-on-error hover:opacity-90'
                : 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
            }`}
          >
            {busy ? 'Please wait…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
