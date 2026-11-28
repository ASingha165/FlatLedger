import { paiseToRupees } from '../accounting/engine';
import type { LanguageCode } from '../types';

export function formatCurrency(paise: number, lang: LanguageCode = 'en'): string {
  const rupees = paiseToRupees(paise);
  const formatted = new Intl.NumberFormat(lang === 'bn' ? 'bn-IN' : 'en-IN', {
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
  return `₹${formatted}`;
}

export function formatPlainAmount(paise: number): string {
  const rupees = paiseToRupees(paise);
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function formatDateDisplay(isoDate: string, lang: LanguageCode = 'en'): string {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-IN' : 'en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(parsed);
}
