import { memo, useMemo } from 'react';

import { useI18n } from '../../../shared/i18n';
import type { DashboardStats } from '../types';

interface TaskProgressChartProps {
  taskProgress: DashboardStats['taskProgress'];
}

const BAR_COLOR = {
  todo: 'bg-slate-400',
  doing: 'bg-sky-500',
  waitingReview: 'bg-indigo-500',
  needsRevision: 'bg-amber-500',
  done: 'bg-emerald-500',
  overdue: 'bg-rose-500',
} as const;

export const TaskProgressChart = memo(function TaskProgressChart({ taskProgress }: TaskProgressChartProps) {
  const { t } = useI18n();
  const items = useMemo(
    () => (['todo', 'doing', 'waitingReview', 'needsRevision', 'done', 'overdue'] as const).map((key) => ({
        key,
        label: t(`research.task.status.${key}`),
        value: safeNumber(taskProgress[key]),
      })),
    [taskProgress, t],
  );
  const total = useMemo(() => items.reduce((sum, item) => sum + item.value, 0), [items]);

  if (total === 0) {
    return <p className="text-sm text-slate-600 dark:text-slate-300">{t('common.empty')}</p>;
  }

  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div key={item.key}>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="font-medium text-slate-700 dark:text-slate-200">{item.label}</span>
            <span className="tabular-nums text-slate-500 dark:text-slate-400">{item.value}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className={`h-full rounded-full ${BAR_COLOR[item.key]}`} style={{ width: `${getPercent(item.value, total)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
});

function getPercent(value: number, total: number) {
  const safeTotal = safeNumber(total);
  if (safeTotal === 0) {
    return 0;
  }
  return Math.max(0, Math.min(100, (safeNumber(value) / safeTotal) * 100));
}

function safeNumber(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
