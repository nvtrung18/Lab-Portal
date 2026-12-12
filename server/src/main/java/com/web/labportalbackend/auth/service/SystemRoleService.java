package com.web.labportalbackend.auth.service;

import com.web.labportalbackend.auth.dto.AssignRoleHolderRequest;
import com.web.labportalbackend.auth.dto.GrantAdminRequest;
import com.web.labportalbackend.auth.dto.RevokeAdminRequest;
import com.web.labportalbackend.auth.dto.UserResponse;

import java.util.List;

/**
 * Hierarchical role operations of the system tier: Root grants and revokes ADMIN and assigns the Lab Head,
 * and the Lab Head assigns Senior Manager. A removal may name its successor in the same operation, or leave the
 * position empty.
 */
public interface SystemRoleService {

    /** Every non-deleted user except the Root account. */
    List<UserResponse> listUsers();

    UserResponse grantAdmin(GrantAdminRequest request);

    /**
     * Revokes ADMIN from {@code userId} and gives it to the successor when one is named. Revoking the Lab Head
     * without a new Lab Head leaves that position empty.
     */
    UserResponse revokeAdmin(Long userId, RevokeAdminRequest request);

    /** The new Lab Head must be an admin; the previous Lab Head keeps ADMIN but loses LAB_HEAD. */
    UserResponse assignLabHead(AssignRoleHolderRequest request);

    /** The previous Senior Manager loses PROJECT_APPROVER. */
    UserResponse assignProjectApprover(AssignRoleHolderRequest request);

    /** Takes LAB_HEAD from {@code userId} without naming another; the user stays an admin. */
    UserResponse vacateLabHead(Long userId);

    /**
     * Takes PROJECT_APPROVER from {@code userId} without naming another; the projects they created lose their lead
     * until an admin assigns one, and submitted projects wait for the next Senior Manager.
     */
    UserResponse vacateProjectApprover(Long userId);
}
