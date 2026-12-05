import { CalendarDays, Clock3, Sparkles, UsersRound } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Badge, Button, EmptyState, ErrorState, PageHeader, type BadgeVariant } from '../../../shared/components';
import { getManagedLabId } from '../../../shared/utils/membership';
import type { CleaningTask } from '../../booking/api';
import { AssignCleaningModal } from '../../booking/components';
import { useCancelCleaningTask, useLabCleaningTasks } from '../../booking/hooks';
import {
  formatCleaningStatus,
  isSameSlotDay,
  isUsableSlot,
} from '../../booking/utils';
import { Avatar, DetailTabs } from '../../research/components/DetailKit';
import { useCurrentUser } from '../../user/hooks';
import { useI18n } from '../../../shared/i18n';

function isDoneStatus(status: string) {
  return status === 'DONE' || status === 'COMPLETED';
}

function canAssign(task: CleaningTask) {
  return !isDoneStatus(task.status);
}

function canCancel(task: CleaningTask) {
  return Boolean(task.id) && task.status !== 'CANCELLED' && !isDoneStatus(task.status);
}

function statusVariant(status: string): BadgeVariant {
  if (isDoneStatus(status)) return 'success';
  if (status === 'ASSIGNED' || status === 'IN_PROGRESS') return 'info';
  if (status === 'CANCELLED') return 'neutral';
  if (status === 'PENDING') return 'warning';
  return 'neutral';
}

type Filter = 'ALL' | 'PENDING' | 'ASSIGNED' | 'DONE';

function matchesFilter(task: CleaningTask, filter: Filter) {
  if (filter === 'ALL') return true;
  if (filter === 'DONE') return isDoneStatus(task.status);
  return task.status === filter;
}

function formatDay(value: string, locale: 'vi' | 'en') {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
    weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(date);
}

function formatClock(value: string, locale: 'vi' | 'en') {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--:--';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(date);
}

export function CleaningPage() {
  const { locale, t } = useI18n();
  const [statusFilter, setStatusFilter] = useState<Filter>('ALL');
  const [assignTask, setAssignTask] = useState<CleaningTask | null>(null);
  const { data: currentUser, isLoading: isLoadingUser } = useCurrentUser();
  const managedLabId = getManagedLabId(currentUser);
  const { data: tasks = [], isLoading, isError, refetch } = useLabCleaningTasks(managedLabId);
  const cancelTask = useCancelCleaningTask(managedLabId);

  const visibleTasks = useMemo(() => tasks.filter(isUsableSlot), [tasks]);
  const filteredTasks = useMemo(
    () => visibleTasks.filter((task) => matchesFilter(task, statusFilter)),
    [statusFilter, visibleTasks],
  );
  const count = (filter: Filter) => visibleTasks.filter((task) => matchesFilter(task, filter)).length;

  if (isLoadingUser || isLoading) {
    return (
      <section aria-busy="true" className="space-y-6">
        <div className="h-28 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="h-48 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
          <div className="h-48 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
        </div>
      </section>
    );
  }

  if (!managedLabId) {
    return (
      <section className="rounded-xl border border-amber-200 bg-white p-6 text-sm text-amber-700 shadow-sm dark:border-amber-900/50 dark:bg-slate-900 dark:text-amber-400">
        {t('layout.unassignedLab')}
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl space-y-6">
      <PageHeader icon={Sparkles} title={t('cleaning.title')} />

      <DetailTabs
        active={statusFilter}
        label={t('cleaning.title')}
        onChange={setStatusFilter}
        tabs={[
          { value: 'ALL', label: t('common.all'), count: count('ALL') },
          { value: 'PENDING', label: t('cleaning.pending'), count: count('PENDING') },
          { value: 'ASSIGNED', label: t('cleaning.assigned'), count: count('ASSIGNED') },
          { value: 'DONE', label: t('cleaning.done'), count: count('DONE') },
        ]}
      />

      {isError ? (
        <ErrorState onRetry={() => refetch()}>
          {t('cleaning.loadFailed')}
        </ErrorState>
      ) : !filteredTasks.length ? (
        <EmptyState>
          {t('cleaning.empty')}
        </EmptyState>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {filteredTasks.map((task) => {
            const assignee = task.staffName || task.staffEmail;
            return (
              <li className="app-surface-elevated flex min-w-0 flex-col rounded-2xl p-5" key={task.id ?? `slot-${task.slotId}-pending`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-slate-400">
                      <CalendarDays aria-hidden="true" className="h-4 w-4" />
                      {isSameSlotDay(task.startTime, task.endTime)
                        ? formatDay(task.startTime, locale)
                        : `${formatDay(task.startTime, locale)} – ${formatDay(task.endTime, locale)}`}
                    </p>
                    <h2 className="mt-1.5 flex items-center gap-2 text-2xl font-semibold tabular-nums tracking-tight text-slate-950 dark:text-white">
                      <Clock3 aria-hidden="true" className="h-5 w-5 text-teal-600 dark:text-teal-300" />
                      {formatClock(task.startTime, locale)} – {formatClock(task.endTime, locale)}
                    </h2>
                  </div>
                  <Badge variant={statusVariant(task.status)}>{formatCleaningStatus(task.status)}</Badge>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
                    {assignee ? (
                      <Avatar name={assignee} />
                    ) : (
                      <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-dashed border-slate-300 text-slate-400 dark:border-slate-600">?</span>
                    )}
                    <div className="min-w-0 leading-tight">
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t('cleaning.assignedStudent')}</p>
                      <p className="break-words text-sm font-semibold text-slate-900 dark:text-slate-100">{assignee || t('lab.notAssigned')}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
                    <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-teal-700 shadow-sm dark:bg-slate-900 dark:text-teal-300"><UsersRound className="h-5 w-5" /></span>
                    <div className="leading-tight">
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t('cleaning.participants')}</p>
                      <p className="text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">{task.participantCount ?? 0}</p>
                    </div>
                  </div>
                </div>

                {canAssign(task) || canCancel(task) ? (
                  <div className="mt-auto pt-5">
                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
                      {canCancel(task) ? (
                        <Button
                          className="!min-w-24"
                          disabled={cancelTask.isPending}
                          loading={cancelTask.isPending}
                          loadingText={t('cleaning.cancelling')}
                          size="sm"
                          variant="dangerOutline"
                          onClick={() => {
                            if (task.id) {
                              cancelTask.mutate(task.id);
                            }
                          }}
                        >
                          {t('cleaning.cancel')}
                        </Button>
                      ) : null}
                      {canAssign(task) ? (
                        <Button className="!min-w-24" onClick={() => setAssignTask(task)} size="sm">
                          {t('cleaning.assign')}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <AssignCleaningModal
        labId={managedLabId}
        task={assignTask}
        isOpen={Boolean(assignTask)}
        onClose={() => setAssignTask(null)}
      />
    </section>
  );
}
