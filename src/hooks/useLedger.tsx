import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_BUILDING_ID, isFirebaseConfigured } from '../firebase/config';
import {
  DEFAULT_SETTINGS,
  isAdminBackendConfigured,
  lockAdminSession,
  subscribeToBuildingData,
  verifyAdminPinSession,
} from '../services/ledgerService';
import type {
  AuditLog,
  BuildingSettings,
  ExpenseRecord,
  Flat,
  LanguageCode,
  MonthlyDue,
  PaymentRecord,
  SaveState,
  UserRole,
} from '../types';

interface AdminSessionUser {
  uid: string;
  email: string;
}

interface LedgerContextValue {
  buildingId: string;
  firebaseReady: boolean;
  adminApiConfigured: boolean;
  user: AdminSessionUser | null;
  role: UserRole;
  isAdmin: boolean;
  dataLoading: boolean;
  dataError: string | null;
  isOnline: boolean;
  saveState: SaveState;
  saveMessage: string | null;
  setSaveFeedback: (state: SaveState, message?: string | null) => void;
  lang: LanguageCode;
  setLang: (lang: LanguageCode) => void;
  settings: BuildingSettings;
  flats: Flat[];
  dues: MonthlyDue[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  auditLogs: AuditLog[];
  unlockAdmin: (pin: string) => Promise<void>;
  lockAdmin: () => Promise<void>;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

export const LedgerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const buildingId = DEFAULT_BUILDING_ID;
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [dataLoading, setDataLoading] = useState<boolean>(isFirebaseConfigured);
  const [dataError, setDataError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [langOverride, setLangOverride] = useState<LanguageCode | null>(null);

  const [settings, setSettings] = useState<BuildingSettings>(DEFAULT_SETTINGS);
  const [flats, setFlats] = useState<Flat[]>([]);
  const [dues, setDues] = useState<MonthlyDue[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [auditLogs] = useState<AuditLog[]>([]);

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

  // Immediately subscribe to public read-only Firestore data without requiring sign-in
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
        onFlats: setFlats,
        onDues: setDues,
        onPayments: setPayments,
        onExpenses: setExpenses,
        onError: (err) => {
          setDataError(err.message);
          setDataLoading(false);
        },
      },
      {
        includeExpenses: isAdmin || settings.residentCanViewExpenses,
      }
    );

    return () => unsub();
  }, [buildingId, isAdmin, settings.residentCanViewExpenses]);

  const setSaveFeedback = (state: SaveState, message: string | null = null) => {
    setSaveState(state);
    setSaveMessage(message);
  };

  const unlockAdmin = useCallback(async (pin: string) => {
    await verifyAdminPinSession(buildingId, pin);
    setIsAdmin(true);
  }, [buildingId]);

  const lockAdmin = useCallback(async () => {
    await lockAdminSession();
    setIsAdmin(false);
  }, []);

  const role: UserRole = isAdmin ? 'admin' : 'resident';
  const user: AdminSessionUser | null = isAdmin
    ? { uid: 'admin-session', email: 'administrator' }
    : null;
  const lang = langOverride ?? settings.language;

  const value = useMemo<LedgerContextValue>(
    () => ({
      buildingId,
      firebaseReady: isFirebaseConfigured,
      adminApiConfigured: isAdminBackendConfigured,
      user,
      role,
      isAdmin,
      dataLoading,
      dataError,
      isOnline,
      saveState,
      saveMessage,
      setSaveFeedback,
      lang,
      setLang: setLangOverride,
      settings,
      flats,
      dues,
      payments,
      expenses,
      auditLogs,
      unlockAdmin,
      lockAdmin,
    }),
    [
      buildingId,
      user,
      role,
      isAdmin,
      dataLoading,
      dataError,
      isOnline,
      saveState,
      saveMessage,
      lang,
      settings,
      flats,
      dues,
      payments,
      expenses,
      auditLogs,
      unlockAdmin,
      lockAdmin,
    ]
  );

  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
};

export function useLedger(): LedgerContextValue {
  const ctx = useContext(LedgerContext);
  if (!ctx) {
    throw new Error('useLedger must be used inside LedgerProvider');
  }
  return ctx;
}
