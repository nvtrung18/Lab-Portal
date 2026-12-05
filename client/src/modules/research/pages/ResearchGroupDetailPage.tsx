import { ArrowLeft, CalendarDays, FileText, Flag, FolderKanban, ListChecks, Package, UserRound, UsersRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import axios from 'axios';

import { Avatar, DetailTabs, InfoTile, MetricCard, RolePill, SectionCard } from '../components/DetailKit';

import { EmptyState, ErrorState, LoadingState } from '../../../shared/components';
import { LAB_MANAGER, STUDENT } from '../../../shared/constants/roles';
import { useI18n } from '../../../shared/i18n';
import { useCurrentUser } from '../../user/hooks';
import { projectDetailPath, useProjectsBasePath } from '../routes';
import {
  MilestoneList,
  TaskBoard,
  GroupReportsTab,
  ProductPage,
  EvaluationPage,
  LogPage,
  MyResearchTasks,
} from '../components';
import {
  useResearchProject,
  useResearchGroup,
  useMilestonesByGroup,
  useMyMilestonesByGroup,
  useGroupTasks,
  useGroupReports,
  useMyGroupReports,
  useProductsByGroup,
  useProjectDashboardStats,
} from '../hooks';
import type { TaskBoardRole } from '../taskBoardHelpers';
import type { ResearchGroup, ResearchProject } from '../types';
import { formatDate, formatGroupStatus, formatProjectStatus, getApiErrorMessage, getStatusClass } from '../utils';
import { formatTaskStatus } from '../taskBoardHelpers';

type GroupDetailTab =
  | 'overview'
  | 'members'
  | 'project'
  | 'milestones'
  | 'tasks'
  | 'reports'
  | 'products'
  | 'evaluations'
  | 'logs';

const GROUP_DETAIL_MANAGER_TABS: Array<{ value: GroupDetailTab; labelKey: string }> = [
  { value: 'overview', labelKey: 'research.groupTab.overview' },
  { value: 'members', labelKey: 'research.groupTab.members' },
  { value: 'project', labelKey: 'research.groupTab.project' },
  { value: 'milestones', labelKey: 'research.groupTab.milestones' },
  { value: 'tasks', labelKey: 'research.groupTab.tasks' },
  { value: 'reports', labelKey: 'research.groupTab.reports' },
  { value: 'products', labelKey: 'research.groupTab.products' },
  { value: 'evaluations', labelKey: 'research.groupTab.evaluations' },
  { value: 'logs', labelKey: 'research.groupTab.logs' },
];

const GROUP_DETAIL_STUDENT_TABS = (isLeader: boolean): Array<{ value: GroupDetailTab; labelKey: string }> => [
  { value: 'overview', labelKey: 'research.groupTab.info' },
  { value: 'members', labelKey: 'research.groupTab.members' },
  { value: 'project', labelKey: 'research.groupTab.project' },
  { value: 'milestones', labelKey: 'research.groupTab.milestones' },
  { value: 'tasks', labelKey: 'research.groupTab.tasks' },
  { value: 'reports', labelKey: 'research.groupTab.reports' },
  { value: 'products', labelKey: 'research.groupTab.products' },
  { value: 'evaluations', labelKey: 'research.groupTab.evaluations' },
  ...(isLeader ? [{ value: 'logs', labelKey: 'research.groupTab.studentLogs' } as const] : []),
];

const GROUP_DETAIL_TAB_KEYS = GROUP_DETAIL_MANAGER_TABS.map((tab) => tab.value);

function isGroupDetailTab(value: string | null): value is GroupDetailTab {
  return GROUP_DETAIL_TAB_KEYS.includes(value as GroupDetailTab);
}

export function ResearchGroupDetailPage() {
  const { locale, t } = useI18n();
  const basePath = useProjectsBasePath();
  const [searchParams, setSearchParams] = useSearchParams();
  const { projectId, groupId } = useParams();
  const numericProjectId = Number(projectId);
  const numericGroupId = Number(groupId);

  const { data: currentUser, isLoading: isLoadingUser } = useCurrentUser();

  const { data: project, isError: isProjectError, error: projectError, isLoading: isLoadingProject, refetch: refetchProject } = useResearchProject(
    Number.isFinite(numericProjectId) ? numericProjectId : null
  );
  const { data: group, isError: isGroupError, error: groupError, isLoading: isLoadingGroup, refetch: refetchGroup } = useResearchGroup(
    Number.isFinite(numericGroupId) ? numericGroupId : null
  );
  // Managing a project belongs to its Project Manager and Secretary; the server enforces the same rule.
  const isManager = currentUser?.id != null && project != null
    && (project.managerId === currentUser.id || project.secretaryId === currentUser.id);
  const isStudent = !isManager;
  const userInGroup = group?.members?.find((m) => m.userId === currentUser?.id);
  const groupRole = group?.myGroupRole || group?.myRole || userInGroup?.role;
  const isLeader = groupRole === 'LEADER';
  const isMember = groupRole === 'MEMBER';
  const tabs = isManager
    ? GROUP_DETAIL_MANAGER_TABS
    : GROUP_DETAIL_STUDENT_TABS(isLeader);
  const tabParam = searchParams.get('tab');
  const requestedTab = isGroupDetailTab(tabParam) ? tabParam : 'overview';
  const activeTab = tabs.some((tab) => tab.value === requestedTab) ? requestedTab : 'overview';

  function handleTabChange(nextTab: GroupDetailTab) {
    setSearchParams((currentParams) => {
      const nextParams = new URLSearchParams(currentParams);
      nextParams.set('tab', nextTab);
      return nextParams;
    }, { replace: true });
  }

  const { data: stats } = useProjectDashboardStats(
    project?.id && activeTab === 'overview' ? project.id : null
  );

  if (!Number.isFinite(numericProjectId) || !Number.isFinite(numericGroupId)) {
    return <Navigate to={basePath} replace />;
  }

  if (isLoadingUser || isLoadingProject || isLoadingGroup) {
    return (
      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <LoadingState>{t('common.loading')}</LoadingState>
      </section>
    );
  }

  if (!isManager && !isStudent) {
    return <Navigate to="/403" replace />;
  }

  if (isProjectError || isGroupError || !project || !group) {
    let errorMessage = t('common.loadError');
    if (isGroupError && axios.isAxiosError(groupError)) {
      const status = groupError.response?.status;
      if (status === 403) {
        errorMessage = t('research.forbidden');
      } else if (status === 404) {
        errorMessage = t('common.notFound');
      }
    } else if (isProjectError && axios.isAxiosError(projectError)) {
      const status = projectError.response?.status;
      if (status === 403) {
        errorMessage = t('research.forbidden');
      } else if (status === 404) {
        errorMessage = t('common.notFound');
      }
    }

    return (
      <section className="rounded-lg border border-red-200 bg-white p-6 shadow-sm">
        <ErrorState onRetry={() => { refetchProject(); refetchGroup(); }}>
          {errorMessage}
        </ErrorState>
      </section>
    );
  }


  if (group.projectId !== project.id && project.groupId !== group.id) {
    return <Navigate to={basePath} replace />;
  }

  // Security & Role check: currentUser must belong to the group
  const canViewGroupManagement = isManager || isLeader;
  const canViewMyWork = isLeader || isMember;
  const canViewGroupProducts = canViewGroupManagement || isMember;

  if (!isManager && !canViewMyWork) {
    return <Navigate to="/403" replace />;
  }

  // Resolve roles for subcomponents
  const taskBoardRole: TaskBoardRole | undefined = isManager
    ? 'LAB_MANAGER'
    : isLeader
    ? 'GROUP_LEADER'
    : isMember
    ? 'STUDENT_MEMBER'
    : undefined;

  return (
    <section className="min-w-0 space-y-6">
      <header className="app-surface-elevated overflow-hidden rounded-2xl">
        <div aria-hidden="true" className="h-1.5 bg-gradient-to-r from-teal-500 via-emerald-400 to-sky-400" />
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <Link
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-semibold text-slate-600 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:text-slate-300 dark:hover:text-white"
              to={isStudent ? basePath : projectDetailPath(basePath, project.id)}
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              {isStudent ? t('nav.myGroups') : project.title}
            </Link>
            {project.code ? (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold tracking-wide text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {project.code}
              </span>
            ) : null}
          </div>

          <div className="mt-1 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <h2 className="break-words text-2xl font-semibold leading-tight text-slate-950 dark:text-white">{group.name}</h2>
              <p className="mt-2 max-w-3xl break-words text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {group.objective || t('common.notUpdated')}
              </p>
            </div>
            <span className={`w-fit shrink-0 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${getStatusClass(group.status)}`}>
              {formatGroupStatus(group.status, locale)}
            </span>
          </div>

          <dl className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <InfoTile icon={FolderKanban} label={t('research.groupTab.project')}>{project.title}</InfoTile>
            <InfoTile icon={UserRound} label={t('research.role.leader')}>{group.leaderName || t('common.notUpdated')}</InfoTile>
            {isStudent ? (
              <InfoTile icon={UsersRound} label={t('research.group.myRole')}>
                {isLeader ? t('research.role.leader') : t('research.role.member')}
              </InfoTile>
            ) : (
              <InfoTile icon={UsersRound} label={t('research.groupTab.members')}>{group.members?.length ?? 0}</InfoTile>
            )}
            <InfoTile icon={CalendarDays} label={t('research.group.createdAt')}>{formatDate(group.createdAt, locale)}</InfoTile>
          </dl>
        </div>
      </header>

      <DetailTabs
        active={activeTab}
        label={t('research.groupTab.info')}
        onChange={handleTabChange}
        tabs={tabs.map((tab) => ({ value: tab.value, label: t(tab.labelKey) }))}
      />

      {/* Renders Tabs content */}
      {activeTab === 'overview' ? (
        <GroupOverviewTab
          project={project}
          group={group}
          isManager={isManager}
          isStudent={isStudent}
          isLeader={isLeader}
          stats={stats}
        />
      ) : null}

      {activeTab === 'members' ? (
        <GroupMembersTab group={group} isLeader={isLeader} />
      ) : null}

      {activeTab === 'project' ? (
        <GroupProjectTab project={project} />
      ) : null}



      {activeTab === 'milestones' ? (
        isStudent && isLeader ? (
          <LeaderMilestonesWrapper
            projectId={project.id}
            labId={project.labId}
            groupId={group.id}
          />
        ) : (
          <MilestoneList
            key={`milestones-${group.id}`}
            projectId={project.id}
            labId={project.labId}
            canCreate={isManager}
            groupId={group.id}
            groupRole={isManager ? null : 'MEMBER'}
            emptyMessage={t('research.group.noMilestones')}
          />
        )
      ) : null}

      {activeTab === 'tasks' ? (
        isStudent && isLeader ? (
          <LeaderTasksWrapper
            projectId={project.id}
            groupId={group.id}
            currentUserId={currentUser?.id}
            taskBoardRole={taskBoardRole}
            labId={project.labId}
          />
        ) : isStudent && isMember ? (
          <MyResearchTasks
            key={`my-tasks-${group.id}`}
            groupId={group.id}
            projectId={project.id}
            currentUserId={currentUser?.id}
          />
        ) : (
          <GroupTasksTab
            projectId={project.id}
            groupId={group.id}
            taskBoardRole={taskBoardRole}
            currentUserId={currentUser?.id}
            labId={project.labId}
          />
        )
      ) : null}

      {activeTab === 'reports' ? (
        <GroupReportsTab
          groupId={group.id}
          projectId={project.id}
          currentUserId={currentUser?.id}
          role={isManager ? 'LAB_MANAGER' : isLeader ? 'GROUP_LEADER' : 'STUDENT_MEMBER'}
          labId={project.labId}
        />
      ) : null}

      {activeTab === 'products' && canViewGroupProducts ? (
        <ProductPage
          key={`products-${group.id}`}
          currentUserId={currentUser?.id}
          projectId={project.id}
          groupId={group.id}
          role={isManager ? LAB_MANAGER : STUDENT}
          groupRole={isLeader ? 'LEADER' : 'MEMBER'}
        />
      ) : null}

      {activeTab === 'evaluations' && (isManager || canViewMyWork) ? (
        <EvaluationPage
          key={`evaluation-${group.id}`}
          currentUserId={currentUser?.id}
          projectId={project.id}
          groupId={group.id}
          role={isManager ? LAB_MANAGER : STUDENT}
        />
      ) : null}

      {activeTab === 'logs' && canViewGroupManagement ? (
        <LogPage
          key={`logs-${group.id}`}
          currentUser={currentUser}
          projectId={project.id}
          groupId={group.id}
          role={isManager ? LAB_MANAGER : STUDENT}
          groupRole={isLeader ? 'LEADER' : 'MEMBER'}
        />
      ) : null}
    </section>
  );
}

// 1. Group Overview Tab Subcomponent
function GroupOverviewTab({
  project,
  group,
  isManager,
  isStudent,
  isLeader,
  stats,
}: {
  project: any;
  group: any;
  isManager: boolean;
  isStudent: boolean;
  isLeader: boolean;
  stats?: any;
}) {
  const { t } = useI18n();
  const canViewGroupManagement = isManager || isLeader;
  const { data: groupMilestones = [] } = useMilestonesByGroup(canViewGroupManagement ? group.id : null);
  const { data: myMilestones = [] } = useMyMilestonesByGroup(!canViewGroupManagement && isStudent ? group.id : null);
  const { data: groupReports = [] } = useGroupReports(canViewGroupManagement ? group.id : null);
  const { data: myReports = [] } = useMyGroupReports(!canViewGroupManagement && isStudent ? group.id : null);
  const { data: products = [] } = useProductsByGroup(canViewGroupManagement ? group.id : null);
  const milestones = canViewGroupManagement ? groupMilestones : myMilestones;
  const reports = canViewGroupManagement ? groupReports : myReports;

  const groupStats = stats?.groupProgress?.find((g: any) => g.groupId === group.id);
  const taskCompletionRate = groupStats?.taskCompletionRate ?? 0;

  const completedMilestones = milestones.filter((m: any) => m.status === 'COMPLETED').length;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          icon={Flag}
          label={t('research.milestone.completed')}
          tone="teal"
          value={`${completedMilestones}/${milestones.length}`}
        />
        <MetricCard
          icon={ListChecks}
          label={t('research.group.progress')}
          progress={taskCompletionRate}
          suffix="%"
          tone="emerald"
          value={taskCompletionRate}
        />
        <MetricCard icon={FileText} label={t('research.groupTab.reports')} tone="indigo" value={reports.length} />
        <MetricCard icon={Package} label={t('research.groupTab.products')} tone="amber" value={products.length} />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <SectionCard className="lg:col-span-2" title={t('research.group.plan')}>
          <p className="whitespace-pre-line break-words text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {group.plan || t('research.group.noPlan')}
          </p>
          <h4 className="mt-5 border-t border-slate-200 pt-4 text-base font-semibold text-slate-950 dark:border-slate-700 dark:text-white">
            {t('research.group.description')}
          </h4>
          <p className="mt-2 break-words text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {group.description || t('research.group.noDescription')}
          </p>
        </SectionCard>

        <SectionCard title={t('research.group.membersCount', undefined, { count: group.members?.length ?? 0 })}>
          <ul className="space-y-3">
            {group.members?.map((member: any) => (
              <li className="flex items-center gap-3" key={member.id}>
                <Avatar name={member.fullName || member.email} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold text-slate-900 dark:text-slate-100">{member.fullName || member.email}</p>
                  <p className="break-all text-xs text-slate-500 dark:text-slate-400">{member.email}</p>
                </div>
                <RolePill leader={member.role === 'LEADER'}>
                  {member.role === 'LEADER' ? t('research.role.leader') : t('research.role.member')}
                </RolePill>
              </li>
            ))}
            {!group.members?.length && (
              <li className="py-3 text-center text-sm text-slate-500">{t('research.group.noMembers')}</li>
            )}
          </ul>
        </SectionCard>
      </div>
    </div>
  );
}

