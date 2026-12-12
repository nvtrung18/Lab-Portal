import { ArrowLeft, CalendarClock, CheckCircle2, Hourglass, UsersRound } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { Avatar, MetricCard } from '../../research/components/DetailKit';
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, LoadingState, type BadgeVariant } from '../../../shared/components';
import { usePortalBasePath } from '../../../shared/hooks';
import { translate, useI18n, type Locale } from '../../../shared/i18n';
import { getManagedLabId } from '../../../shared/utils/membership';
import { useCreatePenalty, useSlotPenalties } from '../../penalty/hooks';
import { formatPenaltyType } from '../../penalty/utils';
import { useCurrentUser } from '../../user/hooks';
import { CancelSlotModal, PenaltyCreateModal } from '../components';
import type { BookingResponse } from '../api';
import { useCompleteSlot, useReviewBooking, useSlot, useSlotRegistrations } from '../hooks';
import { getBookingStatusLabel, isSameSlotDay, isUsableSlot } from '../utils';

function formatDateTime(value: string | undefined, locale: Locale) {
  if (!value) {
    return translate('common.notUpdated', locale);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return translate('common.notUpdated', locale);
  }
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/** "13:00 – 15:00 · 06/12/2026" for a one-day session, full date and time on both ends otherwise. */
function formatSlotWindow(start: string, end: string, locale: Locale) {
  if (isSameSlotDay(start, end)) {
    const time = (value: string) => new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value));
    const day = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(start));
    return `${time(start)} – ${time(end)} · ${day}`;
  }
  return `${formatDateTime(start, locale)} – ${formatDateTime(end, locale)}`;
}

const BOOKING_VARIANT: Record<string, BadgeVariant> = {
  PENDING_APPROVAL: 'warning',
  APPROVED: 'info',
  CHECKED_IN: 'success',
  COMPLETED: 'success',
  NO_SHOW: 'danger',
  REJECTED: 'danger',
  CANCELLED_BY_STUDENT: 'neutral',
  CANCELLED_BY_MANAGER: 'neutral',
  CANCELLED: 'neutral',
};

function canCreatePenalty(booking: BookingResponse) {
  return ['APPROVED', 'CHECKED_IN', 'CANCELLED_BY_STUDENT', 'NO_SHOW', 'COMPLETED'].includes(booking.status);
}

