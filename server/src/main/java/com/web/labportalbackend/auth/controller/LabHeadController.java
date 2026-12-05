package com.web.labportalbackend.auth.controller;

import com.web.labportalbackend.auth.dto.AssignRoleHolderRequest;
import com.web.labportalbackend.auth.dto.UserResponse;
import com.web.labportalbackend.auth.service.SystemRoleService;
import com.web.labportalbackend.common.dto.Response;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/lab-head")
@RequiredArgsConstructor
@PreAuthorize("hasRole('LAB_HEAD')")
public class LabHeadController {

    private final SystemRoleService systemRoleService;

    @PutMapping("/project-approver")
    public ResponseEntity<Response<UserResponse>> assignProjectApprover(
            @Valid @RequestBody AssignRoleHolderRequest request) {
        return ResponseEntity.ok(Response.ok("Senior Manager assigned", systemRoleService.assignProjectApprover(request)));
    }
}
