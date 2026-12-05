import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { Button, EmptyState, ErrorState, LoadingState } from '../../../shared/components';
import { useI18n } from '../../../shared/i18n';
import {
  useCreateResearchGroup,
  useResearchGroupsByProject,
  useUpdateResearchGroup,
  useMilestonesByGroup,
  useGroupReports,
  useProductsByGroup,
  useProjectDashboardStats,
} from '../hooks';
import { useProjectMembers } from '../members';
import type { ResearchEligibleStudent, ResearchGroup, ResearchProject } from '../types';
import { groupDetailPath, useProjectsBasePath } from '../routes';
import { formatGroupStatus, getStatusClass } from '../utils';
import { CreateResearchGroupModal } from './CreateResearchGroupModal';
import { Avatar, ProgressBar } from './DetailKit';
import { EditResearchGroupModal } from './EditResearchGroupModal';

interface ResearchGroupListProps {
  project: ResearchProject;
  canCreate: boolean;
}

export function ResearchGroupList({ project, canCreate }: ResearchGroupListProps) {
  const { locale, t } = useI18n();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<ResearchGroup | null>(null);
  const { data: groups = [], isError, isLoading, refetch } = useResearchGroupsByProject(project.id);
  const { data: stats } = useProjectDashboardStats(project.id);
  // A research group is made of the project's own members; the old lab-wide student list no longer exists.
  const { data: members = [], isLoading: isLoadingStudents } = useProjectMembers(canCreate ? project.id : null);
  const students = useMemo<ResearchEligibleStudent[]>(() => members.map((member) => ({
    id: member.userId,
    userId: member.userId,
    fullName: member.fullName,
    email: member.email,
    labId: project.labId ?? 0,
    labName: '',
    role: 'STUDENT',
    status: 'ACTIVE',
  })), [members, project.labId]);
  const createGroup = useCreateResearchGroup(project.id, project.labId);
  const updateGroup = useUpdateResearchGroup(project.id, project.labId);

  return (
    <section className="min-w-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-xl font-semibold text-slate-950 dark:text-white">{t('research.group.listTitle')}</h3>
        </div>
        {canCreate ? (
          <Button onClick={() => setIsCreateOpen(true)}>
            {t('research.group.createTitle')}
          </Button>
        ) : null}
      </div>

      {isLoading ? (
        <LoadingState className="mt-5">{t('common.loading')}</LoadingState>
      ) : isError ? (
        <ErrorState className="mt-5" onRetry={() => refetch()}>
          {t('research.group.loadFailed')}
        </ErrorState>
      ) : !groups.length ? (
        <EmptyState className="mt-5">
          {t('research.group.noProjectGroups')}
        </EmptyState>
      ) : (
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {groups.map((group) => (
            <GroupCard
              key={group.id}
              group={group}
              projectId={project.id}
              stats={stats}
              canCreate={canCreate}
              locale={locale}
              t={t}
              onEdit={() => setEditingGroup(group)}
            />
          ))}
        </div>
      )}

      {canCreate ? (
        <>
          <CreateResearchGroupModal
            isOpen={isCreateOpen}
            project={project}
            students={students}
            isLoadingStudents={isLoadingStudents}
            isSubmitting={createGroup.isPending}
            onClose={() => setIsCreateOpen(false)}
            onSubmit={(payload) => createGroup.mutate(payload, { onSuccess: () => setIsCreateOpen(false) })}
          />
          <EditResearchGroupModal
            group={editingGroup}
            students={students}
            isLoadingStudents={isLoadingStudents}
            isSubmitting={updateGroup.isPending}
            onClose={() => setEditingGroup(null)}
            onSubmit={(payload) => {
              if (!editingGroup) {
                return;
              }
              updateGroup.mutate(
                { groupId: editingGroup.id, payload },
                { onSuccess: () => setEditingGroup(null) },
              );
            }}
          />
        </>
      ) : null}
    </section>
  );
}

function GroupFigure({ label, value, attention = false }: { label: string; value: number | string; attention?: boolean }) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-2 py-2 dark:bg-slate-800/50">
      <dd className={`text-lg font-semibold tabular-nums ${attention ? 'text-amber-600 dark:text-amber-400' : 'text-slate-950 dark:text-white'}`}>{value}</dd>
      <dt className="mt-0.5 text-[11px] leading-tight text-slate-500 dark:text-slate-400">{label}</dt>
    </div>
  );
}

function GroupCard({
  group,
  projectId,
  stats,
  canCreate,
  locale,
  t,
  onEdit,
}: {
  group: ResearchGroup;
  projectId: number;
  stats?: any;
  canCreate: boolean;
  locale: 'vi' | 'en';
  t: ReturnType<typeof useI18n>['t'];
  onEdit: () => void;
}) {
  const basePath = useProjectsBasePath();
  const { data: milestones = [] } = useMilestonesByGroup(group.id);
  const { data: reports = [] } = useGroupReports(group.id);
  const { data: products = [] } = useProductsByGroup(group.id);

  const groupStats = stats?.groupProgress?.find((g: any) => g.groupId === group.id);
  const taskCompletionRate = groupStats?.taskCompletionRate ?? 0;
  
  const pendingReportsCount = reports.filter(
    (r: any) => r.status === 'SUBMITTED' || r.status === 'LEADER_REVIEWED'
  ).length;

  return (
    <article className="app-surface-elevated flex min-w-0 flex-col rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h4 className="min-w-0 flex-1 break-words text-lg font-semibold leading-snug text-slate-950 dark:text-white">{group.name}</h4>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${getStatusClass(group.status)}`}>
          {formatGroupStatus(group.status, locale)}
        </span>
      </div>
      <p className="mt-1 line-clamp-2 break-words text-sm text-slate-500 dark:text-slate-400">
        {group.objective || t('research.group.noObjectiveText')}
      </p>

      <div className="mt-4 flex items-center gap-2.5">
        <Avatar name={group.leaderName ?? '?'} size="sm" />
        <div className="min-w-0 leading-tight">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('research.group.leader')}</p>
          <p className="break-words text-sm font-semibold text-slate-900 dark:text-slate-100">{group.leaderName || t('common.notAssigned')}</p>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <GroupFigure label={t('research.group.membersLabel')} value={group.memberCount ?? group.members?.length ?? 0} />
        <GroupFigure label={t('research.group.workMilestones')} value={milestones.length} />
        <GroupFigure label={t('research.group.productsSubmitted')} value={products.length} />
        <GroupFigure attention={pendingReportsCount > 0} label={t('research.group.pendingReports')} value={pendingReportsCount} />
        <GroupFigure
          label={t('research.group.averageScore')}
          value={groupStats?.averageEvaluationScore != null ? groupStats.averageEvaluationScore.toFixed(1) : '—'}
        />
      </dl>

      <div className="mt-4">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-500 dark:text-slate-400">{t('research.group.taskProgress')}</span>
          <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-200">{taskCompletionRate}%</span>
        </div>
        <ProgressBar className="mt-1.5" value={taskCompletionRate} />
      </div>

      <div className="mt-auto pt-5">
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
          <Link
            className="app-button app-button-primary inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--lab-brand-radius)] border px-3 py-1 text-center text-xs font-semibold leading-none transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2"
            to={groupDetailPath(basePath, projectId, group.id)}
          >
            {t('research.group.viewDetails')}
          </Link>
          {canCreate ? (
            <Button className="!min-w-24" onClick={onEdit} size="sm" variant="outline">
              {t('research.group.edit')}
            </Button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
