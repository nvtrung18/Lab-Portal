import { ErrorState } from '../../../shared/components';
import { SectionCard } from '../../research/components/DetailKit';
import { useMyCleaningTasks } from '../hooks';
import { useI18n } from '../../../shared/i18n';
import { CleaningItem } from './CleaningItem';

export function MyCleaningTasks() {
  const { t } = useI18n();
  const { data: tasks = [], isError, isFetching, isLoading, refetch } = useMyCleaningTasks();

  if (isLoading) {
    return <div aria-busy="true" className="h-32 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />;
  }

  if (isError) {
    return <ErrorState onRetry={() => void refetch()}>{t('cleaning.loadFailed')}</ErrorState>;
  }

  return (
    <SectionCard
      action={isFetching ? <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('cleaning.updating')}</span> : undefined}
      title={t('cleaning.myTasks')}
    >
      {!tasks.length ? (
        <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">
          {t('cleaning.noTasks')}
        </p>
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <CleaningItem key={task.id ?? `slot-${task.slotId}`} task={task} />
          ))}
        </div>
      )}
    </SectionCard>
  );
}
