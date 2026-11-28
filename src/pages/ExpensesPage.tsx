import React, { useMemo, useState } from 'react';
import {
  getAvailableYears,
  MIN_SUPPORTED_YEAR,
  paiseToRupees,
  rupeesToPaise,
  sumExpenses,
} from '../accounting/engine';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useLedger } from '../hooks/useLedger';
import { addExpense, correctExpense } from '../services/ledgerService';
import type { ExpenseRecord } from '../types';
import { formatCurrency, formatDateDisplay } from '../utils/format';
import { MONTH_NAMES, t } from '../utils/i18n';

export const ExpensesPage: React.FC = () => {
  const {
    buildingId,
    user,
    isAdmin,
    settings,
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

  const [amountInput, setAmountInput] = useState('');
  const [billingYear, setBillingYear] = useState<number>(currentYear);
  const [billingMonth, setBillingMonth] = useState<number>(new Date().getMonth());
  const [paymentDate, setPaymentDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [remarks, setRemarks] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [voidingExpense, setVoidingExpense] = useState<ExpenseRecord | null>(null);

  const totalExpensesPaise = useMemo(() => sumExpenses(expenses), [expenses]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setFormError(null);

    try {
      const amountPaise = rupeesToPaise(amountInput);
      if (amountPaise <= 0) {
        setFormError('Please enter an amount greater than zero.');
        return;
      }
      if (billingYear < MIN_SUPPORTED_YEAR) {
        setFormError(`Billing year must be ${MIN_SUPPORTED_YEAR} or later.`);
        return;
      }

      setSubmitting(true);
      setSaveFeedback('saving', dict.saving);
      await addExpense(
        buildingId,
        {
          amountPaise,
          billingYear,
          billingMonth,
          paymentDate,
          remarks,
          receiptFile,
        },
        { uid: user.uid, email: user.email || '' }
      );
      setSaveFeedback('saved', 'Expense saved to cloud');
      setAmountInput('');
      setRemarks('');
      setReceiptFile(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save expense.';
      setFormError(msg);
      setSaveFeedback('failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin || !editingExpense) return;
    setFormError(null);

    try {
      const amountPaise = rupeesToPaise(editAmount);
      if (amountPaise <= 0) {
        setFormError('Corrected amount must be greater than zero.');
        return;
      }
      setSubmitting(true);
      setSaveFeedback('saving', dict.saving);
      await correctExpense(
        buildingId,
        editingExpense,
        {
          amountPaise,
          billingYear: editingExpense.billingYear,
          billingMonth: editingExpense.billingMonth,
          paymentDate: editDate,
          remarks: editRemarks,
          status: 'corrected',
        },
        { uid: user.uid, email: user.email || '' }
      );
      setSaveFeedback('saved', 'Expense correction saved');
      setEditingExpense(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to correct expense.';
      setFormError(msg);
      setSaveFeedback('failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isAdmin && !settings.residentCanViewExpenses) {
    return (
      <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-xl font-body text-body-lg text-light-on-surface-variant">
        Expense details are currently restricted to administrators in building settings.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-gutter-xl">
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-lg">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            {dict.expensesTitle}
          </h1>
          <p className="font-body text-body-lg text-light-on-surface-variant mt-gutter-xs">
            {dict.expensesSubtitle}
          </p>
        </div>

        <article className="rounded-md border border-light-outline-variant bg-light-surface px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-lg min-w-64">
          <div>
            <p className="font-body text-label-lg text-light-on-surface-variant">
              {dict.totalExpenditure}
            </p>
            <p className="font-display text-display-lg-mobile text-light-primary tabular-nums">
              {formatCurrency(totalExpensesPaise, lang)}
            </p>
          </div>
          <span className="material-symbols-outlined text-headline-lg text-light-primary" aria-hidden="true">
            electric_bolt
          </span>
        </article>
      </section>

      {formError && (
        <div
          role="alert"
          className="rounded-md border border-light-error bg-light-error-container text-light-on-error-container px-gutter-lg py-gutter-md font-body text-body-lg"
        >
          {formError}
        </div>
      )}

      {isAdmin ? (
        <section className="rounded-md border border-light-outline-variant bg-light-surface p-gutter-lg flex flex-col gap-gutter-lg">
          <div className="flex items-center justify-between gap-gutter-md flex-wrap">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              {dict.addExpense}
            </h2>
            <span className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary-95 text-light-primary font-body text-label-lg">
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                electric_bolt
              </span>
              <span>{dict.categoryElectricity}</span>
            </span>
          </div>

          <form onSubmit={handleAddExpense} className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">
                {dict.amount}
              </span>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="Enter bill amount"
                className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary"
              />
            </label>

            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-lg text-light-on-surface">
                  {dict.billingMonth}
                </span>
                <select
                  value={billingMonth}
                  onChange={(e) => setBillingMonth(Number(e.target.value))}
                  className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary"
                >
                  {MONTH_NAMES[lang].map((name, idx) => (
                    <option key={idx} value={idx}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-lg text-light-on-surface">
                  {dict.billingYear}
                </span>
                <select
                  value={billingYear}
                  onChange={(e) => setBillingYear(Number(e.target.value))}
                  className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">
                {dict.paymentDate}
              </span>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">
                {dict.optionalReceipt}
              </span>
              <input
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                className="min-h-12 w-full rounded border border-light-outline bg-light-surface-container-low px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface file:mr-gutter-md file:rounded file:border-0 file:bg-light-primary file:px-gutter-md file:py-gutter-xs file:font-body file:text-label-md file:text-light-on-primary"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs md:col-span-2">
              <span className="font-body text-label-lg text-light-on-surface">
                {dict.optionalRemarks}
              </span>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Any short note about this electricity bill"
                className="min-h-12 w-full rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary"
              />
            </label>

            <div className="md:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-gutter-sm min-h-12 px-gutter-xl py-gutter-sm rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change ease-state-change"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  add_circle
                </span>
                <span>{submitting ? dict.saving : dict.addExpense}</span>
              </button>
            </div>
          </form>
        </section>
      ) : (
        <section className="rounded-md border border-light-outline-variant bg-light-surface-container-low px-gutter-lg py-gutter-md flex items-center gap-gutter-md">
          <span className="material-symbols-outlined text-title-lg text-light-primary shrink-0" aria-hidden="true">
            visibility
          </span>
          <p className="font-body text-body-lg text-light-on-surface-variant">
            {dict.residentReadOnlyExpenses}
          </p>
        </section>
      )}

      {editingExpense && (
        <section className="rounded-md border border-light-primary bg-primary-95 p-gutter-lg flex flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-md text-light-on-surface">
            Correct Electricity Bill Entry
          </h2>
          <form onSubmit={handleSaveCorrection} className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">
                {dict.amount}
              </span>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="min-h-12 rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg"
              />
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">
                {dict.paymentDate}
              </span>
              <input
                type="date"
                required
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="min-h-12 rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg"
              />
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">
                Correction Reason / Remarks
              </span>
              <input
                type="text"
                required
                value={editRemarks}
                onChange={(e) => setEditRemarks(e.target.value)}
                className="min-h-12 rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg"
              />
            </label>
            <div className="md:col-span-3 flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setEditingExpense(null)}
                className="min-h-12 px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface font-body text-label-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-12 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-body text-label-lg"
              >
                Save Correction
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="flex flex-col gap-gutter-md">
        <h2 className="font-headline text-headline-md text-light-on-surface">
          {dict.expenditureHistory}
        </h2>

        <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant bg-light-surface">
          <table className="w-full border-collapse text-left">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th scope="col" className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-body text-label-lg text-light-on-surface">
                  Category
                </th>
                <th scope="col" className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-body text-label-lg text-light-on-surface">
                  {dict.billingMonth}
                </th>
                <th scope="col" className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-body text-label-lg text-light-on-surface">
                  {dict.paymentDate}
                </th>
                <th scope="col" className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-body text-label-lg text-light-on-surface">
                  Remarks
                </th>
                <th scope="col" className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-body text-label-lg text-light-on-surface">
                  Receipt
                </th>
                <th scope="col" className="px-gutter-md py-gutter-md font-body text-label-lg text-light-on-surface text-right">
                  {dict.amount}
                </th>
                {isAdmin && (
                  <th scope="col" className="px-gutter-md py-gutter-md border-l border-light-outline-variant font-body text-label-lg text-light-on-surface">
                    Action
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {expenses.length === 0 ? (
                <tr>
                  <td
                    colSpan={isAdmin ? 7 : 6}
                    className="px-gutter-lg py-gutter-xl text-center font-body text-body-lg text-light-on-surface-variant"
                  >
                    {dict.noExpensesYet}
                  </td>
                </tr>
              ) : (
                expenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-light-surface-container-low">
                    <td className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-body text-body-lg">
                      {exp.category}
                      {exp.status === 'corrected' && (
                        <span className="ml-2 text-label-sm text-warning">(Corrected)</span>
                      )}
                    </td>
                    <td className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-body text-body-lg">
                      {MONTH_NAMES[lang][exp.billingMonth]} {exp.billingYear}
                    </td>
                    <td className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-body text-body-lg">
                      {formatDateDisplay(exp.paymentDate, lang)}
                    </td>
                    <td className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-body text-body-md text-light-on-surface-variant">
                      {exp.remarks || '—'}
                    </td>
                    <td className="px-gutter-md py-gutter-md border-r border-light-outline-variant font-body text-body-md">
                      {exp.receiptUrl ? (
                        <a
                          href={exp.receiptUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-light-primary font-bold hover:underline"
                        >
                          <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                            download
                          </span>
                          <span>{exp.receiptName || 'Download'}</span>
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-gutter-md py-gutter-md text-right font-mono text-mono-md tabular-nums">
                      {formatCurrency(exp.amountPaise, lang)}
                    </td>
                    {isAdmin && (
                      <td className="px-gutter-md py-gutter-md border-l border-light-outline-variant">
                        <div className="flex gap-gutter-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingExpense(exp);
                              setEditAmount(String(paiseToRupees(exp.amountPaise)));
                              setEditDate(exp.paymentDate);
                              setEditRemarks(exp.remarks);
                            }}
                            className="min-h-10 px-gutter-md py-gutter-xs rounded border border-light-outline-variant font-body text-label-md text-light-primary hover:bg-primary-95"
                          >
                            Correct
                          </button>
                          {exp.status !== 'reversed' && (
                            <button
                              type="button"
                              onClick={() => setVoidingExpense(exp)}
                              className="min-h-10 px-gutter-md py-gutter-xs rounded border border-light-error font-body text-label-md text-light-error hover:bg-light-error-container"
                            >
                              Void
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(voidingExpense)}
        title="Void Expense"
        message={
          voidingExpense
            ? `Void this Electricity Bill of ${formatCurrency(voidingExpense.amountPaise, lang)}? It will be excluded from totals while preserving the audit trail.`
            : ''
        }
        confirmLabel="Void Expense"
        destructive
        busy={submitting}
        onConfirm={() => {
          if (voidingExpense && user) {
            void correctExpense(
              buildingId,
              voidingExpense,
              {
                amountPaise: voidingExpense.amountPaise,
                billingYear: voidingExpense.billingYear,
                billingMonth: voidingExpense.billingMonth,
                paymentDate: voidingExpense.paymentDate,
                remarks: voidingExpense.remarks || 'Voided by administrator',
                status: 'reversed',
              },
              { uid: user.uid, email: user.email || '' }
            ).then(() => setSaveFeedback('saved', 'Expense voided'));
          }
          setVoidingExpense(null);
        }}
        onCancel={() => setVoidingExpense(null)}
      />
    </div>
  );
};
