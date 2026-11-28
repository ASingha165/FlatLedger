import * as XLSX from 'xlsx';
import {
  allocatePaymentsByDue,
  buildMonthlyDueId,
  calculateOutstandingForDue,
  calculatePaymentStatus,
  calculatePeriodSummary,
  paiseToRupees,
} from '../accounting/engine';
import type { MonthlyReportInput } from './pdfReport';
import { MONTH_NAMES, t, translateStatus } from '../utils/i18n';

export function generateMonthlyExcel(input: MonthlyReportInput): XLSX.WorkBook {
  const {
    settings,
    residents,
    dues,
    payments,
    expenses,
    year,
    month,
    lang,
    includeExpenses = true,
    download = true,
  } = input;

  const dict = t(lang);
  const monthLabel = MONTH_NAMES[lang][month] ?? MONTH_NAMES.en[month];
  const heading = settings.buildingHeading.trim() || dict.appTitle;

  const summary = calculatePeriodSummary({
    openingBalancePaise: settings.openingBalancePaise,
    dues,
    payments,
    expenses,
    selectedYear: year,
    selectedMonth: month,
  });

  const visibleColumns = [...settings.columns]
    .filter((c) => c.visible)
    .sort((a, b) => a.order - b.order);

  const dueMap = new Map<string, (typeof dues)[number]>();
  for (const d of dues) {
    if (d.year === year && d.month === month) {
      dueMap.set(d.id, d);
    }
  }

  const periodPayments = payments.filter(
    (p) => p.status !== 'reversed' && p.year === year && p.month === month
  );
  const allocatedByDue = allocatePaymentsByDue(periodPayments);

  const rows: Array<Array<string | number>> = [
    [heading],
    [`${dict.recordsTitle}: ${monthLabel} ${year}`],
    [],
    visibleColumns.map((c) => c.label),
  ];

  let totalDuePaise = 0;
  let totalPaidPaise = 0;
  let totalOutstandingPaise = 0;

  for (const resident of residents) {
    const dueId = buildMonthlyDueId(year, month, resident.id);
    const due = dueMap.get(dueId);
    if (!resident.active && !due) continue;

    const duePaise = due?.dueAmountPaise ?? 0;
    const paidPaise = allocatedByDue[dueId] ?? due?.paidAmountPaise ?? 0;
    const outstandingPaise = calculateOutstandingForDue(duePaise, paidPaise);
    const status = calculatePaymentStatus(duePaise, paidPaise);

    totalDuePaise += duePaise;
    totalPaidPaise += paidPaise;
    totalOutstandingPaise += outstandingPaise;

    const row = visibleColumns.map((col): string | number => {
      if (col.kind === 'resident' || col.kind === 'flat') {
        return resident.flatNumber
          ? `${resident.residentName} (${resident.flatNumber})`
          : resident.residentName;
      }
      if (col.kind === 'due') {
        return paiseToRupees(duePaise);
      }
      if (col.kind === 'paid') {
        return paiseToRupees(paidPaise);
      }
      if (col.kind === 'outstanding') {
        return paiseToRupees(outstandingPaise);
      }
      if (col.kind === 'status') {
        return translateStatus(status, lang);
      }
      return due?.customValues?.[col.id] ?? resident.customValues?.[col.id] ?? '';
    });

    rows.push(row);
  }

  rows.push(
    visibleColumns.map((col, idx): string | number => {
      if (idx === 0) return 'Total';
      if (col.kind === 'due') return paiseToRupees(totalDuePaise);
      if (col.kind === 'paid') return paiseToRupees(totalPaidPaise);
      if (col.kind === 'outstanding') return paiseToRupees(totalOutstandingPaise);
      return '';
    })
  );

  rows.push([]);
  rows.push([dict.cardCollected, paiseToRupees(summary.totalCollectedPaise)]);
  if (includeExpenses) {
    rows.push(['Total Electricity Expenditure', paiseToRupees(summary.totalExpensesPaise)]);
  }
  rows.push([dict.cardBalance, paiseToRupees(summary.availableBalancePaise)]);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = visibleColumns.map(() => ({ wch: 22 }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `${monthLabel.slice(0, 12)} ${year}`);

  if (download) {
    const fileMonth = String(month + 1).padStart(2, '0');
    XLSX.writeFile(wb, `FlatLedger_${year}-${fileMonth}.xlsx`);
  }

  return wb;
}
