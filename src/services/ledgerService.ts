import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  type Unsubscribe,
} from 'firebase/firestore';
import { MIN_SUPPORTED_YEAR, validatePaiseAmount } from '../accounting/engine';
import { db } from '../firebase/config';
import type {
  BuildingSettings,
  ExpenseRecord,
  Flat,
  MonthlyDue,
  PaymentRecord,
  TableColumnConfig,
} from '../types';

export const DEFAULT_COLUMNS: TableColumnConfig[] = [
  { id: 'col_flat', label: 'Flat', order: 0, visible: true, kind: 'flat', isDefault: true },
  { id: 'col_due', label: 'Monthly Due', order: 1, visible: true, kind: 'due', isDefault: true },
  { id: 'col_paid', label: 'Amount Paid', order: 2, visible: true, kind: 'paid', isDefault: true },
  { id: 'col_status', label: 'Status', order: 3, visible: true, kind: 'status', isDefault: true },
];

export const DEFAULT_SETTINGS: BuildingSettings = {
  buildingHeading: '',
  startingYear: MIN_SUPPORTED_YEAR,
  openingBalancePaise: 0,
  defaultMonthlyDuePaise: 0,
  language: 'en',
  residentCanViewExpenses: true,
  residentCanDownloadPdf: true,
  residentCanDownloadExcel: false,
  columns: DEFAULT_COLUMNS,
};

const ADMIN_API_BASE = (import.meta.env.VITE_ADMIN_API_URL || '').replace(/\/$/, '');
export const isAdminBackendConfigured = Boolean(ADMIN_API_BASE);

let activeCsrfToken: string | null = null;

function requireDb() {
  if (!db) {
    throw new Error('Firebase Firestore is not configured. Check your .env settings.');
  }
  return db;
}

function requireAdminApi(): string {
  if (!ADMIN_API_BASE) {
    throw new Error(
      'Administrator backend is not deployed yet. Public read-only access is active.'
    );
  }
  return ADMIN_API_BASE;
}

