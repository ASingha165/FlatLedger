import React, { useState } from 'react';
import { useLedger } from '../hooks/useLedger';

interface AdminPinModalProps {
  open: boolean;
  onClose: () => void;
}

export const AdminPinModal: React.FC<AdminPinModalProps> = ({ open, onClose }) => {
  const { adminApiConfigured, unlockAdmin } = useLedger();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await unlockAdmin(pin);
      setPin('');
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not verify Administrator PIN.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-pin-modal-title"
      className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-gutter-md"
    >
      <div className="w-full max-w-md rounded-md border border-light-outline-variant bg-light-surface p-gutter-xl flex flex-col gap-gutter-lg">
        <div className="flex items-center justify-between gap-gutter-md">
          <h2 id="admin-pin-modal-title" className="font-headline text-headline-md text-light-on-surface">
            Administrator PIN
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close administrator PIN dialog"
            className="inline-flex items-center justify-center min-h-12 min-w-12 rounded border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {!adminApiConfigured ? (
          <div className="rounded border border-warning bg-warning-container text-on-warning-container p-gutter-md font-body text-body-md">
            Administrator editing is currently disabled because the secure backend (Cloud Functions) is not yet deployed on this Firebase project. Public read-only access is active.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
            {error && (
              <div
                role="alert"
                className="rounded border border-light-error bg-light-error-container text-light-on-error-container p-gutter-md font-body text-body-md"
              >
                {error}
              </div>
            )}

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">
                Enter Administrator PIN
              </span>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Enter PIN"
                className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-mono text-body-lg text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary"
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-12 w-full rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              {submitting ? 'Verifying…' : 'Unlock Administrator Mode'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
