import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  buildMonthlyDueId,
  MIN_SUPPORTED_YEAR,
  validatePaiseAmount,
} from '../accounting/engine';
import { db } from '../firebase/config';
import type {
  AuditLog,
  BuildingMember,
  BuildingSettings,
  ExpenseRecord,
  Flat,
  MonthlyDue,
  PaymentRecord,
  Resident,
  TableColumnConfig,
} from '../types';

export const DEFAULT_COLUMNS: TableColumnConfig[] = [
  { id: 'col_resident', label: 'Resident Name', order: 0, visible: true, kind: 'resident', isDefault: true },
  { id: 'col_due', label: 'Monthly Due', order: 1, visible: true, kind: 'due', isDefault: true },
  { id: 'col_paid', label: 'Amount Paid', order: 2, visible: true, kind: 'paid', isDefault: true },
  { id: 'col_outstanding', label: 'Outstanding Amount', order: 3, visible: true, kind: 'outstanding', isDefault: true },
  { id: 'col_status', label: 'Payment Status', order: 4, visible: true, kind: 'status', isDefault: true },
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
export const isWorkerPinMode = Boolean(ADMIN_API_BASE);

let activeCsrfToken: string | null = null;

function requireDb() {
  if (!db) {
    throw new Error('Firebase Firestore is not configured. Check your .env settings.');
  }
  return db;
}

function nowIso(): string {
  return new Date().toISOString();
}

export interface ActorInfo {
  uid: string;
  email: string;
}

async function callWorkerApi<T>(
  path: string,
  body: Record<string, unknown>,
  options: { requireCsrf?: boolean } = { requireCsrf: true }
): Promise<T> {
  if (!ADMIN_API_BASE) {
    throw new Error('Worker API URL is not configured.');
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.requireCsrf !== false && activeCsrfToken) {
    headers['X-CSRF-Token'] = activeCsrfToken;
  }

  const res = await fetch(`${ADMIN_API_BASE}${path}`, {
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

export async function workerVerifyPin(buildingId: string, pin: string): Promise<void> {
  const res = await callWorkerApi<{ csrfToken: string }>(
    '/verifyAdminPin',
    { buildingId, pin },
    { requireCsrf: false }
  );
  activeCsrfToken = res.csrfToken;
}

export async function workerLogout(): Promise<void> {
  if (ADMIN_API_BASE) {
    await callWorkerApi('/logoutAdmin', {}, { requireCsrf: true }).catch(() => undefined);
  }
  activeCsrfToken = null;
}

export async function workerChangePin(
  buildingId: string,
  currentPin: string,
  newPin: string
): Promise<void> {
  await callWorkerApi('/changePin', { buildingId, currentPin, newPin });
  activeCsrfToken = null;
}

export async function workerRequestPinRecovery(
  buildingId: string,
  email: string
): Promise<void> {
  await callWorkerApi(
    '/requestPinRecovery',
    { buildingId, email },
    { requireCsrf: false }
  );
}

export async function workerConfirmPinRecovery(
  buildingId: string,
  token: string,
  newPin: string
): Promise<void> {
  await callWorkerApi(
    '/confirmPinRecovery',
    { buildingId, token, newPin },
    { requireCsrf: false }
  );
  activeCsrfToken = null;
}

function addAuditToBatch(
  batch: ReturnType<typeof writeBatch>,
  buildingId: string,
  actor: ActorInfo,
  entry: Omit<AuditLog, 'id' | 'actorUid' | 'actorEmail' | 'createdAt'>
) {
  const firestore = requireDb();
  const logRef = doc(collection(firestore, 'buildings', buildingId, 'auditLogs'));
  const logDoc: AuditLog = {
    id: logRef.id,
    ...entry,
    actorUid: actor.uid,
    actorEmail: actor.email,
    createdAt: nowIso(),
  };
  batch.set(logRef, { ...logDoc, serverCreatedAt: serverTimestamp() });
}

export async function fetchMemberRole(
  buildingId: string,
  uid: string
): Promise<BuildingMember | null> {
  const firestore = requireDb();
  const snap = await getDoc(doc(firestore, 'buildings', buildingId, 'members', uid));
  if (!snap.exists()) return null;
  return snap.data() as BuildingMember;
}

export interface BuildingSubscriptions {
  onSettings: (settings: BuildingSettings) => void;
  onResidents: (residents: Resident[]) => void;
  onLegacyFlats?: (flats: Flat[]) => void;
  onDues: (dues: MonthlyDue[]) => void;
  onPayments: (payments: PaymentRecord[]) => void;
  onExpenses: (expenses: ExpenseRecord[]) => void;
  onAuditLogs?: (logs: AuditLog[]) => void;
  onError?: (error: Error) => void;
}

export function subscribeToBuildingData(
  buildingId: string,
  callbacks: BuildingSubscriptions,
  options: { includeExpenses?: boolean; includeAuditLogs?: boolean } = {}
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

  const residentsQ = query(
    collection(firestore, 'buildings', buildingId, 'residents'),
    orderBy('residentName', 'asc')
  );
  unsubscribers.push(
    onSnapshot(
      residentsQ,
      (snap) => {
        callbacks.onResidents(
          snap.docs.map((d) => ({ ...(d.data() as Resident), id: d.id }))
        );
      },
      (err) => callbacks.onError?.(err)
    )
  );

  if (callbacks.onLegacyFlats) {
    const flatsQ = query(
      collection(firestore, 'buildings', buildingId, 'flats'),
      orderBy('flatNumber', 'asc')
    );
    unsubscribers.push(
      onSnapshot(
        flatsQ,
        (snap) => {
          callbacks.onLegacyFlats?.(
            snap.docs.map((d) => ({ ...(d.data() as Flat), id: d.id }))
          );
        },
        () => callbacks.onLegacyFlats?.([])
      )
    );
  }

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

  if (options.includeAuditLogs && callbacks.onAuditLogs && !isWorkerPinMode) {
    const logsQ = query(
      collection(firestore, 'buildings', buildingId, 'auditLogs'),
      orderBy('createdAt', 'desc')
    );
    unsubscribers.push(
      onSnapshot(
        logsQ,
        (snap) => {
          callbacks.onAuditLogs?.(
            snap.docs.map((d) => ({ ...(d.data() as AuditLog), id: d.id }))
          );
        },
        (err) => callbacks.onError?.(err)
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
  actor: ActorInfo,
  previous?: BuildingSettings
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

  if (isWorkerPinMode) {
    await callWorkerApi('/adminMutate', {
      action: 'SAVE_SETTINGS',
      buildingId,
      payload: settings,
    });
    return;
  }

  const firestore = requireDb();
  const batch = writeBatch(firestore);
  const settingsRef = doc(firestore, 'buildings', buildingId, 'settings', 'general');
  const payload: BuildingSettings = {
    ...settings,
    updatedAt: nowIso(),
    updatedBy: actor.uid,
  };
  batch.set(settingsRef, payload);
  addAuditToBatch(batch, buildingId, actor, {
    action: 'UPDATE_SETTINGS',
    entityType: 'settings',
    entityId: 'general',
    summary: 'Updated building settings',
    before: previous ? { ...previous } : null,
    after: { ...payload },
  });
  await batch.commit();
}

export async function addResident(
  buildingId: string,
  input: { residentName: string; flatNumber?: string },
  actor: ActorInfo
): Promise<string> {
  const residentName = input.residentName.trim();
  const flatNumber = (input.flatNumber || '').trim();
  if (!residentName) {
    throw new Error('Resident name is required.');
  }

  if (isWorkerPinMode) {
    const res = await callWorkerApi<{ id: string }>('/adminMutate', {
      action: 'ADD_RESIDENT',
      buildingId,
      payload: { residentName, flatNumber },
    });
    return res.id;
  }

  const firestore = requireDb();
  const resRef = doc(collection(firestore, 'buildings', buildingId, 'residents'));
  const timestamp = nowIso();
  const residentDoc: Resident = {
    id: resRef.id,
    residentName,
    flatNumber,
    active: true,
    customValues: {},
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const batch = writeBatch(firestore);
  batch.set(resRef, residentDoc);
  addAuditToBatch(batch, buildingId, actor, {
    action: 'ADD_RESIDENT',
    entityType: 'resident',
    entityId: resRef.id,
    summary: `Added resident ${residentName}`,
    before: null,
    after: { ...residentDoc },
  });
  await batch.commit();
  return resRef.id;
}

export async function updateResident(
  buildingId: string,
  residentId: string,
  updates: Partial<Pick<Resident, 'residentName' | 'flatNumber' | 'active' | 'customValues'>>,
  actor: ActorInfo,
  previous: Resident
): Promise<void> {
  if (updates.residentName !== undefined && !updates.residentName.trim()) {
    throw new Error('Resident name cannot be empty.');
  }

  if (isWorkerPinMode) {
    await callWorkerApi('/adminMutate', {
      action: 'UPDATE_RESIDENT',
      buildingId,
      payload: { residentId, updates },
    });
    return;
  }

  const firestore = requireDb();
  const resRef = doc(firestore, 'buildings', buildingId, 'residents', residentId);
  const nextDoc: Resident = {
    ...previous,
    ...updates,
    residentName: (updates.residentName ?? previous.residentName).trim(),
    flatNumber: (updates.flatNumber ?? previous.flatNumber ?? '').trim(),
    updatedAt: nowIso(),
  };

  const batch = writeBatch(firestore);
  batch.set(resRef, nextDoc);
  addAuditToBatch(batch, buildingId, actor, {
    action: updates.active === false ? 'DEACTIVATE_RESIDENT' : 'UPDATE_RESIDENT',
    entityType: 'resident',
    entityId: residentId,
    summary: `Updated resident ${nextDoc.residentName}`,
    before: { ...previous },
    after: { ...nextDoc },
  });
  await batch.commit();
}

export async function deleteResident(
  buildingId: string,
  residentId: string,
  actor: ActorInfo,
  previous: Resident
): Promise<void> {
  if (isWorkerPinMode) {
    await callWorkerApi('/adminMutate', {
      action: 'DELETE_RESIDENT',
      buildingId,
      payload: { residentId },
    });
    return;
  }

  const firestore = requireDb();
  const resRef = doc(firestore, 'buildings', buildingId, 'residents', residentId);
  const batch = writeBatch(firestore);
  batch.delete(resRef);
  addAuditToBatch(batch, buildingId, actor, {
    action: 'DELETE_RESIDENT',
    entityType: 'resident',
    entityId: residentId,
    summary: `Deleted resident ${previous.residentName}`,
    before: { ...previous },
    after: null,
  });
  await batch.commit();
}

export async function migrateLegacyFlatToResident(
  buildingId: string,
  flatId: string,
  residentId: string
): Promise<{ migratedDues: number; migratedPayments: number }> {
  if (isWorkerPinMode) {
    return callWorkerApi<{ migratedDues: number; migratedPayments: number }>('/adminMutate', {
      action: 'MIGRATE_LEGACY_FLAT',
      buildingId,
      payload: { flatId, residentId },
    });
  }
  throw new Error('Legacy migration requires Worker Admin API.');
}

export async function ensureMonthlyDuesForPeriod(
  buildingId: string,
  year: number,
  month: number,
  activeResidents: Resident[],
  defaultDueAmountPaise: number
): Promise<number> {
  if (activeResidents.length === 0) return 0;

  if (isWorkerPinMode) {
    const res = await callWorkerApi<{ createdCount: number }>('/adminMutate', {
      action: 'ENSURE_MONTHLY_DUES',
      buildingId,
      payload: { year, month, defaultDueAmountPaise },
    });
    return res.createdCount;
  }

  const firestore = requireDb();
  let createdCount = 0;

  await runTransaction(firestore, async (tx) => {
    const refsAndResidents = activeResidents.map((resident) => {
      const dueId = buildMonthlyDueId(year, month, resident.id);
      return {
        resident,
        dueId,
        ref: doc(firestore, 'buildings', buildingId, 'monthlyDues', dueId),
      };
    });

    const snaps = await Promise.all(refsAndResidents.map((item) => tx.get(item.ref)));
    const timestamp = nowIso();

    snaps.forEach((snap, idx) => {
      if (!snap.exists()) {
        const { resident, dueId, ref } = refsAndResidents[idx];
        const dueDoc: MonthlyDue = {
          id: dueId,
          residentId: resident.id,
          year,
          month,
          dueAmountPaise: Math.max(0, defaultDueAmountPaise),
          paidAmountPaise: 0,
          customValues: {},
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        tx.set(ref, dueDoc);
        createdCount += 1;
      }
    });
  });

  return createdCount;
}

export async function updateMonthlyDueAmount(
  buildingId: string,
  params: {
    residentId: string;
    year: number;
    month: number;
    dueAmountPaise: number;
    customValues?: Record<string, string>;
  },
  actor: ActorInfo
): Promise<void> {
  const check = validatePaiseAmount(params.dueAmountPaise, { allowZero: true });
  if (!check.valid) throw new Error(check.error);

  if (isWorkerPinMode) {
    await callWorkerApi('/adminMutate', {
      action: 'UPDATE_MONTHLY_DUE',
      buildingId,
      payload: params,
    });
    return;
  }

  const firestore = requireDb();
  const dueId = buildMonthlyDueId(params.year, params.month, params.residentId);
  const dueRef = doc(firestore, 'buildings', buildingId, 'monthlyDues', dueId);

  await runTransaction(firestore, async (tx) => {
    const snap = await tx.get(dueRef);
    const timestamp = nowIso();
    const prev = snap.exists() ? (snap.data() as MonthlyDue) : null;
    const nextDoc: MonthlyDue = {
      id: dueId,
      residentId: params.residentId,
      year: params.year,
      month: params.month,
      dueAmountPaise: params.dueAmountPaise,
      paidAmountPaise: prev?.paidAmountPaise ?? 0,
      customValues: params.customValues ?? prev?.customValues ?? {},
      createdAt: prev?.createdAt ?? timestamp,
      updatedAt: timestamp,
    };
    tx.set(dueRef, nextDoc);

    const logRef = doc(collection(firestore, 'buildings', buildingId, 'auditLogs'));
    tx.set(logRef, {
      id: logRef.id,
      action: 'UPDATE_MONTHLY_DUE',
      entityType: 'due',
      entityId: dueId,
      summary: `Set due for ${dueId} to ${params.dueAmountPaise} paise`,
      before: prev ? { ...prev } : null,
      after: { ...nextDoc },
      actorUid: actor.uid,
      actorEmail: actor.email,
      createdAt: timestamp,
    } satisfies AuditLog);
  });
}

export async function deleteMonthlyDue(
  buildingId: string,
  dueId: string,
  actor: ActorInfo
): Promise<void> {
  if (isWorkerPinMode) {
    await callWorkerApi('/adminMutate', {
      action: 'DELETE_MONTHLY_DUE',
      buildingId,
      payload: { dueId },
    });
    return;
  }

  const firestore = requireDb();
  const dueRef = doc(firestore, 'buildings', buildingId, 'monthlyDues', dueId);
  const snap = await getDoc(dueRef);
  if (!snap.exists()) return;
  const prev = snap.data() as MonthlyDue;
  await deleteDoc(dueRef);
  const batch = writeBatch(firestore);
  addAuditToBatch(batch, buildingId, actor, {
    action: 'DELETE_MONTHLY_DUE',
    entityType: 'due',
    entityId: dueId,
    summary: `Removed monthly due ${dueId}`,
    before: { ...prev },
    after: null,
  });
  await batch.commit();
}

export async function recordMaintenancePayment(
  buildingId: string,
  input: {
    residentId: string;
    year: number;
    month: number;
    amountPaise: number;
    paymentDate: string;
    remarks: string;
    defaultDueAmountPaise: number;
    idempotencyKey: string;
  },
  actor: ActorInfo
): Promise<string> {
  const check = validatePaiseAmount(input.amountPaise, { allowZero: false });
  if (!check.valid) throw new Error(check.error);
  if (!input.paymentDate) throw new Error('Payment date is required.');

  if (isWorkerPinMode) {
    const res = await callWorkerApi<{ id: string }>('/adminMutate', {
      action: 'RECORD_PAYMENT',
      buildingId,
      payload: input,
    });
    return res.id;
  }

  const firestore = requireDb();
  const dupQ = query(
    collection(firestore, 'buildings', buildingId, 'payments'),
    where('idempotencyKey', '==', input.idempotencyKey)
  );
  const dupSnap = await getDocs(dupQ);
  if (!dupSnap.empty) {
    return dupSnap.docs[0].id;
  }

  const dueId = buildMonthlyDueId(input.year, input.month, input.residentId);
  const dueRef = doc(firestore, 'buildings', buildingId, 'monthlyDues', dueId);
  const paymentRef = doc(collection(firestore, 'buildings', buildingId, 'payments'));

  await runTransaction(firestore, async (tx) => {
    const dueSnap = await tx.get(dueRef);
    const timestamp = nowIso();
    const existingDue = dueSnap.exists() ? (dueSnap.data() as MonthlyDue) : null;

    const nextDue: MonthlyDue = {
      id: dueId,
      residentId: input.residentId,
      year: input.year,
      month: input.month,
      dueAmountPaise: existingDue?.dueAmountPaise ?? Math.max(0, input.defaultDueAmountPaise),
      paidAmountPaise: (existingDue?.paidAmountPaise ?? 0) + input.amountPaise,
      customValues: existingDue?.customValues ?? {},
      createdAt: existingDue?.createdAt ?? timestamp,
      updatedAt: timestamp,
    };

    const paymentDoc: PaymentRecord = {
      id: paymentRef.id,
      dueId,
      residentId: input.residentId,
      year: input.year,
      month: input.month,
      amountPaise: input.amountPaise,
      paymentDate: input.paymentDate,
      remarks: input.remarks.trim(),
      status: 'active',
      idempotencyKey: input.idempotencyKey,
      createdAt: timestamp,
      createdBy: actor.uid,
    };

    const logRef = doc(collection(firestore, 'buildings', buildingId, 'auditLogs'));
    const logDoc: AuditLog = {
      id: logRef.id,
      action: 'RECORD_PAYMENT',
      entityType: 'payment',
      entityId: paymentRef.id,
      summary: `Recorded payment of ${input.amountPaise} paise for ${dueId}`,
      before: existingDue ? { ...existingDue } : null,
      after: { ...paymentDoc },
      actorUid: actor.uid,
      actorEmail: actor.email,
      createdAt: timestamp,
    };

    tx.set(dueRef, nextDue);
    tx.set(paymentRef, paymentDoc);
    tx.set(logRef, logDoc);
  });

  return paymentRef.id;
}

export async function reverseOrCorrectPayment(
  buildingId: string,
  paymentId: string,
  options: {
    correctedAmountPaise?: number;
    correctedDate?: string;
    reason: string;
  },
  actor: ActorInfo
): Promise<void> {
  if (options.correctedAmountPaise !== undefined) {
    const check = validatePaiseAmount(options.correctedAmountPaise, { allowZero: false });
    if (!check.valid) throw new Error(check.error);
  }

  if (isWorkerPinMode) {
    await callWorkerApi('/adminMutate', {
      action: 'REVERSE_OR_CORRECT_PAYMENT',
      buildingId,
      payload: { paymentId, ...options },
    });
    return;
  }

  const firestore = requireDb();
  const paymentRef = doc(firestore, 'buildings', buildingId, 'payments', paymentId);

  await runTransaction(firestore, async (tx) => {
    const paySnap = await tx.get(paymentRef);
    if (!paySnap.exists()) throw new Error('Payment record not found.');
    const orig = paySnap.data() as PaymentRecord;
    if (orig.status === 'reversed') {
      throw new Error('This payment has already been reversed.');
    }

    const dueRef = doc(firestore, 'buildings', buildingId, 'monthlyDues', orig.dueId);
    const dueSnap = await tx.get(dueRef);
    const due = dueSnap.exists() ? (dueSnap.data() as MonthlyDue) : null;
    const timestamp = nowIso();

    const updatedOrig: PaymentRecord = {
      ...orig,
      status: 'reversed',
    };
    tx.set(paymentRef, updatedOrig);

    let nextPaid = Math.max(0, (due?.paidAmountPaise ?? 0) - orig.amountPaise);

    if (options.correctedAmountPaise !== undefined) {
      const replacementRef = doc(collection(firestore, 'buildings', buildingId, 'payments'));
      const replacement: PaymentRecord = {
        id: replacementRef.id,
        dueId: orig.dueId,
        ...(orig.residentId ? { residentId: orig.residentId } : {}),
        ...(orig.flatId ? { flatId: orig.flatId } : {}),
        year: orig.year,
        month: orig.month,
        amountPaise: options.correctedAmountPaise,
        paymentDate: options.correctedDate || orig.paymentDate,
        remarks: options.reason.trim() || orig.remarks,
        status: 'active',
        reversesPaymentId: orig.id,
        createdAt: timestamp,
        createdBy: actor.uid,
      };
      tx.set(replacementRef, replacement);
      nextPaid += options.correctedAmountPaise;
    }

    if (due) {
      tx.set(dueRef, {
        ...due,
        paidAmountPaise: nextPaid,
        updatedAt: timestamp,
      });
    }

    const logRef = doc(collection(firestore, 'buildings', buildingId, 'auditLogs'));
    tx.set(logRef, {
      id: logRef.id,
      action:
        options.correctedAmountPaise !== undefined
          ? 'CORRECT_PAYMENT'
          : 'REVERSE_PAYMENT',
      entityType: 'payment',
      entityId: paymentId,
      summary: options.reason.trim() || 'Reversed/corrected payment',
      before: { ...orig },
      after: { status: 'reversed', correctedAmountPaise: options.correctedAmountPaise ?? null },
      actorUid: actor.uid,
      actorEmail: actor.email,
      createdAt: timestamp,
    } satisfies AuditLog);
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
  actor: ActorInfo
): Promise<string> {
  const check = validatePaiseAmount(input.amountPaise, { allowZero: false });
  if (!check.valid) throw new Error(check.error);
  if (!input.paymentDate) throw new Error('Payment date is required.');
  if (input.billingYear < MIN_SUPPORTED_YEAR) {
    throw new Error(`Billing year must be ${MIN_SUPPORTED_YEAR} or later.`);
  }

  if (isWorkerPinMode) {
    const res = await callWorkerApi<{ id: string }>('/adminMutate', {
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

  const firestore = requireDb();
  const expRef = doc(collection(firestore, 'buildings', buildingId, 'expenses'));
  const timestamp = nowIso();
  const expenseDoc: ExpenseRecord = {
    id: expRef.id,
    category: 'Electricity Bill',
    amountPaise: input.amountPaise,
    billingYear: input.billingYear,
    billingMonth: input.billingMonth,
    paymentDate: input.paymentDate,
    remarks: input.remarks.trim(),
    status: 'active',
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actor.uid,
  };

  const batch = writeBatch(firestore);
  batch.set(expRef, expenseDoc);
  addAuditToBatch(batch, buildingId, actor, {
    action: 'ADD_EXPENSE',
    entityType: 'expense',
    entityId: expRef.id,
    summary: `Added Electricity Bill of ${input.amountPaise} paise`,
    before: null,
    after: { ...expenseDoc },
  });
  await batch.commit();
  return expRef.id;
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
  actor: ActorInfo
): Promise<void> {
  const check = validatePaiseAmount(updates.amountPaise, { allowZero: false });
  if (!check.valid) throw new Error(check.error);

  if (isWorkerPinMode) {
    await callWorkerApi('/adminMutate', {
      action: 'CORRECT_EXPENSE',
      buildingId,
      payload: { expenseId: previous.id, updates },
    });
    return;
  }

  const firestore = requireDb();
  const expRef = doc(firestore, 'buildings', buildingId, 'expenses', previous.id);
  const nextDoc: ExpenseRecord = {
    ...previous,
    amountPaise: updates.amountPaise,
    billingYear: updates.billingYear,
    billingMonth: updates.billingMonth,
    paymentDate: updates.paymentDate,
    remarks: updates.remarks.trim(),
    status: updates.status ?? 'corrected',
    updatedAt: nowIso(),
  };

  const batch = writeBatch(firestore);
  batch.set(expRef, nextDoc);
  addAuditToBatch(batch, buildingId, actor, {
    action: updates.status === 'reversed' ? 'REVERSE_EXPENSE' : 'CORRECT_EXPENSE',
    entityType: 'expense',
    entityId: previous.id,
    summary:
      updates.status === 'reversed'
        ? `Voided Electricity Bill ${previous.id}`
        : `Corrected Electricity Bill ${previous.id}`,
    before: { ...previous },
    after: { ...nextDoc },
  });
  await batch.commit();
}
