package com.web.labportalbackend.research.service.impl;

import com.web.labportalbackend.admin.audit.enums.AuditAction;
import com.web.labportalbackend.admin.audit.enums.AuditModule;
import com.web.labportalbackend.admin.audit.service.AuditLogService;
import com.web.labportalbackend.auth.dto.UserResponse;
import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.mapper.AuthMapper;
import com.web.labportalbackend.auth.repository.RoleRepository;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.security.SystemRoleNames;
import com.web.labportalbackend.common.enums.UserStatus;
import com.web.labportalbackend.common.exception.ResourceNotFoundException;
import com.web.labportalbackend.research.dto.response.ProjectMemberResponse;
import com.web.labportalbackend.research.dto.response.ProjectResponse;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.entity.ProjectMemberEntity;
import com.web.labportalbackend.research.enums.ProjectApprovalStatus;
import com.web.labportalbackend.research.enums.ProjectMemberSource;
import com.web.labportalbackend.research.mapper.ProjectMapper;
import com.web.labportalbackend.research.repository.ProjectMemberRepository;
import com.web.labportalbackend.research.repository.ProjectRepository;
import com.web.labportalbackend.research.security.ProjectAccessService;
import com.web.labportalbackend.research.service.ProjectGovernanceService;
import com.web.labportalbackend.research.service.ProjectMembershipService;
import com.web.labportalbackend.research.service.ProjectNotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Objects;

@Service
@RequiredArgsConstructor
public class ProjectGovernanceServiceImpl implements ProjectGovernanceService {

    private final ProjectRepository projectRepository;
    private final ProjectMemberRepository projectMemberRepository;
    private final ProjectMembershipService projectMembershipService;
    private final ProjectAccessService projectAccessService;
    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final AuditLogService auditLogService;
    private final ProjectNotificationService projectNotificationService;

    private static final String PROJECT_LEAD_LABEL = "Quản lý dự án";

    @Override
    @Transactional
    public ProjectResponse replaceLead(Long projectId, Long newLeadUserId) {
        ProjectEntity project = loadProject(projectId);
        User newLead = requireEligibleUser(newLeadUserId);
        User oldLead = project.getManager();
        if (oldLead != null && oldLead.getId().equals(newLead.getId())) {
            throw new IllegalArgumentException("The user already leads this project");
        }

        moveLead(project, oldLead, newLead);
        ProjectEntity saved = projectRepository.save(project);
        projectNotificationService.projectsInherited(newLead, oldLead, List.of(saved));
        projectNotificationService.leadHandedOver(saved, oldLead, newLead);
        audit(AuditAction.TRANSFER_PROJECT_LEAD, saved,
                "Admin đã giao dự án " + saved.getTitle() + " cho " + displayName(newLead)
                        + (oldLead == null ? "." : " thay " + displayName(oldLead) + "."));
        return ProjectMapper.toResponse(saved);
    }

    @Override
    @Transactional
    public ProjectResponse setSecretary(Long projectId, Long secretaryUserId) {
        ProjectEntity project = loadProject(projectId);
        User secretary = null;
        if (secretaryUserId != null) {
            secretary = requireEligibleUser(secretaryUserId);
            if (project.getManager() != null && project.getManager().getId().equals(secretary.getId())) {
                throw new IllegalArgumentException("The project lead cannot also be the secretary");
            }
            if (!projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(
                    project.getId(), secretary.getId())) {
                throw new IllegalArgumentException("The secretary must be a member of the project");
            }
        }
        User previousSecretary = project.getSecretary();
        project.setSecretary(secretary);
        ProjectEntity saved = projectRepository.save(project);
        projectNotificationService.secretaryChanged(saved, previousSecretary, secretary);
        audit(AuditAction.SET_PROJECT_SECRETARY, saved, secretary == null
                ? "Admin đã bỏ thư ký của dự án " + saved.getTitle() + "."
                : "Admin đã chọn " + displayName(secretary) + " làm thư ký dự án " + saved.getTitle() + ".");
        return ProjectMapper.toResponse(saved);
    }

