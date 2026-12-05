import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';

import { useI18n } from '../i18n';
import { Button } from './Button';
import { Modal } from './Modal';

interface ReasonDialogProps {
  isOpen: boolean;
  isPending?: boolean;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Label of the text field, e.g. "Reason for rejection". */
  label: string;
  /** Shown under the field until the user tries to submit it empty. */
  hint?: string;
  requiredMessage: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

/** Asks for a mandatory written reason before a decision that someone else will have to read. */
export function ReasonDialog({
  isOpen,
  isPending = false,
  title,
  subtitle,
  label,
  hint,
  requiredMessage,
  confirmLabel,
  onCancel,
  onConfirm,
}: ReasonDialogProps) {
  const { t } = useI18n();
  const fieldId = useId();
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const trimmed = reason.trim();
  const showError = touched && trimmed.length === 0;

  useEffect(() => {
    if (isOpen) {
      setReason('');
      setTouched(false);
    }
  }, [isOpen]);

  const submit = () => {
    setTouched(true);
    if (trimmed) onConfirm(trimmed);
  };

  return (
    <Modal
      closeDisabled={isPending}
      footer={(
        <>
          <Button disabled={isPending} onClick={onCancel} type="button" variant="secondary">{t('common.cancel')}</Button>
          <Button loading={isPending} onClick={submit} type="button" variant="danger">{confirmLabel}</Button>
        </>
      )}
      isOpen={isOpen}
      onClose={onCancel}
      size="sm"
      subtitle={subtitle}
      title={title}
    >
      <label className="block text-sm font-semibold text-slate-800 dark:text-slate-100" htmlFor={fieldId}>
        {label}
        <span aria-hidden="true" className="ml-1 text-red-600">*</span>
      </label>
      <textarea
        aria-describedby={`${fieldId}-hint`}
        aria-invalid={showError}
        autoFocus
        className={`mt-2 min-h-28 w-full resize-y rounded-xl border bg-white px-3 py-2.5 text-sm text-slate-950 shadow-sm outline-none transition-colors focus-visible:ring-2 dark:bg-slate-950 dark:text-white ${
          showError
            ? 'border-red-400 focus-visible:ring-red-400'
            : 'border-slate-300 focus-visible:ring-slate-500 dark:border-slate-700'
        }`}
        id={fieldId}
        maxLength={1000}
        onChange={(event) => setReason(event.target.value)}
        value={reason}
      />
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400" id={`${fieldId}-hint`}>
        {showError
          ? <span className="font-medium text-red-600 dark:text-red-400" role="alert">{requiredMessage}</span>
          : hint}
      </p>
    </Modal>
  );
}
