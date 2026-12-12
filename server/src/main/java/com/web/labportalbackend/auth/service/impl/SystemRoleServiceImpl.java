package com.web.labportalbackend.auth.service.impl;

import com.web.labportalbackend.admin.audit.enums.AuditAction;
import com.web.labportalbackend.admin.audit.enums.AuditModule;
import com.web.labportalbackend.admin.audit.service.AuditLogService;
import com.web.labportalbackend.auth.dto.AssignRoleHolderRequest;
import com.web.labportalbackend.auth.dto.GrantAdminRequest;
import com.web.labportalbackend.auth.dto.RevokeAdminRequest;
import com.web.labportalbackend.auth.dto.UserResponse;
import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.mapper.AuthMapper;
import com.web.labportalbackend.auth.repository.RoleRepository;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.security.SystemRoleNames;
import com.web.labportalbackend.auth.service.SystemRoleService;
import com.web.labportalbackend.common.enums.UserStatus;
import com.web.labportalbackend.research.service.ProjectGovernanceService;
import com.web.labportalbackend.research.service.ProjectNotificationService;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.List;

@Service
@RequiredArgsConstructor
public class SystemRoleServiceImpl implements SystemRoleService {

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final AuditLogService auditLogService;
    private final ProjectGovernanceService projectGovernanceService;
    private final com.web.labportalbackend.lab.repository.FacilityManagerRepository facilityManagerRepository;
    private final ProjectNotificationService projectNotificationService;

    private static final String ADMIN_LABEL = "Admin";
    private static final String LAB_HEAD_LABEL = "Trưởng phòng thí nghiệm";
    private static final String APPROVER_LABEL = "Quản lý cấp cao";

    @Override
    @Transactional(readOnly = true)
    public List<UserResponse> listUsers() {
        return userRepository.findAll().stream()
                .filter(user -> !Boolean.TRUE.equals(user.getDeleted()))
                .filter(user -> !user.hasRole(SystemRoleNames.ROOT))
                .sorted(Comparator.comparing(User::getId))
                .map(AuthMapper::toUserResponse)
                .toList();
    }

    @Override
    @Transactional
    public UserResponse grantAdmin(GrantAdminRequest request) {
        User target = requireEligibleUser(request.getUserId());
        if (target.hasRole(SystemRoleNames.ADMIN)) {
            throw new IllegalArgumentException("Người dùng đã là admin.");
        }
        target.addRole(requireRole(SystemRoleNames.ADMIN));
        User saved = userRepository.save(target);
        projectNotificationService.roleGranted(saved, ADMIN_LABEL);
        auditLogService.logCurrentUser(AuditAction.GRANT_ADMIN, AuditModule.USER, "USER", saved.getId(),
                "Root đã cấp quyền admin cho " + displayName(saved) + ".");
        return AuthMapper.toUserResponse(saved);
    }

