import { Navigate, Outlet } from 'react-router-dom';

import { hasActiveMembership } from '../../shared/utils/membership';
import { useCurrentUser } from '../../modules/user/hooks';
import { getPermissions } from '../../shared/auth/permissions';
import { useI18n } from '../../shared/i18n';
import { LoadingState } from '../../shared/components';

interface ActiveMembershipRouteProps {
  allowLabManager?: boolean;
}

export function ActiveMembershipRoute({ allowLabManager = false }: ActiveMembershipRouteProps) {
  const { t } = useI18n();
  const { data: user, isLoading, isFetching, isError, isFetchedAfterMount } = useCurrentUser({ staleTime: 0 });

  if (isLoading || (!isFetchedAfterMount && isFetching)) {
    return <LoadingState className="m-4">{t('membership.checking')}</LoadingState>;
  }

  if (isError || !user) return <Navigate to="/vi" replace />;

  // Facility managers and project leads work without belonging to a project; Members pass below.
  const permissions = getPermissions(user);
  if (allowLabManager && (permissions.isFacilityManager || permissions.hasProjectRole)) {
    return <Outlet />;
  }

  if (!user.member && !hasActiveMembership(user)) {
    return <Navigate to="/vi" replace />;
  }

  return <Outlet />;
}
