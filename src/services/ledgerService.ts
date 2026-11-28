import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from 'firebase/storage';
import {
  buildMonthlyDueId,
  MIN_SUPPORTED_YEAR,
  validatePaiseAmount,
} from '../accounting/engine';
import { db, storage } from '../firebase/config';
import type {
  AuditLog,
  BuildingMember,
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
  onFlats: (flats: Flat[]) => void;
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
          // Residents may have expenses hidden when residentCanViewExpenses is false
          if ((err as { code?: string }).code === 'permission-denied') {
            callbacks.onExpenses([]);
          } else {
            callbacks.onError?.(err);
          }
        }
      )
    );
  }

  if (options.includeAuditLogs && callbacks.onAuditLogs) {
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
  const firestore = requireDb();
  const checkOpening = validatePaiseAmount(settings.openingBalancePaise, { allowZero: true });
  if (!checkOpening.valid) throw new Error(checkOpening.error);
  const checkDefaultDue = validatePaiseAmount(settings.defaultMonthlyDuePaise, {
    allowZero: true,
  });
  if (!checkDefaultDue.valid) throw new Error(checkDefaultDue.error);
  if (settings.startingYear < MIN_SUPPORTED_YEAR) {
    throw new Error(`Starting year must be ${MIN_SUPPORTED_YEAR} or later.`);
  }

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

export async function addFlat(
  buildingId: string,
  input: { flatNumber: string; flatName: string },
  actor: ActorInfo
): Promise<string> {
  const firestore = requireDb();
  const flatNumber = input.flatNumber.trim();
  const flatName = input.flatName.trim();
  if (!flatNumber) {
    throw new Error('Flat number or identifier is required.');
  }

  const flatRef = doc(collection(firestore, 'buildings', buildingId, 'flats'));
  const timestamp = nowIso();
  const flatDoc: Flat = {
    id: flatRef.id,
    flatNumber,
    flatName,
    active: true,
    customValues: {},
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const batch = writeBatch(firestore);
  batch.set(flatRef, flatDoc);
  addAuditToBatch(batch, buildingId, actor, {
    action: 'ADD_FLAT',
    entityType: 'flat',
    entityId: flatRef.id,
    summary: `Added flat ${flatNumber}`,
    before: null,
    after: { ...flatDoc },
  });
  await batch.commit();
  return flatRef.id;
}

export async function updateFlat(
  buildingId: string,
  flatId: string,
  updates: Partial<Pick<Flat, 'flatNumber' | 'flatName' | 'active' | 'customValues'>>,
  actor: ActorInfo,
  previous: Flat
): Promise<void> {
  const firestore = requireDb();
  if (updates.flatNumber !== undefined && !updates.flatNumber.trim()) {
    throw new Error('Flat number cannot be empty.');
  }

  const flatRef = doc(firestore, 'buildings', buildingId, 'flats', flatId);
  const nextDoc: Flat = {
    ...previous,
    ...updates,
    flatNumber: (updates.flatNumber ?? previous.flatNumber).trim(),
    flatName: (updates.flatName ?? previous.flatName).trim(),
    updatedAt: nowIso(),
  };

  const batch = writeBatch(firestore);
  batch.set(flatRef, nextDoc);
  addAuditToBatch(batch, buildingId, actor, {
    action: updates.active === false ? 'DEACTIVATE_FLAT' : 'UPDATE_FLAT',
    entityType: 'flat',
    entityId: flatId,
    summary: `Updated flat ${nextDoc.flatNumber}`,
    before: { ...previous },
    after: { ...nextDoc },
  });
  await batch.commit();
}

/**
 * Idempotently ensures MonthlyDue documents exist for all active flats in (year, month).
 * Uses deterministic document IDs (`YYYY-MM_flatId`) inside a transaction so
 * concurrent devices never create duplicates or overwrite existing dues.
 */
export async function ensureMonthlyDuesForPeriod(
  buildingId: string,
  year: number,
  month: number,
  activeFlats: Flat[],
  defaultDueAmountPaise: number
): Promise<number> {
  if (activeFlats.length === 0) return 0;
  const firestore = requireDb();
  let createdCount = 0;

  await runTransaction(firestore, async (tx) => {
    const refsAndFlats = activeFlats.map((flat) => {
      const dueId = buildMonthlyDueId(year, month, flat.id);
      return {
        flat,
        dueId,
        ref: doc(firestore, 'buildings', buildingId, 'monthlyDues', dueId),
      };
    });

    const snaps = await Promise.all(refsAndFlats.map((item) => tx.get(item.ref)));
    const timestamp = nowIso();

    snaps.forEach((snap, idx) => {
      if (!snap.exists()) {
        const { flat, dueId, ref } = refsAndFlats[idx];
        const dueDoc: MonthlyDue = {
          id: dueId,
          flatId: flat.id,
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
    flatId: string;
    year: number;
    month: number;
    dueAmountPaise: number;
    customValues?: Record<string, string>;
  },
  actor: ActorInfo
): Promise<void> {
  const firestore = requireDb();
  const check = validatePaiseAmount(params.dueAmountPaise, { allowZero: true });
  if (!check.valid) throw new Error(check.error);

  const dueId = buildMonthlyDueId(params.year, params.month, params.flatId);
  const dueRef = doc(firestore, 'buildings', buildingId, 'monthlyDues', dueId);

  await runTransaction(firestore, async (tx) => {
    const snap = await tx.get(dueRef);
    const timestamp = nowIso();
    const prev = snap.exists() ? (snap.data() as MonthlyDue) : null;
    const nextDoc: MonthlyDue = {
      id: dueId,
      flatId: params.flatId,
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
  actor: ActorInfo
): Promise<string> {
  const firestore = requireDb();
  const check = validatePaiseAmount(input.amountPaise, { allowZero: false });
  if (!check.valid) throw new Error(check.error);
  if (!input.paymentDate) throw new Error('Payment date is required.');

  // Check duplicate submission by idempotencyKey
  const dupQ = query(
    collection(firestore, 'buildings', buildingId, 'payments'),
    where('idempotencyKey', '==', input.idempotencyKey)
  );
  const dupSnap = await getDocs(dupQ);
  if (!dupSnap.empty) {
    return dupSnap.docs[0].id;
  }

  const dueId = buildMonthlyDueId(input.year, input.month, input.flatId);
  const dueRef = doc(firestore, 'buildings', buildingId, 'monthlyDues', dueId);
  const paymentRef = doc(collection(firestore, 'buildings', buildingId, 'payments'));

  await runTransaction(firestore, async (tx) => {
    const dueSnap = await tx.get(dueRef);
    const timestamp = nowIso();
    const existingDue = dueSnap.exists() ? (dueSnap.data() as MonthlyDue) : null;

    const nextDue: MonthlyDue = {
      id: dueId,
      flatId: input.flatId,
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
      flatId: input.flatId,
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
  const firestore = requireDb();
  if (options.correctedAmountPaise !== undefined) {
    const check = validatePaiseAmount(options.correctedAmountPaise, { allowZero: false });
    if (!check.valid) throw new Error(check.error);
  }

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
        flatId: orig.flatId,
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
  const firestore = requireDb();
  const check = validatePaiseAmount(input.amountPaise, { allowZero: false });
  if (!check.valid) throw new Error(check.error);
  if (!input.paymentDate) throw new Error('Payment date is required.');
  if (input.billingYear < MIN_SUPPORTED_YEAR) {
    throw new Error(`Billing year must be ${MIN_SUPPORTED_YEAR} or later.`);
  }

  const expRef = doc(collection(firestore, 'buildings', buildingId, 'expenses'));
  let receiptUrl: string | undefined;
  let receiptPath: string | undefined;
  let receiptName: string | undefined;

  if (input.receiptFile) {
    if (!storage) throw new Error('Firebase Storage is not configured.');
    const maxBytes = 5 * 1024 * 1024;
    if (input.receiptFile.size > maxBytes) {
      throw new Error('Receipt file must be 5 MB or smaller.');
    }
    const safeName = input.receiptFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    receiptPath = `buildings/${buildingId}/receipts/${expRef.id}_${safeName}`;
    const fileRef = storageRef(storage, receiptPath);
    await uploadBytes(fileRef, input.receiptFile, {
      contentType: input.receiptFile.type || 'application/octet-stream',
    });
    receiptUrl = await getDownloadURL(fileRef);
    receiptName = input.receiptFile.name;
  }

  const timestamp = nowIso();
  const expenseDoc: ExpenseRecord = {
    id: expRef.id,
    category: 'Electricity Bill',
    amountPaise: input.amountPaise,
    billingYear: input.billingYear,
    billingMonth: input.billingMonth,
    paymentDate: input.paymentDate,
    remarks: input.remarks.trim(),
    ...(receiptUrl ? { receiptUrl, receiptPath, receiptName } : {}),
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
  const firestore = requireDb();
  const check = validatePaiseAmount(updates.amountPaise, { allowZero: false });
  if (!check.valid) throw new Error(check.error);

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
    summary: `Corrected Electricity Bill ${previous.id}`,
    before: { ...previous },
    after: { ...nextDoc },
  });
  await batch.commit();
}

export async function ensureBuildingInitialized(
  buildingId: string,
  actor: ActorInfo
): Promise<void> {
  const firestore = requireDb();
  const settingsRef = doc(firestore, 'buildings', buildingId, 'settings', 'general');
  const snap = await getDoc(settingsRef);
  if (!snap.exists()) {
    await setDoc(settingsRef, {
      ...DEFAULT_SETTINGS,
      updatedAt: nowIso(),
      updatedBy: actor.uid,
    });
  }
}
