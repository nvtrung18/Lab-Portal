import {
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FolderKanban,
  Hourglass,
  PencilLine,
  Plus,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { Badge, ErrorState } from '../../../shared/components';
import { translate, useI18n } from '../../../shared/i18n';
import { getPermissions } from '../../../shared/auth/permissions';
import { getManagedLabId } from '../../../shared/utils/membership';
import { useApplications } from '../../application/hooks';
import { Avatar } from '../../research/components/DetailKit';
import { useResearchProjectsByLab } from '../../research/hooks';
import type { ResearchProject } from '../../research/types';
import { formatProjectStatus } from '../../research/utils';
import { useCurrentUser } from '../hooks';
import {
  Empty,
  FacilityAttendancePanel,
  FacilityNeedsPanel,
  FacilityStatsSection,
  Panel,
  ProjectSummary,
  QuickLink,
  RowSkeleton,
  StatCard,
  ViewAll,
} from './SeniorManagerDashboardPage';

const LIST_LIMIT = 5;

function formatDate(value: string | null | undefined, locale: 'vi' | 'en') {
  if (!value) return translate('common.notUpdated', locale);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return translate('common.notUpdated', locale);
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(date);
}

function formatToday(locale: 'vi' | 'en') {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
    weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(new Date());
}

function needsAction(project: ResearchProject) {
  return project.approvalStatus === 'DRAFT' || project.approvalStatus === 'REJECTED';
}

/** Overview of a Project Manager: the projects they run, what needs them, and who asks to join. */
export function ProjectLeadDashboardPage() {
  const { locale, t } = useI18n();
  const { data: currentUser, isLoading: isLoadingUser } = useCurrentUser();
  const labId = getManagedLabId(currentUser);
  // A Project Manager who is also a Facility Manager gets the same facility figures as the Senior Manager.
  const showFacility = getPermissions(currentUser).hasFacilityDuty;
  const projects = useResearchProjectsByLab(labId);
  const applications = useApplications();

  const displayName = currentUser?.fullName?.trim() || currentUser?.username || t('dashboard.you');
  const mine = (projects.data ?? []).filter(
    (project) => project.managerId === currentUser?.id || project.secretaryId === currentUser?.id,
  );
  const attention = mine.filter(needsAction);
  const others = mine.filter((project) => !needsAction(project));
  const waiting = mine.filter((project) => project.approvalStatus === 'PENDING').length;
  const pendingApplications = (applications.data ?? []).filter((application) => application.status === 'PENDING');

  if (isLoadingUser) {
    return (
      <section aria-label={t('dashboard.loadingOverview')} aria-busy="true" className="mx-auto max-w-7xl space-y-6">
        <div className="h-44 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => <div className="h-24 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" key={index} />)}
        </div>
        <div className="h-64 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl space-y-6">
      <header className="app-feature-banner relative overflow-hidden rounded-2xl px-5 py-7 sm:px-8 sm:py-9">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-teal-500 via-emerald-400 to-sky-400" />
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 max-w-3xl">
            <p className="text-sm font-medium capitalize text-blue-200">{formatToday(locale)}</p>
            <h1 className="mt-2 break-words text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              {t('dashboard.greeting')}, {displayName}
            </h1>
            <p className="mt-3 flex items-center gap-2 text-sm text-slate-200">
              {attention.length > 0 ? (
                <>
                  <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-amber-300 shadow-[0_0_0_4px_rgba(252,211,77,0.25)]" />
                  {t('leadDash.summaryAttention', undefined, { count: attention.length })}
                </>
              ) : pendingApplications.length > 0 ? (
                <>
                  <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-amber-300 shadow-[0_0_0_4px_rgba(252,211,77,0.25)]" />
                  {t('leadDash.summaryApplications', undefined, { count: pendingApplications.length })}
                </>
              ) : (
                <>
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-300" />
                  {t('leadDash.summaryClear')}
                </>
              )}
            </p>
          </div>
          <Link
            className="app-button-link w-fit shrink-0 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
            to="/app/my-projects"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />{t('seniorDash.createProject')}
          </Link>
        </div>
      </header>

      <section aria-labelledby="lead-stats-title">
        <h2 className="sr-only" id="lead-stats-title">{t('seniorDash.statsTitle')}</h2>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard icon={FolderKanban} label={t('seniorDash.statMine')} to="/app/my-projects" value={mine.length} />
          <StatCard icon={Hourglass} label={t('leadDash.statWaiting')} to="/app/my-projects" value={waiting} />
          <StatCard attention={attention.length > 0} icon={PencilLine} label={t('leadDash.statNeedsAction')} to="/app/my-projects" value={attention.length} />
          <StatCard attention={pendingApplications.length > 0} icon={ClipboardList} label={t('seniorDash.statApplications')} to="/app/my-projects?tab=applications" value={pendingApplications.length} />
        </div>
      </section>

      {showFacility ? <FacilityStatsSection labId={labId} /> : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(19rem,0.6fr)]">
        <div className="space-y-6">
          <Panel badge={attention.length || undefined} action={<ViewAll to="/app/my-projects" />} id="lead-attention-title" title={t('leadDash.attentionTitle')}>
            {projects.isError ? (
              <ErrorState onRetry={() => { void projects.refetch(); }}>{t('research.project.listLoadFailed')}</ErrorState>
            ) : projects.isLoading ? (
              <RowSkeleton />
            ) : attention.length === 0 ? (
              <Empty icon={CheckCircle2} text={t('leadDash.attentionEmpty')} tone="success" />
            ) : (
              <ul className="space-y-3">
                {attention.slice(0, LIST_LIMIT).map((project) => (
                  <li key={project.id}>
                    <Link
                      className="relative block overflow-hidden rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 pl-5 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:border-amber-900/50 dark:bg-amber-950/10"
                      to={`/app/my-projects/${project.id}`}
                    >
                      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-amber-400" />
                      <div className="flex items-start justify-between gap-3">
                        <ProjectSummary
                          meta={project.approvalStatus === 'REJECTED'
                            ? `${t('research.project.rejectionReason')}: ${project.rejectionReason ?? t('common.notUpdated')}`
                            : t('leadDash.draftHint')}
                          project={project}
                        />
                        <Badge variant={project.approvalStatus === 'REJECTED' ? 'danger' : 'neutral'}>
                          {t(`research.project.approval.${project.approvalStatus}`)}
                        </Badge>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel action={<ViewAll to="/app/my-projects" />} id="lead-mine-title" title={t('seniorDash.mineTitle')}>
            {projects.isLoading ? (
              <RowSkeleton />
            ) : others.length === 0 ? (
              <Empty icon={FolderKanban} text={t('leadDash.mineEmpty')} />
            ) : (
              <ul className="space-y-2">
                {others.slice(0, LIST_LIMIT).map((project) => (
                  <li key={project.id}>
                    <Link
                      className="app-action-card group flex min-h-16 items-center justify-between gap-3 px-4 py-3"
                      to={`/app/my-projects/${project.id}`}
                    >
                      <ProjectSummary
                        meta={t('seniorDash.expectedEnd', undefined, { date: formatDate(project.expectedEndDate ?? project.endDate, locale) })}
                        project={project}
                      />
                      <span className="flex shrink-0 items-center gap-3">
                        {project.approvalStatus === 'APPROVED' ? (
                          <Badge variant="success">{formatProjectStatus(project.status, locale)}</Badge>
                        ) : project.approvalStatus ? (
                          <Badge variant="warning">{t(`research.project.approval.${project.approvalStatus}`)}</Badge>
                        ) : null}
                        <ChevronRight aria-hidden="true" className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {showFacility ? <FacilityAttendancePanel labId={labId} /> : null}
        </div>

        <div className="space-y-6">
          {showFacility ? <FacilityNeedsPanel labId={labId} /> : null}
          <Panel
            action={<ViewAll to="/app/my-projects?tab=applications" />}
            badge={pendingApplications.length || undefined}
            id="lead-applications-title"
            title={t('nav.applications')}
          >
            {applications.isLoading ? (
              <RowSkeleton />
            ) : pendingApplications.length === 0 ? (
              <Empty icon={CheckCircle2} text={t('leadDash.applicationsEmpty')} tone="success" />
            ) : (
              <ul className="space-y-2">
                {pendingApplications.slice(0, LIST_LIMIT).map((application) => {
                  const name = application.applicantName || application.applicantEmail;
                  return (
                    <li key={application.id}>
                      <Link className="app-action-card flex min-h-14 items-center gap-3 px-3 py-2" to="/app/my-projects?tab=applications">
                        <Avatar name={name} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-slate-950 dark:text-white">{name}</span>
                          <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{application.projectTitle}</span>
                        </span>
                        <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel id="lead-quick-title" title={t('dashboard.quickAccess')}>
            <div className="grid gap-2">
              <QuickLink label={t('nav.myLab')} to="/app/my-projects" />
              <QuickLink label={t('nav.applications')} to="/app/my-projects?tab=applications" />
              {showFacility ? (
                <>
                  <QuickLink label={t('nav.checkinStation')} to="/app/checkin-scan" />
                  <QuickLink label={t('nav.labSlots')} to="/app/lab-slots" />
                  <QuickLink label={t('nav.adminOperations')} to="/app/operational-logs" />
                </>
              ) : null}
              <QuickLink label={t('nav.aiAssistant')} to="/app/assistant" />
              <QuickLink label={t('nav.knowledge')} to="/app/knowledge" />
            </div>
          </Panel>
        </div>
      </div>
    </section>
  );
}
