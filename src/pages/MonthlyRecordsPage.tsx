import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  allocatePaymentsByDue,
  buildMonthlyDueId,
  calculateOutstandingForDue,
  calculatePaymentStatus,
  getAvailableYears,
  paiseToRupees,
  rupeesToPaise,
} from '../accounting/engine';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import { useLedger } from '../hooks/useLedger';
import { generateMonthlyExcel } from '../reports/excelReport';
import { generateMonthlyPdf } from '../reports/pdfReport';
import {
  addFlat,
  deleteMonthlyDue,
  ensureMonthlyDuesForPeriod,
  recordMaintenancePayment,
  reverseOrCorrectPayment,
  updateMonthlyDueAmount,
} from '../services/ledgerService';
import type { Flat, MonthlyDue, PaymentRecord } from '../types';
import { formatCurrency, formatDateDisplay } from '../utils/format';
import { MONTH_NAMES, t } from '../utils/i18n';

export const MonthlyRecordsPage: React.FC = () => {
  const {
    buildingId,
    user,
    isAdmin,
    settings,
    flats,
    dues,
    payments,
    expenses,
    lang,
    setSaveFeedback,
  } = useLedger();
  const dict = t(lang);

  const currentYear = new Date().getFullYear();
  const availableYears = useMemo(
    () => getAvailableYears(settings.startingYear, currentYear),
    [settings.startingYear, currentYear]
  );

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth());
  const [searchTerm, setSearchTerm] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Add Flat Modal
  const [addFlatOpen, setAddFlatOpen] = useState(false);
  const [newFlatNumber, setNewFlatNumber] = useState('');
  const [newFlatName, setNewFlatName] = useState('');

  // Record Payment Modal
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [payFlatId, setPayFlatId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payRemarks, setPayRemarks] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');

  // Edit Due Modal
  const [editDueFlat, setEditDueFlat] = useState<Flat | null>(null);
  const [editDueAmount, setEditDueAmount] = useState('');
  const [editCustomValues, setEditCustomValues] = useState<Record<string, string>>({});
  const [confirmRemoveDueId, setConfirmRemoveDueId] = useState<string | null>(null);

  // Payment History & Correction Modal
  const [historyFlat, setHistoryFlat] = useState<Flat | null>(null);
  const [reversingPayment, setReversingPayment] = useState<PaymentRecord | null>(null);
  const [correctionAmount, setCorrectionAmount] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');

  const activeFlats = useMemo(() => flats.filter((f) => f.active), [flats]);

  // Idempotent monthly automation: when an admin views a period, ensure due docs exist for active flats
  useEffect(() => {
    if (!isAdmin || !user || activeFlats.length === 0) return;
    const missing = activeFlats.some((f) => {
      const id = buildMonthlyDueId(selectedYear, selectedMonth, f.id);
      return !dues.some((d) => d.id === id);
    });
    if (!missing) return;
    void ensureMonthlyDuesForPeriod(
      buildingId,
      selectedYear,
      selectedMonth,
      activeFlats,
      settings.defaultMonthlyDuePaise
    ).catch((err) => {
      setActionError(err instanceof Error ? err.message : 'Could not initialize monthly dues.');
    });
  }, [
    isAdmin,
    user,
    buildingId,
    selectedYear,
    selectedMonth,
    activeFlats,
    dues,
    settings.defaultMonthlyDuePaise,
  ]);

  const visibleColumns = useMemo(
    () =>
      [...settings.columns]
        .filter((c) => c.visible)
        .sort((a, b) => a.order - b.order),
    [settings.columns]
  );

  const dueMap = useMemo(() => {
    const map = new Map<string, MonthlyDue>();
    for (const d of dues) {
      if (d.year === selectedYear && d.month === selectedMonth) {
        map.set(d.id, d);
      }
    }
    return map;
  }, [dues, selectedYear, selectedMonth]);

  const periodPayments = useMemo(
    () =>
      payments.filter(
        (p) => p.status !== 'reversed' && p.year === selectedYear && p.month === selectedMonth
      ),
    [payments, selectedYear, selectedMonth]
  );

  const allocatedByDue = useMemo(
    () => allocatePaymentsByDue(periodPayments),
    [periodPayments]
  );

  const displayedFlats = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return flats.filter((f) => {
      const dueId = buildMonthlyDueId(selectedYear, selectedMonth, f.id);
      const hasDue = dueMap.has(dueId);
      if (!f.active && !hasDue) return false;
      if (!q) return true;
      return (
        f.flatNumber.toLowerCase().includes(q) ||
        f.flatName.toLowerCase().includes(q)
      );
    });
  }, [flats, selectedYear, selectedMonth, dueMap, searchTerm]);

  const openPaymentModal = (flatId?: string) => {
    const targetFlatId = flatId || activeFlats[0]?.id || '';
    setPayFlatId(targetFlatId);
    if (targetFlatId) {
      const dueId = buildMonthlyDueId(selectedYear, selectedMonth, targetFlatId);
      const due = dueMap.get(dueId);
      const outstanding = calculateOutstandingForDue(
        due?.dueAmountPaise ?? settings.defaultMonthlyDuePaise,
        allocatedByDue[dueId] ?? due?.paidAmountPaise ?? 0
      );
      setPayAmount(outstanding > 0 ? String(paiseToRupees(outstanding)) : '');
    } else {
      setPayAmount('');
    }
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayRemarks('');
    setIdempotencyKey(`${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
    setActionError(null);
    setPaymentModalOpen(true);
  };

  const handleAddFlat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setActionError(null);
    try {
      setSubmitting(true);
      setSaveFeedback('saving', dict.saving);
      await addFlat(
        buildingId,
        { flatNumber: newFlatNumber, flatName: newFlatName },
        { uid: user.uid, email: user.email || '' }
      );
      setSaveFeedback('saved', 'Flat added');
      setNewFlatNumber('');
      setNewFlatName('');
      setAddFlatOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to add flat.';
      setActionError(msg);
      setSaveFeedback('failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setActionError(null);
    try {
      const amountPaise = rupeesToPaise(payAmount);
      if (amountPaise <= 0) {
        setActionError('Payment amount must be greater than zero.');
        return;
      }
      setSubmitting(true);
      setSaveFeedback('saving', dict.saving);
      await recordMaintenancePayment(
        buildingId,
        {
          flatId: payFlatId,
          year: selectedYear,
          month: selectedMonth,
          amountPaise,
          paymentDate: payDate,
          remarks: payRemarks,
          defaultDueAmountPaise: settings.defaultMonthlyDuePaise,
          idempotencyKey,
        },
        { uid: user.uid, email: user.email || '' }
      );
      setSaveFeedback('saved', 'Payment confirmed');
      setPaymentModalOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to record payment.';
      setActionError(msg);
      setSaveFeedback('failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveDue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin || !editDueFlat) return;
    setActionError(null);
    try {
      const dueAmountPaise = rupeesToPaise(editDueAmount || '0');
      setSubmitting(true);
      setSaveFeedback('saving', dict.saving);
      await updateMonthlyDueAmount(
        buildingId,
        {
          flatId: editDueFlat.id,
          year: selectedYear,
          month: selectedMonth,
          dueAmountPaise,
          customValues: editCustomValues,
        },
        { uid: user.uid, email: user.email || '' }
      );
      setSaveFeedback('saved', 'Monthly due updated');
      setEditDueFlat(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update due.';
      setActionError(msg);
      setSaveFeedback('failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReverse = async () => {
    if (!user || !isAdmin || !reversingPayment) return;
    setActionError(null);
    try {
      setSubmitting(true);
      setSaveFeedback('saving', dict.saving);
      const correctedPaise = correctionAmount.trim()
        ? rupeesToPaise(correctionAmount)
        : undefined;
      await reverseOrCorrectPayment(
        buildingId,
        reversingPayment.id,
        {
          correctedAmountPaise: correctedPaise,
          reason: correctionReason || 'Administrator correction',
        },
        { uid: user.uid, email: user.email || '' }
      );
      setSaveFeedback('saved', 'Transaction updated');
      setReversingPayment(null);
      setCorrectionAmount('');
      setCorrectionReason('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update transaction.';
      setActionError(msg);
      setSaveFeedback('failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const flatHistoryPayments = useMemo(() => {
    if (!historyFlat) return [];
    return payments.filter(
      (p) =>
        p.flatId === historyFlat.id &&
        p.year === selectedYear &&
        p.month === selectedMonth
    );
  }, [historyFlat, payments, selectedYear, selectedMonth]);

  const canDownloadPdf = isAdmin || settings.residentCanDownloadPdf;
  const canDownloadExcel = isAdmin || settings.residentCanDownloadExcel;

  return (
    <div className="flex flex-col gap-gutter-lg">
      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-light-error bg-light-error-container text-light-on-error-container px-gutter-lg py-gutter-md font-body text-body-lg"
        >
          {actionError}
        </div>
      )}

      <section className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            {dict.recordsTitle}
          </h1>
          <p className="font-body text-body-lg text-light-on-surface-variant mt-gutter-xs">
            {dict.recordsSubtitle}
          </p>
        </div>

        <label className="flex flex-col gap-gutter-xs w-full md:w-48">
          <span className="font-body text-label-lg text-light-on-surface">
            {dict.labelYear} (2023+)
          </span>
          <select
            aria-label={dict.labelYear}
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="min-h-12 rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section
        aria-label="Select month"
        className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-md"
      >
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-gutter-sm">
          {MONTH_NAMES[lang].map((name, idx) => {
            const active = idx === selectedMonth;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setSelectedMonth(idx)}
                className={`min-h-12 px-gutter-sm py-gutter-sm rounded font-body text-label-lg transition-colors duration-state-change ease-state-change ${
                  active
                    ? 'bg-light-primary text-light-on-primary'
                    : 'border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-primary-95'
                }`}
              >
                {name}
              </button>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md">
        <label className="flex flex-col gap-gutter-xs w-full lg:max-w-sm">
          <span className="font-body text-label-lg text-light-on-surface">
            {dict.searchFlats}
          </span>
          <div className="relative flex items-center">
            <span
              className="material-symbols-outlined absolute left-gutter-md text-title-md text-light-outline pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={dict.searchFlatsPlaceholder}
              className="min-h-12 w-full rounded border border-light-outline bg-light-surface pl-12 pr-gutter-md py-gutter-sm font-body text-body-lg text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary"
            />
          </div>
        </label>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setAddFlatOpen(true)}
                className="inline-flex items-center justify-center gap-gutter-sm min-h-12 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  add_home
                </span>
                <span>{dict.addFlat}</span>
              </button>

              <button
                type="button"
                disabled={activeFlats.length === 0}
                onClick={() => openPaymentModal()}
                className="inline-flex items-center justify-center gap-gutter-sm min-h-12 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  payments
                </span>
                <span>{dict.recordPayment}</span>
              </button>
            </>
          )}

          {canDownloadPdf && (
            <button
              type="button"
              onClick={() =>
                generateMonthlyPdf({
                  settings,
                  flats,
                  dues,
                  payments,
                  expenses,
                  year: selectedYear,
                  month: selectedMonth,
                  lang,
                  includeExpenses: isAdmin || settings.residentCanViewExpenses,
                  download: true,
                })
              }
              className="inline-flex items-center justify-center gap-gutter-sm min-h-12 px-gutter-md py-gutter-sm rounded border border-light-outline bg-light-surface text-light-primary font-body text-label-lg hover:bg-primary-95"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                picture_as_pdf
              </span>
              <span>{dict.downloadPdf}</span>
            </button>
          )}

          {canDownloadExcel && (
            <button
              type="button"
              onClick={() =>
                generateMonthlyExcel({
                  settings,
                  flats,
                  dues,
                  payments,
                  expenses,
                  year: selectedYear,
                  month: selectedMonth,
                  lang,
                  includeExpenses: isAdmin || settings.residentCanViewExpenses,
                  download: true,
                })
              }
              className="inline-flex items-center justify-center gap-gutter-sm min-h-12 px-gutter-md py-gutter-sm rounded border border-light-outline bg-light-surface text-light-primary font-body text-label-lg hover:bg-primary-95"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                download
              </span>
              <span>{dict.downloadExcel}</span>
            </button>
          )}
        </div>
      </section>

      <section aria-label="Payment status key" className="flex flex-wrap items-center gap-gutter-md">
        <span className="font-body text-label-lg text-light-on-surface-variant">
          {dict.statusIndicators}
        </span>
        <StatusBadge status="PAID" lang={lang} />
        <StatusBadge status="PARTIAL" lang={lang} />
        <StatusBadge status="UNPAID" lang={lang} />
      </section>

      <section className="flex flex-col gap-gutter-sm">
        <div className="flex items-center justify-between gap-gutter-md">
          <h2 className="font-headline text-headline-md text-light-on-surface">
            {MONTH_NAMES[lang][selectedMonth]} {selectedYear}
          </h2>
          {isAdmin && (
            <Link
              to="/settings"
              className="font-body text-label-lg text-light-primary hover:underline"
            >
              {dict.configureColumns}
            </Link>
          )}
        </div>

        <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant bg-light-surface">
          <table className="w-full border-collapse text-left">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                {visibleColumns.map((col) => (
                  <th
                    key={col.id}
                    scope="col"
                    className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-body text-label-lg text-light-on-surface whitespace-nowrap"
                  >
                    {col.label}
                  </th>
                ))}
                <th
                  scope="col"
                  className="px-gutter-md py-gutter-md font-body text-label-lg text-light-on-surface whitespace-nowrap"
                >
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {displayedFlats.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length + 1}
                    className="px-gutter-lg py-gutter-xl text-center font-body text-body-lg text-light-on-surface-variant"
                  >
                    {dict.noFlatsYet}
                  </td>
                </tr>
              ) : (
                displayedFlats.map((flat) => {
                  const dueId = buildMonthlyDueId(selectedYear, selectedMonth, flat.id);
                  const due = dueMap.get(dueId);
                  const duePaise = due?.dueAmountPaise ?? 0;
                  const paidPaise = allocatedByDue[dueId] ?? due?.paidAmountPaise ?? 0;
                  const status = calculatePaymentStatus(duePaise, paidPaise);

                  return (
                    <tr key={flat.id} className="hover:bg-light-surface-container-low">
                      {visibleColumns.map((col) => {
                        if (col.kind === 'flat') {
                          return (
                            <td
                              key={col.id}
                              className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-body text-body-lg"
                            >
                              <span className="font-bold">{flat.flatNumber}</span>
                              {flat.flatName && (
                                <span className="text-light-on-surface-variant">
                                  {' '}
                                  — {flat.flatName}
                                </span>
                              )}
                              {!flat.active && (
                                <span className="ml-2 text-label-sm text-light-outline">
                                  (Inactive)
                                </span>
                              )}
                            </td>
                          );
                        }
                        if (col.kind === 'due') {
                          return (
                            <td
                              key={col.id}
                              className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-mono text-mono-md tabular-nums"
                            >
                              {formatCurrency(duePaise, lang)}
                            </td>
                          );
                        }
                        if (col.kind === 'paid') {
                          return (
                            <td
                              key={col.id}
                              className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-mono text-mono-md tabular-nums"
                            >
                              {formatCurrency(paidPaise, lang)}
                            </td>
                          );
                        }
                        if (col.kind === 'status') {
                          return (
                            <td
                              key={col.id}
                              className="px-gutter-md py-gutter-md border-r border-light-outline-variant"
                            >
                              <StatusBadge status={status} lang={lang} />
                            </td>
                          );
                        }
                        return (
                          <td
                            key={col.id}
                            className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-body text-body-md"
                          >
                            {due?.customValues?.[col.id] ?? flat.customValues?.[col.id] ?? '—'}
                          </td>
                        );
                      })}

                      <td className="px-gutter-md py-gutter-md">
                        <div className="flex flex-wrap gap-gutter-xs">
                          {isAdmin && flat.active && (
                            <>
                              <button
                                type="button"
                                onClick={() => openPaymentModal(flat.id)}
                                className="min-h-10 px-gutter-sm py-gutter-xs rounded bg-light-primary text-light-on-primary font-body text-label-md"
                              >
                                Pay
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditDueFlat(flat);
                                  setEditDueAmount(String(paiseToRupees(duePaise)));
                                  setEditCustomValues(due?.customValues ?? {});
                                }}
                                className="min-h-10 px-gutter-sm py-gutter-xs rounded border border-light-outline-variant font-body text-label-md text-light-primary hover:bg-primary-95"
                              >
                                Edit Due
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setHistoryFlat(flat)}
                            className="min-h-10 px-gutter-sm py-gutter-xs rounded border border-light-outline-variant font-body text-label-md text-light-on-surface hover:bg-light-surface-container-low"
                          >
                            History
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add Flat Modal */}
      {addFlatOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-gutter-md"
        >
          <div className="w-full max-w-lg rounded-md border border-light-outline-variant bg-light-surface p-gutter-xl flex flex-col gap-gutter-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                {dict.addFlat}
              </h2>
              <button
                type="button"
                onClick={() => setAddFlatOpen(false)}
                className="min-h-12 min-w-12 rounded border border-light-outline-variant"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <form onSubmit={handleAddFlat} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-lg">Flat Number / Identifier</span>
                <input
                  type="text"
                  required
                  value={newFlatNumber}
                  onChange={(e) => setNewFlatNumber(e.target.value)}
                  placeholder="Enter flat identifier"
                  className="min-h-12 rounded border border-light-outline px-gutter-md py-gutter-sm font-body text-body-lg"
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-lg">Flat / Resident Label (Optional)</span>
                <input
                  type="text"
                  value={newFlatName}
                  onChange={(e) => setNewFlatName(e.target.value)}
                  placeholder="Enter resident or flat label"
                  className="min-h-12 rounded border border-light-outline px-gutter-md py-gutter-sm font-body text-body-lg"
                />
              </label>
              <div className="flex justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setAddFlatOpen(false)}
                  className="min-h-12 px-gutter-lg rounded border border-light-outline-variant font-body text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-12 px-gutter-lg rounded bg-light-primary text-light-on-primary font-body text-label-lg"
                >
                  {submitting ? dict.saving : dict.addFlat}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {paymentModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-gutter-md"
        >
          <div className="w-full max-w-lg rounded-md border border-light-outline-variant bg-light-surface p-gutter-xl flex flex-col gap-gutter-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                {dict.recordPayment} — {MONTH_NAMES[lang][selectedMonth]} {selectedYear}
              </h2>
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="min-h-12 min-w-12 rounded border border-light-outline-variant"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-lg">Select Flat</span>
                <select
                  value={payFlatId}
                  onChange={(e) => setPayFlatId(e.target.value)}
                  className="min-h-12 rounded border border-light-outline px-gutter-md py-gutter-sm font-body text-body-lg"
                >
                  {activeFlats.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.flatNumber}
                      {f.flatName ? ` — ${f.flatName}` : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-lg">{dict.amount}</span>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="Enter payment amount"
                  className="min-h-12 rounded border border-light-outline px-gutter-md py-gutter-sm font-body text-body-lg"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-lg">{dict.paymentDate}</span>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="min-h-12 rounded border border-light-outline px-gutter-md py-gutter-sm font-body text-body-lg"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-lg">{dict.optionalRemarks}</span>
                <input
                  type="text"
                  value={payRemarks}
                  onChange={(e) => setPayRemarks(e.target.value)}
                  placeholder="Cash, UPI, or bank reference"
                  className="min-h-12 rounded border border-light-outline px-gutter-md py-gutter-sm font-body text-body-lg"
                />
              </label>

              <div className="flex justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setPaymentModalOpen(false)}
                  className="min-h-12 px-gutter-lg rounded border border-light-outline-variant font-body text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-12 px-gutter-lg rounded bg-light-primary text-light-on-primary font-body text-label-lg"
                >
                  {submitting ? dict.saving : dict.recordPayment}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Due Modal */}
      {editDueFlat && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-gutter-md"
        >
          <div className="w-full max-w-lg rounded-md border border-light-outline-variant bg-light-surface p-gutter-xl flex flex-col gap-gutter-lg">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Edit Due — {editDueFlat.flatNumber}
            </h2>
            <form onSubmit={handleSaveDue} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-lg">Monthly Maintenance Due (₹)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={editDueAmount}
                  onChange={(e) => setEditDueAmount(e.target.value)}
                  className="min-h-12 rounded border border-light-outline px-gutter-md py-gutter-sm font-body text-body-lg"
                />
              </label>

              {settings.columns
                .filter((c) => c.kind === 'custom' && c.visible)
                .map((col) => (
                  <label key={col.id} className="flex flex-col gap-gutter-xs">
                    <span className="font-body text-label-lg">{col.label}</span>
                    <input
                      type="text"
                      value={editCustomValues[col.id] ?? ''}
                      onChange={(e) =>
                        setEditCustomValues((prev) => ({
                          ...prev,
                          [col.id]: e.target.value,
                        }))
                      }
                      className="min-h-12 rounded border border-light-outline px-gutter-md py-gutter-sm font-body text-body-lg"
                    />
                  </label>
                ))}

              <div className="flex flex-wrap justify-between gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => {
                    const dueId = buildMonthlyDueId(selectedYear, selectedMonth, editDueFlat.id);
                    setConfirmRemoveDueId(dueId);
                  }}
                  className="min-h-12 px-gutter-md rounded border border-light-error text-light-error font-body text-label-lg"
                >
                  Remove Due
                </button>
                <div className="flex gap-gutter-sm">
                  <button
                    type="button"
                    onClick={() => setEditDueFlat(null)}
                    className="min-h-12 px-gutter-lg rounded border border-light-outline-variant font-body text-label-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-12 px-gutter-lg rounded bg-light-primary text-light-on-primary font-body text-label-lg"
                  >
                    {submitting ? dict.saving : 'Save Due'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment History Modal */}
      {historyFlat && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-gutter-md"
        >
          <div className="w-full max-w-2xl rounded-md border border-light-outline-variant bg-light-surface p-gutter-xl flex flex-col gap-gutter-lg max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Payment History — {historyFlat.flatNumber} ({MONTH_NAMES[lang][selectedMonth]} {selectedYear})
              </h2>
              <button
                type="button"
                onClick={() => setHistoryFlat(null)}
                className="min-h-12 min-w-12 rounded border border-light-outline-variant"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {flatHistoryPayments.length === 0 ? (
              <p className="font-body text-body-lg text-light-on-surface-variant">
                No payments recorded for this flat in {MONTH_NAMES[lang][selectedMonth]} {selectedYear}.
              </p>
            ) : (
              <div className="divide-y divide-light-outline-variant border border-light-outline-variant rounded">
                {flatHistoryPayments.map((p) => (
                  <div
                    key={p.id}
                    className="p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
                  >
                    <div>
                      <p className="font-mono text-mono-md tabular-nums">
                        {formatCurrency(p.amountPaise, lang)}{' '}
                        {p.status === 'reversed' && (
                          <span className="text-light-error font-body text-label-md">
                            (Reversed)
                          </span>
                        )}
                      </p>
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        Paid on {formatDateDisplay(p.paymentDate, lang)}
                        {p.remarks ? ` • ${p.remarks}` : ''}
                      </p>
                    </div>
                    {isAdmin && p.status !== 'reversed' && (
                      <button
                        type="button"
                        onClick={() => {
                          setReversingPayment(p);
                          setCorrectionAmount(String(paiseToRupees(p.amountPaise)));
                          setCorrectionReason('');
                        }}
                        className="min-h-10 px-gutter-md rounded border border-light-outline-variant font-body text-label-md text-light-error hover:bg-light-error-container"
                      >
                        Reverse / Correct
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmRemoveDueId)}
        title="Remove Monthly Due"
        message="Remove this monthly due record? Any recorded payments will remain in history."
        confirmLabel="Remove Due"
        destructive
        busy={submitting}
        onConfirm={() => {
          if (confirmRemoveDueId && user) {
            void deleteMonthlyDue(buildingId, confirmRemoveDueId, {
              uid: user.uid,
              email: user.email || '',
            }).then(() => {
              setSaveFeedback('saved', 'Monthly due removed');
              setEditDueFlat(null);
            });
          }
          setConfirmRemoveDueId(null);
        }}
        onCancel={() => setConfirmRemoveDueId(null)}
      />

      {/* Confirm Reverse/Correct Dialog */}
      <ConfirmDialog
        open={Boolean(reversingPayment)}
        title="Reverse or Correct Payment"
        message={
          reversingPayment
            ? `Reversing payment of ${formatCurrency(reversingPayment.amountPaise, lang)} will preserve the audit trail. Optionally enter a corrected amount below or leave blank to only reverse:`
            : ''
        }
        confirmLabel="Confirm Update"
        destructive
        busy={submitting}
        onConfirm={handleConfirmReverse}
        onCancel={() => setReversingPayment(null)}
      />

      {reversingPayment && (
        <div className="fixed bottom-4 right-4 z-[60] w-full max-w-sm rounded-md border border-light-outline bg-light-surface p-gutter-md shadow-lg flex flex-col gap-gutter-sm">
          <label className="flex flex-col gap-1">
            <span className="font-body text-label-md">Corrected Amount (₹, optional)</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={correctionAmount}
              onChange={(e) => setCorrectionAmount(e.target.value)}
              className="min-h-10 rounded border border-light-outline px-2 font-body text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-body text-label-md">Reason for Audit Log</span>
            <input
              type="text"
              value={correctionReason}
              onChange={(e) => setCorrectionReason(e.target.value)}
              placeholder="Reason for correction"
              className="min-h-10 rounded border border-light-outline px-2 font-body text-body-md"
            />
          </label>
        </div>
      )}
    </div>
  );
};
