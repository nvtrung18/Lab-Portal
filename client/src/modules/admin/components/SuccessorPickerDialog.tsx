import { useEffect, useId, useState } from 'react';

import { Button, Modal } from '../../../shared/components';
import { useI18n } from '../../../shared/i18n';
import type { AdminUser } from '../api';

interface SuccessorPickerDialogProps {
  open: boolean;
  /** What is being removed, e.g. the display name of the role and the holder. */
  title: string;
  description?: string;
  candidates: AdminUser[];
  /** When set, a second choice is shown: the new holder of a single-holder role the leaver also held. */
  extraLabel?: string;
  extraCandidates?: AdminUser[];
  /** Roles that may be left empty let the caller skip the successor. */
  optional?: boolean;
  /** The second choice may be left empty too. */
  extraOptional?: boolean;
  /** Explains what happens when the successor is left empty. */
  emptyHint?: string;
  pending?: boolean;
  onCancel: () => void;
  onConfirm: (successorUserId: number | null, extraUserId: number | null) => void;
}

function label(user: AdminUser) {
  return `${user.fullName || user.username || user.email} (${user.email})`;
}

/** Every removal names who takes over the work of the person who leaves, unless the role may stay empty. */
export function SuccessorPickerDialog({
  open,
  title,
  description,
  candidates,
  extraLabel,
  extraCandidates = [],
  optional = false,
  extraOptional = false,
  emptyHint,
  pending = false,
  onCancel,
  onConfirm,
}: SuccessorPickerDialogProps) {
  const { t } = useI18n();
  const selectId = useId();
  const extraId = useId();
  const [successor, setSuccessor] = useState('');
  const [extra, setExtra] = useState('');

  useEffect(() => {
    if (open) {
      setSuccessor('');
      setExtra('');
    }
  }, [open]);

  if (!open) return null;

  const needsExtra = Boolean(extraLabel);
  const canConfirm = (optional || successor !== '') && (!needsExtra || extraOptional || extra !== '');

  return (
    <Modal
      title={title}
      subtitle={description}
      size="md"
      onClose={onCancel}
      closeDisabled={pending}
      footer={(
        <>
          <Button variant="outline" disabled={pending} onClick={onCancel}>{t('common.cancel')}</Button>
          <Button
            disabled={!canConfirm}
            loading={pending}
            onClick={() => onConfirm(successor ? Number(successor) : null, extra ? Number(extra) : null)}
          >
            {t('governance.confirmRemove')}
          </Button>
        </>
      )}
    >
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor={selectId}>
            {optional ? t('governance.successorOptional') : t('governance.successor')}
          </label>
          <select
            id={selectId}
            className="mt-2 block min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            value={successor}
            onChange={(event) => setSuccessor(event.target.value)}
          >
            <option value="">{optional ? t('governance.leaveEmpty') : t('governance.pickUser')}</option>
            {candidates.map((user) => <option key={user.id} value={user.id}>{label(user)}</option>)}
          </select>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {optional && successor === '' && emptyHint ? emptyHint : t('governance.successorHint')}
          </p>
        </div>
        {needsExtra ? (
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor={extraId}>
              {extraLabel}
            </label>
            <select
              id={extraId}
              className="mt-2 block min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              value={extra}
              onChange={(event) => setExtra(event.target.value)}
            >
              <option value="">{extraOptional ? t('governance.leaveEmpty') : t('governance.pickUser')}</option>
              {extraCandidates.map((user) => <option key={user.id} value={user.id}>{label(user)}</option>)}
            </select>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
