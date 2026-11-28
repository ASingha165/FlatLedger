import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLedger } from '../hooks/useLedger';

interface AdminPinModalProps {
  open: boolean;
  onClose: () => void;
}

export const AdminPinModal: React.FC<AdminPinModalProps> = ({ open, onClose }) => {
  const { firebaseReady, workerPinMode, unlockWithPin, unlockAdmin } = useLedger();
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(pin)) {
      setError('Please enter a 6-digit numeric PIN.');
      return;
    }
    setSubmitting(true);
    try {
      await unlockWithPin(pin);
      setPin('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect Administrator PIN.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFirebaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await unlockAdmin(email, password);
      setEmail('');
      setPassword('');
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not unlock Admin Mode. Please check your credentials.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-mode-modal-title"
      className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-gutter-md"
    >
      <div className="w-full max-w-md rounded-md border border-light-outline-variant bg-light-surface p-gutter-xl flex flex-col gap-gutter-lg">
        <div className="flex items-center justify-between gap-gutter-md">
          <h2 id="admin-mode-modal-title" className="font-headline text-headline-md text-light-on-surface">
            🔒 Admin Mode
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Admin Mode dialog"
            className="inline-flex items-center justify-center min-h-12 min-w-12 rounded border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <p className="font-body text-body-md text-light-on-surface-variant">
          Residents can view and download reports without signing in. Only the building administrator needs to unlock Admin Mode to add, edit, or delete records.
        </p>

        {!firebaseReady ? (
          <div className="rounded border border-warning bg-warning-container text-on-warning-container p-gutter-md font-body text-body-md">
            Firebase is not configured yet. Please check your <code>.env</code> configuration.
          </div>
        ) : workerPinMode ? (
          <form onSubmit={handlePinSubmit} className="flex flex-col gap-gutter-md">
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
                Enter 6-digit PIN
              </span>
              <input
                type="password"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                autoComplete="one-time-code"
                required
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-mono text-headline-md tracking-widest text-center text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-xs">
              <Link
                to="/admin/security"
                onClick={onClose}
                className="font-body text-label-lg text-light-primary hover:underline"
              >
                Forgot PIN?
              </Link>
              <div className="flex gap-gutter-sm">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-12 px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-body text-label-lg hover:bg-light-surface-container-low"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-12 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  {submitting ? 'Verifying…' : 'Unlock Admin Mode'}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <form onSubmit={handleFirebaseSubmit} className="flex flex-col gap-gutter-md">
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
                Administrator Email
              </span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">
                Administrator Passkey / Password
              </span>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter administrator passkey"
                className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-xs">
              <Link
                to="/admin/security"
                onClick={onClose}
                className="font-body text-label-lg text-light-primary hover:underline"
              >
                Forgot Passkey?
              </Link>
              <div className="flex gap-gutter-sm">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-12 px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-body text-label-lg hover:bg-light-surface-container-low"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-12 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  {submitting ? 'Verifying…' : 'Unlock Admin Mode'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
