import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLedger } from '../hooks/useLedger';

export const AdminSecurityPage: React.FC = () => {
  const {
    isAdmin,
    lang,
    unlockAdmin,
    lockAdmin,
    changeAdminPassword,
    sendAdminRecoveryEmail,
  } = useLedger();

  const isBn = lang === 'bn';

  // Change Passkey state
  const [currentPasskey, setCurrentPasskey] = useState('');
  const [newPasskey, setNewPasskey] = useState('');
  const [confirmPasskey, setConfirmPasskey] = useState('');
  const [changeBusy, setChangeBusy] = useState(false);
  const [changeMsg, setChangeMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Forgot Passkey / Recovery state
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryMsg, setRecoveryMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Quick unlock state when locked
  const [unlockEmail, setUnlockEmail] = useState('');
  const [unlockPasskey, setUnlockPasskey] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const handleChangePasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangeMsg(null);

    if (newPasskey.length < 6) {
      setChangeMsg({
        type: 'error',
        text: isBn
          ? 'নতুন পাসকি কমপক্ষে ৬ অক্ষরের হতে হবে।'
          : 'New passkey must be at least 6 characters long.',
      });
      return;
    }
    if (newPasskey !== confirmPasskey) {
      setChangeMsg({
        type: 'error',
        text: isBn
          ? 'নতুন পাসকি এবং নিশ্চিতকরণ পাসকি মিলছে না।'
          : 'New passkey and confirmation do not match.',
      });
      return;
    }

    setChangeBusy(true);
    try {
      await changeAdminPassword(currentPasskey, newPasskey);
      setCurrentPasskey('');
      setNewPasskey('');
      setConfirmPasskey('');
      setChangeMsg({
        type: 'success',
        text: isBn
          ? 'প্রশাসক পাসকি সফলভাবে পরিবর্তন হয়েছে।'
          : 'Administrator passkey updated successfully.',
      });
    } catch (err) {
      setChangeMsg({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : isBn
              ? 'পাসকি পরিবর্তন করা যায়নি।'
              : 'Could not update administrator passkey.',
      });
    } finally {
      setChangeBusy(false);
    }
  };

  const handleSendRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryMsg(null);
    setRecoveryBusy(true);
    try {
      await sendAdminRecoveryEmail(recoveryEmail);
      setRecoveryMsg({
        type: 'success',
        text: isBn
          ? 'যদি এই ইমেইলটি নিবন্ধিত থাকে, তবে পাসকি রিসেট লিংক পাঠানো হয়েছে। অনুগ্রহ করে আপনার ইনবক্স দেখুন।'
          : 'If this email is registered, a recovery link has been sent. Check your inbox, set a new passkey, and return here to unlock Admin Mode.',
      });
      setRecoveryEmail('');
    } catch (err) {
      setRecoveryMsg({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : isBn
              ? 'রিকভারি ইমেইল পাঠানো যায়নি।'
              : 'Failed to send recovery email.',
      });
    } finally {
      setRecoveryBusy(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    setUnlockBusy(true);
    try {
      await unlockAdmin(unlockEmail, unlockPasskey);
      setUnlockEmail('');
      setUnlockPasskey('');
    } catch (err) {
      setUnlockError(
        err instanceof Error ? err.message : 'Could not unlock Admin Mode.'
      );
    } finally {
      setUnlockBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-xl">
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            {isBn ? 'প্রশাসক নিরাপত্তা' : 'Admin Security'}
          </h1>
          <p className="font-body text-body-lg text-light-on-surface-variant mt-gutter-xs">
            {isBn
              ? 'প্রশাসক পাসকি পরিবর্তন, পুনরুদ্ধার এবং লক করার সহজ ব্যবস্থা।'
              : 'Change your administrator passkey, recover access by email, or lock Admin Mode.'}
          </p>
        </div>

        <Link
          to="/settings"
          className="inline-flex items-center justify-center gap-gutter-xs min-h-12 px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface text-light-primary font-body text-label-lg hover:bg-primary-95"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            arrow_back
          </span>
          <span>{isBn ? 'সেটিংসে ফিরুন' : 'Back to Settings'}</span>
        </Link>
      </section>

      {/* Option 1: Change Admin Passkey / PIN */}
      <section className="rounded-md border border-light-outline-variant bg-light-surface p-gutter-lg flex flex-col gap-gutter-lg">
        <div className="flex items-center gap-gutter-sm">
          <span className="material-symbols-outlined text-headline-md text-light-primary" aria-hidden="true">
            password
          </span>
          <h2 className="font-headline text-headline-md text-light-on-surface">
            {isBn ? '১. প্রশাসক পাসকি পরিবর্তন করুন' : '1. Change Admin Passkey'}
          </h2>
        </div>

        {!isAdmin ? (
          <div className="flex flex-col gap-gutter-md">
            <p className="font-body text-body-lg text-light-on-surface-variant">
              {isBn
                ? 'পাসকি পরিবর্তন করতে প্রথমে নিচে প্রশাসক হিসেবে আনলক করুন।'
                : 'Unlock Admin Mode below before changing your administrator passkey.'}
            </p>
            <form onSubmit={handleUnlock} className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
              {unlockError && (
                <div
                  role="alert"
                  className="md:col-span-3 rounded border border-light-error bg-light-error-container text-light-on-error-container p-gutter-md font-body text-body-md"
                >
                  {unlockError}
                </div>
              )}
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-lg">
                  {isBn ? 'প্রশাসক ইমেইল' : 'Administrator Email'}
                </span>
                <input
                  type="email"
                  required
                  value={unlockEmail}
                  onChange={(e) => setUnlockEmail(e.target.value)}
                  placeholder="admin@example.com"
                  className="min-h-12 rounded border border-light-outline px-gutter-md font-body text-body-lg"
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-lg">
                  {isBn ? 'বর্তমান পাসকি' : 'Current Passkey'}
                </span>
                <input
                  type="password"
                  required
                  value={unlockPasskey}
                  onChange={(e) => setUnlockPasskey(e.target.value)}
                  placeholder="Enter passkey"
                  className="min-h-12 rounded border border-light-outline px-gutter-md font-body text-body-lg"
                />
              </label>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={unlockBusy}
                  className="min-h-12 w-full px-gutter-lg rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container"
                >
                  {unlockBusy
                    ? 'Verifying…'
                    : isBn
                      ? 'অ্যাডমিন মোড আনলক করুন'
                      : 'Unlock Admin Mode'}
                </button>
              </div>
            </form>
          </div>
        ) : (
          <form onSubmit={handleChangePasskey} className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
            {changeMsg && (
              <div
                role={changeMsg.type === 'error' ? 'alert' : 'status'}
                className={`md:col-span-3 rounded border px-gutter-lg py-gutter-md font-body text-body-lg ${
                  changeMsg.type === 'success'
                    ? 'border-success bg-success-container text-on-success-container'
                    : 'border-light-error bg-light-error-container text-light-on-error-container'
                }`}
              >
                {changeMsg.text}
              </div>
            )}

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">
                {isBn ? 'বর্তমান পাসকি' : 'Current Passkey'}
              </span>
              <input
                type="password"
                required
                value={currentPasskey}
                onChange={(e) => setCurrentPasskey(e.target.value)}
                placeholder="Enter current passkey"
                className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md font-body text-body-lg"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">
                {isBn ? 'নতুন পাসকি (কমপক্ষে ৬ অক্ষর)' : 'New Passkey (min 6 chars)'}
              </span>
              <input
                type="password"
                required
                minLength={6}
                value={newPasskey}
                onChange={(e) => setNewPasskey(e.target.value)}
                placeholder="Enter new passkey"
                className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md font-body text-body-lg"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">
                {isBn ? 'নতুন পাসকি নিশ্চিত করুন' : 'Confirm New Passkey'}
              </span>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPasskey}
                onChange={(e) => setConfirmPasskey(e.target.value)}
                placeholder="Re-enter new passkey"
                className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md font-body text-body-lg"
              />
            </label>

            <div className="md:col-span-3 flex justify-end">
              <button
                type="submit"
                disabled={changeBusy}
                className="min-h-12 px-gutter-xl py-gutter-sm rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container"
              >
                {changeBusy
                  ? 'Updating…'
                  : isBn
                    ? 'পাসকি সংরক্ষণ করুন'
                    : 'Update Passkey'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Option 2: Forgot Passkey / Recover Access */}
      <section className="rounded-md border border-light-outline-variant bg-light-surface p-gutter-lg flex flex-col gap-gutter-lg">
        <div className="flex items-center gap-gutter-sm">
          <span className="material-symbols-outlined text-headline-md text-light-primary" aria-hidden="true">
            mail_lock
          </span>
          <h2 className="font-headline text-headline-md text-light-on-surface">
            {isBn ? '২. পাসকি ভুলে গেছেন / অ্যাক্সেস পুনরুদ্ধার' : '2. Forgot Passkey / Recover Access'}
          </h2>
        </div>

        <p className="font-body text-body-lg text-light-on-surface-variant">
          {isBn
            ? 'আপনার নিবন্ধিত প্রশাসক ইমেইল লিখুন। আমরা একটি নিরাপদ রিসেট লিংক পাঠাব, যেখান থেকে নতুন পাসকি সেট করে পুনরায় ফিরে আসতে পারবেন।'
            : 'Enter your registered administrator recovery email. Firebase will send a secure verification link so you can set a new passkey and return to FlatLedger.'}
        </p>

        {recoveryMsg && (
          <div
            role={recoveryMsg.type === 'error' ? 'alert' : 'status'}
            className={`rounded border px-gutter-lg py-gutter-md font-body text-body-lg ${
              recoveryMsg.type === 'success'
                ? 'border-success bg-success-container text-on-success-container'
                : 'border-light-error bg-light-error-container text-light-on-error-container'
            }`}
          >
            {recoveryMsg.text}
          </div>
        )}

        <form onSubmit={handleSendRecovery} className="flex flex-col sm:flex-row gap-gutter-md">
          <input
            type="email"
            required
            value={recoveryEmail}
            onChange={(e) => setRecoveryEmail(e.target.value)}
            placeholder="Enter registered administrator email"
            aria-label="Registered recovery email"
            className="min-h-12 flex-1 rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg"
          />
          <button
            type="submit"
            disabled={recoveryBusy}
            className="min-h-12 px-gutter-xl py-gutter-sm rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container shrink-0"
          >
            {recoveryBusy
              ? 'Sending…'
              : isBn
                ? 'রিকভারি ইমেইল পাঠান'
                : 'Send Recovery Email'}
          </button>
        </form>
      </section>

      {/* Option 3: Lock Admin Mode */}
      <section className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
        <div>
          <h2 className="font-headline text-headline-md text-light-on-surface">
            {isBn ? '৩. অ্যাডমিন মোড লক করুন' : '3. Lock Admin Mode'}
          </h2>
          <p className="font-body text-body-lg text-light-on-surface-variant mt-gutter-xs">
            {isAdmin
              ? isBn
                ? 'কাজ শেষ হলে অ্যাডমিন মোড লক করুন যাতে কেউ হিসাব পরিবর্তন করতে না পারে।'
                : 'Lock Admin Mode when you finish editing to return to Resident (View Only) mode.'
              : isBn
                ? 'অ্যাডমিন মোড বর্তমানে লক করা আছে (শুধুমাত্র দেখার মোড)।'
                : 'Admin Mode is currently locked (Resident View-Only mode is active).'}
          </p>
        </div>

        <button
          type="button"
          disabled={!isAdmin}
          onClick={() => void lockAdmin()}
          className="inline-flex items-center justify-center gap-gutter-sm min-h-12 px-gutter-xl py-gutter-sm rounded border border-light-outline bg-light-surface text-light-primary font-body text-label-lg hover:bg-primary-95 disabled:opacity-50 shrink-0"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            lock
          </span>
          <span>{isBn ? 'অ্যাডমিন মোড লক করুন' : 'Lock Admin Mode'}</span>
        </button>
      </section>
    </div>
  );
};
