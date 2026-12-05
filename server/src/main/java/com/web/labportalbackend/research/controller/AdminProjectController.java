package com.web.labportalbackend.research.controller;

import com.web.labportalbackend.auth.dto.UserResponse;
import com.web.labportalbackend.common.dto.Response;
import com.web.labportalbackend.research.dto.request.AssignProjectMemberRequest;
import com.web.labportalbackend.research.dto.request.ReplaceProjectLeadRequest;
import com.web.labportalbackend.research.dto.request.RevokeProjectLeadRequest;
import com.web.labportalbackend.research.dto.request.SetProjectSecretaryRequest;
import com.web.labportalbackend.research.dto.response.ProjectMemberResponse;
import com.web.labportalbackend.research.dto.response.ProjectResponse;
import com.web.labportalbackend.research.service.ProjectGovernanceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** Admin decides who is in charge of a project and who belongs to it; it never works inside the project. */
@RestController
@RequestMapping("/admin")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Project Governance", description = "Admin endpoints for project leads, secretaries and members")
public class AdminProjectController {

    private final ProjectGovernanceService projectGovernanceService;

    @PutMapping("/research-projects/{projectId}/lead")
    @Operation(summary = "Give a project to a new Project Manager")
    public ResponseEntity<Response<ProjectResponse>> replaceLead(
            @PathVariable Long projectId,
            @Valid @RequestBody ReplaceProjectLeadRequest request) {
        return ResponseEntity.ok(Response.ok("Project lead replaced",
                projectGovernanceService.replaceLead(projectId, request.getNewLeadUserId())));
    }

    @PutMapping("/research-projects/{projectId}/secretary")
    @Operation(summary = "Choose, replace or clear the secretary of a project")
    public ResponseEntity<Response<ProjectResponse>> setSecretary(
            @PathVariable Long projectId,
            @RequestBody SetProjectSecretaryRequest request) {
        return ResponseEntity.ok(Response.ok("Project secretary updated",
                projectGovernanceService.setSecretary(projectId, request.getSecretaryUserId())));
    }

    @GetMapping("/research-projects/{projectId}/members")
    @Operation(summary = "List the members of a project")
    public ResponseEntity<Response<List<ProjectMemberResponse>>> listMembers(@PathVariable Long projectId) {
        return ResponseEntity.ok(Response.ok("Project members retrieved",
                projectGovernanceService.listMembers(projectId)));
    }

    @PostMapping("/research-projects/{projectId}/members")
    @Operation(summary = "Put a user into an approved project without an application")
    public ResponseEntity<Response<ProjectMemberResponse>> assignMember(
            @PathVariable Long projectId,
            @Valid @RequestBody AssignProjectMemberRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(Response.ok("Project member assigned",
                projectGovernanceService.assignMember(projectId, request.getUserId())));
    }

    @PostMapping("/users/{userId}/project-lead")
    @Operation(summary = "Grant the Project Manager role")
    public ResponseEntity<Response<UserResponse>> grantProjectLead(@PathVariable Long userId) {
        return ResponseEntity.ok(Response.ok("Project lead role granted",
                projectGovernanceService.grantProjectLead(userId)));
    }

    @PostMapping("/users/{userId}/project-lead/revoke")
    @Operation(summary = "Revoke the Project Manager role and hand the projects to a successor")
    public ResponseEntity<Response<UserResponse>> revokeProjectLead(
            @PathVariable Long userId,
            @Valid @RequestBody RevokeProjectLeadRequest request) {
        return ResponseEntity.ok(Response.ok("Project lead role revoked",
                projectGovernanceService.revokeProjectLead(userId, request.getSuccessorUserId())));
    }
}
