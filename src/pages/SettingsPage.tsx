import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getAvailableYears,
  MIN_SUPPORTED_YEAR,
  paiseToRupees,
  rupeesToPaise,
} from '../accounting/engine';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useLedger } from '../hooks/useLedger';
import {
  addResident,
  deleteResident,
  migrateLegacyFlatToResident,
  saveSettings,
  updateResident,
} from '../services/ledgerService';
import type { BuildingSettings, Resident, TableColumnConfig } from '../types';
import { t } from '../utils/i18n';

export const SettingsPage: React.FC = () => {
  const {
    buildingId,
    user,
    isAdmin,
    settings,
    residents,
    legacyFlats,
    lang,
    setLang,
    setSaveFeedback,
  } = useLedger();
  const dict = t(lang);

  const [buildingHeading, setBuildingHeading] = useState(settings.buildingHeading);
  const [startingYear, setStartingYear] = useState(settings.startingYear);
  const [openingBalance, setOpeningBalance] = useState(
    String(paiseToRupees(settings.openingBalancePaise))
  );
  const [defaultMonthlyDue, setDefaultMonthlyDue] = useState(
    String(paiseToRupees(settings.defaultMonthlyDuePaise))
  );
  const [newColLabel, setNewColLabel] = useState('');
  const [newResidentName, setNewResidentName] = useState('');
  const [newFlatNumber, setNewFlatNumber] = useState('');
  const [editingResident, setEditingResident] = useState<Resident | null>(null);
  const [editResidentName, setEditResidentName] = useState('');
  const [editFlatNumber, setEditFlatNumber] = useState('');
  const [confirmDeactivateResident, setConfirmDeactivateResident] = useState<Resident | null>(null);
  const [confirmDeleteResident, setConfirmDeleteResident] = useState<Resident | null>(null);
  const [confirmRemoveCol, setConfirmRemoveCol] = useState<TableColumnConfig | null>(null);
  const [migrationMap, setMigrationMap] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setBuildingHeading(settings.buildingHeading);
    setStartingYear(settings.startingYear);
    setOpeningBalance(String(paiseToRupees(settings.openingBalancePaise)));
    setDefaultMonthlyDue(String(paiseToRupees(settings.defaultMonthlyDuePaise)));
  }, [settings]);

  const currentYear = new Date().getFullYear();
  const yearOptions = getAvailableYears(MIN_SUPPORTED_YEAR, currentYear);

  const persistSettings = async (next: BuildingSettings, message: string) => {
    if (!user || !isAdmin) return;
    setErrorMsg(null);
    try {
      setSubmitting(true);
      setSaveFeedback('saving', dict.saving);
      await saveSettings(
        buildingId,
        next,
        { uid: user.uid, email: user.email || '' },
        settings
      );
      setSaveFeedback('saved', message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save settings.';
      setErrorMsg(msg);
      setSaveFeedback('failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveBuilding = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const openingBalancePaise = rupeesToPaise(openingBalance || '0');
      const defaultMonthlyDuePaise = rupeesToPaise(defaultMonthlyDue || '0');
      await persistSettings(
        {
          ...settings,
          buildingHeading: buildingHeading.trim(),
          startingYear,
          openingBalancePaise,
          defaultMonthlyDuePaise,
        },
        'Building setup saved'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid amount');
    }
  };

  const handleAddColumn = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newColLabel.trim();
    if (!label) return;
    const nextOrder =
      settings.columns.reduce((max, c) => Math.max(max, c.order), -1) + 1;
    const newCol: TableColumnConfig = {
      id: `col_${Date.now()}`,
      label,
      order: nextOrder,
      visible: true,
      kind: 'custom',
      isDefault: false,
    };
    await persistSettings(
      { ...settings, columns: [...settings.columns, newCol] },
      'Column added'
    );
    setNewColLabel('');
  };

  const handleMoveColumn = async (colId: string, direction: -1 | 1) => {
    const sorted = [...settings.columns].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((c) => c.id === colId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= sorted.length) return;
    const temp = sorted[idx];
    sorted[idx] = sorted[targetIdx];
    sorted[targetIdx] = temp;
    const reordered = sorted.map((c, i) => ({ ...c, order: i }));
    await persistSettings({ ...settings, columns: reordered }, 'Column order updated');
  };

  const handleToggleColumnVisibility = async (colId: string) => {
    const updated = settings.columns.map((c) =>
      c.id === colId ? { ...c, visible: !c.visible } : c
    );
    await persistSettings({ ...settings, columns: updated }, 'Column visibility updated');
  };

  const handleRenameColumn = async (colId: string, label: string) => {
    const trimmed = label.trim();
    if (!trimmed) return;
    const updated = settings.columns.map((c) =>
      c.id === colId ? { ...c, label: trimmed } : c
    );
    await persistSettings({ ...settings, columns: updated }, 'Column renamed');
  };

  const handleAddResident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin || !newResidentName.trim()) return;
    setErrorMsg(null);
    try {
      setSubmitting(true);
      setSaveFeedback('saving', dict.saving);
      await addResident(
        buildingId,
        { residentName: newResidentName, flatNumber: newFlatNumber },
        { uid: user.uid, email: user.email || '' }
      );
      setSaveFeedback('saved', 'Resident added');
      setNewResidentName('');
      setNewFlatNumber('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to add resident.';
      setErrorMsg(msg);
      setSaveFeedback('failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditResident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin || !editingResident) return;
    try {
      setSubmitting(true);
      setSaveFeedback('saving', dict.saving);
      await updateResident(
        buildingId,
        editingResident.id,
        { residentName: editResidentName, flatNumber: editFlatNumber },
        { uid: user.uid, email: user.email || '' },
        editingResident
      );
      setSaveFeedback('saved', 'Resident updated');
      setEditingResident(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update resident.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMigrateLegacyFlat = async (flatId: string) => {
    const targetResidentId = migrationMap[flatId];
    if (!targetResidentId) return;
    setErrorMsg(null);
    try {
      setSubmitting(true);
      setSaveFeedback('saving', dict.saving);
      const res = await migrateLegacyFlatToResident(buildingId, flatId, targetResidentId);
      setSaveFeedback(
        'saved',
        `Migrated ${res.migratedDues} dues and ${res.migratedPayments} payments`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Migration failed.';
      setErrorMsg(msg);
      setSaveFeedback('failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const orderedColumns = [...settings.columns].sort((a, b) => a.order - b.order);

  return (
    <div className="flex flex-col gap-gutter-xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            {dict.settingsTitle}
          </h1>
          <p className="font-body text-body-lg text-light-on-surface-variant mt-gutter-xs">
            {dict.settingsSubtitle}
          </p>
        </div>
        <Link
          to="/admin/security"
          className="inline-flex items-center justify-center gap-gutter-xs min-h-12 px-gutter-lg py-gutter-sm rounded border border-light-outline bg-light-surface text-light-primary font-body text-label-lg hover:bg-primary-95 shrink-0"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            security
          </span>
          <span>Admin Security</span>
        </Link>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-md border border-light-error bg-light-error-container text-light-on-error-container px-gutter-lg py-gutter-md font-body text-body-lg"
        >
          {errorMsg}
        </div>
      )}

      {!isAdmin && (
        <section className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-lg flex items-center gap-gutter-md">
          <span className="material-symbols-outlined text-title-lg text-light-primary shrink-0" aria-hidden="true">
            lock
          </span>
          <p className="font-body text-body-lg text-light-on-surface-variant">
            {dict.settingsReadOnlyNotice}
          </p>
        </section>
      )}

      {/* 1. Building & Ledger Setup */}
      <section className="rounded-md border border-light-outline-variant bg-light-surface p-gutter-lg flex flex-col gap-gutter-lg">
        <h2 className="font-headline text-headline-md text-light-on-surface">
          {dict.buildingSetup}
        </h2>
        <form onSubmit={handleSaveBuilding} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-lg text-light-on-surface">
              {dict.buildingTitleLabel}
            </span>
            <input
              type="text"
              disabled={!isAdmin}
              value={buildingHeading}
              onChange={(e) => setBuildingHeading(e.target.value)}
              placeholder="Enter building name"
              className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg disabled:bg-light-surface-container-low"
            />
          </label>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-lg text-light-on-surface">
              {dict.startingYearLabel}
            </span>
            <select
              disabled={!isAdmin}
              value={startingYear}
              onChange={(e) => setStartingYear(Number(e.target.value))}
              className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg disabled:bg-light-surface-container-low"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-lg text-light-on-surface">
              {dict.openingBalanceLabel}
            </span>
            <input
              type="number"
              min="0"
              step="0.01"
              disabled={!isAdmin}
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg disabled:bg-light-surface-container-low"
            />
          </label>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-lg text-light-on-surface">
              {dict.defaultMonthlyDueLabel}
            </span>
            <input
              type="number"
              min="0"
              step="0.01"
              disabled={!isAdmin}
              value={defaultMonthlyDue}
              onChange={(e) => setDefaultMonthlyDue(e.target.value)}
              className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg disabled:bg-light-surface-container-low"
            />
          </label>

          {isAdmin && (
            <div className="md:col-span-2 lg:col-span-4 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="min-h-12 px-gutter-xl py-gutter-sm rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container"
              >
                {dict.saveBuildingSetup}
              </button>
            </div>
          )}
        </form>
      </section>

      {/* 2. Custom Columns & Resident Management */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
        <section className="rounded-md border border-light-outline-variant bg-light-surface p-gutter-lg flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface">
              {dict.customColumnsTitle}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant mt-gutter-xs">
              {dict.customColumnsSubtitle}
            </p>
          </div>

          {isAdmin && (
            <form onSubmit={handleAddColumn} className="flex flex-col sm:flex-row gap-gutter-sm">
              <input
                type="text"
                value={newColLabel}
                onChange={(e) => setNewColLabel(e.target.value)}
                placeholder="Enter column heading"
                className="min-h-12 flex-1 rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg"
              />
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-gutter-xs min-h-12 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-body text-label-lg"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  add_circle
                </span>
                <span>{dict.addColumn}</span>
              </button>
            </form>
          )}

          <div className="flex flex-col gap-gutter-sm">
            {orderedColumns.map((col, idx) => (
              <div
                key={col.id}
                className="rounded border border-light-outline-variant p-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm"
              >
                <input
                  type="text"
                  disabled={!isAdmin}
                  defaultValue={col.label}
                  onBlur={(e) => {
                    if (e.target.value.trim() !== col.label) {
                      void handleRenameColumn(col.id, e.target.value);
                    }
                  }}
                  aria-label={`Column name ${col.label}`}
                  className="min-h-10 flex-1 rounded border border-light-outline-variant px-gutter-sm font-body text-body-md disabled:bg-light-surface-container-low"
                />
                {isAdmin && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void handleMoveColumn(col.id, -1)}
                      aria-label={`Move ${col.label} up`}
                      className="min-h-10 min-w-10 rounded border border-light-outline-variant disabled:opacity-40"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === orderedColumns.length - 1}
                      onClick={() => void handleMoveColumn(col.id, 1)}
                      aria-label={`Move ${col.label} down`}
                      className="min-h-10 min-w-10 rounded border border-light-outline-variant disabled:opacity-40"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleColumnVisibility(col.id)}
                      className="min-h-10 px-gutter-sm rounded border border-light-outline-variant font-body text-label-md"
                    >
                      {col.visible ? 'Hide' : 'Show'}
                    </button>
                    {!col.isDefault && (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveCol(col)}
                        className="min-h-10 px-gutter-sm rounded border border-light-error text-light-error font-body text-label-md"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-md border border-light-outline-variant bg-light-surface p-gutter-lg flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface">
              {dict.flatManagementTitle}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant mt-gutter-xs">
              {dict.flatManagementSubtitle}
            </p>
          </div>

          {isAdmin && (
            <form onSubmit={handleAddResident} className="flex flex-col gap-gutter-sm">
              <div className="flex flex-col sm:flex-row gap-gutter-sm">
                <input
                  type="text"
                  required
                  value={newResidentName}
                  onChange={(e) => setNewResidentName(e.target.value)}
                  placeholder="Resident name"
                  className="min-h-12 flex-1 rounded border border-light-outline px-gutter-md py-gutter-sm font-body text-body-lg"
                />
                <input
                  type="text"
                  value={newFlatNumber}
                  onChange={(e) => setNewFlatNumber(e.target.value)}
                  placeholder="Flat number (optional)"
                  className="min-h-12 flex-1 rounded border border-light-outline px-gutter-md py-gutter-sm font-body text-body-lg"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-gutter-xs min-h-12 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-body text-label-lg"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  person_add
                </span>
                <span>{dict.addFlat}</span>
              </button>
            </form>
          )}

          <div className="flex flex-col gap-gutter-sm">
            {residents.length === 0 ? (
              <p className="font-body text-body-md text-light-on-surface-variant">
                {dict.noFlatsYet}
              </p>
            ) : (
              residents.map((resident) => (
                <div
                  key={resident.id}
                  className="rounded border border-light-outline-variant p-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm"
                >
                  <div>
                    <p className="font-body text-body-lg font-bold">
                      {resident.residentName}
                      {resident.flatNumber ? ` (${resident.flatNumber})` : ''}
                    </p>
                    <p className="font-body text-label-sm text-light-on-surface-variant">
                      {resident.active ? 'Active' : 'Inactive (historical records preserved)'}
                    </p>
                  </div>
                  {isAdmin && (
                    <div className="flex gap-gutter-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingResident(resident);
                          setEditResidentName(resident.residentName);
                          setEditFlatNumber(resident.flatNumber || '');
                        }}
                        className="min-h-10 px-gutter-sm rounded border border-light-outline-variant font-body text-label-md text-light-primary"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (resident.active) {
                            setConfirmDeactivateResident(resident);
                          } else if (user) {
                            void updateResident(
                              buildingId,
                              resident.id,
                              { active: true },
                              { uid: user.uid, email: user.email || '' },
                              resident
                            );
                          }
                        }}
                        className="min-h-10 px-gutter-sm rounded border border-light-outline-variant font-body text-label-md"
                      >
                        {resident.active ? 'Deactivate' : 'Reactivate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteResident(resident)}
                        className="min-h-10 px-gutter-sm rounded border border-light-error text-light-error font-body text-label-md"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Explicit Legacy Flat Migration (shown only if legacy flats exist) */}
      {isAdmin && legacyFlats.length > 0 && (
        <section className="rounded-md border border-warning bg-warning-container/30 p-gutter-lg flex flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-md text-light-on-surface">
            Legacy Flat Record Migration
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Explicitly assign any legacy flat-based dues and payments to an existing resident record. Flat names are never automatically converted.
          </p>
          <div className="flex flex-col gap-gutter-sm">
            {legacyFlats.map((f) => (
              <div
                key={f.id}
                className="rounded border border-light-outline-variant bg-light-surface p-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm"
              >
                <span className="font-body text-body-lg font-bold">
                  Legacy Flat: {f.flatNumber}
                  {f.flatName ? ` (${f.flatName})` : ''}
                </span>
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <select
                    value={migrationMap[f.id] || ''}
                    onChange={(e) =>
                      setMigrationMap((prev) => ({ ...prev, [f.id]: e.target.value }))
                    }
                    className="min-h-10 rounded border border-light-outline px-gutter-sm font-body text-body-md"
                  >
                    <option value="">Select target resident…</option>
                    {residents.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.residentName}
                        {r.flatNumber ? ` (${r.flatNumber})` : ''}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!migrationMap[f.id] || submitting}
                    onClick={() => void handleMigrateLegacyFlat(f.id)}
                    className="min-h-10 px-gutter-md rounded bg-light-primary text-light-on-primary font-body text-label-md disabled:opacity-50"
                  >
                    Migrate Records
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. Language & Resident Permissions */}
      <section className="rounded-md border border-light-outline-variant bg-light-surface p-gutter-lg flex flex-col gap-gutter-lg">
        <h2 className="font-headline text-headline-md text-light-on-surface">
          {dict.languageVisibilityTitle}
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
          <div className="flex flex-col gap-gutter-sm">
            <span className="font-body text-label-lg text-light-on-surface">
              {dict.displayLanguage}
            </span>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <button
                type="button"
                onClick={() => {
                  setLang('en');
                  if (isAdmin) {
                    void persistSettings({ ...settings, language: 'en' }, 'Language set to English');
                  }
                }}
                className={`min-h-12 px-gutter-md py-gutter-sm rounded font-body text-label-lg ${
                  lang === 'en'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'border border-light-outline-variant bg-light-surface text-light-on-surface'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => {
                  setLang('bn');
                  if (isAdmin) {
                    void persistSettings({ ...settings, language: 'bn' }, 'Language set to Bengali');
                  }
                }}
                className={`min-h-12 px-gutter-md py-gutter-sm rounded font-body text-label-lg ${
                  lang === 'bn'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'border border-light-outline-variant bg-light-surface text-light-on-surface'
                }`}
              >
                বাংলা (Bengali)
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-gutter-sm">
            <span className="font-body text-label-lg text-light-on-surface">
              Resident Access Permissions
            </span>
            <label className="flex items-center gap-gutter-sm min-h-12">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={settings.residentCanViewExpenses}
                onChange={(e) =>
                  void persistSettings(
                    { ...settings, residentCanViewExpenses: e.target.checked },
                    'Resident expense visibility updated'
                  )
                }
                className="w-5 h-5"
              />
              <span className="font-body text-body-lg">Residents can view Expenses page</span>
            </label>
            <label className="flex items-center gap-gutter-sm min-h-12">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={settings.residentCanDownloadPdf}
                onChange={(e) =>
                  void persistSettings(
                    { ...settings, residentCanDownloadPdf: e.target.checked },
                    'Resident PDF permission updated'
                  )
                }
                className="w-5 h-5"
              />
              <span className="font-body text-body-lg">Residents can download monthly PDF reports</span>
            </label>
            <label className="flex items-center gap-gutter-sm min-h-12">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={settings.residentCanDownloadExcel}
                onChange={(e) =>
                  void persistSettings(
                    { ...settings, residentCanDownloadExcel: e.target.checked },
                    'Resident Excel permission updated'
                  )
                }
                className="w-5 h-5"
              />
              <span className="font-body text-body-lg">Residents can download Excel exports</span>
            </label>
          </div>
        </div>
      </section>

      {editingResident && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-gutter-md"
        >
          <div className="w-full max-w-md rounded-md border border-light-outline-variant bg-light-surface p-gutter-xl flex flex-col gap-gutter-md">
            <h2 className="font-headline text-headline-md">Edit Resident</h2>
            <form onSubmit={handleEditResident} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-1">
                <span className="font-body text-label-lg">Resident Name</span>
                <input
                  type="text"
                  required
                  value={editResidentName}
                  onChange={(e) => setEditResidentName(e.target.value)}
                  className="min-h-12 rounded border border-light-outline px-gutter-md font-body text-body-lg"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-body text-label-lg">Flat Number (Optional)</span>
                <input
                  type="text"
                  value={editFlatNumber}
                  onChange={(e) => setEditFlatNumber(e.target.value)}
                  className="min-h-12 rounded border border-light-outline px-gutter-md font-body text-body-lg"
                />
              </label>
              <div className="flex justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setEditingResident(null)}
                  className="min-h-12 px-gutter-lg rounded border border-light-outline-variant font-body text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-12 px-gutter-lg rounded bg-light-primary text-light-on-primary font-body text-label-lg"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeactivateResident)}
        title="Deactivate Resident"
        message={
          confirmDeactivateResident
            ? `Deactivate "${confirmDeactivateResident.residentName}"? Historical dues and payments will be preserved, and they will no longer appear for future months.`
            : ''
        }
        confirmLabel="Deactivate"
        destructive
        onConfirm={() => {
          if (confirmDeactivateResident && user) {
            void updateResident(
              buildingId,
              confirmDeactivateResident.id,
              { active: false },
              { uid: user.uid, email: user.email || '' },
              confirmDeactivateResident
            );
          }
          setConfirmDeactivateResident(null);
        }}
        onCancel={() => setConfirmDeactivateResident(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteResident)}
        title="Delete Resident"
        message={
          confirmDeleteResident
            ? `Permanently delete resident "${confirmDeleteResident.residentName}"? If this resident has historical payments, prefer Deactivate instead.`
            : ''
        }
        confirmLabel="Delete Resident"
        destructive
        onConfirm={() => {
          if (confirmDeleteResident && user) {
            void deleteResident(
              buildingId,
              confirmDeleteResident.id,
              { uid: user.uid, email: user.email || '' },
              confirmDeleteResident
            );
          }
          setConfirmDeleteResident(null);
        }}
        onCancel={() => setConfirmDeleteResident(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmRemoveCol)}
        title="Remove Custom Column"
        message={
          confirmRemoveCol
            ? `Remove column "${confirmRemoveCol.label}" from the Monthly Records table?`
            : ''
        }
        confirmLabel="Remove Column"
        destructive
        onConfirm={() => {
          if (confirmRemoveCol) {
            const remaining = settings.columns.filter((c) => c.id !== confirmRemoveCol.id);
            void persistSettings({ ...settings, columns: remaining }, 'Column removed');
          }
          setConfirmRemoveCol(null);
        }}
        onCancel={() => setConfirmRemoveCol(null)}
      />
    </div>
  );
};
