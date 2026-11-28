import type { LanguageCode, PaymentStatus } from '../types';

export const MONTH_NAMES: Record<LanguageCode, string[]> = {
  en: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
  bn: [
    'জানুয়ারি',
    'ফেব্রুয়ারি',
    'মার্চ',
    'এপ্রিল',
    'মে',
    'জুন',
    'জুলাই',
    'আগস্ট',
    'সেপ্টেম্বর',
    'অক্টোবর',
    'নভেম্বর',
    'ডিসেম্বর',
  ],
};

export interface Translations {
  appTitle: string;
  buildingNotConfigured: string;
  residentBadge: string;
  adminBadge: string;
  signInAdmin: string;
  signOut: string;
  navDashboard: string;
  navRecords: string;
  navExpenses: string;
  navSettings: string;
  dashTitle: string;
  dashSubtitle: string;
  labelYear: string;
  labelMonth: string;
  allMonths: string;
  cardCollected: string;
  cardExpenses: string;
  cardBalance: string;
  cardOutstanding: string;
  noPaymentsYet: string;
  noExpensesYet: string;
  balanceFormula: string;
  noUnpaidFlats: string;
  recentTxTitle: string;
  openMonthlyRecords: string;
  searchTransactions: string;
  noTransactionsYet: string;
  recordsTitle: string;
  recordsSubtitle: string;
  searchFlats: string;
  searchFlatsPlaceholder: string;
  addFlat: string;
  recordPayment: string;
  downloadPdf: string;
  downloadExcel: string;
  statusIndicators: string;
  statusPaid: string;
  statusPartial: string;
  statusUnpaid: string;
  configureColumns: string;
  noFlatsYet: string;
  expensesTitle: string;
  expensesSubtitle: string;
  totalExpenditure: string;
  addExpense: string;
  categoryElectricity: string;
  amount: string;
  billingMonth: string;
  billingYear: string;
  paymentDate: string;
  optionalReceipt: string;
  optionalRemarks: string;
  expenditureHistory: string;
  residentReadOnlyExpenses: string;
  settingsTitle: string;
  settingsSubtitle: string;
  settingsReadOnlyNotice: string;
  buildingSetup: string;
  buildingTitleLabel: string;
  startingYearLabel: string;
  openingBalanceLabel: string;
  defaultMonthlyDueLabel: string;
  saveBuildingSetup: string;
  customColumnsTitle: string;
  customColumnsSubtitle: string;
  addColumn: string;
  flatManagementTitle: string;
  flatManagementSubtitle: string;
  languageVisibilityTitle: string;
  displayLanguage: string;
  saving: string;
  saved: string;
  failed: string;
}

