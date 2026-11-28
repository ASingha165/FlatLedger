import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminPinModal } from '../src/components/AdminPinModal';
import { AdminSecurityPage } from '../src/pages/AdminSecurityPage';
import { DashboardPage } from '../src/pages/DashboardPage';
import { ExpensesPage } from '../src/pages/ExpensesPage';
import { MonthlyRecordsPage } from '../src/pages/MonthlyRecordsPage';
import { SettingsPage } from '../src/pages/SettingsPage';
import { DEFAULT_SETTINGS } from '../src/services/ledgerService';

const mockLedgerValue = {
  buildingId: 'default-building',
  firebaseReady: true,
  workerPinMode: false,
  user: null as { uid: string; email: string | null } | null,
  member: null,
  role: 'resident' as const,
  isAdmin: false,
  adminUnlocked: false,
  dataLoading: false,
  dataError: null,
  isOnline: true,
  saveState: 'idle' as const,
  saveMessage: null,
  setSaveFeedback: vi.fn(),
  lang: 'en' as const,
  setLang: vi.fn(),
  settings: DEFAULT_SETTINGS,
  residents: [],
  legacyFlats: [],
  dues: [],
  payments: [],
  expenses: [],
  auditLogs: [],
  unlockWithPin: vi.fn(),
  unlockAdmin: vi.fn(),
  lockAdmin: vi.fn(),
  changeAdminPin: vi.fn(),
  requestPinRecovery: vi.fn(),
  confirmPinRecovery: vi.fn(),
  changeAdminPassword: vi.fn(),
  sendAdminRecoveryEmail: vi.fn(),
};

vi.mock('../src/hooks/useLedger', () => ({
  useLedger: () => mockLedgerValue,
}));

describe('Frontend Pages (Public Read-Only & Admin Security)', () => {
  beforeEach(() => {
    mockLedgerValue.workerPinMode = false;
    mockLedgerValue.isAdmin = false;
    mockLedgerValue.adminUnlocked = false;
    mockLedgerValue.user = null;
    vi.clearAllMocks();
  });

  it('renders Dashboard immediately without login and with zero fictional data', () => {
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

  it('renders Monthly Records in public read-only mode without admin buttons', () => {
    render(
      <MemoryRouter>
        <MonthlyRecordsPage />
      </MemoryRouter>
    );
    expect(screen.getByText('Monthly Records')).toBeInTheDocument();
    expect(screen.queryByText('Add Resident')).not.toBeInTheDocument();
    expect(screen.queryByText('Record Payment')).not.toBeInTheDocument();
    expect(screen.getByText(/No residents have been added yet/i)).toBeInTheDocument();
  });

  it('renders Expenses in public read-only mode', () => {
    render(
      <MemoryRouter>
        <ExpensesPage />
      </MemoryRouter>
    );
    expect(screen.getByText('Expenses')).toBeInTheDocument();
    expect(screen.getByText(/Resident \(Read-Only\) mode/i)).toBeInTheDocument();
  });

  it('renders Settings locked for non-admin visitors', () => {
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

  it('renders /admin/security with three options and handles recovery email without exposing admin details', async () => {
    mockLedgerValue.sendAdminRecoveryEmail.mockResolvedValueOnce(undefined);
    render(
      <MemoryRouter>
        <AdminSecurityPage />
      </MemoryRouter>
    );
    expect(screen.getByText('Admin Security')).toBeInTheDocument();
    expect(screen.getByText('1. Change Admin Passkey')).toBeInTheDocument();
    expect(screen.getByText('2. Forgot Passkey / Recover Access')).toBeInTheDocument();
    expect(screen.getByText('3. Lock Admin Mode')).toBeInTheDocument();

    const emailInput = screen.getByLabelText('Registered recovery email');
    fireEvent.change(emailInput, { target: { value: 'owner@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send Recovery Email' }));

    await waitFor(() => {
      expect(mockLedgerValue.sendAdminRecoveryEmail).toHaveBeenCalledWith(
        'owner@example.com'
      );
    });
  });

  it('validates confirmation mismatch and calls changeAdminPassword when authenticated as admin', async () => {
    mockLedgerValue.isAdmin = true;
    mockLedgerValue.adminUnlocked = true;
    mockLedgerValue.user = { uid: 'admin1', email: 'owner@example.com' };
    mockLedgerValue.changeAdminPassword.mockResolvedValueOnce(undefined);

    render(
      <MemoryRouter>
        <AdminSecurityPage />
      </MemoryRouter>
    );

    const currentInput = screen.getByPlaceholderText('Enter current passkey');
    const newInput = screen.getByPlaceholderText('Enter new passkey');
    const confirmInput = screen.getByPlaceholderText('Re-enter new passkey');

    fireEvent.change(currentInput, { target: { value: 'oldpass123' } });
    fireEvent.change(newInput, { target: { value: 'newpass123' } });
    fireEvent.change(confirmInput, { target: { value: 'mismatch123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update Passkey' }));

    expect(
      await screen.findByText('New passkey and confirmation do not match.')
    ).toBeInTheDocument();
    expect(mockLedgerValue.changeAdminPassword).not.toHaveBeenCalled();

    fireEvent.change(confirmInput, { target: { value: 'newpass123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update Passkey' }));

    await waitFor(() => {
      expect(mockLedgerValue.changeAdminPassword).toHaveBeenCalledWith(
        'oldpass123',
        'newpass123'
      );
    });
  });

  it('renders 6-digit PIN modal and /admin/security PIN recovery in Worker PIN mode', async () => {
    mockLedgerValue.workerPinMode = true;
    mockLedgerValue.unlockWithPin.mockResolvedValueOnce(undefined);
    mockLedgerValue.confirmPinRecovery.mockResolvedValueOnce(undefined);

    render(
      <MemoryRouter initialEntries={['/admin/security?recoveryToken=tok123']}>
        <AdminPinModal open onClose={vi.fn()} />
        <AdminSecurityPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Forgot PIN?')).toBeInTheDocument();
    const pinInput = screen.getAllByLabelText('Enter 6-digit PIN')[0];
    fireEvent.change(pinInput, { target: { value: '123456' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Unlock Admin Mode' })[0]);

    await waitFor(() => {
      expect(mockLedgerValue.unlockWithPin).toHaveBeenCalledWith('123456');
    });

    const newPinInput = screen.getByLabelText('New 6-digit PIN');
    const confirmPinInput = screen.getByLabelText('Confirm PIN');
    fireEvent.change(newPinInput, { target: { value: '654321' } });
    fireEvent.change(confirmPinInput, { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reset PIN' }));

    await waitFor(() => {
      expect(mockLedgerValue.confirmPinRecovery).toHaveBeenCalledWith('tok123', '654321');
    });
  });
});