    @Override
    @Transactional
    public UserResponse revokeAdmin(Long userId, RevokeAdminRequest request) {
        User target = requireUser(userId);
        if (!target.hasRole(SystemRoleNames.ADMIN)) {
            throw new IllegalArgumentException("Người dùng không phải admin.");
        }
        // Root may leave the successor empty: the role simply goes and nobody inherits the admin's work.
        User successor = request.getSuccessorUserId() == null ? null : requireEligibleUser(request.getSuccessorUserId());
        if (successor != null && successor.getId().equals(target.getId())) {
            throw new IllegalArgumentException("Người kế thừa phải khác người bị gỡ quyền admin.");
        }

        boolean wasLabHead = target.hasRole(SystemRoleNames.LAB_HEAD);
        Long newLabHeadId = request.getNewLabHeadUserId();
        if (!wasLabHead && newLabHeadId != null) {
            throw new IllegalArgumentException("Chỉ chọn Trưởng phòng thí nghiệm mới khi gỡ quyền admin của Trưởng phòng thí nghiệm hiện tại.");
        }
        if (wasLabHead && target.getId().equals(newLabHeadId)) {
            throw new IllegalArgumentException("Trưởng phòng thí nghiệm mới phải khác người bị gỡ quyền admin.");
        }

        target.removeRole(requireRole(SystemRoleNames.ADMIN));
        if (successor != null && !successor.hasRole(SystemRoleNames.ADMIN)) {
            successor.addRole(requireRole(SystemRoleNames.ADMIN));
            projectNotificationService.roleGranted(successor, ADMIN_LABEL);
        }
        projectNotificationService.roleRemoved(target, ADMIN_LABEL, successor);
        userRepository.save(target);
        if (successor != null) {
            userRepository.save(successor);
            // The facility managers the revoked admin assigned are now attributed to the successor.
            facilityManagerRepository.reassignAssigner(target.getId(), successor.getId());
        }

        if (wasLabHead && newLabHeadId == null) {
            // The Lab Head must be an admin, so losing ADMIN without a new Lab Head leaves the position empty.
            target.removeRole(requireRole(SystemRoleNames.LAB_HEAD));
            userRepository.save(target);
            projectNotificationService.roleRemoved(target, LAB_HEAD_LABEL, null);
            auditLogService.logCurrentUser(AuditAction.REVOKE_LAB_HEAD, AuditModule.USER, "USER", target.getId(),
                    "Root đã gỡ vai trò Trưởng phòng thí nghiệm của " + displayName(target) + ", để trống vị trí này.");
        } else if (wasLabHead) {
            User newLabHead = successor != null && newLabHeadId.equals(successor.getId())
                    ? successor : requireEligibleUser(newLabHeadId);
            if (!newLabHead.hasRole(SystemRoleNames.ADMIN)) {
                throw new IllegalArgumentException("Trưởng phòng thí nghiệm mới phải là admin.");
            }
            replaceSingleHolder(SystemRoleNames.LAB_HEAD, newLabHead);
            projectNotificationService.roleGranted(newLabHead, LAB_HEAD_LABEL);
            auditLogService.logCurrentUser(AuditAction.ASSIGN_LAB_HEAD, AuditModule.USER, "USER", newLabHead.getId(),
                    "Root đã chọn " + displayName(newLabHead) + " làm Trưởng phòng thí nghiệm thay " + displayName(target) + ".");
        }
        auditLogService.logCurrentUser(AuditAction.REVOKE_ADMIN, AuditModule.USER, "USER", target.getId(),
                "Root đã gỡ quyền admin của " + displayName(target)
                        + (successor == null ? ", không có người kế thừa." : ", người kế thừa: " + displayName(successor) + "."));
        return AuthMapper.toUserResponse(target);
    }

    @Override
    @Transactional
    public UserResponse vacateLabHead(Long userId) {
        User target = requireUser(userId);
        if (!target.hasRole(SystemRoleNames.LAB_HEAD)) {
            throw new IllegalArgumentException("Người dùng không phải Trưởng phòng thí nghiệm.");
        }
        target.removeRole(requireRole(SystemRoleNames.LAB_HEAD));
        User saved = userRepository.save(target);
        projectNotificationService.roleRemoved(saved, LAB_HEAD_LABEL, null);
        auditLogService.logCurrentUser(AuditAction.REVOKE_LAB_HEAD, AuditModule.USER, "USER", saved.getId(),
                "Root đã gỡ vai trò Trưởng phòng thí nghiệm của " + displayName(saved) + ", để trống vị trí này.");
        return AuthMapper.toUserResponse(saved);
    }

    @Override
    @Transactional
    public UserResponse vacateProjectApprover(Long userId) {
        User target = requireUser(userId);
        if (!target.hasRole(SystemRoleNames.PROJECT_APPROVER)) {
            throw new IllegalArgumentException("Người dùng không phải Quản lý cấp cao.");
        }
        target.removeRole(requireRole(SystemRoleNames.PROJECT_APPROVER));
        User saved = userRepository.save(target);
        // Nobody inherits the projects the Senior Manager created; they wait without a lead for an admin to assign one.
        projectGovernanceService.releaseApproverProjects(saved);
        projectNotificationService.roleRemoved(saved, APPROVER_LABEL, null);
        auditLogService.logCurrentUser(AuditAction.REVOKE_PROJECT_APPROVER, AuditModule.USER, "USER", saved.getId(),
                "Root đã gỡ vai trò Quản lý cấp cao của " + displayName(saved) + ", để trống vị trí này.");
        return AuthMapper.toUserResponse(saved);
    }

