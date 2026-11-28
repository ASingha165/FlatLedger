import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { generateMonthlyExcel } from '../src/reports/excelReport';
import { generateMonthlyPdf } from '../src/reports/pdfReport';
import { DEFAULT_SETTINGS } from '../src/services/ledgerService';
import type { BuildingSettings, Flat, MonthlyDue, PaymentRecord } from '../src/types';

describe('PDF and Excel Reports', () => {
  it('generates PDF and Excel cleanly for empty records', () => {
    const pdf = generateMonthlyPdf({
      settings: DEFAULT_SETTINGS,
      flats: [],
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
      flats: [],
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

  it('preserves custom columns, accurate totals, and spans multiple PDF pages for large flat lists', () => {
    const customSettings: BuildingSettings = {
      ...DEFAULT_SETTINGS,
      buildingHeading: 'Test Residency',
      openingBalancePaise: 100000,
      columns: [
        ...DEFAULT_SETTINGS.columns,
        {
          id: 'col_note',
          label: 'Meter Note',
          order: 4,
          visible: true,
          kind: 'custom',
        },
      ],
    };

    const flats: Flat[] = Array.from({ length: 40 }, (_, i) => ({
      id: `f_${i + 1}`,
      flatNumber: `Unit-${i + 1}`,
      flatName: '',
      active: true,
      customValues: { col_note: `N-${i + 1}` },
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }));

    const dues: MonthlyDue[] = flats.map((f) => ({
      id: `2026-05_${f.id}`,
      flatId: f.id,
      year: 2026,
      month: 4,
      dueAmountPaise: 100000,
      paidAmountPaise: 100000,
      createdAt: '2026-05-01',
      updatedAt: '2026-05-01',
    }));

    const payments: PaymentRecord[] = flats.map((f, idx) => ({
      id: `p_${idx}`,
      dueId: `2026-05_${f.id}`,
      flatId: f.id,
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
      flats,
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
      flats,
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
    expect(rows[3]).toContain('Meter Note');
    // 40 flats * 1000 rupees = 40000
    const totalsRow = rows.find((r) => r[0] === 'Total');
    expect(totalsRow).toContain(40000);
  });
});