const EN: Translations = {
  appTitle: 'FlatLedger',
  buildingNotConfigured: 'Building Title: Not configured yet',
  residentBadge: 'Resident (View Only)',
  adminBadge: 'Administrator',
  signInAdmin: 'Admin Sign In',
  signOut: 'Sign Out',
  navDashboard: 'Dashboard',
  navRecords: 'Monthly Records',
  navExpenses: 'Expenses',
  navSettings: 'Settings',
  dashTitle: 'Building Summary',
  dashSubtitle:
    'Clear overview of maintenance collected, building expenses, and available balance.',
  labelYear: 'Year',
  labelMonth: 'Month',
  allMonths: 'All Months',
  cardCollected: 'Total Maintenance Collected',
  cardExpenses: 'Total Expenses',
  cardBalance: 'Available Balance',
  cardOutstanding: 'Outstanding Maintenance',
  noPaymentsYet: 'No payments recorded yet',
  noExpensesYet: 'No expenses recorded yet',
  balanceFormula: 'Opening balance + collected − expenses',
  noUnpaidFlats: 'No unpaid residents for this period',
  recentTxTitle: 'Recent Transactions',
  openMonthlyRecords: 'Open Monthly Records',
  searchTransactions: 'Search transactions by resident, remark, or category',
  noTransactionsYet: 'No transactions recorded for this period yet.',
  recordsTitle: 'Monthly Records',
  recordsSubtitle: 'Select a year and month to view or update resident maintenance records.',
  searchFlats: 'Search Residents',
  searchFlatsPlaceholder: 'Search by resident name or flat number',
  addFlat: 'Add Resident',
  recordPayment: 'Record Payment',
  downloadPdf: 'Download PDF',
  downloadExcel: 'Download Excel',
  statusIndicators: 'Status Indicators:',
  statusPaid: 'Paid',
  statusPartial: 'Partial',
  statusUnpaid: 'Unpaid',
  configureColumns: 'Configure Table Columns',
  noFlatsYet:
    'No residents have been added yet. An administrator can add residents here or in Settings.',
  expensesTitle: 'Expenses',
  expensesSubtitle:
    'Track building expenditure. Currently configured for Electricity Bill payments.',
  totalExpenditure: 'Total Expenditure',
  addExpense: 'Add Expense',
  categoryElectricity: 'Electricity Bill',
  amount: 'Amount (₹)',
  billingMonth: 'Billing Month',
  billingYear: 'Billing Year',
  paymentDate: 'Payment Date',
  optionalReceipt: 'Optional Receipt Upload',
  optionalRemarks: 'Optional Remarks',
  expenditureHistory: 'Expenditure History',
  residentReadOnlyExpenses:
    'You are viewing in Resident (Read-Only) mode. Unlock Administrator mode using the Admin PIN button at the top right to add or edit expenses.',
  settingsTitle: 'Administrator Settings',
  settingsSubtitle:
    'Configure building details, flats, table columns, language, and resident permissions.',
  settingsReadOnlyNotice:
    'Settings can only be changed by an Administrator. Use the Admin PIN button at the top right to unlock editing.',
  buildingSetup: 'Building & Ledger Setup',
  buildingTitleLabel: 'Building Heading',
  startingYearLabel: 'Starting Financial Year',
  openingBalanceLabel: 'Opening Balance (₹)',
  defaultMonthlyDueLabel: 'Default Monthly Maintenance (₹)',
  saveBuildingSetup: 'Save Building Setup',
  customColumnsTitle: 'Custom Table Columns',
  customColumnsSubtitle: 'Add, rename, reorder, or hide columns for Monthly Records.',
  addColumn: 'Add Column',
  flatManagementTitle: 'Resident Management',
  flatManagementSubtitle: 'Add, edit, deactivate, or delete residents in this building.',
  languageVisibilityTitle: 'Language & Visibility',
  displayLanguage: 'Display Language',
  saving: 'Saving…',
  saved: 'Saved to cloud',
  failed: 'Save failed',
};

