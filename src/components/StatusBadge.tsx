import React from 'react';
import type { LanguageCode, PaymentStatus } from '../types';
import { translateStatus } from '../utils/i18n';

interface StatusBadgeProps {
  status: PaymentStatus;
  lang: LanguageCode;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, lang }) => {
  const label = translateStatus(status, lang);

  if (status === 'PAID') {
    return (
      <span
        role="status"
        className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-success-container text-on-success-container"
      >
        <span className="material-symbols-outlined text-body-md" aria-hidden="true">
          check_circle
        </span>
        <span className="font-body text-label-md">{label}</span>
      </span>
    );
  }

  if (status === 'PARTIAL') {
    return (
      <span
        role="status"
        className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-warning-container text-on-warning-container"
      >
        <span className="material-symbols-outlined text-body-md" aria-hidden="true">
          pending
        </span>
        <span className="font-body text-label-md">{label}</span>
      </span>
    );
  }

  return (
    <span
      role="status"
      className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-error-container text-light-on-error-container"
    >
      <span className="material-symbols-outlined text-body-md" aria-hidden="true">
        cancel
      </span>
      <span className="font-body text-label-md">{label}</span>
    </span>
  );
};
