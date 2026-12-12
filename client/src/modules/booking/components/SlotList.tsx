import { useNavigate } from 'react-router-dom';
import { useState } from 'react';

import { CalendarX2 } from 'lucide-react';

import { ConfirmDialog, ErrorState } from '../../../shared/components';
import { usePortalBasePath } from '../../../shared/hooks';
import { useI18n } from '../../../shared/i18n';
import type { BookingResponse } from '../api';
import type { LabSlot } from '../types';
import { useCancelBooking, useCreateBooking, useMyBookings } from '../hooks';
import { useLabSlots } from '../hooks';
import { isUsableSlot } from '../utils';
import { SlotCard } from './SlotCard';

interface SlotListProps {
  labId?: number | null;
  readonly?: boolean;
  canCreate?: boolean;
  mode?: 'readonly' | 'student' | 'manager';
  showLabName?: boolean;
  onCancelSlot?: (slotId: number) => void;
  view?: 'active' | 'history';
}

function groupByDay(slots: LabSlot[]) {
  const groups = new Map<string, LabSlot[]>();
  slots.forEach((slot) => {
    const date = new Date(slot.startTime);
    const key = Number.isNaN(date.getTime()) ? 'unknown' : date.toDateString();
    groups.set(key, [...(groups.get(key) ?? []), slot]);
  });
  return Array.from(groups.values());
}

function dayHeading(value: string, locale: 'vi' | 'en', t: ReturnType<typeof useI18n>['t']) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return t('common.notUpdated');
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const label = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
    weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(date);
  if (date.toDateString() === today.toDateString()) return `${t('slots.today')} · ${label}`;
  if (date.toDateString() === tomorrow.toDateString()) return `${t('slots.tomorrow')} · ${label}`;
  return label;
}

function findActiveBookingForSlot(bookings: BookingResponse[], slotId: number) {
  return (
    bookings.find(
      (booking) =>
        booking.slotId === slotId &&
        !['REJECTED', 'CANCELLED_BY_STUDENT', 'CANCELLED_BY_MANAGER', 'CANCELLED'].includes(
          booking.status,
        ),
    ) ?? null
  );
}

export function SlotList({
  labId,
  mode = 'readonly',
  showLabName = false,
  onCancelSlot,
  view = 'active',
}: SlotListProps) {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const portalBase = usePortalBasePath();
  const { data: slots = [], isError, isLoading, isFetching, refetch } = useLabSlots(labId, view);
  const visibleSlots = view === 'history' ? slots : slots.filter(isUsableSlot);
  const { data: myBookings = [] } = useMyBookings(mode === 'student');
  const createBooking = useCreateBooking(labId);
  const cancelBooking = useCancelBooking(labId);
  const [bookingPendingCancel, setBookingPendingCancel] = useState<number | null>(null);

  if (!labId) {
    return (
      <div className="app-surface-elevated rounded-2xl p-6 text-sm text-slate-600 dark:text-slate-300">
        {t('slot.noLabSelected')}
      </div>
    );
  }

  if (isLoading) {
    return (
      <div aria-busy="true" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {[1, 2, 3].map((item) => (
          <div className="h-56 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" key={item} />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorState onRetry={() => void refetch()}>{t('slot.loadFailed')}</ErrorState>
    );
  }

  if (!visibleSlots.length) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 px-4 py-12 text-center dark:border-slate-700">
        <CalendarX2 aria-hidden="true" className="h-8 w-8 text-slate-400" />
        <p className="max-w-sm text-sm text-slate-600 dark:text-slate-300">
          {view === 'history' ? t('slot.noHistory') : t('slot.noActiveSlots')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {isFetching ? (
        <p className="text-xs font-medium text-slate-500">
          {t('slot.updating')}
        </p>
      ) : null}
      {(mode === 'manager' ? groupByDay(visibleSlots) : [visibleSlots]).map((daySlots) => (
        <section className="space-y-3" key={daySlots[0].id}>
          {mode === 'manager' ? (
            <h2 className="flex items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <span className="first-letter:uppercase">{dayHeading(daySlots[0].startTime, locale, t)}</span>
              <span className="rounded-full bg-slate-100 px-2 text-xs tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">{daySlots.length}</span>
              <span aria-hidden="true" className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
            </h2>
          ) : null}
          <div className={mode === 'manager' ? 'grid gap-4 lg:grid-cols-2' : 'grid gap-4 md:grid-cols-2 xl:grid-cols-3'}>
            {daySlots.map((slot) => (
              <SlotCard
                key={slot.id}
                slot={slot}
                showLabName={showLabName}
                mode={mode}
                userBooking={mode === 'student' ? findActiveBookingForSlot(myBookings, slot.id) : null}
                isMutating={createBooking.isPending || cancelBooking.isPending}
                onRegister={(selectedSlot) => createBooking.mutate(selectedSlot.id)}
                onCancelBooking={(booking) => setBookingPendingCancel(booking.id)}
                onViewDetail={(selectedSlot) => navigate(`${portalBase}/lab-slots/${selectedSlot.id}`)}
                onCancelSlot={(selectedSlot) => onCancelSlot?.(selectedSlot.id)}
                historical={view === 'history'}
              />
            ))}
          </div>
        </section>
      ))}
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
    </div>
  );
}
