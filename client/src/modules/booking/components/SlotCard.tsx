import { CalendarDays, Clock3 } from 'lucide-react';

import type { LabSlot } from '../types';
import type { BookingResponse } from '../api';
import { getBookingStatusLabel, getSlotStatusLabel, isCancellableBooking, isSameSlotDay } from '../utils';
import { translate, useI18n } from '../../../shared/i18n';
import { Badge, Button, type BadgeVariant } from '../../../shared/components';
import { ProgressBar } from '../../research/components/DetailKit';

interface SlotCardProps {
  slot: LabSlot;
  showLabName?: boolean;
  mode?: 'readonly' | 'student' | 'manager';
  userBooking?: BookingResponse | null;
  isMutating?: boolean;
  onRegister?: (slot: LabSlot) => void;
  onCancelBooking?: (booking: BookingResponse) => void;
  onViewDetail?: (slot: LabSlot) => void;
  onCancelSlot?: (slot: LabSlot) => void;
  historical?: boolean;
}

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  AVAILABLE: 'success',
  FULL: 'danger',
  CLOSED: 'neutral',
  INACTIVE: 'warning',
  MAINTENANCE: 'warning',
  IN_PROGRESS: 'info',
  EXPIRED: 'neutral',
  CANCELLED: 'danger',
};

function formatDate(value: string, locale: 'vi' | 'en') {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return translate('common.notUpdated', locale);
  }

  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

function formatTime(value: string, locale: 'vi' | 'en') {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '--:--';
  }

  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function isPastSlot(slot: LabSlot) {
  const start = new Date(slot.startTime);
  return !Number.isNaN(start.getTime()) && start.getTime() <= Date.now();
}

function Figure({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-2 py-2 text-center dark:bg-slate-800/50">
      <dd className="text-lg font-semibold tabular-nums text-slate-950 dark:text-white">{value}</dd>
      <dt className="mt-0.5 text-[11px] leading-tight text-slate-500 dark:text-slate-400">{label}</dt>
    </div>
  );
}

export function SlotCard({
  slot,
  showLabName = false,
  mode = 'readonly',
  userBooking,
  isMutating = false,
  onRegister,
  onCancelBooking,
  onViewDetail,
  onCancelSlot,
  historical = false,
}: SlotCardProps) {
  const { locale, t } = useI18n();
  const canRegister =
    mode === 'student' &&
    !userBooking &&
    slot.status === 'AVAILABLE' &&
    !isPastSlot(slot);
  const canCancelBooking =
    mode === 'student' &&
    userBooking &&
    isCancellableBooking(userBooking.status, slot.startTime);
  const canCancelSlot =
    mode === 'manager' &&
    !historical &&
    slot.status !== 'CANCELLED' &&
    !isPastSlot(slot);
  const fill = slot.hasBookedCount && slot.capacity > 0 ? (slot.approvedCount / slot.capacity) * 100 : null;

  return (
    <article className="app-surface-elevated flex min-w-0 flex-col rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-slate-400">
            <CalendarDays aria-hidden="true" className="h-4 w-4" />
            {isSameSlotDay(slot.startTime, slot.endTime)
              ? formatDate(slot.startTime, locale)
              : `${formatDate(slot.startTime, locale)} – ${formatDate(slot.endTime, locale)}`}
          </p>
          <h3 className="mt-1.5 flex items-center gap-2 text-2xl font-semibold tabular-nums tracking-tight text-slate-950 dark:text-white">
            <Clock3 aria-hidden="true" className="h-5 w-5 text-teal-600 dark:text-teal-300" />
            {formatTime(slot.startTime, locale)} – {formatTime(slot.endTime, locale)}
          </h3>
          {showLabName && slot.labName ? (
            <p className="mt-1 break-words text-sm text-slate-600 dark:text-slate-300">{slot.labName}</p>
          ) : null}
        </div>
        <Badge variant={STATUS_VARIANT[slot.status] ?? 'neutral'}>{getSlotStatusLabel(slot.status, locale)}</Badge>
      </div>

      {fill !== null ? (
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-500 dark:text-slate-400">{t('slot.approved')}</span>
            <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-200">{slot.approvedCount}/{slot.capacity}</span>
          </div>
          <ProgressBar className="mt-1.5" value={fill} />
        </div>
      ) : null}

      <dl className={`mt-4 grid gap-2 ${slot.hasBookedCount ? 'grid-cols-4' : 'grid-cols-2'}`}>
        <Figure label={t('slot.capacity')} value={slot.capacity} />
        {slot.hasBookedCount ? <Figure label={t('slot.approved')} value={slot.approvedCount} /> : null}
        {slot.hasBookedCount ? <Figure label={t('slot.checkedIn')} value={slot.checkedInCount} /> : null}
        {slot.remainingCapacity !== null ? <Figure label={t('slot.remaining')} value={slot.remainingCapacity} /> : null}
      </dl>

      {mode === 'student' ? (
        <div className="mt-auto pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
            {userBooking ? (
              <>
                <Badge variant="info">{getBookingStatusLabel(userBooking.status, locale)}</Badge>
                {canCancelBooking ? (
                  <Button
                    variant="dangerOutline"
                    size="sm"
                    disabled={isMutating}
                    onClick={() => onCancelBooking?.(userBooking)}
                  >
                    {t('bookings.cancel')}
                  </Button>
                ) : null}
              </>
            ) : (
              <Button
                className="w-full"
                disabled={!canRegister || isMutating}
                onClick={() => onRegister?.(slot)}
              >
                {t('slot.register')}
              </Button>
            )}
          </div>
        </div>
      ) : null}

      {mode === 'manager' ? (
        <div className="mt-auto pt-5">
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
            <Button className="!min-w-24" variant="outline" size="sm" onClick={() => onViewDetail?.(slot)}>
              {t('common.viewDetails')}
            </Button>
            {canCancelSlot ? (
              <Button className="!min-w-24" variant="dangerOutline" size="sm" onClick={() => onCancelSlot?.(slot)}>
                {t('slot.cancel')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}
