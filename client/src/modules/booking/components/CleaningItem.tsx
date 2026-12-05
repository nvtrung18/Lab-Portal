import { CalendarDays, Sparkles } from 'lucide-react';

import type { CleaningTask } from '../api';
import { Badge, type BadgeVariant } from '../../../shared/components';
import { useI18n } from '../../../shared/i18n';
import { formatCleaningStatus } from '../utils';
import { formatDateTime } from '../../penalty/utils';
import { ConfirmCleaningButton } from './ConfirmCleaningButton';

interface CleaningItemProps {
  task: CleaningTask;
}

function statusVariant(status: string): BadgeVariant {
  if (status === 'DONE' || status === 'COMPLETED') return 'success';
  if (status === 'ASSIGNED' || status === 'IN_PROGRESS') return 'info';
  if (status === 'PENDING') return 'warning';
  return 'neutral';
}

export function CleaningItem({ task }: CleaningItemProps) {
  const { locale, t } = useI18n();
  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700 sm:flex-row sm:items-center">
      <span aria-hidden="true" className="app-icon-badge flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"><Sparkles className="h-5 w-5" /></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="break-words font-semibold text-slate-950 dark:text-white">{task.labName ?? t('cleaning.noLab')}</h4>
          <Badge variant={statusVariant(task.status)}>{formatCleaningStatus(task.status)}</Badge>
        </div>
        <p className="mt-1 flex items-center gap-1.5 text-sm tabular-nums text-slate-600 dark:text-slate-300">
          <CalendarDays aria-hidden="true" className="h-4 w-4" />
          {formatDateTime(task.startTime, locale)} – {formatDateTime(task.endTime, locale)}
        </p>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {task.completedAt
            ? `${t('cleaning.completedAt')}: ${formatDateTime(task.completedAt, locale)}`
            : `${t('cleaning.assignedAt')}: ${formatDateTime(task.startedAt ?? task.assignedAt ?? task.createdAt, locale)}`}
        </p>
      </div>
      <div className="shrink-0">
        <ConfirmCleaningButton taskId={task.id} status={task.status} />
      </div>
    </article>
  );
}
