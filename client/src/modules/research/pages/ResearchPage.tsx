import { Microscope, UsersRound } from 'lucide-react';
import { useMemo } from 'react';
import { Navigate } from 'react-router-dom';

import { PageHeader } from '../../../shared/components';
import { getPermissions } from '../../../shared/auth/permissions';
import { useI18n } from '../../../shared/i18n';
import {
  getActiveMemberships,
  getManagedLabId,
  getManagedLabName,
  getMembershipLabId,
} from '../../../shared/utils/membership';
import { MyResearchGroups, ResearchProjectList } from '../components';
import { useCurrentUser } from '../../user/hooks';

export function ResearchPage() {
  const { t } = useI18n();
  const { data: currentUser, isLoading } = useCurrentUser();
  const permissions = getPermissions(currentUser);
  const isManager = permissions.hasProjectRole || permissions.canCreateProject;
  const isStudent = permissions.isMember;
  const managedLabId = getManagedLabId(currentUser);
  const managedLabName = getManagedLabName(currentUser);
  const activeMemberships = useMemo(() => getActiveMemberships(currentUser), [currentUser]);

  if (isLoading) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="h-6 w-52 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
        <div className="mt-6 h-40 animate-pulse rounded bg-slate-100 dark:bg-slate-800/60" />
      </section>
    );
  }

  if (!isManager && !isStudent) {
    return <Navigate to="/403" replace />;
  }

  // A Project Manager works in "My projects", the same screen the Senior Manager uses for their own projects.
  if (permissions.hasProjectRole && !permissions.isProjectApprover) {
    return <Navigate to="/app/my-projects" replace />;
  }

  if (isStudent && !isManager) {
    return <StudentResearchView currentUserId={currentUser?.id} activeMemberships={activeMemberships} />;
  }

  if (!managedLabId) {
    return (
      <section className="rounded-xl border border-amber-200 bg-white p-6 text-sm text-amber-700 shadow-sm dark:border-amber-900/50 dark:bg-slate-900 dark:text-amber-400">
        {t('layout.unassignedLab')}
      </section>
    );
  }

  // The approver's "Research projects" page is the approval queue; their own projects live in "My projects".
  const scope = permissions.isProjectApprover ? 'pending' : 'all';
  const heading = scope === 'pending' ? t('research.reviewTitle') : t('research.title');

  return (
    <section className="min-w-0 space-y-6">
      <PageHeader
        actions={(
          <span className="max-w-full break-words rounded-xl bg-slate-100 px-3 py-2 text-sm font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            {managedLabName ?? t('research.labNumber', undefined, { id: managedLabId })}
          </span>
        )}
        icon={Microscope}
        title={heading}
      />

      <ResearchProjectList
        labId={managedLabId}
        canCreate={permissions.canCreateProject}
        mode="manager"
        currentUserId={currentUser?.id}
        canApprove={permissions.isProjectApprover}
        scope={scope}
      />
    </section>
  );
}

interface StudentResearchViewProps {
  currentUserId?: number | null;
  activeMemberships: ReturnType<typeof getActiveMemberships>;
}

/** A member works in their groups: the page lists only the groups they belong to. */
function StudentResearchView({ currentUserId, activeMemberships }: StudentResearchViewProps) {
  const { t } = useI18n();
  const labId = activeMemberships[0] ? getMembershipLabId(activeMemberships[0]) : null;

  if (!labId) {
    return <Navigate to="/app/labs" replace />;
  }

  return (
    <section className="min-w-0 space-y-6">
      <PageHeader icon={UsersRound} title={t('nav.myGroups')} />
      <MyResearchGroups labId={labId} currentUserId={currentUserId} />
    </section>
  );
}
