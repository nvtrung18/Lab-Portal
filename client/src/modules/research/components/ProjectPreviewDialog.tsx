import { Badge, Button, Modal } from '../../../shared/components';
import { useI18n } from '../../../shared/i18n';
import type { ResearchProject } from '../types';
import { formatDate, formatPriority } from '../utils';

interface ProjectPreviewDialogProps {
  /** The submitted project to preview; the dialog is open while this is set. */
  project: ResearchProject | null;
  onClose: () => void;
  onApprove: (project: ResearchProject) => void;
  onReject: (project: ResearchProject) => void;
}

/**
 * What the Senior Manager sees of a project a Project Manager submitted: the proposal itself, read-only, with the
 * two decisions. There is no detail page: the project's working area belongs to its own team.
 */
export function ProjectPreviewDialog({ project, onClose, onApprove, onReject }: ProjectPreviewDialogProps) {
  const { locale, t } = useI18n();
  if (!project) return null;

  const notProvided = t('common.notUpdated');
  const facts: Array<{ label: string; value: string }> = [
    { label: t('research.project.researchDirection'), value: project.researchDirection || notProvided },
    { label: t('research.project.priority'), value: formatPriority(project.priority, locale) },
    { label: t('research.project.startDateLabel'), value: formatDate(project.startDate, locale) },
    { label: t('research.project.expectedEndDateLabel'), value: formatDate(project.expectedEndDate ?? project.endDate, locale) },
    { label: t('research.project.manager'), value: project.managerName || notProvided },
    { label: t('research.project.secretary'), value: project.secretaryName || notProvided },
    { label: t('research.project.createdBy'), value: project.createdByName || notProvided },
    { label: t('projectReview.sentOn'), value: formatDate(project.submittedAt ?? project.createdAt, locale) },
  ];
  const texts: Array<{ label: string; value?: string | null }> = [
    { label: t('research.project.description'), value: project.description },
    { label: t('research.project.objective'), value: project.objective },
    { label: t('research.project.requiredProducts'), value: project.requiredProducts },
    { label: t('research.project.evaluationCriteria'), value: project.evaluationCriteria },
  ];

  return (
    <Modal
      footer={(
        <>
          <Button onClick={onClose} type="button" variant="secondary">{t('common.close')}</Button>
          <Button onClick={() => onReject(project)} type="button" variant="dangerOutline">{t('research.project.reject')}</Button>
          <Button onClick={() => onApprove(project)} type="button" variant="success">{t('research.project.approve')}</Button>
        </>
      )}
      isOpen
      onClose={onClose}
      size="lg"
      subtitle={(
        <span className="flex flex-wrap items-center gap-2">
          {project.code ? <span>{project.code}</span> : null}
          <Badge variant="warning">{t('research.project.approval.PENDING')}</Badge>
        </span>
      )}
      title={project.title}
    >
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
        {t('projectReview.notice', undefined, { name: project.managerName ?? project.createdByName ?? '—' })}
      </p>

      <h3 className="mt-5 text-sm font-semibold text-slate-950 dark:text-white">{t('projectReview.generalInfo')}</h3>
      <dl className="mt-3 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        {facts.map((fact) => (
          <div className="min-w-0" key={fact.label}>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{fact.label}</dt>
            <dd className="mt-0.5 break-words font-medium text-slate-900 dark:text-slate-100">{fact.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-5 space-y-4">
        {texts.map((block) => (
          <section key={block.label}>
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white">{block.label}</h3>
            {block.value?.trim() ? (
              <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700 dark:text-slate-300">{block.value}</p>
            ) : (
              <p className="mt-1.5 text-sm italic text-slate-400 dark:text-slate-500">{t('projectReview.noContent')}</p>
            )}
          </section>
        ))}
      </div>
    </Modal>
  );
}