export function SlotDetailPage() {
  const { locale, t } = useI18n();
  const portalBase = usePortalBasePath();
  const { slotId } = useParams();
  const numericSlotId = Number(slotId);
  const [cancelSlotId, setCancelSlotId] = useState<number | null>(null);
  const [selectedBooking, setSelectedBooking] = useState<BookingResponse | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<
    | { type: 'REVIEW'; bookingId: number; decision: 'APPROVE' | 'REJECT' }
    | { type: 'COMPLETE' }
    | null
  >(null);
  const { data: currentUser } = useCurrentUser();
  const managedLabId = getManagedLabId(currentUser);
  const { data: slot, isLoading: isLoadingSlot } = useSlot(numericSlotId);
  const { data: registrations = [], isLoading, isError, refetch } = useSlotRegistrations(numericSlotId);
  const { data: slotPenalties = [] } = useSlotPenalties(numericSlotId);
  const reviewBooking = useReviewBooking(managedLabId, numericSlotId);
  const createPenalty = useCreatePenalty(numericSlotId);
  const completeSlot = useCompleteSlot(managedLabId, numericSlotId);
  const canMutateSlot = Boolean(slot && isUsableSlot(slot));
  const now = Date.now();
  const startTime = slot ? new Date(slot.startTime).getTime() : Number.NaN;
  const endTime = slot ? new Date(slot.endTime).getTime() : Number.NaN;
  const terminalSlot = Boolean(slot && ['CANCELLED', 'CLOSED', 'INACTIVE', 'ARCHIVED'].includes(slot.status));
  const canCancelSlot = Boolean(slot && canMutateSlot && !terminalSlot && now < startTime);
  const canCompleteSlot = Boolean(slot && !terminalSlot && startTime <= now && now < endTime);

  const counts = useMemo(
    () => ({
      pending: registrations.filter((booking) => booking.status === 'PENDING_APPROVAL').length,
      approved: registrations.filter((booking) => booking.status === 'APPROVED').length,
    }),
    [registrations],
  );

  const penaltiesByBookingId = useMemo(() => {
    const grouped = new Map<number, typeof slotPenalties>();
    slotPenalties.forEach((penalty) => {
      if (!penalty.bookingId) {
        return;
      }
      grouped.set(penalty.bookingId, [...(grouped.get(penalty.bookingId) ?? []), penalty]);
    });
    return grouped;
  }, [slotPenalties]);

  const handleReview = (bookingId: number, decision: 'APPROVE' | 'REJECT') => {
    setPendingConfirmation({ type: 'REVIEW', bookingId, decision });
  };

  const confirmPendingAction = () => {
    if (pendingConfirmation?.type === 'REVIEW') {
      reviewBooking.mutate(
        { bookingId: pendingConfirmation.bookingId, decision: pendingConfirmation.decision },
        { onSuccess: () => setPendingConfirmation(null) },
      );
    } else if (pendingConfirmation?.type === 'COMPLETE' && slot) {
      completeSlot.mutate(slot.id, { onSuccess: () => setPendingConfirmation(null) });
    }
  };

  const handleCreatePenalty = (payload: {
    userId: number;
    slotId: number;
    bookingId: number;
    type: string;
    point: number;
    reason: string;
  }) => {
    createPenalty.mutate(payload, {
      onSuccess: () => setSelectedBooking(null),
    });
  };

  return (
    <section className="space-y-6">
      <header className="app-surface-elevated overflow-hidden rounded-2xl">
        <div aria-hidden="true" className="h-1.5 bg-gradient-to-r from-teal-500 via-emerald-400 to-sky-400" />
        <div className="p-5 sm:p-6">
          <Link className="inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-semibold text-slate-600 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:text-slate-300 dark:hover:text-white" to={`${portalBase}/lab-slots`}>
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />{t('nav.labSlots')}
          </Link>
          <div className="mt-1 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{t('slotDetail.title')}</p>
              {isLoadingSlot ? (
                <div aria-busy="true" className="mt-2 h-8 w-72 max-w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
              ) : slot ? (
                <h1 className="mt-1 break-words text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
                  {formatSlotWindow(slot.startTime, slot.endTime, locale)}
                </h1>
              ) : (
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t('slotDetail.notFound')}</p>
              )}
            </div>
            {canCancelSlot && slot ? (
              <Button className="w-full sm:w-auto" onClick={() => setCancelSlotId(slot.id)} type="button" variant="dangerOutline">
                {t('slot.cancel')}
              </Button>
            ) : canCompleteSlot && slot ? (
              <Button className="w-full sm:w-auto" disabled={completeSlot.isPending} onClick={() => setPendingConfirmation({ type: 'COMPLETE' })} type="button" variant="danger">
                {completeSlot.isPending ? t('slotDetail.completing') : t('slotDetail.complete')}
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      {slot ? (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <MetricCard icon={UsersRound} label={t('slot.capacity')} tone="teal" value={slot.capacity} />
          <MetricCard attention={counts.pending > 0} icon={Hourglass} label={t('slotDetail.pending')} tone="amber" value={counts.pending} />
          <MetricCard icon={CheckCircle2} label={t('slot.approved')} progress={slot.capacity > 0 ? (counts.approved / slot.capacity) * 100 : undefined} tone="emerald" value={counts.approved} />
          <MetricCard icon={CalendarClock} label={t('slot.checkedIn')} tone="indigo" value={slot.checkedInCount ?? 0} />
        </div>
      ) : null}

      <section aria-labelledby="slot-registrations-title" className="app-surface-elevated rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-950 dark:text-white" id="slot-registrations-title">
            {t('slotDetail.registrations')}
            {registrations.length ? <Badge variant="neutral">{registrations.length}</Badge> : null}
          </h2>
        </div>
        <div className="mt-4">
          {isLoading ? (
            <LoadingState>{t('slotDetail.loadingRegistrations')}</LoadingState>
          ) : isError ? (
            <ErrorState onRetry={() => void refetch()}>{t('slotDetail.loadRegistrationsFailed')}</ErrorState>
          ) : registrations.length ? (
            <ul className="divide-y divide-slate-200 dark:divide-slate-700">
              {registrations.map((booking) => {
                const penalties = penaltiesByBookingId.get(booking.id) ?? [];
                const name = booking.studentName || booking.studentEmail || t('common.notUpdated');
                const canReview = booking.status === 'PENDING_APPROVAL' && canMutateSlot;
                const canPenalize = canMutateSlot && canCreatePenalty(booking);

                return (
                  <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 lg:flex-row lg:items-center" key={booking.id}>
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar name={name} />
                      <div className="min-w-0">
                        <p className="break-words font-semibold text-slate-950 dark:text-white">{name}</p>
                        <p className="break-all text-sm text-slate-500 dark:text-slate-400">{booking.studentEmail || t('common.notUpdated')}</p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{t('slotDetail.registrationTime')}: {formatDateTime(booking.createdAt, locale)}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 lg:w-64 lg:justify-end">
                      <Badge variant={BOOKING_VARIANT[booking.status] ?? 'neutral'}>{getBookingStatusLabel(booking.status, locale)}</Badge>
                      {penalties.map((penalty) => (
                        <span
                          className="rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800"
                          key={penalty.id}
                          title={penalty.reason}
                        >
                          {formatPenaltyType(penalty.type, locale)}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 lg:w-72 lg:justify-end">
                      {canReview ? (
                        <>
                          <Button className="!min-w-24" disabled={reviewBooking.isPending} onClick={() => handleReview(booking.id, 'REJECT')} size="sm" type="button" variant="dangerOutline">{t('common.reject')}</Button>
                          <Button className="!min-w-24" disabled={reviewBooking.isPending} onClick={() => handleReview(booking.id, 'APPROVE')} size="sm" type="button" variant="success">{t('common.approve')}</Button>
                        </>
                      ) : null}
                      {canPenalize ? (
                        <Button onClick={() => setSelectedBooking(booking)} size="sm" type="button" variant="outline">{t('slotDetail.recordPenalty')}</Button>
                      ) : null}
                      {!canReview && !canPenalize ? <span className="text-sm text-slate-500">{t('common.noActions')}</span> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState>{t('slotDetail.noRegistrations')}</EmptyState>
          )}
        </div>
      </section>

      {managedLabId ? (
        <CancelSlotModal
          labId={managedLabId}
          slotId={cancelSlotId}
          isOpen={Boolean(cancelSlotId)}
          onClose={() => setCancelSlotId(null)}
        />
      ) : null}

      <PenaltyCreateModal
        booking={selectedBooking}
        slot={slot}
        isOpen={Boolean(selectedBooking)}
        isSubmitting={createPenalty.isPending}
        onClose={() => setSelectedBooking(null)}
        onSubmit={handleCreatePenalty}
      />
      <ConfirmDialog
        confirmLabel={pendingConfirmation?.type === 'COMPLETE'
          ? t('slotDetail.complete')
          : pendingConfirmation?.decision === 'APPROVE' ? t('common.approve') : t('common.reject')}
        isOpen={pendingConfirmation !== null}
        isPending={reviewBooking.isPending || completeSlot.isPending}
        message={pendingConfirmation?.type === 'COMPLETE'
          ? t('slotDetail.confirmComplete')
          : pendingConfirmation?.decision === 'APPROVE'
            ? t('slotDetail.confirmApprove')
            : t('slotDetail.confirmReject')}
        onCancel={() => setPendingConfirmation(null)}
        onConfirm={confirmPendingAction}
        title={pendingConfirmation?.type === 'COMPLETE'
          ? t('slotDetail.confirmCompleteTitle')
          : pendingConfirmation?.decision === 'APPROVE' ? t('slotDetail.confirmApproveTitle') : t('slotDetail.confirmRejectTitle')}
        variant={pendingConfirmation?.type === 'REVIEW' && pendingConfirmation.decision === 'APPROVE'
          ? 'success'
          : 'danger'}
      />
    </section>
  );
}
