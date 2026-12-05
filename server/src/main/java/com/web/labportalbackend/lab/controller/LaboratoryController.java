package com.web.labportalbackend.lab.controller;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.common.dto.Response;
import com.web.labportalbackend.lab.dto.request.UpdateLabStatusRequest;
import com.web.labportalbackend.lab.dto.response.LabDashboardStatsResponse;
import com.web.labportalbackend.lab.dto.response.LabResponse;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.repository.LaboratoryRepository;
import com.web.labportalbackend.lab.service.LabService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.persistence.EntityNotFoundException;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Endpoints of PTN ALELA Network, the only laboratory. Membership is no longer a laboratory concept: it derives from
 * the projects a user belongs to (see {@code ProjectMemberEntity}), and applications target projects.
 */
@RestController
@RequestMapping("/labs")
@Tag(name = "Laboratory", description = "Laboratory management endpoints")
@RequiredArgsConstructor
public class LaboratoryController {

    private final LabService labService;
    private final UserRepository userRepository;
    private final LaboratoryRepository laboratoryRepository;

    @GetMapping("/health")
    @Operation(summary = "Lab service health check")
    public ResponseEntity<Response<String>> health() {
        return ResponseEntity.ok(Response.ok("Lab service is healthy", "UP"));
    }

    @GetMapping
    @Operation(summary = "Get all laboratories", description = "Retrieve all available laboratories")
    @SecurityRequirement(name = "Bearer Authentication")
    public ResponseEntity<Response<List<LabResponse>>> getAllLabs() {
        return ResponseEntity.ok(Response.ok("Laboratories retrieved successfully", labService.getAllLabs()));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get laboratory by ID")
    @SecurityRequirement(name = "Bearer Authentication")
    public ResponseEntity<Response<LabResponse>> getLabById(@PathVariable Long id) {
        LabResponse laboratory = labService.getLabById(id);
        return ResponseEntity.ok(Response.ok("Laboratory retrieved successfully", laboratory));
    }

    @GetMapping("/{id}/dashboard/stats")
    @Operation(summary = "Get laboratory dashboard statistics")
    @SecurityRequirement(name = "Bearer Authentication")
    @PreAuthorize("hasAnyRole('ADMIN', 'LAB_HEAD', 'FACILITY_MANAGER', 'PROJECT_APPROVER')")
    public ResponseEntity<Response<LabDashboardStatsResponse>> getLabDashboardStats(@PathVariable Long id) {
        LabDashboardStatsResponse stats = labService.getLabDashboardStats(id);
        return ResponseEntity.ok(Response.ok("Laboratory dashboard statistics retrieved successfully", stats));
    }

    @PutMapping("/{id}/manager")
    @Operation(summary = "Assign manager to laboratory", description = "Assign a lab manager (ADMIN only)")
    @SecurityRequirement(name = "Bearer Authentication")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Response<LabResponse>> assignManager(
            @PathVariable Long id,
            @RequestParam Long managerId) {
        LabResponse laboratory = labService.assignManager(id, managerId);
        return ResponseEntity.ok(Response.ok("Manager assigned successfully", laboratory));
    }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Update laboratory status", description = "Deactivate or restore a laboratory (ADMIN only)")
    @SecurityRequirement(name = "Bearer Authentication")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Response<LabResponse>> updateStatus(
            @PathVariable Long id,
            @Valid @RequestBody UpdateLabStatusRequest request) {
        LabResponse laboratory = labService.updateStatus(id, request.getStatus());
        return ResponseEntity.ok(Response.ok("Laboratory status updated successfully", laboratory));
    }
}
