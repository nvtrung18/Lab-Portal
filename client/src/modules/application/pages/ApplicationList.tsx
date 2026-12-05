import { ClipboardList, FileText, Link2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { resolveApiAssetUrl } from '../../../shared/api';
import { Badge, Button, ConfirmDialog, ErrorState, PageHeader, ReasonDialog } from '../../../shared/components';
import { translate, useI18n, type Locale } from '../../../shared/i18n';
import type { ApplicationResponse, ApplicationStatus } from '../api';
import { useApplications, useReviewApplication } from '../hooks';

type Filter = 'pending' | 'processed' | 'all';

function statusBadgeVariant(status: ApplicationStatus): 'success' | 'danger' | 'warning' {
  if (status === 'APPROVED') return 'success';
  if (status === 'REJECTED') return 'danger';
  return 'warning';
}

function formatStatus(status: ApplicationStatus, locale: Locale) {
  return status === 'APPROVED'
    ? translate('application.status.approved', locale)
    : status === 'REJECTED'
      ? translate('application.status.rejected', locale)
      : translate('application.status.pending', locale);
}

function formatDate(value: string | null | undefined, locale: Locale) {
  if (!value) return translate('common.notUpdated', locale);
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(new Date(value));
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

interface ApplicationListProps {
  /** Inside another page (project tabs): the page already carries the title. */
  embedded?: boolean;
}

/** Applications to join the projects the current user leads, to accept or refuse. */
export function ApplicationList({ embedded = false }: ApplicationListProps) {
  const { locale, t } = useI18n();
  const { data: applications = [], isLoading, isError, refetch } = useApplications();
  const reviewMutation = useReviewApplication();
  const [filter, setFilter] = useState<Filter>('pending');
  const [approving, setApproving] = useState<ApplicationResponse | null>(null);
  const [rejecting, setRejecting] = useState<ApplicationResponse | null>(null);

  const counts = useMemo(() => {
    const pending = applications.filter((application) => application.status === 'PENDING').length;
    return { pending, processed: applications.length - pending, all: applications.length };
  }, [applications]);
  const visible = applications.filter((application) => (
    filter === 'all' ? true : filter === 'pending' ? application.status === 'PENDING' : application.status !== 'PENDING'
  ));

  if (isLoading) {
    return (
      <div aria-busy="true" className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, index) => <div className="h-44 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" key={index} />)}
      </div>
    );
  }

  if (isError) {
    return <ErrorState onRetry={() => void refetch()}>{t('application.loadFailed')}</ErrorState>;
  }

  const filters: Array<{ value: Filter; label: string; count: number }> = [
    { value: 'pending', label: t('application.filter.pending'), count: counts.pending },
    { value: 'processed', label: t('application.filter.processed'), count: counts.processed },
    { value: 'all', label: t('application.filter.all'), count: counts.all },
  ];

  return (
    <section className="space-y-4">
      {embedded ? null : <PageHeader icon={ClipboardList} title={t('application.title')} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div aria-label={t('application.filter.label')} className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="group">
          {filters.map((item) => (
            <button
              aria-pressed={filter === item.value}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 ${
                filter === item.value
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
              }`}
              key={item.value}
              onClick={() => setFilter(item.value)}
              type="button"
            >
              {item.label}
              <span className="rounded-full bg-slate-200 px-1.5 text-xs tabular-nums text-slate-700 dark:bg-slate-700 dark:text-slate-200">{item.count}</span>
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">
          {applications.length === 0 ? t('application.empty') : filter === 'pending' ? t('application.emptyPending') : t('application.emptyFiltered')}
        </div>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {visible.map((application) => {
            const name = application.applicantName || `${t('common.user')} #${application.userId}`;
            const isPending = application.status === 'PENDING';
            const hasCv = Boolean(application.cvUrl || application.cvFileUrl);
            return (
              <li className="app-surface-elevated flex min-w-0 flex-col rounded-2xl p-5" key={application.id}>
                <div className="flex items-start gap-3">
                  <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {initials(name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="min-w-0 break-words font-semibold text-slate-950 dark:text-white">{name}</h3>
                      <Badge variant={statusBadgeVariant(application.status)}>{formatStatus(application.status, locale)}</Badge>
                    </div>
                    <p className="mt-0.5 break-all text-sm text-slate-500 dark:text-slate-400">{application.applicantEmail}</p>
                  </div>
                </div>

                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex gap-2">
                    <dt className="w-24 shrink-0 text-slate-500 dark:text-slate-400">{t('application.project')}</dt>
                    <dd className="min-w-0 break-words font-medium text-slate-900 dark:text-slate-100">{application.projectTitle}</dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="w-24 shrink-0 text-slate-500 dark:text-slate-400">{t('application.cv')}</dt>
                    <dd className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
                      {application.cvUrl ? (
                        <a className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline dark:text-teal-300" href={application.cvUrl} rel="noreferrer" target="_blank">
                          <Link2 aria-hidden="true" className="h-3.5 w-3.5" />{t('application.viewCvUrl')}
                        </a>
                      ) : null}
                      {application.cvFileUrl ? (
                        <a className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline dark:text-teal-300" href={resolveApiAssetUrl(application.cvFileUrl)} rel="noreferrer" target="_blank" title={application.cvFileName ?? t('application.cvFile')}>
                          <FileText aria-hidden="true" className="h-3.5 w-3.5" />{t('application.downloadCv')}
                        </a>
                      ) : null}
                      {!hasCv ? <span className="text-slate-400">—</span> : null}
                    </dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="w-24 shrink-0 text-slate-500 dark:text-slate-400">{t('application.createdAt')}</dt>
                    <dd className="text-slate-700 dark:text-slate-200">{formatDate(application.createdAt, locale)}</dd>
                  </div>
                </dl>

                {application.status === 'REJECTED' && application.rejectionReason ? (
                  <p className="mt-3 break-words rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" role="note">
                    <span className="font-semibold">{t('research.project.rejectionReason')}:</span> {application.rejectionReason}
                  </p>
                ) : null}

                {isPending ? (
                  <div className="mt-auto pt-5">
                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
                      <Button disabled={reviewMutation.isPending} onClick={() => setRejecting(application)} size="sm" type="button" variant="dangerOutline">
                        {t('common.reject')}
                      </Button>
                      <Button disabled={reviewMutation.isPending} onClick={() => setApproving(application)} size="sm" type="button" variant="primary">
                        {t('common.approve')}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        confirmLabel={t('application.approve')}
        isOpen={approving !== null}
        isPending={reviewMutation.isPending}
        message={t('application.confirmApprove')}
        onCancel={() => setApproving(null)}
        onConfirm={() => {
          if (approving) reviewMutation.mutate({ appId: approving.id, status: 'APPROVED' }, { onSettled: () => setApproving(null) });
        }}
        title={t('application.confirmApproveTitle')}
        variant="success"
      />
      <ReasonDialog
        confirmLabel={t('application.reject')}
        hint={t('application.rejectHint')}
        isOpen={rejecting !== null}
        isPending={reviewMutation.isPending}
        label={t('research.project.rejectionReason')}
        onCancel={() => setRejecting(null)}
        onConfirm={(reason) => {
          if (rejecting) {
            reviewMutation.mutate({ appId: rejecting.id, status: 'REJECTED', rejectionReason: reason }, { onSettled: () => setRejecting(null) });
          }
        }}
        requiredMessage={t('research.project.rejectReasonRequired')}
        subtitle={rejecting ? `${rejecting.applicantName ?? rejecting.applicantEmail} → ${rejecting.projectTitle}` : undefined}
        title={t('application.confirmRejectTitle')}
      />
    </section>
  );
}
