import { describe, expect, it } from 'vitest';
import {
  buildMonthlyDueId,
  calculateOutstandingForDue,
  calculatePaymentStatus,
  calculatePeriodSummary,
  getAvailableYears,
  paiseToRupees,
  rupeesToPaise,
  validatePaiseAmount,
} from '../src/accounting/engine';
import type { ExpenseRecord, MonthlyDue, PaymentRecord } from '../src/types';

describe('Accounting Engine', () => {
  it('converts rupees to integer paise and back accurately', () => {
    expect(rupeesToPaise(1500)).toBe(150000);
    expect(rupeesToPaise('2450.75')).toBe(245075);
    expect(paiseToRupees(245075)).toBe(2450.75);
    expect(() => rupeesToPaise('abc')).toThrow();
  });

  it('validates positive and non-negative integer paise amounts', () => {
    expect(validatePaiseAmount(100).valid).toBe(true);
    expect(validatePaiseAmount(0).valid).toBe(false);
    expect(validatePaiseAmount(0, { allowZero: true }).valid).toBe(true);
    expect(validatePaiseAmount(-50, { allowZero: true }).valid).toBe(false);
    expect(validatePaiseAmount(10.5).valid).toBe(false);
  });

  it('builds deterministic MonthlyDue IDs', () => {
    expect(buildMonthlyDueId(2023, 0, 'flat_1')).toBe('2023-01_flat_1');
    expect(buildMonthlyDueId(2026, 10, 'flat_2')).toBe('2026-11_flat_2');
  });

  it('computes payment status for PAID, PARTIAL, UNPAID, and overpayments', () => {
    expect(calculatePaymentStatus(100000, 0)).toBe('UNPAID');
    expect(calculatePaymentStatus(100000, 50000)).toBe('PARTIAL');
    expect(calculatePaymentStatus(100000, 100000)).toBe('PAID');
    expect(calculatePaymentStatus(100000, 120000)).toBe('PAID');
  });

  it('never returns negative outstanding maintenance on overpayment', () => {
    expect(calculateOutstandingForDue(100000, 40000)).toBe(60000);
    expect(calculateOutstandingForDue(100000, 150000)).toBe(0);
  });

  it('calculates period totals, multiple payments, reversals, expenses, and carry-forward balance', () => {
    const dues: MonthlyDue[] = [
      {
        id: '2026-01_f1',
        flatId: 'f1',
        year: 2026,
        month: 0,
        dueAmountPaise: 200000,
        paidAmountPaise: 200000,
        createdAt: '2026-01-01',
        updatedAt: '2026-01-05',
      },
      {
        id: '2026-02_f1',
        flatId: 'f1',
        year: 2026,
        month: 1,
        dueAmountPaise: 200000,
        paidAmountPaise: 150000,
        createdAt: '2026-02-01',
        updatedAt: '2026-02-10',
      },
      {
        id: '2026-02_f2',
        flatId: 'f2',
        year: 2026,
        month: 1,
        dueAmountPaise: 200000,
        paidAmountPaise: 0,
        createdAt: '2026-02-01',
        updatedAt: '2026-02-01',
      },
    ];

    const payments: PaymentRecord[] = [
      {
        id: 'p1',
        dueId: '2026-01_f1',
        flatId: 'f1',
        year: 2026,
        month: 0,
        amountPaise: 200000,
        paymentDate: '2026-01-05',
        remarks: '',
        status: 'active',
        createdAt: '2026-01-05',
        createdBy: 'admin',
      },
      {
        id: 'p2',
        dueId: '2026-02_f1',
        flatId: 'f1',
        year: 2026,
        month: 1,
        amountPaise: 100000,
        paymentDate: '2026-02-03',
        remarks: 'Part 1',
        status: 'active',
        createdAt: '2026-02-03',
        createdBy: 'admin',
      },
      {
        id: 'p3',
        dueId: '2026-02_f1',
        flatId: 'f1',
        year: 2026,
        month: 1,
        amountPaise: 50000,
        paymentDate: '2026-03-01', // Paid in March, allocated to Feb!
        remarks: 'Part 2',
        status: 'active',
        createdAt: '2026-02-10',
        createdBy: 'admin',
      },
      {
        id: 'p4_rev',
        dueId: '2026-02_f2',
        flatId: 'f2',
        year: 2026,
        month: 1,
        amountPaise: 200000,
        paymentDate: '2026-02-11',
        remarks: 'Mistake',
        status: 'reversed',
        createdAt: '2026-02-11',
        createdBy: 'admin',
      },
    ];

    const expenses: ExpenseRecord[] = [
      {
        id: 'e1',
        category: 'Electricity Bill',
        amountPaise: 50000,
        billingYear: 2026,
        billingMonth: 0,
        paymentDate: '2026-01-20',
        remarks: 'Jan bill',
        status: 'active',
        createdAt: '2026-01-20',
        updatedAt: '2026-01-20',
        createdBy: 'admin',
      },
      {
        id: 'e2',
        category: 'Electricity Bill',
        amountPaise: 75000,
        billingYear: 2026,
        billingMonth: 1,
        paymentDate: '2026-02-20',
        remarks: 'Feb bill',
        status: 'active',
        createdAt: '2026-02-20',
        updatedAt: '2026-02-20',
        createdBy: 'admin',
      },
    ];

    const febSummary = calculatePeriodSummary({
      openingBalancePaise: 500000,
      dues,
      payments,
      expenses,
      selectedYear: 2026,
      selectedMonth: 1,
    });

    // Carry-forward from Jan: 500000 + 200000 - 50000 = 650000
    expect(febSummary.carryForwardOpeningPaise).toBe(650000);
    // Feb collected: 100000 + 50000 = 150000 (reversed p4 excluded)
    expect(febSummary.totalCollectedPaise).toBe(150000);
    // Feb expenses: 75000
    expect(febSummary.totalExpensesPaise).toBe(75000);
    // Available balance: 650000 + 150000 - 75000 = 725000
    expect(febSummary.availableBalancePaise).toBe(725000);
    // Outstanding: (200000 - 150000) + (200000 - 0) = 250000
    expect(febSummary.outstandingMaintenancePaise).toBe(250000);
    expect(febSummary.partialCount).toBe(1);
    expect(febSummary.unpaidCount).toBe(1);
  });

  it('generates years starting from 2023 onward', () => {
    expect(getAvailableYears(2020, 2026)).toEqual([2023, 2024, 2025, 2026]);
    expect(getAvailableYears(2024, 2026)).toEqual([2024, 2025, 2026]);
  });
});
