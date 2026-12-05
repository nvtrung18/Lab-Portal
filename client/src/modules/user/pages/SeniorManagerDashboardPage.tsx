import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FolderKanban,
  Hourglass,
  MessageSquareWarning,
  Plus,
  Rocket,
  Sparkles,
  UserRoundCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { Badge, Button, ConfirmDialog, ErrorState } from '../../../shared/components';
import { translate, useI18n } from '../../../shared/i18n';
import { getManagedLabId } from '../../../shared/utils/membership';
import { useApplications } from '../../application/hooks';
import { useLabDashboardStats } from '../../lab/hooks';
import { AttendanceChart } from '../../research/components/AttendanceChart';
import { ProjectPreviewDialog } from '../../research/components/ProjectPreviewDialog';
import { RejectProjectDialog } from '../../research/components/RejectProjectDialog';
import { useApproveResearchProject, useRejectResearchProject, useResearchProjectsByLab } from '../../research/hooks';
import type { ResearchProject } from '../../research/types';
import { formatProjectStatus } from '../../research/utils';
import { useCurrentUser } from '../hooks';

const LIST_LIMIT = 5;

type IconType = LucideIcon;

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

/**
 * Overview of the Senior Manager, who stands in both lines of work: the projects (to approve, own) and the shared
 * facilities. There is no separate facility overview for them, so today's facility figures are part of this page.
 */
