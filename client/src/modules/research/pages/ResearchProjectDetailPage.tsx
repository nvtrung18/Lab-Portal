import { ArrowLeft, CalendarCheck2, CalendarDays, Compass, Flag, UserRound, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';

import { Avatar, DetailTabs, InfoTile } from '../components/DetailKit';
import { useProjectMembers } from '../members';
import { ErrorState, LoadingState } from '../../../shared/components';
import { LAB_MANAGER, STUDENT } from '../../../shared/constants/roles';
import { useI18n } from '../../../shared/i18n';
import { useCurrentUser } from '../../user/hooks';
import { getPermissions } from '../../../shared/auth/permissions';
import { DashboardPage, ProjectTaskBoard, ResearchGroupList } from '../components';
import { groupDetailPath, isMyProjectsBase, useProjectsBasePath } from '../routes';
import { useResearchProject, useResearchGroupsByProject } from '../hooks';
import { formatDate, formatPriority, formatProjectStatus, getStatusClass } from '../utils';

type ProjectDetailTab = 'dashboard' | 'tasks' | 'groups';

export function ResearchProjectDetailPage() {
  const { locale, t } = useI18n();
  const basePath = useProjectsBasePath();
  const [activeTab, setActiveTab] = useState<ProjectDetailTab>('dashboard');
  const { projectId } = useParams();
  const numericProjectId = Number(projectId);
  const { data: members = [] } = useProjectMembers(Number.isFinite(numericProjectId) ? numericProjectId : null);
  const { data: currentUser, isLoading: isLoadingUser } = useCurrentUser();
  const { data: project, isError, isLoading, refetch } = useResearchProject(Number.isFinite(numericProjectId) ? numericProjectId : null);
  const { data: groups = [], isLoading: isLoadingGroups } = useResearchGroupsByProject(Number.isFinite(numericProjectId) ? numericProjectId : null);

  if (!Number.isFinite(numericProjectId)) {
    return <Navigate to={basePath} replace />;
  }

  if (isLoadingUser || isLoading || isLoadingGroups) {
    return (
      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <LoadingState />
      </section>
    );
  }

  if (isError || !project) {
    return (
      <section className="rounded-lg border border-red-200 bg-white p-6 shadow-sm">
        <ErrorState onRetry={() => refetch()} />
      </section>
    );
  }

  // Managing a project belongs to its Project Manager and Secretary; the server enforces the same rule.
  const isManager = currentUser?.id != null
    && (project.managerId === currentUser.id || project.secretaryId === currentUser.id);
  const isStudent = !isManager;

  // The Senior Manager only previews a submitted project (a dialog in the list); it has no detail page for them.
  if (project.approvalStatus === 'PENDING' && !isManager && getPermissions(currentUser).isProjectApprover) {
    return <Navigate to={basePath} replace />;
  }

  // Resolve student group in this project
  const studentGroups = groups.filter((g) => g.members?.some((m) => m.userId === currentUser?.id));
  const studentGroup = studentGroups.length === 1 ? studentGroups[0] : undefined;
  const studentGroupId = studentGroup?.id ?? null;

  const detailTabs: Array<{ value: ProjectDetailTab; label: string; count?: number }> = [
    { value: 'dashboard', label: t('research.tab.overview') },
    { value: 'tasks', label: t('research.tab.taskBoard') },
    { value: 'groups', label: t('research.tab.projectGroups'), count: groups.length },
  ];
  const backLabel = isMyProjectsBase(basePath) ? t('nav.myLab') : t('common.backToList');
  const priorityTone = project.priority === 'HIGH'
    ? 'text-rose-700 dark:text-rose-300'
    : project.priority === 'MEDIUM' ? 'text-amber-700 dark:text-amber-300' : '';

  return (
    <section className="min-w-0 space-y-6">
      <header className="app-surface-elevated overflow-hidden rounded-2xl">
        <div aria-hidden="true" className="h-1.5 bg-gradient-to-r from-teal-500 via-emerald-400 to-sky-400" />
        <div className="p-5 sm:p-6">
          <Link
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-semibold text-slate-600 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:text-slate-300 dark:hover:text-white"
            to={basePath}
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            {backLabel}
          </Link>

          <div className="mt-1 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              {project.code ? (
                <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold tracking-wide text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {project.code}
                </span>
              ) : null}
              <h2 className="mt-2 break-words text-2xl font-semibold leading-tight text-slate-950 dark:text-white">{project.title}</h2>
              <p className="mt-2 max-w-3xl break-words text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {project.objective || project.description || t('common.notUpdated')}
              </p>
            </div>
            <span className={`w-fit shrink-0 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${getStatusClass(project.status)}`}>
              {formatProjectStatus(project.status, locale)}
            </span>
          </div>

          <dl className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <InfoTile icon={Compass} label={t('research.project.researchDirection')}>
              {project.researchDirection ?? t('common.notUpdated')}
            </InfoTile>
            <InfoTile icon={Flag} label={t('research.project.priority')}>
              <span className={priorityTone}>{formatPriority(project.priority, locale)}</span>
            </InfoTile>
            <InfoTile icon={CalendarDays} label={t('research.project.startDate')}>
              {formatDate(project.startDate, locale)}
            </InfoTile>
            <InfoTile icon={CalendarCheck2} label={t('research.project.expectedEndDate')}>
              {formatDate(project.expectedEndDate ?? project.endDate, locale)}
            </InfoTile>
          </dl>

          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-slate-200 pt-4 text-sm dark:border-slate-700">
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar name={project.managerName ?? '?'} size="sm" />
              <div className="min-w-0 leading-tight">
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('projectDetail.manager')}</p>
                <p className="break-words font-semibold text-slate-900 dark:text-slate-100">{project.managerName ?? t('common.notUpdated')}</p>
              </div>
            </div>
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar name={project.secretaryName ?? '?'} size="sm" />
              <div className="min-w-0 leading-tight">
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('projectDetail.secretary')}</p>
                <p className="break-words font-semibold text-slate-900 dark:text-slate-100">{project.secretaryName ?? t('projectDetail.noSecretary')}</p>
              </div>
            </div>
            <p className="flex items-center gap-2 text-slate-600 dark:text-slate-300 sm:ml-auto">
              <UsersRound aria-hidden="true" className="h-4 w-4" />
              {t('projectDetail.membersCount', undefined, { count: members.length })}
              <span aria-hidden="true">·</span>
              <UserRound aria-hidden="true" className="h-4 w-4" />
              {t('projectDetail.groupsCount', undefined, { count: groups.length })}
            </p>
          </div>
        </div>
      </header>

      {/* Student Group Banner */}
      {isStudent && studentGroup && (
        <div className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div>
              <h4 className="font-semibold text-amber-900">
                {t('research.project.studentGroup')}: <span className="font-medium">{studentGroup.name}</span>
              </h4>
            </div>
          </div>
          <Link
            to={groupDetailPath(basePath, project.id, studentGroupId ?? '')}
            className="inline-flex min-h-11 max-w-full items-center justify-center rounded-lg bg-amber-600 px-4 py-2 text-center text-sm font-semibold text-white shadow-sm transition-colors hover:bg-amber-700"
          >
            {t('research.project.openGroup')}
          </Link>
        </div>
      )}

      {/* Student Warning If Not In Any Group */}
      {isStudent && !studentGroup && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-center shadow-sm">
          <h4 className="font-semibold text-red-900">{studentGroups.length > 1 ? t('research.project.groupAmbiguous') : t('research.project.groupMissing')}</h4>
          <p className="mt-1 text-sm text-red-700">{studentGroups.length > 1 ? t('research.project.chooseGroup') : t('research.project.contactManager')}</p>
        </div>
      )}

      <DetailTabs active={activeTab} label={t('research.title')} onChange={setActiveTab} tabs={detailTabs} />

      {/* Tab Contents */}
      {activeTab === 'dashboard' ? (
        <DashboardPage
          key={`dashboard-${project.id}`}
          currentUser={currentUser}
          projectId={project.id}
          role={isManager ? LAB_MANAGER : STUDENT}
          groupRole={null}
        />
      ) : null}

      {activeTab === 'tasks' ? <ProjectTaskBoard projectId={project.id} /> : null}

      {activeTab === 'groups' ? (
        <ResearchGroupList key={`groups-${project.id}`} project={project} canCreate={isManager} />
      ) : null}
    </section>
  );
}
