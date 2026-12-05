import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Hourglass,
  Scale,
  UsersRound,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { Badge, ErrorState, type BadgeVariant } from '../../../shared/components';
import { translate, useI18n } from '../../../shared/i18n';
import { getActiveMemberships, getMembershipLabId } from '../../../shared/utils/membership';
import { useMyBookings } from '../../booking/hooks';
import { getBookingStatusLabel } from '../../booking/utils';
import { useMyPenalties } from '../../penalty/hooks';
import { RolePill } from '../../research/components/DetailKit';
import { useMyResearchGroups } from '../../research/hooks';
import { useCurrentUser } from '../hooks';
import { Empty, Panel, QuickLink, RowSkeleton, StatCard } from './SeniorManagerDashboardPage';

const ACTIVE_BOOKING_STATUSES = new Set([
  'PENDING',
  'PENDING_APPROVAL',
  'APPROVED',
  'CONFIRMED',
  'CHECKED_IN',
]);

const BOOKING_VARIANT: Record<string, BadgeVariant> = {
  PENDING: 'warning',
  PENDING_APPROVAL: 'warning',
  APPROVED: 'info',
  CONFIRMED: 'info',
  CHECKED_IN: 'success',
};

function formatDateTime(value: string, locale: 'vi' | 'en') {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return translate('common.notUpdated', locale);
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/** Overview of a project member: their groups, the sessions they booked and what needs their attention. */
export function StudentDashboardPage() {
  const { locale, t } = useI18n();
  const currentUser = useCurrentUser();
  const activeMemberships = useMemo(
    () => getActiveMemberships(currentUser.data),
    [currentUser.data],
  );
  const hasMembership = activeMemberships.length > 0;
  const labId = activeMemberships[0] ? getMembershipLabId(activeMemberships[0]) : null;
  const bookings = useMyBookings(hasMembership);
  const groups = useMyResearchGroups(hasMembership ? labId : null);
  const penalties = useMyPenalties();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const activeBookings = useMemo(
    () => (bookings.data ?? [])
      .filter((booking) => ACTIVE_BOOKING_STATUSES.has(booking.status)
        && new Date(booking.endTime).getTime() >= now)
      .sort((first, second) => new Date(first.startTime).getTime() - new Date(second.startTime).getTime()),
    [bookings.data, now],
  );
  const pendingCount = (bookings.data ?? []).filter(
    (booking) => booking.status === 'PENDING' || booking.status === 'PENDING_APPROVAL',
  ).length;
  const activeViolations = (penalties.data ?? []).filter((penalty) => penalty.status === 'ACTIVE').length;
  const myGroups = groups.data ?? [];
  const displayName = currentUser.data?.fullName?.trim()
    || currentUser.data?.username
    || currentUser.data?.email
    || t('dashboard.you');

  if (currentUser.isLoading) {
    return (
      <section aria-busy="true" aria-label={t('dashboard.loadingOverview')} className="mx-auto max-w-7xl space-y-6">
        <div className="h-44 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div className="h-24 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" key={index} />
          ))}
        </div>
      </section>
    );
  }

  if (currentUser.isError || !currentUser.data) {
    return <ErrorState onRetry={() => void currentUser.refetch()}>{t('dashboard.loadErrorTitle')}</ErrorState>;
  }

  return (
    <section className="mx-auto max-w-7xl space-y-6">
      <header className="app-feature-banner relative overflow-hidden rounded-2xl px-5 py-7 sm:px-8 sm:py-9">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-teal-500 via-emerald-400 to-sky-400" />
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 max-w-3xl">
            <h1 className="break-words text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              {t('dashboard.greeting')}, {displayName}
            </h1>
            <p className="mt-3 flex items-center gap-2 text-sm text-slate-200">
              {hasMembership && activeViolations > 0 ? (
                <>
                  <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-amber-300 shadow-[0_0_0_4px_rgba(252,211,77,0.25)]" />
                  {t('memberDash.statViolations')}: {activeViolations}
                </>
              ) : (
                <>
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-300" />
                  {hasMembership
                    ? `${t('dashboard.upcomingSessions')}: ${activeBookings.length}`
                    : t('dashboard.noMembershipDescription')}
                </>
              )}
            </p>
          </div>
          <Link
            className="app-button-link w-fit shrink-0 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
            to={hasMembership ? '/app/research' : '/app/labs'}
          >
            {hasMembership ? t('memberDash.openGroups') : t('memberDash.findProjects')}
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </div>
      </header>

      {hasMembership ? (
        <section aria-labelledby="member-stats-title">
          <h2 className="sr-only" id="member-stats-title">{t('dashboard.systemStatus')}</h2>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard icon={UsersRound} label={t('memberDash.statGroups')} to="/app/research" value={myGroups.length} />
            <StatCard icon={CalendarClock} label={t('dashboard.upcomingSessions')} to="/app/my-bookings" value={activeBookings.length} />
            <StatCard attention={pendingCount > 0} icon={Hourglass} label={t('dashboard.pendingApproval')} to="/app/my-bookings" value={pendingCount} />
            <StatCard attention={activeViolations > 0} icon={Scale} label={t('memberDash.statViolations')} to="/app/penalties" value={activeViolations} />
          </div>
        </section>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(19rem,0.6fr)]">
        <div className="space-y-6">
          <Panel
            action={hasMembership ? (
              <Link className="inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-semibold text-slate-600 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:text-slate-300 dark:hover:text-white" to="/app/my-bookings">
                {t('dashboard.viewAll')}<ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            ) : undefined}
            id="upcoming-bookings-title"
            title={t('dashboard.upcomingTitle')}
          >
            {!hasMembership ? (
              <Empty icon={CalendarClock} text={t('dashboard.noMembershipSessions')} />
            ) : bookings.isLoading ? (
              <RowSkeleton />
            ) : bookings.isError ? (
              <ErrorState onRetry={() => void bookings.refetch()}>{t('dashboard.sessionsLoadFailed')}</ErrorState>
            ) : activeBookings.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center dark:border-slate-700">
                <CalendarClock aria-hidden="true" className="h-6 w-6 text-slate-400" />
                <p className="text-sm text-slate-600 dark:text-slate-300">{t('memberDash.sessionsEmpty')}</p>
                <Link className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300" to="/app/other">
                  {t('memberDash.bookSession')}<ArrowRight aria-hidden="true" className="h-4 w-4" />
                </Link>
              </div>
            ) : (
              <ul className="space-y-2">
                {activeBookings.slice(0, 4).map((booking) => (
                  <li key={booking.id}>
                    <Link className="app-action-card flex min-h-16 items-center gap-3 px-4 py-3" to="/app/my-bookings">
                      <span aria-hidden="true" className="app-icon-badge flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"><CalendarClock className="h-5 w-5" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words font-semibold text-slate-950 dark:text-white">{booking.labName ?? `${t('lab.shortName')} #${booking.labId}`}</span>
                        <span className="mt-0.5 block text-sm tabular-nums text-slate-600 dark:text-slate-300">{formatDateTime(booking.startTime, locale)} – {formatDateTime(booking.endTime, locale)}</span>
                      </span>
                      <Badge variant={BOOKING_VARIANT[booking.status] ?? 'neutral'}>{getBookingStatusLabel(booking.status, locale)}</Badge>
                      <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {hasMembership ? (
            <Panel action={<Link className="inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-semibold text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white" to="/app/research">{t('dashboard.viewAll')}<ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>} id="member-groups-title" title={t('memberDash.groupsTitle')}>
              {groups.isLoading ? (
                <RowSkeleton />
              ) : myGroups.length === 0 ? (
                <Empty icon={UsersRound} text={t('memberDash.groupsEmpty')} />
              ) : (
                <ul className="space-y-2">
                  {myGroups.slice(0, 4).map((group) => {
                    const isLeader = (group.myGroupRole ?? group.myRole) === 'LEADER';
                    return (
                      <li key={group.id}>
                        <Link
                          className="app-action-card flex min-h-16 items-center gap-3 px-4 py-3"
                          to={group.projectId ? `/app/research/projects/${group.projectId}/groups/${group.id}` : '/app/research'}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block break-words font-semibold text-slate-950 dark:text-white">{group.name}</span>
                            <span className="mt-0.5 block truncate text-sm text-slate-600 dark:text-slate-300">{group.projectTitle}</span>
                          </span>
                          <RolePill leader={isLeader}>{isLeader ? t('research.role.leader') : t('research.role.member')}</RolePill>
                          <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          ) : null}
        </div>

        <Panel id="quick-actions-title" title={t('dashboard.quickAccess')}>
          <div className="grid gap-2">
            {hasMembership ? (
              <>
                <QuickLink label={t('nav.myGroups')} to="/app/research" />
                <QuickLink label={t('memberDash.facilityLink')} to="/app/other" />
                <QuickLink label={t('nav.myBookings')} to="/app/my-bookings" />
                <QuickLink label={t('nav.penalties')} to="/app/penalties" />
              </>
            ) : (
              <QuickLink label={t('memberDash.findProjects')} to="/app/labs" />
            )}
            <QuickLink label={t('nav.aiAssistant')} to="/app/assistant" />
            <QuickLink label={t('nav.knowledge')} to="/app/knowledge" />
            {hasMembership ? <QuickLink label={t('dashboard.faceProfile')} to="/app/profile" /> : null}
          </div>
        </Panel>
      </div>
    </section>
  );
}