async function callAdminApi<T>(
  path: string,
  body: Record<string, unknown>,
  options: { requireCsrf?: boolean } = { requireCsrf: true }
): Promise<T> {
  const base = requireAdminApi();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.requireCsrf !== false && activeCsrfToken) {
    headers['X-CSRF-Token'] = activeCsrfToken;
  }

  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(body),
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Server error (${res.status})`);
  }
  return data;
}

export async function verifyAdminPinSession(
  buildingId: string,
  pin: string
): Promise<void> {
  const res = await callAdminApi<{ csrfToken: string }>(
    '/verifyAdminPin',
    { buildingId, pin },
    { requireCsrf: false }
  );
  activeCsrfToken = res.csrfToken;
}

export async function lockAdminSession(): Promise<void> {
  if (ADMIN_API_BASE) {
    await callAdminApi('/logoutAdmin', {}, { requireCsrf: true }).catch(() => undefined);
  }
  activeCsrfToken = null;
}

export interface ActorInfo {
  uid: string;
  email: string;
}

export interface BuildingSubscriptions {
  onSettings: (settings: BuildingSettings) => void;
  onFlats: (flats: Flat[]) => void;
  onDues: (dues: MonthlyDue[]) => void;
  onPayments: (payments: PaymentRecord[]) => void;
  onExpenses: (expenses: ExpenseRecord[]) => void;
  onError?: (error: Error) => void;
}

export function subscribeToBuildingData(
  buildingId: string,
  callbacks: BuildingSubscriptions,
  options: { includeExpenses?: boolean } = {}
): () => void {
  const firestore = requireDb();
  const unsubscribers: Unsubscribe[] = [];

  const settingsRef = doc(firestore, 'buildings', buildingId, 'settings', 'general');
  unsubscribers.push(
    onSnapshot(
      settingsRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<BuildingSettings>;
          callbacks.onSettings({
            ...DEFAULT_SETTINGS,
            ...data,
            columns:
              Array.isArray(data.columns) && data.columns.length > 0
                ? data.columns
                : DEFAULT_COLUMNS,
          });
        } else {
          callbacks.onSettings(DEFAULT_SETTINGS);
        }
      },
      (err) => callbacks.onError?.(err)
    )
  );

  const flatsQ = query(
    collection(firestore, 'buildings', buildingId, 'flats'),
    orderBy('flatNumber', 'asc')
  );
  unsubscribers.push(
    onSnapshot(
      flatsQ,
      (snap) => {
        callbacks.onFlats(snap.docs.map((d) => ({ ...(d.data() as Flat), id: d.id })));
      },
      (err) => callbacks.onError?.(err)
    )
  );

  const duesQ = collection(firestore, 'buildings', buildingId, 'monthlyDues');
  unsubscribers.push(
    onSnapshot(
      duesQ,
      (snap) => {
        callbacks.onDues(snap.docs.map((d) => ({ ...(d.data() as MonthlyDue), id: d.id })));
      },
      (err) => callbacks.onError?.(err)
    )
  );

  const paymentsQ = query(
    collection(firestore, 'buildings', buildingId, 'payments'),
    orderBy('createdAt', 'desc')
  );
  unsubscribers.push(
    onSnapshot(
      paymentsQ,
      (snap) => {
        callbacks.onPayments(
          snap.docs.map((d) => ({ ...(d.data() as PaymentRecord), id: d.id }))
        );
      },
      (err) => callbacks.onError?.(err)
    )
  );

  if (options.includeExpenses !== false) {
    const expensesQ = query(
      collection(firestore, 'buildings', buildingId, 'expenses'),
      orderBy('paymentDate', 'desc')
    );
    unsubscribers.push(
      onSnapshot(
        expensesQ,
        (snap) => {
          callbacks.onExpenses(
            snap.docs.map((d) => ({ ...(d.data() as ExpenseRecord), id: d.id }))
          );
        },
        (err) => {
          if ((err as { code?: string }).code === 'permission-denied') {
            callbacks.onExpenses([]);
          } else {
            callbacks.onError?.(err);
          }
        }
      )
    );
  }

  return () => {
    for (const unsub of unsubscribers) {
      unsub();
    }
  };
}

export async function saveSettings(
  buildingId: string,
  settings: BuildingSettings,
  _actor: ActorInfo,
  _previous?: BuildingSettings
): Promise<void> {
  const checkOpening = validatePaiseAmount(settings.openingBalancePaise, { allowZero: true });
  if (!checkOpening.valid) throw new Error(checkOpening.error);
  const checkDefaultDue = validatePaiseAmount(settings.defaultMonthlyDuePaise, {
    allowZero: true,
  });
  if (!checkDefaultDue.valid) throw new Error(checkDefaultDue.error);
  if (settings.startingYear < MIN_SUPPORTED_YEAR) {
    throw new Error(`Starting year must be ${MIN_SUPPORTED_YEAR} or later.`);
  }
  await callAdminApi('/adminMutate', {
    action: 'SAVE_SETTINGS',
    buildingId,
    payload: settings,
  });
}

export async function addFlat(
  buildingId: string,
  input: { flatNumber: string; flatName: string },
  _actor: ActorInfo
): Promise<string> {
  const flatNumber = input.flatNumber.trim();
  if (!flatNumber) throw new Error('Flat number or identifier is required.');
  const res = await callAdminApi<{ id: string }>('/adminMutate', {
    action: 'ADD_FLAT',
    buildingId,
    payload: { flatNumber, flatName: input.flatName.trim() },
  });
  return res.id;
}

export async function updateFlat(
  buildingId: string,
  flatId: string,
  updates: Partial<Pick<Flat, 'flatNumber' | 'flatName' | 'active' | 'customValues'>>,
  _actor: ActorInfo,
  _previous: Flat
): Promise<void> {
  await callAdminApi('/adminMutate', {
    action: 'UPDATE_FLAT',
    buildingId,
    payload: { flatId, updates },
  });
}

export async function ensureMonthlyDuesForPeriod(
  buildingId: string,
  year: number,
  month: number,
  activeFlats: Flat[],
  defaultDueAmountPaise: number
): Promise<number> {
  if (activeFlats.length === 0 || !ADMIN_API_BASE) return 0;
  const res = await callAdminApi<{ createdCount: number }>('/adminMutate', {
    action: 'ENSURE_MONTHLY_DUES',
    buildingId,
    payload: { year, month, defaultDueAmountPaise },
  });
  return res.createdCount;
}

export async function updateMonthlyDueAmount(
  buildingId: string,
  params: {
    flatId: string;
    year: number;
    month: number;
    dueAmountPaise: number;
    customValues?: Record<string, string>;
  },
  _actor: ActorInfo
): Promise<void> {
  const check = validatePaiseAmount(params.dueAmountPaise, { allowZero: true });
  if (!check.valid) throw new Error(check.error);
  await callAdminApi('/adminMutate', {
    action: 'UPDATE_MONTHLY_DUE',
    buildingId,
    payload: params,
  });
}

export async function recordMaintenancePayment(
  buildingId: string,
  input: {
    flatId: string;
    year: number;
    month: number;
    amountPaise: number;
    paymentDate: string;
    remarks: string;
    defaultDueAmountPaise: number;
    idempotencyKey: string;
  },
  _actor: ActorInfo
): Promise<string> {
  const check = validatePaiseAmount(input.amountPaise, { allowZero: false });
  if (!check.valid) throw new Error(check.error);
  if (!input.paymentDate) throw new Error('Payment date is required.');
  const res = await callAdminApi<{ id: string }>('/adminMutate', {
    action: 'RECORD_PAYMENT',
    buildingId,
    payload: input,
  });
  return res.id;
}

export async function reverseOrCorrectPayment(
  buildingId: string,
  paymentId: string,
  options: {
    correctedAmountPaise?: number;
    correctedDate?: string;
    reason: string;
  },
  _actor: ActorInfo
): Promise<void> {
  await callAdminApi('/adminMutate', {
    action: 'REVERSE_OR_CORRECT_PAYMENT',
    buildingId,
    payload: { paymentId, ...options },
  });
}

export async function addExpense(
  buildingId: string,
  input: {
    amountPaise: number;
    billingYear: number;
    billingMonth: number;
    paymentDate: string;
    remarks: string;
    receiptFile?: File | null;
  },
  _actor: ActorInfo
): Promise<string> {
  const check = validatePaiseAmount(input.amountPaise, { allowZero: false });
  if (!check.valid) throw new Error(check.error);
  if (!input.paymentDate) throw new Error('Payment date is required.');
  const res = await callAdminApi<{ id: string }>('/adminMutate', {
    action: 'ADD_EXPENSE',
    buildingId,
    payload: {
      amountPaise: input.amountPaise,
      billingYear: input.billingYear,
      billingMonth: input.billingMonth,
      paymentDate: input.paymentDate,
      remarks: input.remarks,
    },
  });
  return res.id;
}

export async function correctExpense(
  buildingId: string,
  previous: ExpenseRecord,
  updates: {
    amountPaise: number;
    billingYear: number;
    billingMonth: number;
    paymentDate: string;
    remarks: string;
    status?: 'active' | 'corrected' | 'reversed';
  },
  _actor: ActorInfo
): Promise<void> {
  const check = validatePaiseAmount(updates.amountPaise, { allowZero: false });
  if (!check.valid) throw new Error(check.error);
  await callAdminApi('/adminMutate', {
    action: 'CORRECT_EXPENSE',
    buildingId,
    payload: { expenseId: previous.id, updates },
  });
}
