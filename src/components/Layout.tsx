import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useLedger } from '../hooks/useLedger';
import { t } from '../utils/i18n';
import { AuthModal } from './AuthModal';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    firebaseReady,
    user,
    member,
    isAdmin,
    isOnline,
    saveState,
    saveMessage,
    dataError,
    lang,
    setLang,
    settings,
    signOutUser,
  } = useLedger();

  const [authOpen, setAuthOpen] = useState(false);
  const dict = t(lang);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    isActive
      ? 'inline-flex items-center justify-center md:justify-start gap-gutter-sm min-h-12 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-body text-label-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary'
      : 'inline-flex items-center justify-center md:justify-start gap-gutter-sm min-h-12 px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-body text-label-lg hover:bg-primary-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change ease-state-change';

  return (
    <div className="min-h-screen flex flex-col bg-light-surface">
      <header className="border-b border-light-outline-variant bg-light-surface">
        <div className="max-w-6xl mx-auto px-gutter-md md:px-gutter-lg py-gutter-md flex flex-col md:flex-row md:items-center md:justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md">
            <div className="w-12 h-12 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                account_balance
              </span>
            </div>
            <div>
              <div className="flex items-center gap-gutter-sm flex-wrap">
                <span className="font-headline text-headline-md text-light-on-surface">
                  {dict.appTitle}
                </span>
                <span
                  role="status"
                  className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full ${
                    isAdmin
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-secondary-container text-light-on-secondary-container'
                  }`}
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    {isAdmin ? 'admin_panel_settings' : 'visibility'}
                  </span>
                  <span className="font-body text-label-md">
                    {isAdmin ? dict.adminBadge : dict.residentBadge}
                  </span>
                </span>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {settings.buildingHeading.trim()
                  ? settings.buildingHeading
                  : dict.buildingNotConfigured}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            {saveState !== 'idle' && (
              <span
                role="status"
                className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full font-body text-label-md ${
                  saveState === 'saving'
                    ? 'bg-warning-container text-on-warning-container'
                    : saveState === 'saved'
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-error-container text-light-on-error-container'
                }`}
              >
                {saveState === 'saving'
                  ? dict.saving
                  : saveState === 'saved'
                    ? saveMessage || dict.saved
                    : saveMessage || dict.failed}
              </span>
            )}

            {user ? (
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="inline-flex items-center justify-center gap-gutter-xs min-h-12 px-gutter-md py-gutter-sm rounded border border-light-outline bg-light-surface text-light-primary font-body text-label-lg hover:bg-primary-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change ease-state-change"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  logout
                </span>
                <span>{dict.signOut}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="inline-flex items-center justify-center gap-gutter-xs min-h-12 px-gutter-md py-gutter-sm rounded border border-light-outline bg-light-surface text-light-primary font-body text-label-lg hover:bg-primary-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change ease-state-change"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  login
                </span>
                <span>{dict.signInAdmin}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
              className="inline-flex items-center justify-center gap-gutter-xs min-h-12 px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-label-lg hover:bg-primary-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change ease-state-change"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                language
              </span>
              <span>{lang === 'en' ? 'বাংলা' : 'English'}</span>
            </button>
          </div>
        </div>

        <nav
          aria-label="Main navigation"
          className="border-t border-light-outline-variant bg-light-surface-container-low"
        >
          <div className="max-w-6xl mx-auto px-gutter-md md:px-gutter-lg py-gutter-sm grid grid-cols-2 md:flex md:flex-wrap gap-gutter-sm">
            <NavLink to="/" end className={navLinkClass}>
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                dashboard
              </span>
              <span>{dict.navDashboard}</span>
            </NavLink>
            <NavLink to="/records" className={navLinkClass}>
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                table_chart
              </span>
              <span>{dict.navRecords}</span>
            </NavLink>
            <NavLink to="/expenses" className={navLinkClass}>
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                receipt_long
              </span>
              <span>{dict.navExpenses}</span>
            </NavLink>
            <NavLink to="/settings" className={navLinkClass}>
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                settings
              </span>
              <span>{dict.navSettings}</span>
            </NavLink>
          </div>
        </nav>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-gutter-md md:px-gutter-lg py-gutter-xl flex flex-col gap-gutter-xl">
        {!isOnline && (
          <div
            role="alert"
            className="rounded-md border border-warning bg-warning-container text-on-warning-container px-gutter-lg py-gutter-md font-body text-body-lg flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              wifi_off
            </span>
            <span>
              You are currently offline. Changes cannot be confirmed by the server until your internet connection returns.
            </span>
          </div>
        )}

        {!firebaseReady && (
          <div
            role="status"
            className="rounded-md border border-light-outline-variant bg-light-surface-container-low px-gutter-lg py-gutter-md font-body text-body-lg text-light-on-surface-variant"
          >
            Firebase is not configured yet. Configure <code>.env</code> with your Firebase Web App credentials to synchronize records across devices.
          </div>
        )}

        {firebaseReady && !user && (
          <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low px-gutter-lg py-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
            <p className="font-body text-body-lg text-light-on-surface-variant">
              Sign in with your building account to view synchronized financial records.
            </p>
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="min-h-12 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-body text-label-lg shrink-0"
            >
              {dict.signInAdmin}
            </button>
          </div>
        )}

        {firebaseReady && user && !member?.active && (
          <div
            role="alert"
            className="rounded-md border border-warning bg-warning-container text-on-warning-container px-gutter-lg py-gutter-md font-body text-body-lg"
          >
            Your account ({user.email}) is signed in, but is not yet registered as an active member of this building. Ask a building administrator to add your user ID ({user.uid}) to the building members list.
          </div>
        )}

        {dataError && (
          <div
            role="alert"
            className="rounded-md border border-light-error bg-light-error-container text-light-on-error-container px-gutter-lg py-gutter-md font-body text-body-lg"
          >
            {dataError}
          </div>
        )}

        {children}
      </main>

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
};