    @Override
    @Transactional
    public ProjectMemberResponse assignMember(Long projectId, Long userId) {
        ProjectEntity project = loadProject(projectId);
        if (project.getApprovedAt() == null) {
            throw new IllegalStateException("Users can be assigned only to a project that has been approved");
        }
        User user = requireEligibleUser(userId);
        if (projectAccessService.isLead(user, project)) {
            throw new IllegalArgumentException("The project lead is already part of the project");
        }
        ProjectMemberEntity member = projectMembershipService.ensureMember(
                project, user, ProjectMemberSource.ADMIN_ASSIGNMENT, currentActorOrNull());
        audit(AuditAction.ASSIGN_PROJECT_MEMBER, project,
                "Admin đã gán " + displayName(user) + " vào dự án " + project.getTitle() + ".");
        return toResponse(member, project);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ProjectMemberResponse> listMembers(Long projectId) {
        ProjectEntity project = loadProject(projectId);
        return projectMemberRepository.findByProjectIdAndActiveTrueAndDeletedFalseOrderByIdAsc(projectId).stream()
                .map(member -> toResponse(member, project))
                .toList();
    }

    @Override
    @Transactional
    public UserResponse grantProjectLead(Long userId) {
        User user = requireEligibleUser(userId);
        if (user.hasRole(SystemRoleNames.PROJECT_LEAD)) {
            throw new IllegalArgumentException("The user already has the PROJECT_LEAD role");
        }
        user.addRole(requireRole(SystemRoleNames.PROJECT_LEAD));
        User saved = userRepository.save(user);
        projectNotificationService.roleGranted(saved, PROJECT_LEAD_LABEL);
        audit(AuditAction.GRANT_PROJECT_LEAD, null, "Admin đã cấp quyền Quản lý dự án cho " + displayName(saved) + ".");
        return AuthMapper.toUserResponse(saved);
    }

    @Override
    @Transactional
    public UserResponse revokeProjectLead(Long userId, Long successorUserId) {
        User target = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", userId));
        if (!target.hasRole(SystemRoleNames.PROJECT_LEAD)) {
            throw new IllegalArgumentException("The user does not have the PROJECT_LEAD role");
        }
        if (userId.equals(successorUserId)) {
            throw new IllegalArgumentException("The successor must be a different user");
        }
        Role leadRole = requireRole(SystemRoleNames.PROJECT_LEAD);
        List<ProjectEntity> led = projectRepository.findByManagerId(userId);

        if (successorUserId == null) {
            // Without a successor the role goes only when nothing living depends on the user: a project that was
            // approved or is waiting for approval needs an owner, an unapproved draft does not and is deleted.
            boolean ownsLiveWork = led.stream().anyMatch(project -> project.getApprovedAt() != null
                    || project.getApprovalStatus() == ProjectApprovalStatus.PENDING);
            if (ownsLiveWork) {
                throw new IllegalArgumentException(
                        "A successor is required while the user leads an approved or submitted project");
            }
            for (ProjectEntity draft : led) {
                draft.setActive(false);
                draft.setDeleted(true);
                projectRepository.save(draft);
            }
            target.removeRole(leadRole);
            User saved = userRepository.save(target);
            projectNotificationService.roleRemoved(saved, PROJECT_LEAD_LABEL, null);
            audit(AuditAction.REVOKE_PROJECT_LEAD, null, "Admin đã gỡ quyền Quản lý dự án của " + displayName(saved)
                    + ", không có người kế thừa" + (led.isEmpty() ? "" : "; đã xóa " + led.size() + " dự án chưa duyệt")
                    + ".");
            return AuthMapper.toUserResponse(saved);
        }

        User successor = requireEligibleUser(successorUserId);
        if (!successor.hasRole(SystemRoleNames.PROJECT_LEAD)) {
            successor.addRole(leadRole);
            userRepository.save(successor);
        }
        for (ProjectEntity project : led) {
            moveLead(project, target, successor);
            projectRepository.save(project);
        }
        target.removeRole(leadRole);
        User saved = userRepository.save(target);
        projectNotificationService.projectsInherited(successor, saved, led);
        projectNotificationService.roleRemoved(saved, PROJECT_LEAD_LABEL, successor);
        audit(AuditAction.REVOKE_PROJECT_LEAD, null, "Admin đã gỡ quyền Quản lý dự án của " + displayName(saved)
                + ", người kế thừa: " + displayName(successor) + ".");
        return AuthMapper.toUserResponse(saved);
    }

    @Override
    @Transactional
    public UserResponse vacateProjectLead(Long userId) {
        User target = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", userId));
        if (!target.hasRole(SystemRoleNames.PROJECT_LEAD)) {
            throw new IllegalArgumentException("The user does not have the PROJECT_LEAD role");
        }
        int released = 0;
        int deleted = 0;
        for (ProjectEntity project : projectRepository.findByManagerId(userId)) {
            if (project.getApprovedAt() != null || project.getApprovalStatus() == ProjectApprovalStatus.PENDING) {
                releaseLead(project, target);
                released++;
            } else {
                project.setActive(false);
                project.setDeleted(true);
                projectRepository.save(project);
                deleted++;
            }
        }
        target.removeRole(requireRole(SystemRoleNames.PROJECT_LEAD));
        User saved = userRepository.save(target);
        projectNotificationService.roleRemoved(saved, PROJECT_LEAD_LABEL, null);
        audit(AuditAction.REVOKE_PROJECT_LEAD, null, "Root đã gỡ quyền Quản lý dự án của " + displayName(saved)
                + ", không có người kế thừa"
                + (released == 0 ? "" : "; " + released + " dự án đang chờ giao Quản lý dự án mới")
                + (deleted == 0 ? "" : "; đã xóa " + deleted + " dự án chưa duyệt") + ".");
        return AuthMapper.toUserResponse(saved);
    }

    @Override
    @Transactional
    public void releaseApproverProjects(User oldApprover) {
        if (oldApprover == null) {
            return;
        }
        for (ProjectEntity project : projectRepository.findByManagerId(oldApprover.getId())) {
            if (project.getCreatedBy() != null && Objects.equals(project.getCreatedBy().getId(), oldApprover.getId())) {
                releaseLead(project, oldApprover);
            }
        }
    }

    @Override
    @Transactional
    public void transferApproverProjects(User oldApprover, User newApprover) {
        if (oldApprover == null || newApprover == null || oldApprover.getId().equals(newApprover.getId())) {
            return;
        }
        List<ProjectEntity> moved = new java.util.ArrayList<>();
        for (ProjectEntity project : projectRepository.findByManagerId(oldApprover.getId())) {
            if (project.getCreatedBy() != null && Objects.equals(project.getCreatedBy().getId(), oldApprover.getId())) {
                moveLead(project, oldApprover, newApprover);
                moved.add(projectRepository.save(project));
            }
        }
        projectNotificationService.projectsInherited(newApprover, oldApprover, moved);
    }

    /**
     * Makes {@code newLead} the lead. The previous lead keeps a membership so nobody loses access to work they
     * did, and a secretary who becomes the lead stops being secretary.
     */
    private void moveLead(ProjectEntity project, User oldLead, User newLead) {
        if (oldLead != null) {
            projectMembershipService.ensureMember(project, oldLead, ProjectMemberSource.ADMIN_ASSIGNMENT, null);
        }
        if (project.getSecretary() != null && project.getSecretary().getId().equals(newLead.getId())) {
            project.setSecretary(null);
        }
        project.setManager(newLead);
        if (!newLead.hasRole(SystemRoleNames.PROJECT_LEAD) && !newLead.hasRole(SystemRoleNames.PROJECT_APPROVER)) {
            newLead.addRole(requireRole(SystemRoleNames.PROJECT_LEAD));
            userRepository.save(newLead);
        }
    }

    /** Leaves the project without a lead; the previous lead keeps a membership so their work stays reachable. */
    private void releaseLead(ProjectEntity project, User oldLead) {
        projectMembershipService.ensureMember(project, oldLead, ProjectMemberSource.ADMIN_ASSIGNMENT, null);
        project.setManager(null);
        projectRepository.save(project);
    }

    private ProjectMemberResponse toResponse(ProjectMemberEntity member, ProjectEntity project) {
        User user = member.getUser();
        return ProjectMemberResponse.builder()
                .userId(user.getId())
                .fullName(user.getFullName())
                .email(user.getEmail())
                .source(member.getSource())
                .secretary(projectAccessService.isSecretary(user, project))
                .build();
    }

    private ProjectEntity loadProject(Long projectId) {
        return projectRepository.findByIdAndDeletedFalseAndActiveTrue(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project", projectId));
    }

    private User requireEligibleUser(Long userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", userId));
        if (Boolean.TRUE.equals(user.getDeleted()) || user.hasRole(SystemRoleNames.ROOT)) {
            throw new ResourceNotFoundException("User", userId);
        }
        if (!Boolean.TRUE.equals(user.getActive()) || user.getStatus() != UserStatus.ACTIVE) {
            throw new IllegalArgumentException("The account is inactive or suspended");
        }
        return user;
    }

    private Role requireRole(String roleName) {
        return roleRepository.findByName(roleName)
                .orElseThrow(() -> new IllegalStateException("Required role is missing: " + roleName));
    }

    private User currentActorOrNull() {
        var authentication = org.springframework.security.core.context.SecurityContextHolder.getContext()
                .getAuthentication();
        return authentication == null ? null : userRepository.findByUsername(authentication.getName()).orElse(null);
    }

    private void audit(AuditAction action, ProjectEntity project, String description) {
        auditLogService.logCurrentUser(action, project == null ? AuditModule.USER : AuditModule.RESEARCH,
                project == null ? "USER" : "RESEARCH_PROJECT", project == null ? null : project.getId(), description);
    }

    private String displayName(User user) {
        return user.getFullName() == null || user.getFullName().isBlank() ? user.getUsername() : user.getFullName();
    }
}
