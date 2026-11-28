import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { calculatePeriodSummary, getAvailableYears } from '../accounting/engine';
import { useLedger } from '../hooks/useLedger';
import { formatCurrency, formatDateDisplay } from '../utils/format';
import { MONTH_NAMES, t } from '../utils/i18n';

export const DashboardPage: React.FC = () => {
  const { settings, residents, dues, payments, expenses, dataLoading, lang } = useLedger();
  const dict = t(lang);

  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth();

  const availableYears = useMemo(
    () => getAvailableYears(settings.startingYear, currentYear),
    [settings.startingYear, currentYear]
  );

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>(currentMonth);
  const [searchTerm, setSearchTerm] = useState('');

  const summary = useMemo(
    () =>
      calculatePeriodSummary({
        openingBalancePaise: settings.openingBalancePaise,
        dues,
        payments,
        expenses,
        selectedYear,
        selectedMonth,
      }),
    [settings.openingBalancePaise, dues, payments, expenses, selectedYear, selectedMonth]
  );

  const residentLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of residents) {
      map.set(r.id, r.flatNumber ? `${r.residentName} (${r.flatNumber})` : r.residentName);
    }
    return map;
  }, [residents]);

  const recentTransactions = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'payment' | 'expense';
      title: string;
      subtitle: string;
      date: string;
      amountPaise: number;
    }> = [];

    for (const p of payments) {
      if (p.status === 'reversed') continue;
      if (p.year !== selectedYear) continue;
      if (selectedMonth !== 'all' && p.month !== selectedMonth) continue;
      const entityId = p.residentId || p.flatId || '';
      items.push({
        id: `pay-${p.id}`,
        kind: 'payment',
        title: residentLookup.get(entityId) || 'Resident Maintenance',
        subtitle: p.remarks || `${MONTH_NAMES[lang][p.month]} ${p.year}`,
        date: p.paymentDate,
        amountPaise: p.amountPaise,
      });
    }

    for (const e of expenses) {
      if (e.status === 'reversed') continue;
      if (e.billingYear !== selectedYear) continue;
      if (selectedMonth !== 'all' && e.billingMonth !== selectedMonth) continue;
      items.push({
        id: `exp-${e.id}`,
        kind: 'expense',
        title: e.category,
        subtitle: e.remarks || `${MONTH_NAMES[lang][e.billingMonth]} ${e.billingYear}`,
        date: e.paymentDate,
        amountPaise: e.amountPaise,
      });
    }

    items.sort((a, b) => b.date.localeCompare(a.date));

    const q = searchTerm.trim().toLowerCase();
    if (!q) return items.slice(0, 12);
    return items
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [payments, expenses, selectedYear, selectedMonth, residentLookup, lang, searchTerm]);

  return (
    <div className="flex flex-col gap-gutter-xl">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-lg">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            {dict.dashTitle}
          </h1>
          <p className="font-body text-body-lg text-light-on-surface-variant mt-gutter-xs">
            {dict.dashSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md w-full md:w-auto">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-lg text-light-on-surface">
              {dict.labelYear}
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

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-lg text-light-on-surface">
              {dict.labelMonth}
            </span>
            <select
              aria-label={dict.labelMonth}
              value={selectedMonth}
              onChange={(e) => {
                const v = e.target.value;
                setSelectedMonth(v === 'all' ? 'all' : Number(v));
              }}
              className="min-h-12 rounded border border-light-outline bg-light-surface px-gutter-md py-gutter-sm font-body text-body-lg text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary"
            >
              <option value="all">{dict.allMonths}</option>
              {MONTH_NAMES[lang].map((name, idx) => (
                <option key={idx} value={idx}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {dataLoading ? (
        <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-xl text-center font-body text-body-lg text-light-on-surface-variant">
          Loading financial summary…
        </div>
      ) : (
        <section
          aria-label="Financial summary"
          className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md items-stretch"
        >
          <article className="h-full rounded-md border border-light-outline-variant bg-light-surface p-gutter-lg flex flex-col justify-between gap-gutter-md">
            <header className="flex items-start justify-between gap-gutter-sm">
              <h2 className="font-title text-title-md text-light-on-surface-variant">
                {dict.cardCollected}
              </h2>
              <span className="material-symbols-outlined text-title-lg text-success shrink-0" aria-hidden="true">
                payments
              </span>
            </header>
            <div>
              <p className="font-display text-display-lg-mobile md:text-display-lg text-light-on-surface tabular-nums">
                {formatCurrency(summary.totalCollectedPaise, lang)}
              </p>
              <p className="font-body text-body-md text-light-outline mt-gutter-xs">
                {summary.totalCollectedPaise === 0
                  ? dict.noPaymentsYet
                  : `${summary.paidCount} paid, ${summary.partialCount} partial`}
              </p>
            </div>
          </article>

          <article className="h-full rounded-md border border-light-outline-variant bg-light-surface p-gutter-lg flex flex-col justify-between gap-gutter-md">
            <header className="flex items-start justify-between gap-gutter-sm">
              <h2 className="font-title text-title-md text-light-on-surface-variant">
                {dict.cardExpenses}
              </h2>
              <span className="material-symbols-outlined text-title-lg text-light-primary shrink-0" aria-hidden="true">
                receipt_long
              </span>
            </header>
            <div>
              <p className="font-display text-display-lg-mobile md:text-display-lg text-light-on-surface tabular-nums">
                {formatCurrency(summary.totalExpensesPaise, lang)}
              </p>
              <p className="font-body text-body-md text-light-outline mt-gutter-xs">
                {summary.totalExpensesPaise === 0
                  ? dict.noExpensesYet
                  : dict.categoryElectricity}
              </p>
            </div>
          </article>

          <article className="h-full rounded-md border border-light-outline-variant bg-light-surface p-gutter-lg flex flex-col justify-between gap-gutter-md">
            <header className="flex items-start justify-between gap-gutter-sm">
              <h2 className="font-title text-title-md text-light-on-surface">
                {dict.cardBalance}
              </h2>
              <span className="material-symbols-outlined text-title-lg text-light-primary shrink-0" aria-hidden="true">
                account_balance_wallet
              </span>
            </header>
            <div>
              <p className="font-display text-display-lg-mobile md:text-display-lg text-light-primary tabular-nums">
                {formatCurrency(summary.availableBalancePaise, lang)}
              </p>
              <p className="font-body text-body-md text-light-on-surface-variant mt-gutter-xs">
                {dict.balanceFormula}
              </p>
            </div>
          </article>

          <article className="h-full rounded-md border border-light-outline-variant bg-light-surface p-gutter-lg flex flex-col justify-between gap-gutter-md">
            <header className="flex items-start justify-between gap-gutter-sm">
              <h2 className="font-title text-title-md text-light-on-surface-variant">
                {dict.cardOutstanding}
              </h2>
              <span className="material-symbols-outlined text-title-lg text-warning shrink-0" aria-hidden="true">
                pending_actions
              </span>
            </header>
            <div>
              <p className="font-display text-display-lg-mobile md:text-display-lg text-light-on-surface tabular-nums">
                {formatCurrency(summary.outstandingMaintenancePaise, lang)}
              </p>
              <p className="font-body text-body-md text-light-outline mt-gutter-xs">
                {summary.outstandingMaintenancePaise === 0
                  ? dict.noUnpaidFlats
                  : `${summary.unpaidCount} unpaid, ${summary.partialCount} partial`}
              </p>
            </div>
          </article>
        </section>
      )}

      <section className="flex flex-col gap-gutter-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
          <h2 className="font-headline text-headline-md text-light-on-surface">
            {dict.recentTxTitle}
          </h2>
          <Link
            to="/records"
            className="inline-flex items-center gap-gutter-xs font-body text-label-lg text-light-primary hover:underline"
          >
            <span>{dict.openMonthlyRecords}</span>
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              arrow_forward
            </span>
          </Link>
        </div>

        <div className="relative flex items-center max-w-md">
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
            placeholder={dict.searchTransactions}
            aria-label={dict.searchTransactions}
            className="min-h-12 w-full rounded border border-light-outline bg-light-surface pl-12 pr-gutter-md py-gutter-sm font-body text-body-lg text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary"
          />
        </div>

        {recentTransactions.length === 0 ? (
          <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-xl text-center font-body text-body-lg text-light-on-surface-variant">
            {dict.noTransactionsYet}
          </div>
        ) : (
          <div className="rounded-md border border-light-outline-variant bg-light-surface divide-y divide-light-outline-variant">
            {recentTransactions.map((tx) => (
              <div
                key={tx.id}
                className="px-gutter-lg py-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
              >
                <div className="flex items-start gap-gutter-md">
                  <span
                    className={`material-symbols-outlined text-title-lg mt-1 ${
                      tx.kind === 'payment' ? 'text-success' : 'text-light-primary'
                    }`}
                    aria-hidden="true"
                  >
                    {tx.kind === 'payment' ? 'arrow_downward' : 'electric_bolt'}
                  </span>
                  <div>
                    <p className="font-body text-title-md text-light-on-surface">{tx.title}</p>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      {tx.subtitle} • {formatDateDisplay(tx.date, lang)}
                    </p>
                  </div>
                </div>
                <p
                  className={`font-mono text-mono-md tabular-nums ${
                    tx.kind === 'payment' ? 'text-success' : 'text-light-on-surface'
                  }`}
                >
                  {tx.kind === 'payment' ? '+' : '−'}
                  {formatCurrency(tx.amountPaise, lang)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
