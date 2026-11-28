import type {
  ExpenseRecord,
  MonthlyDue,
  PaymentRecord,
  PaymentStatus,
} from '../types';

export const MIN_SUPPORTED_YEAR = 2023;

/**
 * Converts a rupee amount (number or numeric string) into integer paise.
 * Throws if the input is not a valid finite number.
 */
export function rupeesToPaise(rupees: number | string): number {
  const num = typeof rupees === 'string' ? Number(rupees.trim()) : rupees;
  if (!Number.isFinite(num)) {
    throw new Error('Invalid monetary amount');
  }
  return Math.round(num * 100);
}

/**
 * Converts integer paise to rupees (2 decimal places).
 */
export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

/**
 * Validates that an integer paise amount is strictly positive (for payments/expenses)
 * or non-negative (for dues/opening balance).
 */
export function validatePaiseAmount(
  paise: number,
  options: { allowZero?: boolean } = {}
): { valid: boolean; error?: string } {
  if (!Number.isInteger(paise)) {
    return { valid: false, error: 'Amount must be a whole number of paise' };
  }
  if (options.allowZero ? paise < 0 : paise <= 0) {
    return {
      valid: false,
      error: options.allowZero
        ? 'Amount cannot be negative'
        : 'Amount must be greater than zero',
    };
  }
  return { valid: true };
}

/**
 * Deterministic MonthlyDue document ID to prevent duplicate monthly dues.
 */
export function buildMonthlyDueId(year: number, month: number, residentId: string): string {
  const mm = String(month + 1).padStart(2, '0');
  return `${year}-${mm}_${residentId}`;
}

/**
 * Determines payment status from due and allocated paid amounts in paise.
 */
export function calculatePaymentStatus(
  dueAmountPaise: number,
  allocatedPaidPaise: number
): PaymentStatus {
  if (allocatedPaidPaise <= 0) {
    return 'UNPAID';
  }
  if (dueAmountPaise <= 0 || allocatedPaidPaise >= dueAmountPaise) {
    return 'PAID';
  }
  return 'PARTIAL';
}

/**
 * Computes outstanding maintenance for a due, clamped at 0 so overpayments
 * never produce a negative outstanding balance.
 */
export function calculateOutstandingForDue(
  dueAmountPaise: number,
  allocatedPaidPaise: number
): number {
  return Math.max(0, dueAmountPaise - Math.max(0, allocatedPaidPaise));
}

/**
 * Sums active (non-reversed) payments. Avoids double-counting by excluding
 * records marked 'reversed'. Negative adjustment records with status 'active'
 * reduce the total.
 */
export function sumMaintenancePayments(payments: PaymentRecord[]): number {
  return payments.reduce((sum, p) => {
    if (p.status === 'reversed') return sum;
    return sum + p.amountPaise;
  }, 0);
}

/**
 * Sums active (non-reversed) expenses.
 */
export function sumExpenses(expenses: ExpenseRecord[]): number {
  return expenses.reduce((sum, e) => {
    if (e.status === 'reversed') return sum;
    return sum + e.amountPaise;
  }, 0);
}

/**
 * Allocates active payments to each MonthlyDue by `dueId`, returning a map of
 * dueId -> allocatedPaidPaise. Distinguishes paymentDate from allocated (year, month).
 */
export function allocatePaymentsByDue(
  payments: PaymentRecord[]
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const p of payments) {
    if (p.status === 'reversed') continue;
    map[p.dueId] = (map[p.dueId] ?? 0) + p.amountPaise;
  }
  return map;
}

/**
 * Checks whether a (year, month) pair falls within the selected reporting period.
 */
export function isWithinPeriod(
  recordYear: number,
  recordMonth: number,
  selectedYear: number,
  selectedMonth: number | 'all'
): boolean {
  if (recordYear !== selectedYear) return false;
  if (selectedMonth === 'all') return true;
  return recordMonth === selectedMonth;
}

/**
 * Checks whether a (year, month) pair is strictly before the selected period
 * (used for carry-forward balance calculation).
 */
