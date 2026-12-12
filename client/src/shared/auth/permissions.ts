import { getStoredUser } from '../api';
import {
  ADMIN,
  ALL_ROLES,
  FACILITY_MANAGER,
  FACILITY_ROLES,
  LAB_HEAD,
  PROJECT_APPROVER,
  PROJECT_LEAD,
  PROJECT_ROLES,
  ROOT,
  type Role,
} from '../constants/roles';

export function normalizeRoleName(role: string): string {
  return role.replace(/^ROLE_/, '').toUpperCase();
}

/** Known roles only; unknown names from the server are ignored instead of breaking the session. */
export function normalizeRoles(roles: readonly string[] | undefined | null): Role[] {
  return (roles ?? [])
    .map(normalizeRoleName)
    .filter((role): role is Role => (ALL_ROLES as readonly string[]).includes(role));
}

/** i18n key of the display name of a role (vi/en), see the "Tên gọi" table of the permission spec. */
export function roleLabelKey(role: string): string {
  switch (normalizeRoleName(role)) {
    case 'ROOT': return 'role.root';
    case 'ADMIN': return 'role.admin';
    case 'LAB_HEAD': return 'role.labHead';
    case 'PROJECT_APPROVER': return 'role.projectApprover';
    case 'PROJECT_LEAD': return 'role.projectLead';
    case 'FACILITY_MANAGER': return 'role.facilityManager';
    default: return 'role.member';
  }
}

export interface PermissionUser {
  roles: readonly string[];
  member?: boolean;
}

/**
 * What the current user may see or do. The server stays the authority; this only decides which screens and
 * buttons to offer. "Cha làm được việc của con" applies inside one tier: admins manage facilities too.
 */
export function getPermissions(user: PermissionUser | null | undefined) {
  const roles = normalizeRoles(user?.roles);
  const has = (...names: Role[]) => names.some((name) => roles.includes(name));
  const isAdmin = has(ADMIN, LAB_HEAD);
  const isFacilityManager = has(...FACILITY_ROLES);
  // The Senior Manager runs the facilities too, besides the projects they lead.
  const hasFacilityDuty = isFacilityManager || has(PROJECT_APPROVER);

  return {
    roles,
    isRoot: has(ROOT),
    isAdmin,
    isLabHead: has(LAB_HEAD),
    isProjectApprover: has(PROJECT_APPROVER),
    // The Lab Head approves submitted projects as well as the Senior Manager.
    canApproveProjects: has(PROJECT_APPROVER, LAB_HEAD),
    // A Facility Manager or an admin may also propose a project: it is a draft the Senior Manager approves.
    canCreateProject: isAdmin || has(PROJECT_LEAD, PROJECT_APPROVER, FACILITY_MANAGER),
    hasProjectRole: has(...PROJECT_ROLES),
    isFacilityManager,
    hasFacilityDuty,
    canManageFacility: isAdmin || hasFacilityDuty,
    isMember: Boolean(user?.member),
    isGuest: !user?.member && !isAdmin && !isFacilityManager && !has(...PROJECT_ROLES),
  };
}

export type Permissions = ReturnType<typeof getPermissions>;

export function usePermissions(user?: PermissionUser | null): Permissions {
  return getPermissions(user ?? getStoredUser());
}

export { FACILITY_MANAGER };
