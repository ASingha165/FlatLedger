import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { generateMonthlyExcel } from '../src/reports/excelReport';
import { generateMonthlyPdf } from '../src/reports/pdfReport';
import { DEFAULT_SETTINGS } from '../src/services/ledgerService';
import type { BuildingSettings, MonthlyDue, PaymentRecord, Resident } from '../src/types';

describe('PDF and Excel Reports (Resident-Based)', () => {
  it('generates PDF and Excel cleanly for empty resident records', () => {
    const pdf = generateMonthlyPdf({
      settings: DEFAULT_SETTINGS,
      residents: [],
      dues: [],
      payments: [],
      expenses: [],
      year: 2026,
      month: 10,
      lang: 'en',
      download: false,
    });
    expect(pdf.getNumberOfPages()).toBe(1);

    const wb = generateMonthlyExcel({
      settings: DEFAULT_SETTINGS,
      residents: [],
      dues: [],
      payments: [],
      expenses: [],
      year: 2026,
      month: 10,
      lang: 'en',
      download: false,
    });
    expect(wb.SheetNames.length).toBe(1);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], {
      header: 1,
    });
    expect(rows[0]).toEqual(['FlatLedger']);
  });

  it('preserves custom columns, resident names, outstanding balances, and multi-page PDF', () => {
    const customSettings: BuildingSettings = {
      ...DEFAULT_SETTINGS,
      buildingHeading: 'Test Residency',
      openingBalancePaise: 100000,
      columns: [
        ...DEFAULT_SETTINGS.columns,
        {
          id: 'col_note',
          label: 'Meter Note',
          order: 5,
          visible: true,
          kind: 'custom',
        },
      ],
    };

    const residents: Resident[] = Array.from({ length: 40 }, (_, i) => ({
      id: `r_${i + 1}`,
      residentName: `Resident ${i + 1}`,
      flatNumber: i < 2 ? 'Shared-101' : `Unit-${i + 1}`,
      active: true,
      customValues: { col_note: `N-${i + 1}` },
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }));

    const dues: MonthlyDue[] = residents.map((r) => ({
      id: `2026-05_${r.id}`,
      residentId: r.id,
      year: 2026,
      month: 4,
      dueAmountPaise: 100000,
      paidAmountPaise: 100000,
      createdAt: '2026-05-01',
      updatedAt: '2026-05-01',
    }));

    const payments: PaymentRecord[] = residents.map((r, idx) => ({
      id: `p_${idx}`,
      dueId: `2026-05_${r.id}`,
      residentId: r.id,
      year: 2026,
      month: 4,
      amountPaise: 100000,
      paymentDate: '2026-05-05',
      remarks: '',
      status: 'active',
      createdAt: '2026-05-05',
      createdBy: 'admin',
    }));

    const pdf = generateMonthlyPdf({
      settings: customSettings,
      residents,
      dues,
      payments,
      expenses: [],
      year: 2026,
      month: 4,
      lang: 'en',
      download: false,
    });
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);

    const wb = generateMonthlyExcel({
      settings: customSettings,
      residents,
      dues,
      payments,
      expenses: [],
      year: 2026,
      month: 4,
      lang: 'en',
      download: false,
    });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Array<string | number>>(sheet, { header: 1 });
    expect(rows[0]).toEqual(['Test Residency']);
    expect(rows[3]).toContain('Resident Name');
    expect(rows[3]).toContain('Outstanding Amount');
    expect(rows[3]).toContain('Meter Note');
    const totalsRow = rows.find((r) => r[0] === 'Total');
    expect(totalsRow).toContain(40000);
  });
});
