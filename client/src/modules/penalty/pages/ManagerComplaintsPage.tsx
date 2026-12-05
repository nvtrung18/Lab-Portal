import { MessageSquareWarning, Search } from 'lucide-react';
import { useState } from 'react';

import { Badge, Button, EmptyState, ErrorState, PageHeader, type BadgeVariant } from '../../../shared/components';
import { getManagedLabId } from '../../../shared/utils/membership';
import { ComplaintReviewModal } from '../components';
import { useManagerComplaints, useReviewComplaint } from '../hooks';
import type { Complaint } from '../types';
import {
  formatComplaintStatus,
  formatDateTime,
} from '../utils';
import { Avatar, DetailTabs } from '../../research/components/DetailKit';
import { useCurrentUser } from '../../user/hooks';
import { useI18n } from '../../../shared/i18n';

type Filter = 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED';

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
};

export function ManagerComplaintsPage() {
  const { locale, t } = useI18n();
  const [statusFilter, setStatusFilter] = useState<Filter>('PENDING');
  const [search, setSearch] = useState('');
  const [reviewState, setReviewState] = useState<{
    complaint: Complaint;
    decision: 'APPROVE' | 'REJECT';
  } | null>(null);
  const { data: currentUser, isLoading: isLoadingUser } = useCurrentUser();
  const managedLabId = getManagedLabId(currentUser);
  const { data: complaints = [], isLoading, isError, refetch } = useManagerComplaints(managedLabId);
  const reviewComplaint = useReviewComplaint(managedLabId);

  const keyword = search.trim().toLowerCase();
  const matchesSearch = (complaint: Complaint) => !keyword
    || [complaint.studentName, complaint.studentEmail, complaint.content]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(keyword));
  const searched = complaints.filter(matchesSearch);
  const filteredComplaints = statusFilter === 'ALL' ? searched : searched.filter((complaint) => complaint.status === statusFilter);
  const count = (filter: Filter) => (filter === 'ALL' ? searched : searched.filter((complaint) => complaint.status === filter)).length;

  if (isLoadingUser || isLoading) {
    return (
      <section aria-busy="true" className="space-y-6">
        <div className="h-28 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
        <div className="h-56 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
      </section>
    );
  }

  if (!managedLabId) {
    return (
      <section className="rounded-xl border border-amber-200 bg-white p-6 text-sm text-amber-700 shadow-sm dark:border-amber-900/50 dark:bg-slate-900 dark:text-amber-400">
        {t('layout.unassignedLab')}
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl space-y-6">
      <PageHeader icon={MessageSquareWarning} title={t('penalty.complaintsTitle')} />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <DetailTabs
          active={statusFilter}
          label={t('penalty.complaintsTitle')}
          onChange={setStatusFilter}
          tabs={[
            { value: 'PENDING', label: t('penalty.complaint.pending'), count: count('PENDING') },
            { value: 'APPROVED', label: t('penalty.complaint.approved'), count: count('APPROVED') },
            { value: 'REJECTED', label: t('penalty.complaint.rejected'), count: count('REJECTED') },
            { value: 'ALL', label: t('common.all'), count: count('ALL') },
          ]}
        />
        <label className="relative block w-full lg:w-80">
          <span className="sr-only">{t('penalty.searchComplaints')}</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-base outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-slate-500"
            placeholder={t('penalty.searchComplaints')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      </div>

      {isError ? (
        <ErrorState onRetry={() => refetch()}>
          {t('penalty.complaintsLoadFailed')}
        </ErrorState>
      ) : !filteredComplaints.length ? (
        <EmptyState>
          {t('penalty.noComplaints')}
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {filteredComplaints.map((complaint) => {
            const name = complaint.studentName || complaint.studentEmail || `${t('penalty.complaint.student')} #${complaint.userId}`;
            return (
              <li className="app-surface-elevated min-w-0 rounded-2xl p-5" key={complaint.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={name} />
                    <div className="min-w-0 leading-tight">
                      <h2 className="break-words font-semibold text-slate-950 dark:text-white">{name}</h2>
                      <p className="break-all text-sm text-slate-500 dark:text-slate-400">{complaint.studentEmail}</p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{t('common.submittedAt')}: {formatDateTime(complaint.createdAt, locale)}</p>
                    </div>
                  </div>
                  <Badge variant={STATUS_VARIANT[complaint.status] ?? 'neutral'}>{formatComplaintStatus(complaint.status)}</Badge>
                </div>

                <div className="mt-4 grid gap-3 lg:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('penalty.reasonLabel')}</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-800 dark:text-slate-200">{complaint.penaltyReason ?? t('common.notUpdated')}</p>
                  </div>
                  <div className="rounded-xl border-l-4 border-amber-400 bg-amber-50/60 p-4 dark:bg-amber-950/20">
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">{t('penalty.complaintContentLabel')}</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-800 dark:text-slate-200">{complaint.content}</p>
                  </div>
                </div>

                {complaint.resolutionNote ? (
                  <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
                    <span className="font-semibold">{t('penalty.resolutionNote')}:</span> {complaint.resolutionNote}
                  </p>
                ) : null}

                {complaint.status === 'PENDING' ? (
                  <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
                    <Button className="!min-w-24" onClick={() => setReviewState({ complaint, decision: 'REJECT' })} size="sm" variant="dangerOutline">
                      {t('common.reject')}
                    </Button>
                    <Button className="!min-w-24" onClick={() => setReviewState({ complaint, decision: 'APPROVE' })} size="sm" variant="success">
                      {t('common.accept')}
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <ComplaintReviewModal
        complaint={reviewState?.complaint ?? null}
        decision={reviewState?.decision ?? null}
        isSubmitting={reviewComplaint.isPending}
        onClose={() => setReviewState(null)}
        onSubmit={(note) => {
          if (!reviewState) {
            return;
          }
          reviewComplaint.mutate(
            {
              complaintId: reviewState.complaint.id,
              decision: reviewState.decision,
              note,
            },
            { onSuccess: () => setReviewState(null) },
          );
        }}
      />
    </section>
  );
}
