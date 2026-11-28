import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import { auth, DEFAULT_BUILDING_ID, isFirebaseConfigured } from '../firebase/config';
import {
  DEFAULT_SETTINGS,
  fetchMemberRole,
  isWorkerPinMode,
  subscribeToBuildingData,
  workerChangePin,
  workerConfirmPinRecovery,
  workerLogout,
  workerRequestPinRecovery,
  workerVerifyPin,
} from '../services/ledgerService';
import type {
  AuditLog,
  BuildingMember,
  BuildingSettings,
  ExpenseRecord,
  Flat,
  LanguageCode,
  MonthlyDue,
  PaymentRecord,
  Resident,
  SaveState,
  UserRole,
} from '../types';

interface LedgerContextValue {
  buildingId: string;
  firebaseReady: boolean;
  workerPinMode: boolean;
  user: { uid: string; email: string | null } | null;
  member: BuildingMember | null;
  role: UserRole;
  isAdmin: boolean;
  adminUnlocked: boolean;
  dataLoading: boolean;
  dataError: string | null;
  isOnline: boolean;
  saveState: SaveState;
  saveMessage: string | null;
  setSaveFeedback: (state: SaveState, message?: string | null) => void;
  lang: LanguageCode;
  setLang: (lang: LanguageCode) => void;
  settings: BuildingSettings;
  residents: Resident[];
  legacyFlats: Flat[];
  dues: MonthlyDue[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  auditLogs: AuditLog[];
  unlockWithPin: (pin: string) => Promise<void>;
  unlockAdmin: (email: string, password: string) => Promise<void>;
  lockAdmin: () => Promise<void>;
  changeAdminPin: (currentPin: string, newPin: string) => Promise<void>;
  requestPinRecovery: (email: string) => Promise<void>;
  confirmPinRecovery: (token: string, newPin: string) => Promise<void>;
  changeAdminPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  sendAdminRecoveryEmail: (email: string) => Promise<void>;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

export const LedgerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const buildingId = DEFAULT_BUILDING_ID;
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [member, setMember] = useState<BuildingMember | null>(null);
  const [adminUnlocked, setAdminUnlocked] = useState<boolean>(false);
  const [dataLoading, setDataLoading] = useState<boolean>(isFirebaseConfigured);
  const [dataError, setDataError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [langOverride, setLangOverride] = useState<LanguageCode | null>(null);

  const [settings, setSettings] = useState<BuildingSettings>(DEFAULT_SETTINGS);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [legacyFlats, setLegacyFlats] = useState<Flat[]>([]);
  const [dues, setDues] = useState<MonthlyDue[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (isWorkerPinMode || !isFirebaseConfigured || !auth) return;

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setFbUser(nextUser);
      if (nextUser) {
        try {
          const m = await fetchMemberRole(buildingId, nextUser.uid);
          setMember(m);
          const verified = Boolean(m && m.active && m.role === 'admin');
          setAdminUnlocked(verified);
        } catch {
          setMember(null);
          setAdminUnlocked(false);
        }
      } else {
        setMember(null);
        setAdminUnlocked(false);
      }
    });

    return () => unsub();
  }, [buildingId]);

  const isAdmin = isWorkerPinMode
    ? adminUnlocked
    : Boolean(adminUnlocked && fbUser && member && member.active && member.role === 'admin');
  const role: UserRole = isAdmin ? 'admin' : 'resident';

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    setDataError(null);

    const unsub = subscribeToBuildingData(
      buildingId,
      {
        onSettings: (s) => {
          setSettings(s);
          setDataLoading(false);
        },
        onResidents: setResidents,
        onLegacyFlats: setLegacyFlats,
        onDues: setDues,
        onPayments: setPayments,
        onExpenses: setExpenses,
        onAuditLogs: setAuditLogs,
        onError: (err) => {
          setDataError(err.message);
          setDataLoading(false);
        },
      },
      {
        includeExpenses: isAdmin || settings.residentCanViewExpenses,
        includeAuditLogs: isAdmin && !isWorkerPinMode,
      }
    );

    return () => unsub();
  }, [buildingId, isAdmin, settings.residentCanViewExpenses]);

  const setSaveFeedback = useCallback(
    (state: SaveState, message: string | null = null) => {
      setSaveState(state);
      setSaveMessage(message);
    },
    []
  );

  const unlockWithPin = useCallback(
    async (pin: string) => {
      await workerVerifyPin(buildingId, pin);
      setAdminUnlocked(true);
    },
    [buildingId]
  );

  const unlockAdmin = useCallback(
    async (email: string, password: string) => {
      if (!auth) throw new Error('Firebase Authentication is not configured.');
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const m = await fetchMemberRole(buildingId, cred.user.uid);
      if (!m || !m.active || m.role !== 'admin') {
        await signOut(auth);
        throw new Error(
          `Account ${cred.user.email} is not registered as an active building administrator (UID: ${cred.user.uid}).`
        );
      }
      setMember(m);
      setAdminUnlocked(true);
    },
    [buildingId]
  );

  const lockAdmin = useCallback(async () => {
    setAdminUnlocked(false);
    if (isWorkerPinMode) {
      await workerLogout();
    } else if (auth) {
      await signOut(auth);
    }
  }, []);

  const changeAdminPin = useCallback(
    async (currentPin: string, newPin: string) => {
      await workerChangePin(buildingId, currentPin, newPin);
      setAdminUnlocked(false);
    },
    [buildingId]
  );

  const requestPinRecovery = useCallback(
    async (email: string) => {
      await workerRequestPinRecovery(buildingId, email);
    },
    [buildingId]
  );

  const confirmPinRecovery = useCallback(
    async (token: string, newPin: string) => {
      await workerConfirmPinRecovery(buildingId, token, newPin);
      setAdminUnlocked(false);
    },
    [buildingId]
  );

  const changeAdminPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!auth || !auth.currentUser || !auth.currentUser.email) {
        throw new Error('Administrator must be signed in to change passkey.');
      }
      if (!isAdmin) {
        throw new Error('Only an authorized building administrator can change this passkey.');
      }
      const cred = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
      await reauthenticateWithCredential(auth.currentUser, cred);
      await updatePassword(auth.currentUser, newPassword);
    },
    [isAdmin]
  );

  const sendAdminRecoveryEmail = useCallback(async (email: string) => {
    if (!auth) throw new Error('Firebase Authentication is not configured.');
    const trimmed = email.trim();
    if (!trimmed) throw new Error('Please enter your registered administrator email.');
    await sendPasswordResetEmail(auth, trimmed);
  }, []);

  const lang = langOverride ?? settings.language;

  const value = useMemo<LedgerContextValue>(() => {
    const user = isWorkerPinMode
      ? adminUnlocked
        ? { uid: 'admin-pin', email: 'administrator' }
        : null
      : fbUser
        ? { uid: fbUser.uid, email: fbUser.email }
        : null;

    return {
      buildingId,
      firebaseReady: isFirebaseConfigured,
      workerPinMode: isWorkerPinMode,
      user,
      member,
      role,
      isAdmin,
      adminUnlocked,
      dataLoading,
      dataError,
      isOnline,
      saveState,
      saveMessage,
      setSaveFeedback,
      lang,
      setLang: setLangOverride,
      settings,
      residents,
      legacyFlats,
      dues,
      payments,
      expenses,
      auditLogs,
      unlockWithPin,
      unlockAdmin,
      lockAdmin,
      changeAdminPin,
      requestPinRecovery,
      confirmPinRecovery,
      changeAdminPassword,
      sendAdminRecoveryEmail,
    };
  }, [
    buildingId,
    fbUser,
    member,
    role,
    isAdmin,
    adminUnlocked,
    dataLoading,
    dataError,
    isOnline,
    saveState,
    saveMessage,
    setSaveFeedback,
    lang,
    settings,
    residents,
    legacyFlats,
    dues,
    payments,
    expenses,
    auditLogs,
    unlockWithPin,
    unlockAdmin,
    lockAdmin,
    changeAdminPin,
    requestPinRecovery,
    confirmPinRecovery,
    changeAdminPassword,
    sendAdminRecoveryEmail,
  ]);

  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
};

export function useLedger(): LedgerContextValue {
  const ctx = useContext(LedgerContext);
  if (!ctx) {
    throw new Error('useLedger must be used inside LedgerProvider');
  }
  return ctx;
}
