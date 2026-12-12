import { useMemo } from 'react';
import { FolderKanban } from 'lucide-react';
import { Navigate, useSearchParams } from 'react-router-dom';

import { PageHeader } from '../../../shared/components';

import { useApplications } from '../../application/hooks';
import { ApplicationList } from '../../application/pages';
import { getPermissions } from '../../../shared/auth/permissions';
import { useI18n } from '../../../shared/i18n';
import { getManagedLabId, getManagedLabName } from '../../../shared/utils/membership';
import { useCurrentUser } from '../../user/hooks';
import { ProjectMembersPanel, ResearchProjectList } from '../components';
import { useResearchProjectsByLab } from '../hooks';

type Tab = 'projects' | 'members' | 'applications';
const TABS: Tab[] = ['projects', 'members', 'applications'];

/**
 * A manager's own projects (Senior or Project Manager, or an admin who leads projects): the projects, who is in
 * them, and who asks to join.
 */
export function MyProjectsPage() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: currentUser, isLoading } = useCurrentUser();
  const permissions = getPermissions(currentUser);
  const labId = getManagedLabId(currentUser);
  const labName = getManagedLabName(currentUser);
  const userId = currentUser?.id;

  const { data: labProjects = [] } = useResearchProjectsByLab(labId);
  const myProjects = useMemo(
    () => labProjects.filter((project) => userId != null && (project.managerId === userId || project.secretaryId === userId)),
    [labProjects, userId],
  );
  const { data: applications = [] } = useApplications();
  const pendingApplications = applications.filter((application) => application.status === 'PENDING').length;

  const requested = searchParams.get('tab') as Tab | null;
  const tab: Tab = requested && TABS.includes(requested) ? requested : 'projects';

  if (isLoading) {
    return <div aria-busy="true" className="h-40 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />;
  }
  if (!permissions.hasProjectRole && !permissions.isAdmin) return <Navigate to="/403" replace />;
  if (!labId) {
    return (
      <section className="rounded-xl border border-amber-200 bg-white p-6 text-sm text-amber-700 shadow-sm dark:border-amber-900/50 dark:bg-slate-900 dark:text-amber-400">
        {t('layout.unassignedLab')}
      </section>
    );
  }

  const tabs: Array<{ id: Tab; label: string; count?: number; highlight?: boolean }> = [
    { id: 'projects', label: t('myProjects.tab.projects'), count: myProjects.length },
    { id: 'members', label: t('myProjects.tab.members') },
    { id: 'applications', label: t('myProjects.tab.applications'), count: pendingApplications, highlight: pendingApplications > 0 },
  ];

  return (
    <section className="min-w-0 space-y-6">
      <PageHeader
        actions={(
          <span className="max-w-full break-words rounded-xl bg-slate-100 px-3 py-2 text-sm font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            {labName ?? t('research.labNumber', undefined, { id: labId })}
          </span>
        )}
        icon={FolderKanban}
        title={t('research.myProjectsTitle')}
      />

      <div aria-label={t('research.myProjectsTitle')} className="flex max-w-full gap-1 overflow-x-auto overscroll-x-contain border-b border-slate-200 dark:border-slate-800" role="tablist">
        {tabs.map((item) => (
          <button
            aria-selected={tab === item.id}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 ${
              tab === item.id
                ? 'border-slate-900 text-slate-950 dark:border-white dark:text-white'
                : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
            key={item.id}
            onClick={() => setSearchParams(item.id === 'projects' ? {} : { tab: item.id }, { replace: true })}
            role="tab"
            type="button"
          >
            {item.label}
            {item.count != null ? (
              <span className={`rounded-full px-2 text-xs tabular-nums ${
                item.highlight ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}>{item.count}</span>
            ) : null}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === 'projects' ? (
          <ResearchProjectList
            canApprove={permissions.canApproveProjects}
            canCreate={permissions.canCreateProject}
            currentUserId={userId}
            labId={labId}
            mode="manager"
            scope="mine"
          />
        ) : null}
        {tab === 'members' ? <ProjectMembersPanel projects={myProjects} /> : null}
        {tab === 'applications' ? <ApplicationList embedded /> : null}
      </div>
    </section>
  );
}

export default MyProjectsPage;
