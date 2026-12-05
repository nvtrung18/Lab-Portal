package com.web.labportalbackend.admin.lab.controller;

import com.web.labportalbackend.auth.dto.GrantAdminRequest;
import com.web.labportalbackend.auth.dto.UserResponse;
import com.web.labportalbackend.common.dto.Response;
import com.web.labportalbackend.lab.service.FacilityManagerService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Admin (and Lab Head) manage who the facility managers (Quản lý CSVC) are. */
@RestController
@RequestMapping("/admin/facility-managers")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class AdminFacilityManagerController {

    private final FacilityManagerService facilityManagerService;

    @GetMapping
    public ResponseEntity<Response<List<UserResponse>>> list() {
        return ResponseEntity.ok(Response.ok("Facility managers retrieved", facilityManagerService.list()));
    }

    /** The body only carries {@code userId}; it is the same shape as granting admin, so the request type is reused. */
    @PostMapping
    public ResponseEntity<Response<UserResponse>> add(@Valid @RequestBody GrantAdminRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Response.ok("Facility manager assigned", facilityManagerService.add(request.getUserId())));
    }

    @DeleteMapping("/{userId}")
    public ResponseEntity<Response<UserResponse>> remove(@PathVariable Long userId) {
        return ResponseEntity.ok(Response.ok("Facility manager removed", facilityManagerService.remove(userId)));
    }
}
