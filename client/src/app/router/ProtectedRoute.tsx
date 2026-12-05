import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { getAuthToken, getStoredUser, setStoredUser } from '../../shared/api';
import type { Role } from '../../shared/constants/roles';
import { useCurrentUser } from '../../modules/user/hooks';

interface ProtectedRouteProps {
  allowedRoles?: Role[];
}

function normalizeRole(role: string): string {
  return role.replace(/^ROLE_/, '');
}

function hasAllowedRole(roles: readonly string[], allowedRoles: Role[]) {
  const allowed = allowedRoles.map(normalizeRole);
  return roles.map(normalizeRole).some((role) => allowed.includes(role));
}

export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const token = getAuthToken();
  const user = getStoredUser();
  const location = useLocation();
  const loginPath = `/login?returnUrl=${encodeURIComponent(location.pathname + location.search)}`;
  const guarded = Boolean(allowedRoles?.length);
  const allowedByStoredRoles = !guarded || !user || hasAllowedRole(user.roles, allowedRoles ?? []);
  // Roles saved at sign-in go stale when an admin grants a role later: ask the server before saying "forbidden".
  const fresh = useCurrentUser({ enabled: Boolean(token && user) && !allowedByStoredRoles, staleTime: 0 });
  const freshRoles = fresh.data?.roles;
  const allowedByFreshRoles = Boolean(freshRoles && hasAllowedRole(freshRoles, allowedRoles ?? []));

  useEffect(() => {
    if (!user || !freshRoles || !allowedByFreshRoles) return;
    setStoredUser({ ...user, roles: freshRoles.map(normalizeRole), member: fresh.data?.member ?? user.member });
  }, [allowedByFreshRoles, fresh.data?.member, freshRoles, user]);

  if (!token || !user) {
    return <Navigate to={loginPath} replace />;
  }

  if (!allowedByStoredRoles && !allowedByFreshRoles) {
    if (fresh.isFetching) {
      return <div aria-busy="true" className="m-4 h-24 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />;
    }
    return <Navigate to="/403" replace />;
  }

  return <Outlet />;
}