export function isBeforePeriod(
  recordYear: number,
  recordMonth: number,
  selectedYear: number,
  selectedMonth: number | 'all'
): boolean {
  if (recordYear < selectedYear) return true;
  if (recordYear > selectedYear) return false;
  if (selectedMonth === 'all') return false;
  return recordMonth < selectedMonth;
}

export interface PeriodAccountingSummary {
  openingBalancePaise: number;
  carryForwardOpeningPaise: number;
  totalCollectedPaise: number;
  totalExpensesPaise: number;
  availableBalancePaise: number;
  totalDuePaise: number;
  totalAllocatedToDuesPaise: number;
  outstandingMaintenancePaise: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
}

/**
 * Computes all accounting figures for a selected year and month (or 'all' months in year).
 * Carry-forward balance includes all active collections and expenses strictly prior
 * to the selected period, starting from `openingBalancePaise`.
 */
export function calculatePeriodSummary(params: {
  openingBalancePaise: number;
  dues: MonthlyDue[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  selectedYear: number;
  selectedMonth: number | 'all';
}): PeriodAccountingSummary {
  const {
    openingBalancePaise,
    dues,
    payments,
    expenses,
    selectedYear,
    selectedMonth,
  } = params;

  const priorPayments = payments.filter((p) =>
    isBeforePeriod(p.year, p.month, selectedYear, selectedMonth)
  );
  const priorExpenses = expenses.filter((e) =>
    isBeforePeriod(e.billingYear, e.billingMonth, selectedYear, selectedMonth)
  );

  const carryForwardOpeningPaise =
    openingBalancePaise +
    sumMaintenancePayments(priorPayments) -
    sumExpenses(priorExpenses);

  const periodPayments = payments.filter((p) =>
    isWithinPeriod(p.year, p.month, selectedYear, selectedMonth)
  );
  const periodExpenses = expenses.filter((e) =>
    isWithinPeriod(e.billingYear, e.billingMonth, selectedYear, selectedMonth)
  );
  const periodDues = dues.filter((d) =>
    isWithinPeriod(d.year, d.month, selectedYear, selectedMonth)
  );

  const totalCollectedPaise = sumMaintenancePayments(periodPayments);
  const totalExpensesPaise = sumExpenses(periodExpenses);
  const availableBalancePaise =
    carryForwardOpeningPaise + totalCollectedPaise - totalExpensesPaise;

  const allocatedByDue = allocatePaymentsByDue(periodPayments);

  let totalDuePaise = 0;
  let totalAllocatedToDuesPaise = 0;
  let outstandingMaintenancePaise = 0;
  let paidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;

  for (const due of periodDues) {
    const allocated = allocatedByDue[due.id] ?? due.paidAmountPaise ?? 0;
    totalDuePaise += due.dueAmountPaise;
    totalAllocatedToDuesPaise += allocated;
    outstandingMaintenancePaise += calculateOutstandingForDue(
      due.dueAmountPaise,
      allocated
    );
    const status = calculatePaymentStatus(due.dueAmountPaise, allocated);
    if (status === 'PAID') paidCount += 1;
    else if (status === 'PARTIAL') partialCount += 1;
    else unpaidCount += 1;
  }

  return {
    openingBalancePaise,
    carryForwardOpeningPaise,
    totalCollectedPaise,
    totalExpensesPaise,
    availableBalancePaise,
    totalDuePaise,
    totalAllocatedToDuesPaise,
    outstandingMaintenancePaise,
    paidCount,
    partialCount,
    unpaidCount,
  };
}

/**
 * Generates available years from startingYear (min 2023) up to currentYear.
 */
export function getAvailableYears(
  startingYear: number,
  currentYear: number = new Date().getFullYear()
): number[] {
  const start = Math.max(MIN_SUPPORTED_YEAR, startingYear);
  const end = Math.max(start, currentYear);
  const years: number[] = [];
  for (let y = start; y <= end; y += 1) {
    years.push(y);
  }
  return years;
}
