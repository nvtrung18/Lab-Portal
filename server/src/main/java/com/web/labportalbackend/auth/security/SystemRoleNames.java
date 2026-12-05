package com.web.labportalbackend.auth.security;

import lombok.AccessLevel;
import lombok.NoArgsConstructor;

import java.util.Set;

/**
 * Role names of the authorization model in docs/architecture/Phan-quyen-Lab-Portal.md.
 * STUDENT remains the base role of every registered user; Guest/Member is derived from project membership.
 */
@NoArgsConstructor(access = AccessLevel.PRIVATE)
public final class SystemRoleNames {

    public static final String ROOT = "ROOT";
    public static final String ADMIN = "ADMIN";
    public static final String LAB_HEAD = "LAB_HEAD";
    public static final String PROJECT_APPROVER = "PROJECT_APPROVER";
    public static final String PROJECT_LEAD = "PROJECT_LEAD";
    public static final String FACILITY_MANAGER = "FACILITY_MANAGER";
    public static final String STUDENT = "STUDENT";

    /** Roles that only Root / Lab Head may grant; they are never assignable through the user-management screen. */
    public static final Set<String> HIERARCHICAL_ROLES = Set.of(ROOT, ADMIN, LAB_HEAD, PROJECT_APPROVER);
}
