export const ROOT = 'ROOT';
export const ADMIN = 'ADMIN';
export const LAB_HEAD = 'LAB_HEAD';
export const PROJECT_APPROVER = 'PROJECT_APPROVER';
export const PROJECT_LEAD = 'PROJECT_LEAD';
export const FACILITY_MANAGER = 'FACILITY_MANAGER';
/** Base role of every registered user. Guest or Member is derived from the projects the user belongs to. */
export const STUDENT = 'STUDENT';
/** Legacy role of the previous model; kept so sessions created before the change still resolve. */
export const LAB_MANAGER = 'LAB_MANAGER';

export const ROLES = {
  ROOT,
  ADMIN,
  LAB_HEAD,
  PROJECT_APPROVER,
  PROJECT_LEAD,
  FACILITY_MANAGER,
  STUDENT,
  LAB_MANAGER,
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const ALL_ROLES: readonly Role[] = Object.values(ROLES);

/** Roles that work inside projects (create, approve, lead). */
export const PROJECT_ROLES: readonly Role[] = [PROJECT_LEAD, PROJECT_APPROVER];
/** Roles that run the facilities (shifts, cleaning, check-in, penalties). */
export const FACILITY_ROLES: readonly Role[] = [FACILITY_MANAGER];
