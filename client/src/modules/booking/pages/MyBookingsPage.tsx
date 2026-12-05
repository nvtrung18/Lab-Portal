import { CalendarClock } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, LoadingState, PageHeader, type BadgeVariant } from '../../../shared/components';
import { DetailTabs } from '../../research/components/DetailKit';
import { translate, useI18n, type Locale } from '../../../shared/i18n';
import { CheckinButton, CheckinQrModal } from '../components';
import type { CheckinQrHistoryResponse } from '../api';
import { useCancelBooking, useMyBookings, useMyCheckinQrHistory } from '../hooks';
import { getBookingStatusLabel, getCheckinQrReasonLabel, isCancellableBooking } from '../utils';

type BookingView = 'UPCOMING' | 'HISTORY' | 'QR_HISTORY';

const TERMINAL_STATUSES = new Set([
  'REJECTED',
  'CANCELLED',
  'CANCELLED_BY_STUDENT',
  'CANCELLED_BY_MANAGER',
  'NO_SHOW',
  'COMPLETED',
]);

const BOOKING_VARIANT: Record<string, BadgeVariant> = {
  PENDING_APPROVAL: 'warning',
  PENDING: 'warning',
  APPROVED: 'info',
  CONFIRMED: 'info',
  CHECKED_IN: 'success',
  COMPLETED: 'success',
  NO_SHOW: 'danger',
  REJECTED: 'danger',
};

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

