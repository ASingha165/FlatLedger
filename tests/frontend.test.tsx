import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { DashboardPage } from '../src/pages/DashboardPage';
import { ExpensesPage } from '../src/pages/ExpensesPage';
import { MonthlyRecordsPage } from '../src/pages/MonthlyRecordsPage';
import { SettingsPage } from '../src/pages/SettingsPage';
import { DEFAULT_SETTINGS } from '../src/services/ledgerService';

const mockLedgerValue = {
  buildingId: 'default-building',
  firebaseReady: true,
  user: null,
  member: null,
  role: 'resident' as const,
  isAdmin: false,
  authLoading: false,
  dataLoading: false,
  dataError: null,
  isOnline: true,
  saveState: 'idle' as const,
  saveMessage: null,
  setSaveFeedback: vi.fn(),
  lang: 'en' as const,
  setLang: vi.fn(),
  settings: DEFAULT_SETTINGS,
  flats: [],
  dues: [],
  payments: [],
  expenses: [],
  auditLogs: [],
  signIn: vi.fn(),
  signOutUser: vi.fn(),
};

vi.mock('../src/hooks/useLedger', () => ({
  useLedger: () => mockLedgerValue,
}));

describe('Frontend Pages (Empty & Role-Based States)', () => {
  it('renders Dashboard with zeroed empty states and no fictional data', () => {
    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );
    expect(screen.getByText('Building Summary')).toBeInTheDocument();
    expect(screen.getByText('Total Maintenance Collected')).toBeInTheDocument();
    expect(screen.getByText('Total Expenses')).toBeInTheDocument();
    expect(screen.getByText('Available Balance')).toBeInTheDocument();
    expect(screen.getByText('Outstanding Maintenance')).toBeInTheDocument();
    expect(screen.getByText('No payments recorded yet')).toBeInTheDocument();
    expect(screen.getByText('No expenses recorded yet')).toBeInTheDocument();
  });

  it('renders Monthly Records in resident read-only mode without admin buttons', () => {
    render(
      <MemoryRouter>
        <MonthlyRecordsPage />
      </MemoryRouter>
    );
    expect(screen.getByText('Monthly Records')).toBeInTheDocument();
    expect(screen.queryByText('Add Flat')).not.toBeInTheDocument();
    expect(screen.queryByText('Record Payment')).not.toBeInTheDocument();
    expect(screen.getByText(/No flats have been added yet/i)).toBeInTheDocument();
  });

  it('renders Expenses in resident read-only mode', () => {
    render(
      <MemoryRouter>
        <ExpensesPage />
      </MemoryRouter>
    );
    expect(screen.getByText('Expenses')).toBeInTheDocument();
    expect(screen.getByText(/Resident \(Read-Only\) mode/i)).toBeInTheDocument();
  });

  it('renders Settings locked for non-admin users', () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    );
    expect(screen.getByText('Administrator Settings')).toBeInTheDocument();
    expect(
      screen.getByText(/Settings can only be changed by an Administrator/i)
    ).toBeInTheDocument();
  });
});