export function SeniorManagerDashboardPage() {
  const { locale, t } = useI18n();
  const { data: currentUser, isLoading: isLoadingUser } = useCurrentUser();
  const labId = getManagedLabId(currentUser);
  const projects = useResearchProjectsByLab(labId);
  const applications = useApplications();
  const approveProject = useApproveResearchProject(labId);
  const rejectProject = useRejectResearchProject(labId);
  const [rejecting, setRejecting] = useState<ResearchProject | null>(null);
  const [approving, setApproving] = useState<ResearchProject | null>(null);
  const [previewing, setPreviewing] = useState<ResearchProject | null>(null);

  const displayName = currentUser?.fullName?.trim() || currentUser?.username || t('dashboard.you');
  const allProjects = projects.data ?? [];
  const pending = allProjects.filter((project) => project.approvalStatus === 'PENDING');
  const mine = allProjects.filter((project) => project.managerId === currentUser?.id && project.approvalStatus !== 'PENDING');
  const ongoing = mine.filter((project) => project.status === 'ONGOING').length;
  const pendingApplications = (applications.data ?? []).filter((application) => application.status === 'PENDING').length;
  const hiddenPending = Math.max(0, pending.length - LIST_LIMIT);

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
              {pending.length > 0 ? (
                <>
                  <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-amber-300 shadow-[0_0_0_4px_rgba(252,211,77,0.25)]" />
                  {t('seniorDash.summaryPending', undefined, { count: pending.length })}
                </>
              ) : (
                <>
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-300" />
                  {t('seniorDash.summaryClear')}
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

      <section aria-labelledby="senior-stats-title">
        <h2 className="sr-only" id="senior-stats-title">{t('seniorDash.statsTitle')}</h2>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard attention={pending.length > 0} icon={Hourglass} label={t('seniorDash.statPending')} to="/app/research" value={pending.length} />
          <StatCard icon={FolderKanban} label={t('seniorDash.statMine')} to="/app/my-projects" value={mine.length} />
          <StatCard icon={ClipboardList} label={t('seniorDash.statApplications')} to="/app/my-projects?tab=applications" value={pendingApplications} />
          <StatCard icon={Rocket} label={t('seniorDash.statOngoing')} to="/app/my-projects" value={ongoing} />
        </div>
      </section>

      <FacilityStatsSection labId={labId} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(19rem,0.6fr)]">
        <div className="space-y-6">
          <Panel
            action={<ViewAll to="/app/research" />}
            badge={pending.length > 0 ? pending.length : undefined}
            id="senior-pending-title"
            title={t('seniorDash.pendingTitle')}
          >
            {projects.isError ? (
              <ErrorState onRetry={() => { void projects.refetch(); }}>{t('research.project.listLoadFailed')}</ErrorState>
            ) : projects.isLoading ? (
              <RowSkeleton />
            ) : pending.length === 0 ? (
              <Empty icon={CheckCircle2} text={t('seniorDash.pendingEmpty')} tone="success" />
            ) : (
              <>
                <ul className="space-y-3">
                  {pending.slice(0, LIST_LIMIT).map((project) => (
                    <li className="relative overflow-hidden rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 pl-5 dark:border-amber-900/50 dark:bg-amber-950/10" key={project.id}>
                      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-amber-400" />
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <ProjectSummary
                          meta={t('seniorDash.proposedBy', undefined, { name: project.managerName ?? project.createdByName ?? '—' })}
                          project={project}
                          sentOn={(project.submittedAt ?? project.createdAt)
                            ? t('seniorDash.sentOn', undefined, { date: formatDate(project.submittedAt ?? project.createdAt, locale) })
                            : undefined}
                        />
                        <div className="flex shrink-0 flex-wrap items-center gap-2 [&>*]:!min-w-24">
                          <Button onClick={() => setPreviewing(project)} size="sm" type="button" variant="outline">
                            {t('projectReview.preview')}
                          </Button>
                          <Button onClick={() => setApproving(project)} size="sm" type="button" variant="success">
                            {t('research.project.approve')}
                          </Button>
                          <Button onClick={() => setRejecting(project)} size="sm" type="button" variant="dangerOutline">
                            {t('research.project.reject')}
                          </Button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
                {hiddenPending > 0 ? (
                  <Link className="mt-3 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white" to="/app/research">
                    {t('seniorDash.morePending', undefined, { count: hiddenPending })}<ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </Link>
                ) : null}
              </>
            )}
          </Panel>

          <Panel action={<ViewAll to="/app/my-projects" />} id="senior-mine-title" title={t('seniorDash.mineTitle')}>
            {projects.isLoading ? (
              <RowSkeleton />
            ) : mine.length === 0 ? (
              <Empty icon={FolderKanban} text={t('seniorDash.mineEmpty')} />
            ) : (
              <ul className="space-y-2">
                {mine.slice(0, LIST_LIMIT).map((project) => (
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
                          <Badge variant={project.approvalStatus === 'REJECTED' ? 'danger' : 'neutral'}>
                            {t(`research.project.approval.${project.approvalStatus}`)}
                          </Badge>
                        ) : null}
                        <ChevronRight aria-hidden="true" className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <FacilityAttendancePanel labId={labId} />
        </div>

        <div className="space-y-6">
          <FacilityNeedsPanel labId={labId} />

          <Panel id="senior-quick-title" title={t('dashboard.quickAccess')}>
            <div className="grid gap-2">
              <QuickLink label={t('nav.myLab')} to="/app/my-projects" />
              <QuickLink label={t('nav.applications')} to="/app/my-projects?tab=applications" />
              <QuickLink label={t('nav.checkinStation')} to="/app/checkin-scan" />
              <QuickLink label={t('nav.labSlots')} to="/app/lab-slots" />
              <QuickLink label={t('nav.adminOperations')} to="/app/operational-logs" />
              <QuickLink label={t('nav.aiAssistant')} to="/app/assistant" />
              <QuickLink label={t('nav.knowledge')} to="/app/knowledge" />
            </div>
          </Panel>
        </div>
      </div>

      <ProjectPreviewDialog
        onApprove={(project) => { setPreviewing(null); setApproving(project); }}
        onClose={() => setPreviewing(null)}
        onReject={(project) => { setPreviewing(null); setRejecting(project); }}
        project={previewing}
      />

      <ConfirmDialog
        cancelLabel={t('common.cancel')}
        confirmLabel={t('research.project.approveConfirm')}
        isOpen={approving !== null}
        isPending={approveProject.isPending}
        message={t('research.project.approveMessage', undefined, { title: approving?.title ?? '' })}
        onCancel={() => setApproving(null)}
        onConfirm={() => {
          if (approving) approveProject.mutate({ projectId: approving.id }, { onSettled: () => setApproving(null) });
        }}
        title={t('research.project.approveTitle')}
        variant="success"
      />

      <RejectProjectDialog
        isPending={rejectProject.isPending}
        onCancel={() => setRejecting(null)}
        onConfirm={(reason) => {
          if (rejecting) rejectProject.mutate({ projectId: rejecting.id, reason }, { onSettled: () => setRejecting(null) });
        }}
        project={rejecting}
      />
    </section>
  );
}

export function Panel({ id, title, badge, action, children }: {
  id: string;
  title: string;
  badge?: number;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="app-surface-elevated rounded-2xl p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-950 dark:text-white" id={id}>
          {title}
          {badge ? (
            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-100 px-2 text-xs font-bold tabular-nums text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
              {badge}
            </span>
          ) : null}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ViewAll({ to }: { to: string }) {
  const { t } = useI18n();
  return (
    <Link className="inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-semibold text-slate-600 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:text-slate-300 dark:hover:text-white" to={to}>
      {t('dashboard.viewAll')}<ArrowRight aria-hidden="true" className="h-4 w-4" />
    </Link>
  );
}

export function ProjectSummary({ project, meta, sentOn }: { project: ResearchProject; meta: string; sentOn?: string }) {
  const heading = project.code ? `${project.code} · ${project.title}` : project.title;
  return (
    <div className="min-w-0 flex-1">
      <p className="line-clamp-2 break-words font-semibold text-slate-950 dark:text-white" title={heading}>{heading}</p>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        {meta}
        {sentOn ? <span className="text-slate-400 dark:text-slate-500"> · {sentOn}</span> : null}
      </p>
    </div>
  );
}

export function Empty({ icon: Icon, text, tone }: { icon: IconType; text: string; tone?: 'success' }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center dark:border-slate-700">
      <Icon aria-hidden="true" className={`h-6 w-6 ${tone === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`} />
      <p className="max-w-sm text-sm text-slate-600 dark:text-slate-300">{text}</p>
    </div>
  );
}

export function RowSkeleton() {
  return (
    <div aria-busy="true" className="space-y-3">
      {Array.from({ length: 2 }).map((_, index) => <div className="h-[4.5rem] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" key={index} />)}
    </div>
  );
}

export function StatCard({ icon: Icon, label, value, to, attention = false }: {
  icon: IconType;
  label: string;
  value: number | string;
  to: string;
  attention?: boolean;
}) {
  return (
    <Link
      className="app-stat-card app-surface-elevated group flex min-w-0 items-center gap-3 rounded-2xl px-4 py-4 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 sm:gap-4 sm:px-5 sm:py-5"
      to={to}
    >
      <span
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
          attention ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' : 'app-icon-badge'
        }`}
      >
        <Icon aria-hidden="true" className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-2xl font-semibold tabular-nums leading-none text-slate-950 dark:text-white">{value}</p>
        <p className="mt-1.5 text-sm leading-tight text-slate-600 dark:text-slate-300">{label}</p>
      </div>
    </Link>
  );
}

/** Today's facility figures: sessions, bookings, attendance. Shared by every overview of a facility duty holder. */
export function FacilityStatsSection({ labId }: { labId: number | null }) {
  const { t } = useI18n();
  const facility = useLabDashboardStats(labId);
  const stats = facility.data;
  return (
    <section aria-labelledby="facility-today-title">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-950 dark:text-white" id="facility-today-title">{t('seniorDash.facilityTitle')}</h2>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('manager.checkinWindow')}</p>
      </div>
      {facility.isError ? (
        <div className="mt-4"><ErrorState onRetry={() => { void facility.refetch(); }}>{t('seniorDash.facilityLoadFailed')}</ErrorState></div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard icon={CalendarClock} label={t('manager.todaySlots')} to="/app/lab-slots" value={stats?.todaySlots ?? '—'} />
          <StatCard icon={UserRoundCheck} label={t('manager.todayBookings')} to="/app/lab-slots" value={stats?.todayBookings ?? '—'} />
          <StatCard icon={CheckCircle2} label={t('manager.attendanceRate')} to="/app/checkin-scan" value={stats ? `${formatRate(stats.attendanceRate)}%` : '—'} />
          <StatCard icon={UserRoundCheck} label={t('manager.activeMembers')} to="/app/lab-slots" value={stats?.memberCount ?? '—'} />
        </div>
      )}
    </section>
  );
}

export function FacilityAttendancePanel({ labId }: { labId: number | null }) {
  const { t } = useI18n();
  const { data: stats } = useLabDashboardStats(labId);
  if (!stats) return null;
  return (
    <Panel id="facility-attendance-title" title={t('manager.attendance')}>
      <AttendanceChart byStudent={stats.attendanceByStudent} />
    </Panel>
  );
}

export function FacilityNeedsPanel({ labId }: { labId: number | null }) {
  const { t } = useI18n();
  const { data: stats } = useLabDashboardStats(labId);
  return (
    <Panel id="facility-needs-title" title={t('seniorDash.facilityNeeds')}>
      <div className="space-y-2">
        <ActionLink icon={Sparkles} label={t('nav.cleaning')} to="/app/cleaning" value={stats?.pendingCleaningTasks ?? 0} />
        <ActionLink icon={MessageSquareWarning} label={t('nav.complaints')} to="/app/complaints" value={stats?.pendingComplaints ?? 0} />
      </div>
    </Panel>
  );
}

function ActionLink({ icon: Icon, label, value, to }: { icon: IconType; label: string; value: number; to: string }) {
  return (
    <Link className="app-action-card group flex min-h-14 items-center gap-3 px-3 py-2" to={to}>
      <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-slate-600 dark:text-slate-300" />
      <span className="min-w-0 flex-1 text-sm font-medium text-slate-700 dark:text-slate-200">{label}</span>
      <span className={`flex h-9 min-w-9 items-center justify-center rounded-full px-2.5 text-sm font-semibold tabular-nums ${
        value > 0 ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200' : 'app-control-surface'
      }`}>{value}</span>
    </Link>
  );
}

function formatRate(value: number) {
  return Number.isFinite(value) ? (Number.isInteger(value) ? value : value.toFixed(1)) : 0;
}

export function QuickLink({ label, to }: { label: string; to: string }) {
  return (
    <Link className="app-action-card flex min-h-11 items-center justify-between gap-3 px-3 text-sm font-semibold" to={to}>
      {label}<ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
    </Link>
  );
}