export function MyBookingsPage() {
  const { locale, t } = useI18n();
  const { data: bookings = [], isLoading, isError, refetch } = useMyBookings();
  const qrHistoryQuery = useMyCheckinQrHistory();
  const cancelBooking = useCancelBooking();
  const [view, setView] = useState<BookingView>('UPCOMING');
  const [selectedQr, setSelectedQr] = useState<CheckinQrHistoryResponse | null>(null);
  const [bookingPendingCancel, setBookingPendingCancel] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const { upcomingBookings, bookingHistory } = useMemo(() => {
    const upcoming = bookings
      .filter((booking) => !TERMINAL_STATUSES.has(booking.status) && new Date(booking.endTime).getTime() >= now)
      .sort((first, second) => new Date(first.startTime).getTime() - new Date(second.startTime).getTime());
    const history = bookings
      .filter((booking) => TERMINAL_STATUSES.has(booking.status) || new Date(booking.endTime).getTime() < now)
      .sort((first, second) => new Date(second.startTime).getTime() - new Date(first.startTime).getTime());
    return { upcomingBookings: upcoming, bookingHistory: history };
  }, [bookings, now]);
  const visibleBookings = view === 'UPCOMING' ? upcomingBookings : bookingHistory;
  const qrHistory = qrHistoryQuery.data ?? [];
  const qrByBookingId = useMemo(
    () => new Map(qrHistory.map((item) => [item.bookingId, item])),
    [qrHistory],
  );

  if (isLoading) {
    return (
      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <LoadingState />
      </section>
    );
  }

  if (isError) {
    return (
      <section className="rounded-lg border border-red-200 bg-white p-6 shadow-sm">
        <ErrorState onRetry={() => refetch()} />
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <PageHeader icon={CalendarClock} title={t('bookings.title')} />
      <DetailTabs
        active={view}
        label={t('bookings.viewTabs')}
        onChange={setView}
        tabs={[
          { value: 'UPCOMING', label: t('bookings.upcoming'), count: upcomingBookings.length },
          { value: 'HISTORY', label: t('bookings.history'), count: bookingHistory.length },
          { value: 'QR_HISTORY', label: t('bookings.qrHistory'), count: qrHistory.length },
        ]}
      />

      {view === 'QR_HISTORY' ? (
        qrHistoryQuery.isLoading ? <LoadingState /> : qrHistoryQuery.isError ? (
          <ErrorState onRetry={() => void qrHistoryQuery.refetch()}>{t('bookings.qrLoadFailed')}</ErrorState>
        ) : !qrHistory.length ? (
          <EmptyState>{t('bookings.qrEmpty')}</EmptyState>
        ) : (
          <div className="space-y-4">
            {qrHistory.map((item) => {
              const booking = bookings.find((candidate) => candidate.id === item.bookingId);
              return (
                <article key={item.requestId} className="app-surface-elevated rounded-2xl p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-slate-950 dark:text-white">{booking?.labName ?? `${t('bookings.session')} #${item.bookingId}`}</h3>
                      <p className="mt-1 break-words text-sm text-slate-600 dark:text-slate-300">{t('bookings.reason')}: {getCheckinQrReasonLabel(item.fallbackReason, item.reason, locale)}</p>
                    </div>
                    <Badge variant={item.status === 'APPROVED' ? 'success' : item.status === 'REJECTED' ? 'danger' : item.status === 'USED' ? 'neutral' : 'warning'}>
                      {item.status === 'APPROVED' ? t('bookings.qrApproved') : item.status === 'REJECTED' ? t('bookings.qrRejected') : item.status === 'USED' ? t('bookings.qrUsed') : t('bookings.qrPending')}
                    </Badge>
                  </div>
                  <p className="mt-4 text-xs text-slate-500">{t('bookings.validUntil')}: {formatDateTime(item.expiresAt, locale)}</p>
                  {item.status === 'APPROVED' && item.token && booking ? (
                    <Button className="mt-4 w-full" onClick={() => setSelectedQr(item)}>
                      {t('bookings.viewQr')}
                    </Button>
                  ) : null}
                </article>
              );
            })}
          </div>
        )
      ) : !visibleBookings.length ? (
        <EmptyState>
          {view === 'UPCOMING'
            ? t('bookings.noUpcoming')
            : t('bookings.noHistory')}
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {visibleBookings.map((booking) => {
            const canCancel = isCancellableBooking(booking.status, booking.startTime);
            return (
              <article key={booking.id} className="app-surface-elevated flex min-w-0 flex-col rounded-2xl p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="break-words text-lg font-semibold text-slate-950 dark:text-white">{booking.labName ?? t('lab.shortName')}</h3>
                    <p className="mt-1 flex items-center gap-1.5 text-sm tabular-nums text-slate-600 dark:text-slate-300">
                      <CalendarClock aria-hidden="true" className="h-4 w-4 text-teal-600 dark:text-teal-300" />
                      {formatDateTime(booking.startTime, locale)} – {formatDateTime(booking.endTime, locale)}
                    </p>
                  </div>
                  <Badge variant={BOOKING_VARIANT[booking.status] ?? 'neutral'}>
                    {getBookingStatusLabel(booking.status)}
                  </Badge>
                </div>

                {booking.purpose ? (
                   <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">{t('bookings.purpose')}: {booking.purpose}</p>
                ) : null}

                <div className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">
                  <CheckinButton booking={booking} qrHistory={qrByBookingId.get(booking.id)} />
                  {canCancel ? (
                    <div className="flex justify-end">
                      <Button
                        className="!min-w-24"
                        disabled={cancelBooking.isPending}
                        onClick={() => setBookingPendingCancel(booking.id)}
                        size="sm"
                        variant="dangerOutline"
                      >
                        {t('bookings.cancel')}
                      </Button>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {selectedQr ? (() => {
        const booking = bookings.find((item) => item.id === selectedQr.bookingId);
        return booking ? (
          <CheckinQrModal
            booking={booking}
            qr={selectedQr}
            isOpen
            isCreating={false}
            onClose={() => setSelectedQr(null)}
          />
        ) : null;
      })() : null}
      <ConfirmDialog
         confirmLabel={t('bookings.cancel')}
        isOpen={bookingPendingCancel !== null}
        isPending={cancelBooking.isPending}
         message={t('bookings.confirmCancel')}
        onCancel={() => setBookingPendingCancel(null)}
        onConfirm={() => {
          if (bookingPendingCancel === null) return;
          cancelBooking.mutate(bookingPendingCancel, { onSuccess: () => setBookingPendingCancel(null) });
        }}
         title={t('bookings.confirmCancelTitle')}
      />
    </section>
  );
}


