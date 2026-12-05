import { ReasonDialog } from '../../../shared/components';
import { useI18n } from '../../../shared/i18n';
import type { ResearchProject } from '../types';

interface RejectProjectDialogProps {
  isPending?: boolean;
  /** The project being rejected; the dialog is open while this is set. */
  project: ResearchProject | null;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

/** A rejection always carries the reason the lead must address before submitting the project again. */
export function RejectProjectDialog({ isPending = false, project, onCancel, onConfirm }: RejectProjectDialogProps) {
  const { t } = useI18n();
  return (
    <ReasonDialog
      confirmLabel={t('research.project.rejectConfirm')}
      hint={t('research.project.rejectHint')}
      isOpen={project !== null}
      isPending={isPending}
      label={t('research.project.rejectionReason')}
      onCancel={onCancel}
      onConfirm={onConfirm}
      requiredMessage={t('research.project.rejectReasonRequired')}
      subtitle={project ? (project.code ? `${project.code} · ${project.title}` : project.title) : undefined}
      title={t('research.project.rejectTitle')}
    />
  );
}
