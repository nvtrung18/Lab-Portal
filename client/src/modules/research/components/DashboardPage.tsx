import axios from 'axios';
import {
  AlarmClock,
  FileCheck2,
  FileText,
  Flag,
  ListChecks,
  Package,
  Star,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { useMemo } from 'react';

import { EmptyState, ErrorState } from '../../../shared/components';
import { useI18n } from '../../../shared/i18n';
import type { UserProfileResponse } from '../../user/api/user.api';
import { useProjectDashboardStats, useResearchLogs, useProductsByProject } from '../hooks';
import type { DashboardStats, ResearchProductStatus, ResearchProductType } from '../types';
import { getMilestoneStatusLabel } from '../adapters/dashboardAdapter';
import { Avatar, MetricCard, ProgressBar, SectionCard } from './DetailKit';
import { TaskProgressChart } from './TaskProgressChart';
import { getStatusClass } from '../utils';

interface DashboardPageProps {
  projectId: number;
  currentUser?: UserProfileResponse | null;
  role: string;
  groupRole?: string | null;
}

type MetricTone = 'teal' | 'amber' | 'rose' | 'indigo' | 'emerald' | 'slate';

type StatCardModel = {
  title: string;
  value: number | string;
  suffix?: string;
  icon: LucideIcon;
  tone: MetricTone;
  attention?: boolean;
  progress?: number;
};

const MAX_VISIBLE_MILESTONES = 20;
const MAX_VISIBLE_GROUPS = 10;

export function DashboardPage({ projectId, role, groupRole }: DashboardPageProps) {
  const { locale, t } = useI18n();
  const { data: stats, error, isError, isFetching, isLoading, refetch } = useProjectDashboardStats(projectId);
  const { data: logsData } = useResearchLogs(projectId);
  const { data: products = [] } = useProductsByProject(projectId);

  const statsForProject = useMemo(() => (stats?.projectId === projectId ? stats : undefined), [projectId, stats]);
  const cards = useMemo(() => buildStatCards(statsForProject, t), [statsForProject, t]);
  const taskChartData = useMemo(() => getTaskProgressData(statsForProject), [statsForProject]);
  const milestoneProgressData = useMemo(() => statsForProject?.milestoneProgress ?? [], [statsForProject]);
  const groupProgressData = useMemo(() => statsForProject?.groupProgress ?? [], [statsForProject]);
  const visibleMilestones = useMemo(
    () => milestoneProgressData.slice(0, MAX_VISIBLE_MILESTONES),
    [milestoneProgressData],
  );
  const hiddenMilestoneCount = Math.max(0, milestoneProgressData.length - MAX_VISIBLE_MILESTONES);
  const visibleGroups = useMemo(() => groupProgressData.slice(0, MAX_VISIBLE_GROUPS), [groupProgressData]);
  const hiddenGroupCount = Math.max(0, groupProgressData.length - MAX_VISIBLE_GROUPS);

  const logs = useMemo(() => {
    if (!logsData) return [];
    return logsData.pages.flat();
  }, [logsData]);
  const recentLogs = useMemo(() => logs.slice(0, 5), [logs]);

  const recentProducts = useMemo(() => {
    return [...products]
      .sort((a, b) => {
        const timeA = new Date(a.submittedAt || a.createdAt || 0).getTime();
        const timeB = new Date(b.submittedAt || b.createdAt || 0).getTime();
        return timeB - timeA;
      })
      .slice(0, 5);
  }, [products]);

  const isEmpty = useMemo(() => isDashboardEmpty(statsForProject), [statsForProject]);
  const scopeLabel = useMemo(() => resolveScopeLabel(statsForProject, role, groupRole, t), [groupRole, role, statsForProject, t]);
  const errorMessage = useMemo(() => getDashboardErrorMessage(error, t), [error, t]);
  const isForbidden = useMemo(() => isForbiddenError(error), [error]);
  const isStatsLoading = isLoading || (isFetching && !statsForProject);

  if (isStatsLoading) {
    return (
      <section aria-busy="true" className="space-y-5">
        <DashboardHeader scopeLabel={scopeLabel} t={t} />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <div className="h-32 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" key={index} />
          ))}
        </div>
      </section>
    );
  }

  if (isError) {
    return (
      <section className="space-y-5">
        <DashboardHeader scopeLabel={scopeLabel} t={t} />
        <ErrorState onRetry={!isForbidden ? () => refetch() : undefined}>
          {errorMessage}
        </ErrorState>
      </section>
    );
  }

  if (!statsForProject || isEmpty) {
    return (
      <section className="space-y-5">
        <DashboardHeader scopeLabel={scopeLabel} t={t} />
        <EmptyState>{t('common.empty')}</EmptyState>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <DashboardHeader scopeLabel={scopeLabel} t={t} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <MetricCard
            attention={card.attention}
            icon={card.icon}
            key={card.title}
            label={card.title}
            progress={card.progress}
            suffix={card.suffix}
            tone={card.tone}
            value={card.value}
          />
        ))}
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <SectionCard title={t('research.dashboard.taskProgress')}>
          <TaskProgressChart taskProgress={taskChartData} />
        </SectionCard>

        <SectionCard title={t('research.dashboard.milestones')}>
          {!milestoneProgressData.length ? (
            <p className="text-sm text-slate-600 dark:text-slate-300">{t('research.dashboard.noMilestones')}</p>
          ) : (
            <div className="space-y-4">
              {visibleMilestones.map((milestone) => (
                <div key={milestone.milestoneId || milestone.title}>
                  <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 break-words font-medium text-slate-800 dark:text-slate-100">{milestone.title || t('research.dashboard.unnamedMilestone')}</span>
                    <span className="text-slate-500 dark:text-slate-400">{getMilestoneStatusLabel(milestone.status, locale)}</span>
                  </div>
                  <ProgressBar className="mt-2" value={milestone.progressPercent} />
                </div>
              ))}
              {hiddenMilestoneCount ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('research.dashboard.moreMilestones', undefined, { count: hiddenMilestoneCount })}</p>
              ) : null}
            </div>
          )}
        </SectionCard>
      </div>

      {statsForProject.scope !== 'ME' ? (
        <SectionCard title={t('research.dashboard.groupProgress')}>
          {!groupProgressData.length ? (
            <p className="text-sm text-slate-600 dark:text-slate-300">{t('research.dashboard.noGroupData')}</p>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 lg:grid-cols-2">
                {visibleGroups.map((group) => (
                  <article className="min-w-0 rounded-xl border border-slate-200 p-4 dark:border-slate-700" key={group.groupId || group.groupName}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="min-w-0 break-words font-semibold text-slate-950 dark:text-white">{group.groupName || t('research.dashboard.unnamedGroup')}</h4>
                      <span className="text-sm text-slate-500 dark:text-slate-400">{t('research.dashboard.memberCount', undefined, { count: group.memberCount })}</span>
                    </div>
                    <div className="mt-3 flex items-center gap-3">
                      <ProgressBar className="flex-1" value={group.taskCompletionRate} />
                      <span className="w-10 text-right text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-200">{Math.round(safeNumber(group.taskCompletionRate))}%</span>
                    </div>
                    <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                      <Metric label={t('research.report.submitted')} value={group.reportCount} />
                      <Metric label={t('research.product.title')} value={group.productCount} />
                      <Metric label={t('adminDashboard.averageScore')} value={formatScore(group.averageEvaluationScore, t)} />
                    </dl>
                  </article>
                ))}
              </div>
              {hiddenGroupCount ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('research.dashboard.moreGroups', undefined, { count: hiddenGroupCount })}</p>
              ) : null}
            </div>
          )}
        </SectionCard>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <SectionCard title={t('research.dashboard.recentLogs')}>
          {!recentLogs.length ? (
            <p className="text-sm text-slate-600 dark:text-slate-300">{t('research.dashboard.noLogs')}</p>
          ) : (
            <ul className="space-y-4">
              {recentLogs.map((log) => (
                <li className="flex gap-3" key={log.id}>
                  <Avatar name={log.authorName || t('research.role.member')} size="sm" />
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-x-3">
                      <span className="min-w-0 break-words font-semibold text-slate-900 dark:text-slate-100">{log.authorName || t('research.role.member')}</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {log.workDate ? new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN').format(new Date(log.workDate)) : ''}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 break-words text-slate-600 dark:text-slate-300">{log.content}</p>
                    {log.taskTitle ? (
                      <span className="mt-1.5 inline-block rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {t('research.dashboard.taskPrefix', undefined, { name: log.taskTitle })}
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t('research.dashboard.recentProducts')}>
          {!recentProducts.length ? (
            <p className="text-sm text-slate-600 dark:text-slate-300">{t('research.dashboard.noProducts')}</p>
          ) : (
            <ul className="space-y-3">
              {recentProducts.map((product) => (
                <li className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700" key={product.id}>
                  <div className="min-w-0">
                    <h4 className="break-words text-sm font-semibold text-slate-900 dark:text-slate-100">{product.title}</h4>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {t('research.dashboard.submittedBy', undefined, { name: product.submittedByName || t('common.notUpdated') })}
                      {' · '}
                      {t('research.dashboard.productType', undefined, { type: getProductTypeLabel(product.productType, t) })}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${getStatusClass(product.status)}`}>
                    {getProductStatusLabel(product.status, t)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </section>
  );
}

function DashboardHeader({ scopeLabel, t }: { scopeLabel: string; t: ReturnType<typeof useI18n>['t'] }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <h2 className="text-xl font-semibold text-slate-950 dark:text-white">{t('research.dashboard.title')}</h2>
      <span className="w-fit rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
        {scopeLabel}
      </span>
    </div>
  );
}

function buildStatCards(stats: DashboardStats | undefined, t: ReturnType<typeof useI18n>['t']): StatCardModel[] {
  if (!stats) {
    return [];
  }

  const mine = stats.scope === 'ME';
  return [
    {
      title: stats.scope === 'PROJECT' ? t('research.dashboard.member') : stats.scope === 'GROUP' ? t('research.dashboard.groupMembers') : t('research.dashboard.personal'),
      value: stats.cards.memberCount,
      icon: UsersRound,
      tone: 'teal',
    },
    {
      title: mine ? t('research.dashboard.myTasks') : t('research.dashboard.taskProgressCard'),
      value: formatNumber(stats.cards.taskCompletionRate),
      suffix: '%',
      icon: ListChecks,
      tone: 'emerald',
      progress: stats.cards.taskCompletionRate,
    },
    {
      title: mine ? t('research.dashboard.myOverdueTasks') : t('research.dashboard.overdueTasks'),
      value: stats.cards.overdueTaskCount,
      icon: AlarmClock,
      tone: 'rose',
      attention: stats.cards.overdueTaskCount > 0,
    },
    {
      title: mine ? t('research.dashboard.myReports') : t('research.dashboard.submittedReports'),
      value: stats.cards.reportCount,
      icon: FileText,
      tone: 'indigo',
    },
    {
      title: mine ? t('research.dashboard.myApprovedReports') : t('research.dashboard.approvedReports'),
      value: stats.cards.approvedReportCount,
      icon: FileCheck2,
      tone: 'emerald',
    },
    {
      title: mine ? t('research.dashboard.myProducts') : t('research.dashboard.products'),
      value: stats.cards.productCount,
      icon: Package,
      tone: 'indigo',
    },
    {
      title: mine ? t('research.dashboard.myScore') : t('research.dashboard.averageScore'),
      value: formatScore(stats.cards.averageEvaluationScore, t),
      icon: Star,
      tone: 'amber',
    },
    {
      title: t('research.dashboard.completedMilestones'),
      value: stats.cards.completedMilestoneCount,
      icon: Flag,
      tone: 'teal',
    },
  ];
}

function getTaskProgressData(stats?: DashboardStats) {
  return stats?.taskProgress ?? {
    todo: 0,
    doing: 0,
    waitingReview: 0,
    needsRevision: 0,
    done: 0,
    overdue: 0,
  };
}

function resolveScopeLabel(stats: DashboardStats | undefined, role: string, groupRole: string | null | undefined, t: ReturnType<typeof useI18n>['t']) {
  if (stats?.scope === 'GROUP') {
    return t('research.dashboard.scopeGroup');
  }
  if (stats?.scope === 'ME') {
    return t('research.dashboard.scopeMe');
  }
  if (stats?.scope === 'PROJECT') {
    return t('research.dashboard.scopeProject');
  }
  if (role === 'LAB_MANAGER') {
    return t('research.dashboard.scopeProject');
  }
  if (groupRole === 'LEADER') {
    return t('research.dashboard.scopeGroup');
  }
  return t('research.dashboard.scopeMe');
}

function isDashboardEmpty(stats?: DashboardStats) {
  if (!stats) {
    return true;
  }

  return (
    stats.cards.taskCount === 0 &&
    stats.cards.reportCount === 0 &&
    stats.cards.productCount === 0 &&
    stats.cards.memberCount === 0
  );
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
      <dt className="truncate text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-slate-100">{value}</dd>
    </div>
  );
}

function formatScore(value: number | null, t: ReturnType<typeof useI18n>['t']) {
  return value == null ? t('research.dashboard.noScore') : formatNumber(value);
}

function formatNumber(value: number) {
  const safeValue = safeNumber(value);
  return Number.isInteger(safeValue) ? String(safeValue) : safeValue.toFixed(1);
}

function safeNumber(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function getDashboardErrorMessage(error: unknown, t: ReturnType<typeof useI18n>['t']) {
  if (isForbiddenError(error)) {
    return t('research.dashboard.forbidden');
  }
  return t('research.dashboard.loadFailed');
}

function getProductTypeLabel(type: ResearchProductType, t: ReturnType<typeof useI18n>['t']) {
  const key = {
    FINAL_REPORT: 'finalReport',
    SLIDE: 'slide',
    SOURCE_CODE: 'sourceCode',
    DATASET: 'dataset',
    DEMO_VIDEO: 'demoVideo',
    PAPER: 'paper',
    SOFTWARE_DEMO: 'softwareDemo',
    OTHER: 'other',
  }[type];
  return t(`research.product.type.${key}`);
}

function getProductStatusLabel(status: ResearchProductStatus, t: ReturnType<typeof useI18n>['t']) {
  const key = {
    SUBMITTED: 'submitted',
    ACCEPTED: 'accepted',
    NEEDS_REVISION: 'needsRevision',
    REJECTED: 'rejected',
  }[status];
  return t(`research.product.status.${key}`);
}

function isForbiddenError(error: unknown) {
  return axios.isAxiosError(error) && error.response?.status === 403;
}
