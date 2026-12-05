import { getProfile } from '../../user/api';
import type { UserProfileResponse } from '../../user/api';
import {
  clearAuthTokens,
  getAuthToken,
  getStoredUser,
  setAuthTokens,
  setStoredUser,
  type StoredUser,
} from '../../../shared/api';
import {
  ADMIN,
  FACILITY_MANAGER,
  LAB_HEAD,
  LAB_MANAGER,
  PROJECT_APPROVER,
  PROJECT_LEAD,
  ROOT,
  STUDENT,
} from '../../../shared/constants/roles';
import { normalizeRoles } from '../../../shared/auth/permissions';
import { hasActiveMembership, type MembershipLike } from '../../../shared/utils/membership';
import { getSafeReturnPath } from '../../../shared/utils/navigation';

export function getPrimaryRedirectPath(user: { roles: string[]; memberships?: MembershipLike[]; member?: boolean }) {
  const normalizedRoles = normalizeRoles(user.roles);

  // Root only grants roles, so it lands on its own page.
  if (normalizedRoles.includes(ROOT)) {
    return '/root';
  }

  if (normalizedRoles.includes(ADMIN) || normalizedRoles.includes(LAB_HEAD)) {
    return '/admin/dashboard';
  }

  // The Senior Manager lands on their own overview: projects to approve, own projects and the facilities.
  if (normalizedRoles.includes(PROJECT_APPROVER)) {
    return '/app/overview';
  }

  // The Project Manager lands on their own overview (their projects, what needs them, who asks to join), which
  // also carries the facility figures when they are a Facility Manager too.
  if (normalizedRoles.includes(PROJECT_LEAD)) {
    return '/app/overview';
  }

  if (normalizedRoles.includes(FACILITY_MANAGER) || normalizedRoles.includes(LAB_MANAGER)) {
    return '/app/lab-overview';
  }

  if (normalizedRoles.includes(STUDENT)) {
    // A Guest has no portal yet: they browse the public project catalog and apply from the website.
    return user.member || hasActiveMembership(user) ? '/app/dashboard' : '/vi';
  }

  return '/403';
}

export function getPostAuthRedirectPath(
  user: { roles: string[]; memberships?: MembershipLike[]; member?: boolean },
  returnUrl: string | null,
) {
  const destination = getPrimaryRedirectPath(user);
  const safeReturnPath = getSafeReturnPath(returnUrl, destination);
  if (destination !== '/vi' && /^\/(vi|en)#lab-admission$/.test(safeReturnPath)) return destination;
  return destination === '/vi' && !/^\/(vi|en)(\/|$)/.test(safeReturnPath)
    ? destination : safeReturnPath;
}

export function useAuth() {
  const token = getAuthToken();
  const user = getStoredUser();

  const saveSession = async (
    accessToken: string,
  ): Promise<{ user: StoredUser; profile: UserProfileResponse }> => {
    setAuthTokens(accessToken);
    const profile = await getProfile();
    const normalizedRoles = normalizeRoles(profile.roles);
    const storedUser: StoredUser = {
      id: profile.id,
      fullName: profile.fullName,
      email: profile.email,
      roles: normalizedRoles,
      managedLab: profile.managedLab?.id
        ? {
            id: profile.managedLab.id,
            name: profile.managedLab.name ?? profile.managedLab.labName ?? 'Lab',
          }
        : null,
      managedLabId: profile.managedLab?.id ?? profile.managedLabId ?? null,
      memberships: profile.memberships?.map((membership) => ({
        labId: membership.labId ?? membership.lab?.id ?? membership.id ?? 0,
        labName: membership.labName ?? membership.lab?.name ?? membership.lab?.labName ?? 'Lab',
        role: membership.role,
        status: membership.status,
        joinedAt: membership.joinedAt ?? membership.createdAt,
      })),
      member: profile.member,
      projectMemberships: profile.projectMemberships,
      researchGroupMemberships: profile.researchGroupMemberships,
      groupMemberships: profile.groupMemberships,
      researchGroups: profile.researchGroups,
    };

    setStoredUser(storedUser);
    return { user: storedUser, profile };
  };

  return {
    isAuthenticated: Boolean(token),
    user,
    saveSession,
    logout: clearAuthTokens,
  };
}