// 2. Group Members Tab Subcomponent
function GroupMembersTab({ group, isLeader }: { group: ResearchGroup; isLeader: boolean }) {
  const { locale, t } = useI18n();
  if (!group.members?.length) {
    return <EmptyState>{t('research.group.noMembersInGroup')}</EmptyState>;
  }

  return (
    <section aria-label={t('research.groupTab.members')} className="min-w-0 space-y-4">
      <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
        {t('research.group.membersCount', undefined, { count: group.members.length })}
      </h3>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {group.members.map((member) => {
          const name = member.fullName || member.email || '';
          return (
            <li className="app-surface-elevated flex min-w-0 items-center gap-3 rounded-2xl p-4" key={member.id}>
              <Avatar name={name} />
              <div className="min-w-0 flex-1">
                <p className="break-words font-semibold text-slate-950 dark:text-white">{name}</p>
                <p className="break-all text-sm text-slate-500 dark:text-slate-400">{member.email}</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t('research.group.joinedAt')}: {formatDate(member.joinedAt || group.createdAt, locale)}
                </p>
              </div>
              <RolePill leader={member.role === 'LEADER'}>
                {member.role === 'LEADER' ? t('research.role.leader') : t('research.role.member')}
              </RolePill>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// 3. Group Project Tab Subcomponent
function GroupProjectTab({ project }: { project: ResearchProject }) {
  const { locale, t } = useI18n();

  const sections: Array<{ title: string; text: string }> = [
    { title: t('research.group.details'), text: project.description || t('research.group.noProjectDescription') },
    { title: t('research.group.objective'), text: project.objective || t('research.group.noProjectObjective') },
    { title: t('research.group.requiredProducts'), text: project.requiredProducts || t('research.group.noRequiredProducts') },
    { title: t('research.group.evaluationCriteria'), text: project.evaluationCriteria || t('research.group.noEvaluationCriteria') },
  ];

  return (
    <div className="min-w-0 space-y-5">
      <SectionCard
        action={(
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${getStatusClass(project.status)}`}>
            {formatProjectStatus(project.status, locale)}
          </span>
        )}
        title={t('research.group.projectInfo')}
      >
        <dl className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <InfoTile icon={FolderKanban} label={t('research.group.projectName')}>{project.title}</InfoTile>
          <InfoTile icon={Flag} label={t('research.group.topic')}>{project.researchDirection || t('common.notUpdated')}</InfoTile>
          <InfoTile icon={UserRound} label={t('research.group.codeManager')}>
            {project.code || t('common.notUpdated')} · {project.managerName || t('lab.notAssigned')}
          </InfoTile>
          <InfoTile icon={CalendarDays} label={t('research.project.startDate')}>{formatDate(project.startDate, locale)}</InfoTile>
          <InfoTile icon={CalendarDays} label={t('research.project.expectedEndDate')}>{formatDate(project.expectedEndDate, locale)}</InfoTile>
        </dl>
      </SectionCard>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        {sections.map((section) => (
          <SectionCard key={section.title} title={section.title}>
            <p className="whitespace-pre-line break-words text-sm leading-relaxed text-slate-600 dark:text-slate-300">{section.text}</p>
          </SectionCard>
        ))}
      </div>
    </div>
  );
}

function GroupTaskList({ groupId }: { groupId: number }) {
  const { locale, t } = useI18n();
  const { data: tasks = [], error, isLoading, isError, refetch } = useGroupTasks(groupId);
  const errorMessage = getApiErrorMessage(error, {
    fallback: t('common.loadError'),
    forbidden: t('research.forbidden'),
  });

  return (
    <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div>
        <h3 className="text-lg font-semibold text-slate-950">{t('research.group.taskBoard')}</h3>
      </div>

      {isLoading ? (
        <LoadingState className="mt-5">{t('research.group.tasksLoading')}</LoadingState>
      ) : isError ? (
        <ErrorState className="mt-5" onRetry={() => refetch()}>
          {errorMessage}
        </ErrorState>
      ) : !tasks.length ? (
        <EmptyState className="mt-5">{t('research.group.noTasks')}</EmptyState>
      ) : (
        <div aria-label={t('research.group.taskBoard')} role="region" tabIndex={0} className="mt-5 min-w-0 max-w-full overflow-x-auto overscroll-x-contain">
          <table className="w-full min-w-[42rem] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-normal text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <th className="px-4 py-3 font-semibold">{t('research.group.task')}</th>
                <th className="px-4 py-3 font-semibold">{t('research.group.assignee')}</th>
                <th className="px-4 py-3 font-semibold">{t('research.group.deadline')}</th>
                <th className="px-4 py-3 font-semibold">{t('research.group.progress')}</th>
                <th className="px-4 py-3 font-semibold">{t('research.group.statusLabel')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tasks.map((task) => (
                <tr key={task.id} className="align-top hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-950">{task.title}</p>
                    {task.description ? (
                      <p className="mt-1 text-xs text-slate-500">{task.description}</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {task.assigneeName || task.assigneeEmail || t('lab.notAssigned')}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{formatDate(task.deadline, locale)}</td>
                  <td className="px-4 py-3">
                    <div className="min-w-32">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                        <span>{task.progressPercent}%</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{ width: `${Math.min(100, Math.max(0, task.progressPercent))}%` }}
                        />
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                      {formatTaskStatus(task.status, locale)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// 4. Group Tasks Tab Subcomponent (requires Milestone selector)
interface GroupTasksTabProps {
  projectId: number;
  groupId: number;
  taskBoardRole?: TaskBoardRole;
  currentUserId?: number | null;
  labId?: number | null;
}

function GroupTasksTab({
  projectId,
  groupId,
  taskBoardRole,
  currentUserId,
  labId,
}: GroupTasksTabProps) {
  const { t } = useI18n();
  const { data: milestones = [], isLoading, isError, error, refetch } = useMilestonesByGroup(groupId);
  const [selectedMilestoneId, setSelectedMilestoneId] = useState<number | null>(null);

  useEffect(() => {
    if (milestones.length > 0 && selectedMilestoneId === null) {
      setSelectedMilestoneId(milestones[0].id);
    }
  }, [milestones, selectedMilestoneId]);

  const errorMessage = getApiErrorMessage(error, {
    fallback: t('common.loadError'),
    forbidden: t('research.forbidden'),
  });

  if (isLoading) {
    return <LoadingState className="py-8">{t('common.loading')}</LoadingState>;
  }

  if (isError) {
    return (
      <ErrorState onRetry={refetch} className="py-8">
        {errorMessage}
      </ErrorState>
    );
  }

  if (milestones.length === 0) {
    return (
      <EmptyState className="py-12">
        {t('research.group.noMilestonesInstruction')}
      </EmptyState>
    );
  }

  const selectedMilestone = milestones.find((m) => m.id === selectedMilestoneId) || milestones[0];

  return (
    <div className="space-y-6">
      {/* Milestone Selector */}
      <div className="flex min-w-0 flex-col justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:p-5">
        <div>
          <h3 className="text-base font-medium text-slate-900">{t('research.group.tasksByMilestone')}</h3>
        </div>
        <div className="min-w-0 w-full sm:w-72">
          <label className="sr-only" htmlFor="research-milestone-select">{t('research.group.tasksByMilestone')}</label>
          <select
            id="research-milestone-select"
            value={selectedMilestoneId || ''}
            onChange={(e) => setSelectedMilestoneId(Number(e.target.value))}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
          >
            {milestones.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Task Board */}
      {selectedMilestoneId && (
        <div className="min-w-0 space-y-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="border-b border-slate-100 pb-4">
            <h4 className="break-words text-base font-medium text-slate-900">{selectedMilestone.title}</h4>
            {selectedMilestone.description ? <p className="mt-1 break-words text-sm text-slate-600">{selectedMilestone.description}</p> : null}
          </div>
          <TaskBoard
            projectId={projectId}
            groupId={groupId}
            milestoneId={selectedMilestoneId}
            readonly={!taskBoardRole}
            role={taskBoardRole}
            currentUserId={currentUserId}
            labId={labId}
          />
        </div>
      )}
    </div>
  );
}

// 5. Leader Tasks Wrapper
interface LeaderTasksWrapperProps {
  projectId: number;
  groupId: number;
  currentUserId?: number | null;
  taskBoardRole?: TaskBoardRole;
  labId?: number | null;
}

function LeaderTasksWrapper({
  projectId,
  groupId,
  currentUserId,
  taskBoardRole,
  labId,
}: LeaderTasksWrapperProps) {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<'me' | 'group'>('me');

  return (
    <div className="space-y-6">
      {/* Sub-tab selection */}
      <div className="flex max-w-full gap-1.5 overflow-x-auto rounded-md bg-slate-100 p-1 overscroll-x-contain sm:w-fit">
        <button
          onClick={() => setSubTab('me')}
          className={`shrink-0 whitespace-nowrap rounded-md px-4 py-1.5 text-xs font-semibold transition ${
            subTab === 'me'
              ? 'bg-white text-blue-700 shadow-sm font-medium'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t('research.group.myTasks')}
        </button>
        <button
          onClick={() => setSubTab('group')}
          className={`shrink-0 whitespace-nowrap rounded-md px-4 py-1.5 text-xs font-semibold transition ${
            subTab === 'group'
              ? 'bg-white text-blue-700 shadow-sm font-medium'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t('research.group.groupProgress')}
        </button>
      </div>

      {subTab === 'me' ? (
        <MyResearchTasks
          key={`my-tasks-me-${groupId}`}
          groupId={groupId}
          projectId={projectId}
          currentUserId={currentUserId}
        />
      ) : (
        <GroupTasksTab
          projectId={projectId}
          groupId={groupId}
          taskBoardRole={taskBoardRole}
          currentUserId={currentUserId}
          labId={labId}
        />
      )}
    </div>
  );
}

// 6. Leader Milestones Wrapper
interface LeaderMilestonesWrapperProps {
  projectId: number;
  labId?: number | null;
  groupId: number;
}

function LeaderMilestonesWrapper({
  projectId,
  labId,
  groupId,
}: LeaderMilestonesWrapperProps) {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<'me' | 'group'>('me');

  return (
    <div className="space-y-6">
      {/* Sub-tab selection */}
      <div className="flex max-w-full gap-1.5 overflow-x-auto rounded-md bg-slate-100 p-1 overscroll-x-contain sm:w-fit">
        <button
          onClick={() => setSubTab('me')}
          className={`shrink-0 whitespace-nowrap rounded-md px-4 py-1.5 text-xs font-semibold transition ${
            subTab === 'me'
              ? 'bg-white text-blue-700 shadow-sm font-medium'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t('research.group.myMilestones')}
        </button>
        <button
          onClick={() => setSubTab('group')}
          className={`shrink-0 whitespace-nowrap rounded-md px-4 py-1.5 text-xs font-semibold transition ${
            subTab === 'group'
              ? 'bg-white text-blue-700 shadow-sm font-medium'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t('research.group.groupMilestones')}
        </button>
      </div>

      {subTab === 'me' ? (
        <MilestoneList
          key={`my-milestones-me-${groupId}`}
          projectId={projectId}
          labId={labId}
          canCreate={false}
          groupId={groupId}
          groupRole="MEMBER"
          emptyMessage={t('research.group.myMilestonesEmpty')}
        />
      ) : (
        <MilestoneList
          key={`group-milestones-all-${groupId}`}
          projectId={projectId}
          labId={labId}
          canCreate={false}
          groupId={groupId}
          groupRole="LEADER"
          emptyMessage={t('research.group.noMilestones')}
        />
      )}
    </div>
  );
}

