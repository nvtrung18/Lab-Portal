import { useState } from 'react';

import { Badge, Button, type BadgeVariant } from '../../../shared/components';
import { useI18n } from '../../../shared/i18n';
import type { Penalty } from '../types';
import {
  formatComplaintStatus,
  formatDateTime,
  formatPenaltyStatus,
  formatPenaltyType,
} from '../utils';
import { ComplaintForm } from './ComplaintForm';

interface PenaltyItemProps {
  penalty: Penalty;
  isSubmitting: boolean;
  onSubmitComplaint: (penaltyId: number, content: string) => void;
}

const PENALTY_VARIANT: Record<string, BadgeVariant> = { ACTIVE: 'warning', WAIVED: 'success', CANCELLED: 'neutral', EXPIRED: 'neutral' };
const COMPLAINT_VARIANT: Record<string, BadgeVariant> = { PENDING: 'warning', APPROVED: 'success', REJECTED: 'danger' };

export function PenaltyItem({ penalty, isSubmitting, onSubmitComplaint }: PenaltyItemProps) {
  const { locale, t } = useI18n();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const complaint = penalty.complaint;

  return (
    <article className="app-surface-elevated flex min-w-0 flex-col rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-lg font-semibold text-slate-950 dark:text-white">
            {formatPenaltyType(penalty.type, locale)}
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t('common.recordedAt')}: {formatDateTime(penalty.createdAt, locale)}
          </p>
        </div>
        <Badge variant={PENALTY_VARIANT[penalty.status] ?? 'neutral'}>
          {formatPenaltyStatus(penalty.status, locale)}
        </Badge>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
        <div className="rounded-xl bg-rose-50 p-4 text-center dark:bg-rose-950/20">
          <p className="text-3xl font-semibold tabular-nums text-rose-700 dark:text-rose-300">{penalty.point ?? penalty.amount ?? '—'}</p>
          <p className="mt-0.5 text-xs text-rose-700/80 dark:text-rose-300/80">{t('penalty.points')}</p>
        </div>
        <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('penalty.reasonLabel')}</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-800 dark:text-slate-200">{penalty.reason}</p>
        </div>
      </div>

      <div className="mt-auto pt-5">
        <div className="border-t border-slate-200 pt-4 dark:border-slate-700">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">{t('penalty.complaintContentLabel')}</p>
              <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                {complaint ? t('penalty.complaint.infoSent') : t('penalty.complaint.none')}
              </p>
            </div>
            {complaint ? (
              <Badge variant={COMPLAINT_VARIANT[complaint.status] ?? 'neutral'}>
                {formatComplaintStatus(complaint.status, locale)}
              </Badge>
            ) : (
              <Button disabled={penalty.status !== 'ACTIVE'} onClick={() => setIsFormOpen(true)} size="sm" type="button">
                {t('penalty.complaint.submit')}
              </Button>
            )}
          </div>

          {complaint ? (
            <div className="mt-4 rounded-xl border-l-4 border-amber-400 bg-amber-50/60 p-4 dark:bg-amber-950/20">
              <p className="whitespace-pre-wrap break-words text-sm text-slate-800 dark:text-slate-200">{complaint.content}</p>
              <p className="mt-3 text-xs font-medium text-slate-500 dark:text-slate-400">
                {t('penalty.complaint.sentAt')}: {formatDateTime(complaint.createdAt, locale)}
              </p>
            </div>
          ) : null}

          {isFormOpen && !complaint ? (
            <ComplaintForm
              isSubmitting={isSubmitting}
              onCancel={() => setIsFormOpen(false)}
              onSubmit={(content) => {
                onSubmitComplaint(penalty.id, content);
                setIsFormOpen(false);
              }}
            />
          ) : null}
        </div>
      </div>
    </article>
  );
}
