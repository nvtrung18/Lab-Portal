package com.web.labportalbackend.auth.controller;

import com.web.labportalbackend.auth.dto.AssignRoleHolderRequest;
import com.web.labportalbackend.auth.dto.GrantAdminRequest;
import com.web.labportalbackend.auth.dto.RevokeAdminRequest;
import com.web.labportalbackend.auth.dto.UserResponse;
import com.web.labportalbackend.auth.service.SystemRoleService;
import com.web.labportalbackend.common.dto.Response;
import com.web.labportalbackend.lab.service.FacilityManagerService;
import com.web.labportalbackend.research.dto.request.RevokeProjectLeadRequest;
import com.web.labportalbackend.research.service.ProjectGovernanceService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Root builds the hierarchy: it grants and revokes ADMIN, assigns the Lab Head, and can take any role away from
 * any member (Project Manager, Facility Manager, Senior Manager). It does no project or facility work.
 */
@RestController
@RequestMapping("/root")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ROOT')")
public class RootController {

    private final SystemRoleService systemRoleService;
    private final ProjectGovernanceService projectGovernanceService;
    private final FacilityManagerService facilityManagerService;

    @GetMapping("/users")
    public ResponseEntity<Response<List<UserResponse>>> getUsers() {
        return ResponseEntity.ok(Response.ok("Users retrieved", systemRoleService.listUsers()));
    }

    @PostMapping("/admins")
    public ResponseEntity<Response<UserResponse>> grantAdmin(@Valid @RequestBody GrantAdminRequest request) {
        return ResponseEntity.ok(Response.ok("Admin role granted", systemRoleService.grantAdmin(request)));
    }

    @PostMapping("/admins/{userId}/revoke")
    public ResponseEntity<Response<UserResponse>> revokeAdmin(
            @PathVariable Long userId,
            @Valid @RequestBody RevokeAdminRequest request) {
        return ResponseEntity.ok(Response.ok("Admin role revoked", systemRoleService.revokeAdmin(userId, request)));
    }

    /** Removing the Senior Manager means naming the next one; the projects waiting for approval move with the role. */
    @PutMapping("/project-approver")
    public ResponseEntity<Response<UserResponse>> assignProjectApprover(
            @Valid @RequestBody AssignRoleHolderRequest request) {
        return ResponseEntity.ok(Response.ok("Senior Manager assigned", systemRoleService.assignProjectApprover(request)));
    }

    /** Removing the Senior Manager without naming the next one leaves the position empty. */
    @PostMapping("/users/{userId}/project-approver/revoke")
    public ResponseEntity<Response<UserResponse>> vacateProjectApprover(@PathVariable Long userId) {
        return ResponseEntity.ok(Response.ok("Senior Manager removed", systemRoleService.vacateProjectApprover(userId)));
    }

    /**
     * Root may always leave the successor out: the user's approved and submitted projects then wait without a lead
     * until an admin assigns one.
     */
    @PostMapping("/users/{userId}/project-lead/revoke")
    public ResponseEntity<Response<UserResponse>> revokeProjectLead(
            @PathVariable Long userId,
            @Valid @RequestBody RevokeProjectLeadRequest request) {
        UserResponse result = request.getSuccessorUserId() == null
                ? projectGovernanceService.vacateProjectLead(userId)
                : projectGovernanceService.revokeProjectLead(userId, request.getSuccessorUserId());
        return ResponseEntity.ok(Response.ok("Project lead role revoked", result));
    }

    @DeleteMapping("/facility-managers/{userId}")
    public ResponseEntity<Response<UserResponse>> removeFacilityManager(@PathVariable Long userId) {
        return ResponseEntity.ok(Response.ok("Facility manager removed", facilityManagerService.remove(userId)));
    }

    @PutMapping("/lab-head")
    public ResponseEntity<Response<UserResponse>> assignLabHead(@Valid @RequestBody AssignRoleHolderRequest request) {
        return ResponseEntity.ok(Response.ok("Lab Head assigned", systemRoleService.assignLabHead(request)));
    }

    /** Removing the Lab Head without naming the next one leaves the position empty; the user stays an admin. */
    @PostMapping("/users/{userId}/lab-head/revoke")
    public ResponseEntity<Response<UserResponse>> vacateLabHead(@PathVariable Long userId) {
        return ResponseEntity.ok(Response.ok("Lab Head removed", systemRoleService.vacateLabHead(userId)));
    }
}
