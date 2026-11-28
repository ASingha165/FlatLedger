export type UserRole = 'admin' | 'resident';
export type LanguageCode = 'en' | 'bn';
export type PaymentStatus = 'PAID' | 'PARTIAL' | 'UNPAID';
export type ExpenseCategory = 'Electricity Bill';
export type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

export type ColumnKind =
  | 'resident'
  | 'flat'
  | 'due'
  | 'paid'
  | 'outstanding'
  | 'status'
  | 'custom';

export interface TableColumnConfig {
  id: string;
  label: string;
  order: number;
  visible: boolean;
  kind: ColumnKind;
  isDefault?: boolean;
}

export interface BuildingSettings {
  buildingHeading: string;
  startingYear: number;
  openingBalancePaise: number;
  defaultMonthlyDuePaise: number;
  language: LanguageCode;
  residentCanViewExpenses: boolean;
  residentCanDownloadPdf: boolean;
  residentCanDownloadExcel: boolean;
  columns: TableColumnConfig[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface Resident {
  id: string;
  residentName: string;
  flatNumber?: string;
  active: boolean;
  customValues?: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

/** Legacy flat entity preserved only for explicit migration of historical records. */
export interface Flat {
  id: string;
  flatNumber: string;
  flatName: string;
  active: boolean;
  customValues?: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyDue {
  id: string;
  residentId?: string;
  flatId?: string;
  year: number;
  month: number; // 0 = January, 11 = December
  dueAmountPaise: number;
  paidAmountPaise: number;
  customValues?: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  dueId: string;
  residentId?: string;
  flatId?: string;
  year: number; // Allocated billing year
  month: number; // Allocated billing month (0..11)
  amountPaise: number;
  paymentDate: string; // YYYY-MM-DD (actual date paid)
  remarks: string;
  status: 'active' | 'reversed' | 'corrected';
  reversesPaymentId?: string;
  idempotencyKey?: string;
  createdAt: string;
  createdBy: string;
}

export interface ExpenseRecord {
  id: string;
  category: ExpenseCategory;
  amountPaise: number;
  billingYear: number;
  billingMonth: number; // 0..11
  paymentDate: string; // YYYY-MM-DD
  remarks: string;
  receiptUrl?: string;
  receiptPath?: string;
  receiptName?: string;
  status: 'active' | 'corrected' | 'reversed';
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface AuditLog {
  id: string;
  action: string;
  entityType: 'settings' | 'resident' | 'flat' | 'due' | 'payment' | 'expense' | 'member';
  entityId: string;
  summary: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  actorUid: string;
  actorEmail: string;
  createdAt: string;
}

export interface BuildingMember {
  uid: string;
  email: string;
  role: UserRole;
  displayName?: string;
  active: boolean;
  createdAt: string;
}
