import { ListChecks } from 'lucide-react';
import { Navigate } from 'react-router-dom';

import { PageHeader } from '../../../shared/components';
import { getPermissions } from '../../../shared/auth/permissions';
import { useI18n } from '../../../shared/i18n';
import { getManagedLabId } from '../../../shared/utils/membership';
import { useCurrentUser } from '../../user/hooks';
import { ResearchProjectList } from '../components';

/** The approval queue of the admin portal: the Lab Head approves or rejects submitted projects. */
export function ProjectReviewPage() {
  const { t } = useI18n();
  const { data: currentUser, isLoading } = useCurrentUser();
  const permissions = getPermissions(currentUser);
  const labId = getManagedLabId(currentUser);

  if (isLoading) {
    return <div aria-busy="true" className="h-40 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />;
  }
  if (!permissions.canApproveProjects) return <Navigate to="/403" replace />;

  return (
    <section className="min-w-0 space-y-6">
      <PageHeader icon={ListChecks} title={t('research.reviewTitle')} />
      <ResearchProjectList
        canApprove
        canCreate={false}
        currentUserId={currentUser?.id}
        labId={labId}
        mode="manager"
        scope="pending"
      />
    </section>
  );
}

export default ProjectReviewPage;