    @Override
    @Transactional
    public UserResponse assignLabHead(AssignRoleHolderRequest request) {
        User target = requireEligibleUser(request.getUserId());
        if (!target.hasRole(SystemRoleNames.ADMIN)) {
            throw new IllegalArgumentException("Trưởng phòng thí nghiệm phải là admin.");
        }
        if (target.hasRole(SystemRoleNames.LAB_HEAD)) {
            throw new IllegalArgumentException("Người dùng đã là Trưởng phòng thí nghiệm.");
        }
        List<User> previousLabHeads = userRepository.findByRoleName(SystemRoleNames.LAB_HEAD);
        User saved = replaceSingleHolder(SystemRoleNames.LAB_HEAD, target);
        projectNotificationService.roleGranted(saved, LAB_HEAD_LABEL);
        previousLabHeads.stream().filter(previous -> !previous.getId().equals(saved.getId()))
                .forEach(previous -> projectNotificationService.roleRemoved(previous, LAB_HEAD_LABEL, saved));
        auditLogService.logCurrentUser(AuditAction.ASSIGN_LAB_HEAD, AuditModule.USER, "USER", saved.getId(),
                "Root đã chọn " + displayName(saved) + " làm Trưởng phòng thí nghiệm.");
        return AuthMapper.toUserResponse(saved);
    }

    @Override
    @Transactional
    public UserResponse assignProjectApprover(AssignRoleHolderRequest request) {
        User target = requireEligibleUser(request.getUserId());
        if (target.hasRole(SystemRoleNames.PROJECT_APPROVER)) {
            throw new IllegalArgumentException("Người dùng đã là Quản lý cấp cao.");
        }
        List<User> previousHolders = userRepository.findByRoleName(SystemRoleNames.PROJECT_APPROVER);
        User saved = replaceSingleHolder(SystemRoleNames.PROJECT_APPROVER, target);
        projectNotificationService.roleGranted(saved, APPROVER_LABEL);
        for (User previous : previousHolders) {
            projectGovernanceService.transferApproverProjects(previous, saved);
            if (!previous.getId().equals(saved.getId())) {
                projectNotificationService.roleRemoved(previous, APPROVER_LABEL, saved);
            }
        }
        auditLogService.logCurrentUser(AuditAction.ASSIGN_PROJECT_APPROVER, AuditModule.USER, "USER", saved.getId(),
                "Trưởng phòng thí nghiệm đã chọn " + displayName(saved) + " làm Quản lý cấp cao.");
        return AuthMapper.toUserResponse(saved);
    }

    /**
     * Makes {@code newHolder} the only holder of a single-holder role. The role row is locked so that two
     * concurrent replacements cannot leave two holders.
     */
    private User replaceSingleHolder(String roleName, User newHolder) {
        Role role = roleRepository.findByNameForUpdate(roleName)
                .orElseThrow(() -> new IllegalStateException("Required role is missing: " + roleName));
        for (User holder : userRepository.findByRoleName(roleName)) {
            if (!holder.getId().equals(newHolder.getId())) {
                holder.removeRole(role);
                userRepository.save(holder);
            }
        }
        newHolder.addRole(role);
        return userRepository.save(newHolder);
    }

    private User requireUser(Long id) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("User not found with ID: " + id));
        if (Boolean.TRUE.equals(user.getDeleted()) || user.hasRole(SystemRoleNames.ROOT)) {
            throw new EntityNotFoundException("User not found with ID: " + id);
        }
        return user;
    }

    private User requireEligibleUser(Long id) {
        User user = requireUser(id);
        if (!Boolean.TRUE.equals(user.getActive()) || user.getStatus() != UserStatus.ACTIVE) {
            throw new IllegalArgumentException("Tài khoản không hoạt động hoặc đang bị khóa.");
        }
        return user;
    }

    private Role requireRole(String roleName) {
        return roleRepository.findByName(roleName)
                .orElseThrow(() -> new IllegalStateException("Required role is missing: " + roleName));
    }

    private String displayName(User user) {
        return user.getFullName() == null || user.getFullName().isBlank() ? user.getUsername() : user.getFullName();
    }
}