const BN: Translations = {
  appTitle: 'FlatLedger',
  buildingNotConfigured: 'ভবনের নাম: এখনো সেট করা হয়নি',
  residentBadge: 'বাসিন্দা (শুধুমাত্র দেখার জন্য)',
  adminBadge: 'প্রশাসক',
  signInAdmin: 'প্রশাসক লগইন',
  signOut: 'লগআউট',
  navDashboard: 'ড্যাশবোর্ড',
  navRecords: 'মাসিক হিসাব',
  navExpenses: 'খরচ',
  navSettings: 'সেটিংস',
  dashTitle: 'ভবনের সারসংক্ষেপ',
  dashSubtitle: 'আদায় করা রক্ষণাবেক্ষণ, খরচ এবং অবশিষ্ট তহবিলের সহজ হিসাব।',
  labelYear: 'বছর',
  labelMonth: 'মাস',
  allMonths: 'সব মাস',
  cardCollected: 'মোট রক্ষণাবেক্ষণ আদায়',
  cardExpenses: 'মোট খরচ',
  cardBalance: 'বর্তমান তহবিল',
  cardOutstanding: 'বকেয়া রক্ষণাবেক্ষণ',
  noPaymentsYet: 'এখনো কোনো জমা রেকর্ড হয়নি',
  noExpensesYet: 'এখনো কোনো খরচ রেকর্ড হয়নি',
  balanceFormula: 'প্রারম্ভিক তহবিল + মোট আদায় − মোট খরচ',
  noUnpaidFlats: 'এই সময়ে কোনো বকেয়া বাসিন্দা নেই',
  recentTxTitle: 'সাম্প্রতিক লেনদেন',
  openMonthlyRecords: 'মাসিক হিসাব দেখুন',
  searchTransactions: 'বাসিন্দা, মন্তব্য বা ধরন দিয়ে খুঁজুন',
  noTransactionsYet: 'এই সময়ের জন্য এখনো কোনো লেনদেন নেই।',
  recordsTitle: 'মাসিক হিসাব',
  recordsSubtitle: 'বাসিন্দাদের রক্ষণাবেক্ষণ দেখতে বা আপডেট করতে বছর ও মাস নির্বাচন করুন।',
  searchFlats: 'বাসিন্দা খুঁজুন',
  searchFlatsPlaceholder: 'বাসিন্দার নাম বা ফ্ল্যাট নম্বর লিখুন',
  addFlat: 'বাসিন্দা যোগ করুন',
  recordPayment: 'জমা লিখুন',
  downloadPdf: 'PDF ডাউনলোড',
  downloadExcel: 'Excel ডাউনলোড',
  statusIndicators: 'অবস্থা নির্দেশক:',
  statusPaid: 'পরিশোধিত',
  statusPartial: 'আংশিক',
  statusUnpaid: 'বকেয়া',
  configureColumns: 'টেবিল কলাম সাজান',
  noFlatsYet:
    'এখনো কোনো বাসিন্দা যোগ করা হয়নি। প্রশাসক এখান থেকে বা সেটিংস থেকে বাসিন্দা যোগ করতে পারেন।',
  expensesTitle: 'খরচ',
  expensesSubtitle: 'ভবনের খরচ পরিচালনা করুন। বর্তমানে বিদ্যুৎ বিল যুক্ত আছে।',
  totalExpenditure: 'মোট খরচ',
  addExpense: 'খরচ যোগ করুন',
  categoryElectricity: 'বিদ্যুৎ বিল',
  amount: 'পরিমাণ (₹)',
  billingMonth: 'বিলের মাস',
  billingYear: 'বিলের বছর',
  paymentDate: 'পরিশোধের তারিখ',
  optionalReceipt: 'রসিদ আপলোড (ঐচ্ছিক)',
  optionalRemarks: 'মন্তব্য (ঐচ্ছিক)',
  expenditureHistory: 'খরচের তালিকা',
  residentReadOnlyExpenses:
    'আপনি শুধুমাত্র দেখার মোডে আছেন। খরচ যোগ বা পরিবর্তন করতে উপরে ডানদিকে Admin PIN ব্যবহার করুন।',
  settingsTitle: 'প্রশাসক সেটিংস',
  settingsSubtitle: 'ভবনের তথ্য, ফ্ল্যাট, কলাম, ভাষা এবং বাসিন্দাদের অনুমতি সেট করুন।',
  settingsReadOnlyNotice:
    'সেটিংস শুধুমাত্র প্রশাসক পরিবর্তন করতে পারবেন। উপরে ডানদিকে Admin PIN বোতাম ব্যবহার করুন।',
  buildingSetup: 'ভবন ও হিসাব সেটআপ',
  buildingTitleLabel: 'ভবনের শিরোনাম',
  startingYearLabel: 'শুরুর অর্থবছর',
  openingBalanceLabel: 'প্রারম্ভিক তহবিল (₹)',
  defaultMonthlyDueLabel: 'ডিফল্ট মাসিক রক্ষণাবেক্ষণ (₹)',
  saveBuildingSetup: 'সেটআপ সংরক্ষণ করুন',
  customColumnsTitle: 'টেবিলের কলাম',
  customColumnsSubtitle: 'মাসিক হিসাবের কলাম যোগ, নাম পরিবর্তন বা লুকান।',
  addColumn: 'কলাম যোগ করুন',
  flatManagementTitle: 'বাসিন্দা পরিচালনা',
  flatManagementSubtitle: 'ভবনের বাসিন্দা যোগ, সম্পাদনা, নিষ্ক্রিয় বা মুছে ফেলুন।',
  languageVisibilityTitle: 'ভাষা ও প্রদর্শন',
  displayLanguage: 'ভাষা নির্বাচন',
  saving: 'সংরক্ষণ হচ্ছে…',
  saved: 'ক্লাউডে সংরক্ষিত',
  failed: 'সংরক্ষণ ব্যর্থ হয়েছে',
};

export function t(lang: LanguageCode): Translations {
  return lang === 'bn' ? BN : EN;
}

export function translateStatus(status: PaymentStatus, lang: LanguageCode): string {
  const dict = t(lang);
  if (status === 'PAID') return dict.statusPaid;
  if (status === 'PARTIAL') return dict.statusPartial;
  return dict.statusUnpaid;
}
