package com.web.labportalbackend.auth.service;

import com.web.labportalbackend.auth.dto.AssignRoleHolderRequest;
import com.web.labportalbackend.auth.dto.GrantAdminRequest;
import com.web.labportalbackend.auth.dto.RevokeAdminRequest;
import com.web.labportalbackend.auth.dto.UserResponse;

import java.util.List;

/**
 * Hierarchical role operations of the system tier: Root grants and revokes ADMIN and assigns the Lab Head,
 * and the Lab Head assigns Senior Manager. Every removal names its successor in the same operation.
 */
public interface SystemRoleService {

    /** Every non-deleted user except the Root account. */
    List<UserResponse> listUsers();

    UserResponse grantAdmin(GrantAdminRequest request);

    /** Revokes ADMIN from {@code userId} and gives it to the successor; the Lab Head also needs a new Lab Head. */
    UserResponse revokeAdmin(Long userId, RevokeAdminRequest request);

    /** The new Lab Head must be an admin; the previous Lab Head keeps ADMIN but loses LAB_HEAD. */
    UserResponse assignLabHead(AssignRoleHolderRequest request);

    /** The previous Senior Manager loses PROJECT_APPROVER. */
    UserResponse assignProjectApprover(AssignRoleHolderRequest request);
}
