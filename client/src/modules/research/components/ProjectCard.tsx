import { CalendarRange, Flag, UserRound, UsersRound } from 'lucide-react';
import type { ReactNode } from 'react';

import { Badge, type BadgeVariant } from '../../../shared/components';
import { useI18n } from '../../../shared/i18n';
import type { ProjectApprovalStatus, ResearchPriority, ResearchProject } from '../types';
import { formatDate, formatPriority, formatProjectStatus, getStatusClass } from '../utils';

const APPROVAL_VARIANT: Record<ProjectApprovalStatus, BadgeVariant> = {
  DRAFT: 'neutral',
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
};

const PRIORITY_CLASS: Record<ResearchPriority, string> = {
  HIGH: 'text-rose-700 dark:text-rose-300',
  MEDIUM: 'text-amber-700 dark:text-amber-300',
  LOW: 'text-slate-600 dark:text-slate-300',
};

interface ProjectCardProps {
  project: ResearchProject;
  /** A project led by the Senior Manager needs no approval, so it shows no approval state. */
  hideApproval?: boolean;
  /** Secondary actions (view, edit, submit), on the left of the footer. */
  actions?: ReactNode;
  /** Decisions (approve, reject), on the right of the footer. */
  decisions?: ReactNode;
}

/** One project as a card: what it is, when, who runs it, and the few things the viewer can do with it. */
export function ProjectCard({ project, hideApproval = false, actions, decisions }: ProjectCardProps) {
  const { locale, t } = useI18n();
  const heading = project.code ? `${project.code} · ${project.title}` : project.title;
  const summary = project.objective || project.description;
  const hasDates = Boolean(project.startDate || project.expectedEndDate || project.endDate);
  const period = hasDates
    ? `${formatDate(project.startDate, locale)} – ${formatDate(project.expectedEndDate ?? project.endDate, locale)}`
    : t('common.notUpdated');

  return (
    <article className="app-surface-elevated flex min-w-0 flex-col rounded-2xl p-5 transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 break-words text-base font-semibold leading-snug text-slate-950 dark:text-white" title={heading}>
          {heading}
        </h3>
        <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
          {project.approvalStatus && !hideApproval ? (
            <Badge variant={APPROVAL_VARIANT[project.approvalStatus]}>
              {t(`research.project.approval.${project.approvalStatus}`)}
            </Badge>
          ) : null}
          {project.approvalStatus === 'APPROVED' ? (
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${getStatusClass(project.status)}`}>
              {formatProjectStatus(project.status, locale)}
            </span>
          ) : null}
        </div>
      </div>

      {project.researchDirection ? (
        <p className="mt-1.5 text-sm font-medium text-teal-700 dark:text-teal-300">{project.researchDirection}</p>
      ) : null}

      {project.approvalStatus === 'REJECTED' && project.rejectionReason ? (
        <p className="mt-3 break-words rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" role="note">
          <span className="font-semibold">{t('research.project.rejectionReason')}:</span> {project.rejectionReason}
        </p>
      ) : null}

      <p className={`mt-3 line-clamp-3 break-words text-sm leading-6 ${summary ? 'text-slate-600 dark:text-slate-300' : 'italic text-slate-400 dark:text-slate-500'}`}>
        {summary || t('research.group.noObjective')}
      </p>

      <dl className="mt-4 grid gap-2 text-sm text-slate-700 dark:text-slate-200">
        <div className="flex items-center gap-2">
          <dt className="sr-only">{t('research.project.startDateLabel')} – {t('research.project.expectedEndDateLabel')}</dt>
          <CalendarRange aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
          <dd>{period}</dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="sr-only">{t('research.project.priority')}</dt>
          <Flag aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
          <dd className={`font-medium ${project.priority ? PRIORITY_CLASS[project.priority] : ''}`}>
            {formatPriority(project.priority, locale)}
          </dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="sr-only">{t('research.project.manager')}</dt>
          <UserRound aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
          <dd className="min-w-0 truncate">{project.managerName ?? t('common.notUpdated')}</dd>
        </div>
        {project.secretaryName ? (
          <div className="flex items-center gap-2">
            <dt className="sr-only">{t('research.project.secretary')}</dt>
            <UsersRound aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
            <dd className="min-w-0 truncate">{t('research.project.secretary')}: {project.secretaryName}</dd>
          </div>
        ) : null}
      </dl>

      {actions || decisions ? (
        <div className="mt-auto pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
            <div className="flex flex-wrap items-center gap-2 [&>*]:!min-w-24">{actions}</div>
            {decisions ? <div className="flex flex-wrap items-center gap-2 [&>*]:!min-w-24">{decisions}</div> : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}
