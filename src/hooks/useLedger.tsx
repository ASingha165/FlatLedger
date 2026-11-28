import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, DEFAULT_BUILDING_ID, isFirebaseConfigured } from '../firebase/config';
import {
  DEFAULT_SETTINGS,
  fetchMemberRole,
  subscribeToBuildingData,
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
  SaveState,
  UserRole,
} from '../types';

interface LedgerContextValue {
  buildingId: string;
  firebaseReady: boolean;
  user: User | null;
  member: BuildingMember | null;
  role: UserRole;
  isAdmin: boolean;
  authLoading: boolean;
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
  signIn: (email: string, password: string) => Promise<void>;
  signOutUser: () => Promise<void>;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

export const LedgerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const buildingId = DEFAULT_BUILDING_ID;
  const [user, setUser] = useState<User | null>(null);
  const [member, setMember] = useState<BuildingMember | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isFirebaseConfigured);
  const [dataLoading, setDataLoading] = useState<boolean>(false);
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
    if (!isFirebaseConfigured || !auth) {
      setAuthLoading(false);
      return;
    }

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const m = await fetchMemberRole(buildingId, nextUser.uid);
          setMember(m);
        } catch (err) {
          setMember(null);
          setDataError(
            err instanceof Error ? err.message : 'Unable to verify building membership.'
          );
        }
      } else {
        setMember(null);
      }
      setAuthLoading(false);
    });

    return () => unsub();
  }, [buildingId]);

  const role: UserRole =
    member && member.active && member.role === 'admin' ? 'admin' : 'resident';
  const isAdmin = role === 'admin';

  useEffect(() => {
    if (!isFirebaseConfigured || !user || !member?.active) {
      setFlats([]);
      setDues([]);
      setPayments([]);
      setExpenses([]);
      setAuditLogs([]);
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
        onAuditLogs: setAuditLogs,
        onError: (err) => {
          setDataError(err.message);
          setDataLoading(false);
        },
      },
      {
        includeExpenses: isAdmin || settings.residentCanViewExpenses,
        includeAuditLogs: isAdmin,
      }
    );

    return () => unsub();
  }, [buildingId, user, member?.active, isAdmin, settings.residentCanViewExpenses]);

  const setSaveFeedback = (state: SaveState, message: string | null = null) => {
    setSaveState(state);
    setSaveMessage(message);
  };

  const signIn = async (email: string, password: string) => {
    if (!auth) throw new Error('Firebase Authentication is not configured.');
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const signOutUser = async () => {
    if (!auth) return;
    await signOut(auth);
  };

  const lang = langOverride ?? settings.language;

  const value = useMemo<LedgerContextValue>(
    () => ({
      buildingId,
      firebaseReady: isFirebaseConfigured,
      user,
      member,
      role,
      isAdmin,
      authLoading,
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
      signIn,
      signOutUser,
    }),
    [
      buildingId,
      user,
      member,
      role,
      isAdmin,
      authLoading,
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
