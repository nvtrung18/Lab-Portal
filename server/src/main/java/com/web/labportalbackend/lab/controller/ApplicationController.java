package com.web.labportalbackend.lab.controller;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.common.dto.Response;
import com.web.labportalbackend.lab.dto.request.ReviewApplicationDTO;
import com.web.labportalbackend.lab.dto.response.ApplicationResponseDTO;
import com.web.labportalbackend.lab.service.ApplicationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.persistence.EntityNotFoundException;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/**
 * Applications to join a project. Authorization is enforced by {@link ApplicationService}: the applicant sees their
 * own applications and only the lead of a project reviews the applications to it.
 */
@RestController
@RequestMapping("/applications")
@Tag(name = "Applications", description = "Applications to join a project")
@RequiredArgsConstructor
public class ApplicationController {

    private final ApplicationService applicationService;
    private final UserRepository userRepository;

    @PostMapping(value = "/projects/{projectId}/apply", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Apply to join a project", description = "Submit a CV application to an approved project")
    @SecurityRequirement(name = "Bearer Authentication")
    public ResponseEntity<Response<ApplicationResponseDTO>> apply(
            @PathVariable Long projectId,
            @RequestParam(value = "cvUrl", required = false) String cvUrl,
            @RequestPart(value = "cvFile", required = false) MultipartFile cvFile,
            Authentication authentication) {
        User currentUser = getCurrentUser(authentication);
        ApplicationResponseDTO application = applicationService.apply(projectId, currentUser.getId(), cvUrl, cvFile);
        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(Response.ok("Application submitted successfully", application));
    }

    @PutMapping("/{applicationId}/review")
    @Operation(summary = "Review an application", description = "Project lead approves or rejects (with a reason)")
    @SecurityRequirement(name = "Bearer Authentication")
    public ResponseEntity<Response<ApplicationResponseDTO>> review(
            @PathVariable Long applicationId,
            @Valid @RequestBody ReviewApplicationDTO request) {
        ApplicationResponseDTO application = applicationService.review(
                applicationId, request.getStatus(), request.getRejectionReason());
        return ResponseEntity.ok(Response.ok("Application reviewed successfully", application));
    }

    @GetMapping
    @Operation(summary = "Get the applications to the projects I lead")
    @SecurityRequirement(name = "Bearer Authentication")
    public ResponseEntity<Response<Page<ApplicationResponseDTO>>> getApplications(
            @PageableDefault(size = 20, page = 0, sort = "createdAt", direction = Sort.Direction.DESC)
            Pageable pageable) {
        return ResponseEntity.ok(Response.ok("Applications retrieved successfully",
                applicationService.getApplications(pageable)));
    }

    @GetMapping("/{applicationId}")
    @Operation(summary = "Get application by ID", description = "Visible to the applicant and the project lead")
    @SecurityRequirement(name = "Bearer Authentication")
    public ResponseEntity<Response<ApplicationResponseDTO>> getApplicationById(@PathVariable Long applicationId) {
        return ResponseEntity.ok(Response.ok("Application retrieved successfully",
                applicationService.getApplicationById(applicationId)));
    }

    @GetMapping("/users/{userId}")
    @Operation(summary = "Get my applications", description = "A user may list only their own applications")
    @SecurityRequirement(name = "Bearer Authentication")
    public ResponseEntity<Response<Page<ApplicationResponseDTO>>> getApplicationsByUserId(
            @PathVariable Long userId,
            @PageableDefault(size = 20, page = 0, sort = "createdAt", direction = Sort.Direction.DESC)
            Pageable pageable) {
        return ResponseEntity.ok(Response.ok("Applications retrieved successfully",
                applicationService.getApplicationsByUserId(userId, pageable)));
    }

    @GetMapping("/projects/{projectId}")
    @Operation(summary = "Get applications of a project", description = "Project lead only")
    @SecurityRequirement(name = "Bearer Authentication")
    public ResponseEntity<Response<Page<ApplicationResponseDTO>>> getApplicationsByProjectId(
            @PathVariable Long projectId,
            @PageableDefault(size = 20, page = 0, sort = "createdAt", direction = Sort.Direction.DESC)
            Pageable pageable) {
        return ResponseEntity.ok(Response.ok("Applications retrieved successfully",
                applicationService.getApplicationsByProjectId(projectId, pageable)));
    }

    private User getCurrentUser(Authentication authentication) {
        return userRepository.findByUsername(authentication.getName())
                .orElseThrow(() -> new EntityNotFoundException("Current user not found"));
    }
}
