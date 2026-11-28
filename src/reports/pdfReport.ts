import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  allocatePaymentsByDue,
  buildMonthlyDueId,
  calculateOutstandingForDue,
  calculatePaymentStatus,
  calculatePeriodSummary,
} from '../accounting/engine';
import type {
  BuildingSettings,
  ExpenseRecord,
  LanguageCode,
  MonthlyDue,
  PaymentRecord,
  Resident,
} from '../types';
import { formatPlainAmount } from '../utils/format';
import { MONTH_NAMES, t, translateStatus } from '../utils/i18n';

export interface MonthlyReportInput {
  settings: BuildingSettings;
  residents: Resident[];
  dues: MonthlyDue[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  year: number;
  month: number;
  lang: LanguageCode;
  includeExpenses?: boolean;
  download?: boolean;
}

export function generateMonthlyPdf(input: MonthlyReportInput): jsPDF {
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

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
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

  doc.setFontSize(18);
  doc.setTextColor(0, 40, 142);
  doc.text(heading, 14, 18);

  doc.setFontSize(12);
  doc.setTextColor(26, 27, 34);
  doc.text(`${dict.recordsTitle}: ${monthLabel} ${year}`, 14, 26);

  const visibleColumns = [...settings.columns]
    .filter((c) => c.visible)
    .sort((a, b) => a.order - b.order);

  const dueMap = new Map<string, MonthlyDue>();
  for (const d of dues) {
    if (d.year === year && d.month === month) {
      dueMap.set(d.id, d);
    }
  }

  const periodPayments = payments.filter(
    (p) => p.status !== 'reversed' && p.year === year && p.month === month
  );
  const allocatedByDue = allocatePaymentsByDue(periodPayments);

  const head = [visibleColumns.map((c) => c.label)];
  const body: string[][] = [];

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
    const statusSymbol = status === 'PAID' ? '✓' : status === 'PARTIAL' ? '~' : '✗';

    totalDuePaise += duePaise;
    totalPaidPaise += paidPaise;
    totalOutstandingPaise += outstandingPaise;

    const row = visibleColumns.map((col) => {
      if (col.kind === 'resident' || col.kind === 'flat') {
        return resident.flatNumber
          ? `${resident.residentName} (${resident.flatNumber})`
          : resident.residentName;
      }
      if (col.kind === 'due') {
        return `Rs. ${formatPlainAmount(duePaise)}`;
      }
      if (col.kind === 'paid') {
        return `Rs. ${formatPlainAmount(paidPaise)}`;
      }
      if (col.kind === 'outstanding') {
        return `Rs. ${formatPlainAmount(outstandingPaise)}`;
      }
      if (col.kind === 'status') {
        return `${statusSymbol} ${translateStatus(status, lang)}`;
      }
      return due?.customValues?.[col.id] ?? resident.customValues?.[col.id] ?? '';
    });

    body.push(row);
  }

  if (body.length === 0) {
    body.push(visibleColumns.map((_, idx) => (idx === 0 ? dict.noFlatsYet : '')));
  } else {
    const totalsRow = visibleColumns.map((col, idx) => {
      if (idx === 0) return 'Total';
      if (col.kind === 'due') return `Rs. ${formatPlainAmount(totalDuePaise)}`;
      if (col.kind === 'paid') return `Rs. ${formatPlainAmount(totalPaidPaise)}`;
      if (col.kind === 'outstanding') return `Rs. ${formatPlainAmount(totalOutstandingPaise)}`;
      return '';
    });
    body.push(totalsRow);
  }

  autoTable(doc, {
    startY: 32,
    head,
    body,
    showHead: 'everyPage',
    theme: 'grid',
    styles: {
      fontSize: 10,
      cellPadding: 3,
      textColor: [26, 27, 34],
    },
    headStyles: {
      fillColor: [244, 242, 252],
      textColor: [0, 40, 142],
      fontStyle: 'bold',
    },
    margin: { left: 14, right: 14 },
  });

  const finalY =
    (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 45;
  let summaryY = finalY + 10;
  if (summaryY > 260) {
    doc.addPage();
    summaryY = 20;
  }

  doc.setFontSize(12);
  doc.setTextColor(0, 40, 142);
  doc.text('Financial Summary', 14, summaryY);

  doc.setFontSize(10);
  doc.setTextColor(26, 27, 34);
  doc.text(
    `${dict.cardCollected}: Rs. ${formatPlainAmount(summary.totalCollectedPaise)}`,
    14,
    summaryY + 7
  );
  if (includeExpenses) {
    doc.text(
      `Total Electricity Expenditure: Rs. ${formatPlainAmount(summary.totalExpensesPaise)}`,
      14,
      summaryY + 13
    );
  }
  doc.text(
    `${dict.cardBalance}: Rs. ${formatPlainAmount(summary.availableBalancePaise)}`,
    14,
    summaryY + (includeExpenses ? 19 : 13)
  );

  if (download) {
    const fileMonth = String(month + 1).padStart(2, '0');
    doc.save(`FlatLedger_${year}-${fileMonth}.pdf`);
  }

  return doc;
}
