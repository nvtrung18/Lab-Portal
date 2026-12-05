package com.web.labportalbackend.lab.service;

import com.web.labportalbackend.admin.audit.enums.AuditAction;
import com.web.labportalbackend.admin.audit.enums.AuditModule;
import com.web.labportalbackend.admin.audit.service.AuditLogService;
import com.web.labportalbackend.auth.dto.UserResponse;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.mapper.AuthMapper;
import com.web.labportalbackend.auth.repository.RoleRepository;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.security.SystemRoleNames;
import com.web.labportalbackend.common.enums.UserStatus;
import com.web.labportalbackend.common.exception.ResourceNotFoundException;
import com.web.labportalbackend.lab.entity.FacilityManagerEntity;
import com.web.labportalbackend.lab.repository.FacilityManagerRepository;
import com.web.labportalbackend.research.service.ProjectNotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/** Admin assigns and removes facility managers. Removing one never needs a successor: Admin covers the gap. */
@Service
@RequiredArgsConstructor
public class FacilityManagerService {

    private final FacilityManagerRepository facilityManagerRepository;
    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final AuditLogService auditLogService;
    private final ProjectNotificationService projectNotificationService;

    private static final String ROLE_LABEL = "Quản lý CSVC";

    @Transactional(readOnly = true)
    public List<UserResponse> list() {
        return facilityManagerRepository.findByActiveTrueAndDeletedFalseOrderByUserIdAsc().stream()
                .map(manager -> AuthMapper.toUserResponse(manager.getUser()))
                .toList();
    }

    @Transactional
    public UserResponse add(Long userId) {
        User user = userRepository.findById(userId).orElseThrow(() -> new ResourceNotFoundException("User", userId));
        if (Boolean.TRUE.equals(user.getDeleted()) || user.hasRole(SystemRoleNames.ROOT)) {
            throw new ResourceNotFoundException("User", userId);
        }
        if (!Boolean.TRUE.equals(user.getActive()) || user.getStatus() != UserStatus.ACTIVE) {
            throw new IllegalArgumentException("The account is inactive or suspended");
        }
        if (facilityManagerRepository.findByUserId(userId).filter(row -> Boolean.TRUE.equals(row.getActive())).isPresent()) {
            throw new IllegalArgumentException("The user is already a facility manager");
        }
        user.addRole(roleRepository.findByName(SystemRoleNames.FACILITY_MANAGER)
                .orElseThrow(() -> new IllegalStateException("Required role is missing: FACILITY_MANAGER")));
        userRepository.save(user);

        FacilityManagerEntity row = facilityManagerRepository.findByUserId(userId)
                .orElseGet(() -> FacilityManagerEntity.builder().user(user).build());
        row.setActive(true);
        row.setDeleted(false);
        row.setAssignedBy(currentUser());
        facilityManagerRepository.save(row);
        projectNotificationService.roleGranted(user, ROLE_LABEL);
        auditLogService.logCurrentUser(AuditAction.ASSIGN_FACILITY_MANAGER, AuditModule.USER, "USER", userId,
                "Admin đã gán " + displayName(user) + " làm Quản lý CSVC.");
        return AuthMapper.toUserResponse(user);
    }

    @Transactional
    public UserResponse remove(Long userId) {
        User user = userRepository.findById(userId).orElseThrow(() -> new ResourceNotFoundException("User", userId));
        FacilityManagerEntity row = facilityManagerRepository.findByUserId(userId)
                .filter(existing -> Boolean.TRUE.equals(existing.getActive()))
                .orElseThrow(() -> new IllegalArgumentException("The user is not a facility manager"));
        row.setActive(false);
        facilityManagerRepository.save(row);
        roleRepository.findByName(SystemRoleNames.FACILITY_MANAGER).ifPresent(user::removeRole);
        userRepository.save(user);
        projectNotificationService.roleRemoved(user, ROLE_LABEL, null);
        auditLogService.logCurrentUser(AuditAction.REMOVE_FACILITY_MANAGER, AuditModule.USER, "USER", userId,
                "Admin đã gỡ " + displayName(user) + " khỏi vai trò Quản lý CSVC.");
        return AuthMapper.toUserResponse(user);
    }

    private User currentUser() {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication == null ? null : userRepository.findByUsername(authentication.getName()).orElse(null);
    }

    private String displayName(User user) {
        return user.getFullName() == null || user.getFullName().isBlank() ? user.getUsername() : user.getFullName();
    }
}
