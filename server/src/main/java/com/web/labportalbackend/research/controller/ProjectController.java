package com.web.labportalbackend.research.controller;

import com.web.labportalbackend.common.dto.Response;
import com.web.labportalbackend.research.dto.request.CreateResearchProjectRequest;
import com.web.labportalbackend.research.dto.request.RejectProjectRequest;
import com.web.labportalbackend.research.dto.response.ProjectCatalogResponse;
import com.web.labportalbackend.research.dto.response.ProjectDetailResponse;
import com.web.labportalbackend.research.dto.response.ProjectResponse;
import com.web.labportalbackend.research.service.ProjectService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequiredArgsConstructor
@Tag(name = "Research Project", description = "Research project management endpoints")
public class ProjectController {

    private final ProjectService projectService;
    private final com.web.labportalbackend.research.service.ProjectMembershipService projectMembershipService;

    @GetMapping("/research-projects")
    @Operation(summary = "Get the research projects the current user may see")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Response<List<ProjectResponse>>> getVisibleProjects() {
        return ResponseEntity.ok(
                Response.ok("Research projects retrieved successfully", projectService.getVisibleProjects())
        );
    }

    @GetMapping("/labs/{labId}/research-projects")
    @Operation(summary = "Get research projects of ALELA Network")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Response<List<ProjectResponse>>> getByLab(@PathVariable Long labId) {
        return ResponseEntity.ok(
                Response.ok("Research projects retrieved successfully", projectService.getByLab(labId))
        );
    }

    @GetMapping("/research-projects/catalog")
    @Operation(summary = "Get approved projects that guests may apply to")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Response<List<ProjectCatalogResponse>>> getCatalog() {
        return ResponseEntity.ok(Response.ok("Project catalog retrieved successfully", projectService.getCatalog()));
    }

    @PostMapping("/research-projects")
    @Operation(summary = "Create research project",
            description = "Project Manager, Facility Manager, Admin or Lab Head creates a draft to submit for approval "
                    + "and leads it; Senior Manager creates an already approved project")
    @PreAuthorize("hasAnyRole('PROJECT_LEAD', 'PROJECT_APPROVER', 'FACILITY_MANAGER', 'ADMIN', 'LAB_HEAD')")
    public ResponseEntity<Response<ProjectResponse>> createResearchProject(
            @Valid @RequestBody CreateResearchProjectRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Response.ok("Research project created successfully", projectService.createResearchProject(request)));
    }

    @PutMapping("/research-projects/{id}")
    @Operation(summary = "Update research project",
            description = "Project lead or secretary. Editing the content of an approved project sends it back to approval, "
                    + "except for a project led by the Senior Manager, which never needs approval.")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Response<ProjectResponse>> updateResearchProject(
            @PathVariable Long id,
            @Valid @RequestBody CreateResearchProjectRequest request
    ) {
        return ResponseEntity.ok(
                Response.ok("Research project updated successfully", projectService.updateResearchProject(id, request))
        );
    }

    @PostMapping("/research-projects/{id}/submit")
    @Operation(summary = "Submit a project for approval", description = "Project lead only; the secretary cannot submit")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Response<ProjectResponse>> submit(@PathVariable Long id) {
        return ResponseEntity.ok(Response.ok("Research project submitted for approval", projectService.submit(id)));
    }

    @DeleteMapping("/research-projects/{id}")
    @Operation(summary = "Delete a project that was never approved",
            description = "Project lead only; only a draft or rejected project that was never approved")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Response<Void>> deleteResearchProject(@PathVariable Long id) {
        projectService.delete(id);
        return ResponseEntity.ok(Response.ok("Research project deleted", null));
    }

    @PostMapping("/research-projects/{id}/approve")
    @Operation(summary = "Approve a submitted project", description = "Senior Manager or Lab Head")
    @PreAuthorize("hasAnyRole('PROJECT_APPROVER', 'LAB_HEAD')")
    public ResponseEntity<Response<ProjectResponse>> approve(@PathVariable Long id) {
        return ResponseEntity.ok(Response.ok("Research project approved", projectService.approve(id)));
    }

    @PostMapping("/research-projects/{id}/reject")
    @Operation(summary = "Reject a submitted project", description = "Senior Manager or Lab Head; a reason is required")
    @PreAuthorize("hasAnyRole('PROJECT_APPROVER', 'LAB_HEAD')")
    public ResponseEntity<Response<ProjectResponse>> reject(
            @PathVariable Long id,
            @Valid @RequestBody RejectProjectRequest request
    ) {
        return ResponseEntity.ok(Response.ok("Research project rejected", projectService.reject(id, request)));
    }

    @GetMapping("/research-projects/{id}/members")
    @Operation(summary = "List the members of a project", description = "Anyone who may view the project")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Response<List<com.web.labportalbackend.research.dto.response.ProjectMemberResponse>>> listMembers(
            @PathVariable Long id) {
        return ResponseEntity.ok(Response.ok("Project members retrieved", projectMembershipService.listMembers(id)));
    }

    @DeleteMapping("/research-projects/{id}/members/{userId}")
    @Operation(summary = "Remove a member from a project",
            description = "Project lead or secretary. A successor is mandatory and inherits the member's group roles and open tasks.")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Response<Void>> removeMember(
            @PathVariable Long id,
            @PathVariable Long userId,
            @RequestParam Long successorUserId) {
        projectMembershipService.removeMember(id, userId, successorUserId);
        return ResponseEntity.ok(Response.ok("Project member removed", null));
    }

    @GetMapping("/groups/{id}/projects")
    @Operation(summary = "Get projects by group")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Response<List<ProjectResponse>>> getByGroup(@PathVariable Long id) {
        return ResponseEntity.ok(
                Response.ok("Projects retrieved successfully", projectService.getByGroup(id))
        );
    }

    @GetMapping("/projects/{id}")
    @Operation(summary = "Get project detail")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Response<ProjectDetailResponse>> getDetail(@PathVariable Long id) {
        return ResponseEntity.ok(
                Response.ok("Project detail retrieved successfully", projectService.getDetail(id))
        );
    }

    @GetMapping("/research-projects/{id}")
    @Operation(summary = "Get research project detail")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Response<ProjectDetailResponse>> getResearchProjectDetail(@PathVariable Long id) {
        return ResponseEntity.ok(
                Response.ok("Research project detail retrieved successfully", projectService.getDetail(id))
        );
    }
}
