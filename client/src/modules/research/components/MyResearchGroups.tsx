import { useNavigate } from 'react-router-dom';

import { Button, EmptyState, ErrorState, toast } from '../../../shared/components';
import { useI18n } from '../../../shared/i18n';
import { useMyResearchGroups } from '../hooks';
import type { ResearchGroup } from '../types';
import { formatGroupStatus, getStatusClass } from '../utils';
import { Avatar, RolePill } from './DetailKit';

interface MyResearchGroupsProps {
  labId: number;
  currentUserId?: number | null;
}

/** The groups the signed-in member belongs to, each opening its own page. */
export function MyResearchGroups({ labId, currentUserId }: MyResearchGroupsProps) {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const { data: groups = [], isError, isLoading, refetch } = useMyResearchGroups(labId);

  function getProjectName(group: ResearchGroup) {
    if (group.projectTitle) {
      return group.projectCode ? `${group.projectCode} · ${group.projectTitle}` : group.projectTitle;
    }
    return t('research.group.projectMissing');
  }

  function handleViewGroup(group: ResearchGroup) {
    if (!group.projectId) {
      toast.error(t('research.group.notLinked'));
      return;
    }
    navigate(`/app/research/projects/${group.projectId}/groups/${group.id}`);
  }

  if (isLoading) {
    return (
      <div aria-busy="true" className="grid gap-5 md:grid-cols-2">
        {[1, 2].map((n) => <div key={n} className="h-64 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />)}
      </div>
    );
  }

  if (isError) {
    return <ErrorState onRetry={() => void refetch()}>{t('research.group.myGroupsLoadFailed')}</ErrorState>;
  }

  if (groups.length === 0) {
    return <EmptyState>{t('research.group.noMyGroups')}</EmptyState>;
  }

  return (
    <div className="grid gap-5 md:grid-cols-2">
      {groups.map((group) => {
        const myRole = group.myRole ?? group.members?.find((member) => member.userId === currentUserId)?.role ?? null;
        const isLeader = myRole === 'LEADER';

        return (
          <article className="app-surface-elevated flex min-w-0 flex-col rounded-2xl p-5" key={group.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h3 className="min-w-0 flex-1 break-words text-lg font-semibold leading-snug text-slate-950 dark:text-white" title={group.name}>
                {group.name}
              </h3>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${getStatusClass(group.status)}`}>
                {formatGroupStatus(group.status, locale)}
              </span>
            </div>
            <p className="mt-1 line-clamp-2 break-words text-sm text-slate-500 dark:text-slate-400">{getProjectName(group)}</p>

            <div className="mt-4 flex items-center gap-2.5">
              <Avatar name={group.leaderName ?? '?'} size="sm" />
              <div className="min-w-0 leading-tight">
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('research.group.leader')}</p>
                <p className="break-words text-sm font-semibold text-slate-900 dark:text-slate-100">{group.leaderName || t('common.notAssigned')}</p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('research.group.myRoleLabel')}</p>
                <div className="mt-1"><RolePill leader={isLeader}>{isLeader ? t('research.role.leader') : t('research.role.member')}</RolePill></div>
              </div>
              <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('research.group.membersLabel')}</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-slate-950 dark:text-white">
                  {group.memberCount ?? group.members?.length ?? 0}
                  <span className="ml-1 text-xs font-normal text-slate-500 dark:text-slate-400">{t('research.group.people')}</span>
                </p>
              </div>
            </div>

            <div className="mt-auto pt-5">
              <div className="border-t border-slate-200 pt-4 dark:border-slate-700">
                <Button className="w-full" onClick={() => handleViewGroup(group)} size="sm">
                  {t('research.group.viewDetails')}
                </Button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
