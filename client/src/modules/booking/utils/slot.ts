import type { RawSlotResponse } from '../api';
import type { LabSlot } from '../types';
import { getStoredLocale, translate, type Locale } from '../../../shared/i18n';

const STATUS_KEYS: Record<string, string> = {
  AVAILABLE: 'slot.status.available',
  FULL: 'slot.status.full',
  CLOSED: 'slot.status.closed',
  INACTIVE: 'slot.status.inactive',
  MAINTENANCE: 'slot.status.maintenance',
  IN_PROGRESS: 'slot.status.inProgress',
  EXPIRED: 'slot.status.expired',
  CANCELLED: 'slot.status.cancelled',
  ARCHIVED: 'slot.status.archived',
};

export function getSlotStatusLabel(status: string, locale: Locale = getStoredLocale()) {
  return translate(STATUS_KEYS[status] ?? '', locale, status);
}

const HIDDEN_SLOT_STATUSES = ['CANCELLED', 'INACTIVE', 'ARCHIVED'];

function toNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeStatus(
  rawStatus: string | undefined,
  capacity: number,
  approvedCount: number,
  startTime: string,
  endTime: string,
): string {
  const status = rawStatus?.toUpperCase() || 'AVAILABLE';
  const startDate = startTime ? new Date(startTime) : null;
  const endDate = endTime ? new Date(endTime) : null;
  const now = Date.now();

  if (
    startDate && endDate &&
    !Number.isNaN(startDate.getTime()) && !Number.isNaN(endDate.getTime()) &&
    startDate.getTime() <= now && now <= endDate.getTime() &&
    ['AVAILABLE', 'FULL', 'EXPIRED'].includes(status)
  ) {
    return 'IN_PROGRESS';
  }

  if (
    endDate &&
    !Number.isNaN(endDate.getTime()) &&
    endDate.getTime() < now &&
    !['CLOSED', 'CANCELLED', 'INACTIVE', 'MAINTENANCE', 'ARCHIVED'].includes(status)
  ) {
    return 'EXPIRED';
  }

  if (status === 'AVAILABLE' && capacity > 0 && approvedCount >= capacity) {
    return 'FULL';
  }

  return status;
}

export function normalizeSlot(slot: RawSlotResponse): LabSlot {
  const capacity = toNumber(slot.capacity);
  const approvedValue =
    slot.approvedCount ??
    slot.approved_count ??
    slot.bookedCount ??
    slot.booked_count ??
    slot.currentBookings ??
    slot.current_bookings;
  const checkedInValue = slot.checkedInCount ?? slot.checked_in_count;
  const pendingValue = slot.pendingCount ?? slot.pending_count;
  const hasBookedCount = typeof approvedValue === 'number' && Number.isFinite(approvedValue);
  const approvedCount = toNumber(approvedValue);
  const checkedInCount = toNumber(checkedInValue);
  const pendingCount = toNumber(pendingValue);
  const remainingValue = slot.remainingCapacity ?? slot.remaining_capacity;
  const remainingCapacity =
    typeof remainingValue === 'number' && Number.isFinite(remainingValue)
      ? remainingValue
      : capacity > 0 && hasBookedCount
        ? Math.max(capacity - approvedCount, 0)
        : null;
  const startTime = slot.startTime ?? slot.start_time ?? '';
  const endTime = slot.endTime ?? slot.end_time ?? '';
  const status = normalizeStatus(slot.status, capacity, approvedCount, startTime, endTime);

  return {
    id: toNumber(slot.id),
    labId: toNumber(slot.labId ?? slot.lab_id ?? slot.lab?.id),
    labName: slot.labName ?? slot.lab_name ?? slot.lab?.name ?? slot.lab?.labName,
    startTime,
    endTime,
    capacity,
    bookedCount: approvedCount,
    approvedCount,
    checkedInCount,
    pendingCount,
    hasBookedCount,
    remainingCapacity,
    status,
    statusLabel: getSlotStatusLabel(status),
  };
}

export function isUsableSlot(slot: { endTime?: string | null; status?: string | null; slotStatus?: string | null }): boolean {
  const endTime = new Date(slot.endTime ?? '').getTime();
  const status = (slot.slotStatus ?? slot.status ?? '').toUpperCase();

  return Number.isFinite(endTime) && endTime >= Date.now() && !HIDDEN_SLOT_STATUSES.includes(status);
}

const slotDateFormat = (locale: Locale) => new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
  day: '2-digit', month: '2-digit', year: 'numeric',
});
const slotTimeFormat = (locale: Locale) => new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
  hour: '2-digit', minute: '2-digit', hour12: false,
});

/** True when both instants fall on the same calendar day in the viewer's time zone. */
export function isSameSlotDay(start: string, end: string): boolean {
  const first = new Date(start);
  const second = new Date(end);
  return first.getFullYear() === second.getFullYear()
    && first.getMonth() === second.getMonth()
    && first.getDate() === second.getDate();
}

/**
 * "dd/MM/yyyy HH:mm – HH:mm" for a same-day session, "dd/MM/yyyy HH:mm – dd/MM/yyyy HH:mm" when it
 * ends on a later day, so an overnight session is never shown as if it ended before it began.
 */
export function formatSlotRange(start: string, end: string, locale: Locale = getStoredLocale()): string {
  const first = new Date(start);
  const second = new Date(end);
  if (Number.isNaN(first.getTime()) || Number.isNaN(second.getTime())) {
    return translate('common.notUpdated', locale);
  }
  const date = slotDateFormat(locale);
  const time = slotTimeFormat(locale);
  const head = `${date.format(first)} ${time.format(first)}`;
  return isSameSlotDay(start, end)
    ? `${head} – ${time.format(second)}`
    : `${head} – ${date.format(second)} ${time.format(second)}`;
}

export function isCurrentOrFutureSlot(slot: Pick<LabSlot, 'endTime'>): boolean {
  const endDate = new Date(slot.endTime);

  return !Number.isNaN(endDate.getTime()) && endDate.getTime() >= Date.now();
}
