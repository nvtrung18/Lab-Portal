package com.web.labportalbackend.research.service;

import com.web.labportalbackend.admin.audit.enums.AuditAction;
import com.web.labportalbackend.admin.audit.enums.AuditModule;
import com.web.labportalbackend.admin.audit.service.AuditLogService;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.common.exception.ResourceNotFoundException;
import com.web.labportalbackend.research.dto.response.ProjectMemberResponse;
import com.web.labportalbackend.research.entity.GroupEntity;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.entity.ProjectMemberEntity;
import com.web.labportalbackend.research.enums.ProjectMemberSource;
import com.web.labportalbackend.research.event.UserBecameGuestEvent;
import com.web.labportalbackend.research.repository.GroupRepository;
import com.web.labportalbackend.research.repository.ProjectMemberRepository;
import com.web.labportalbackend.research.repository.ProjectRepository;
import com.web.labportalbackend.research.security.ProjectAccessService;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Creates, re-activates and removes project memberships. A user's Guest/Member state derives from these rows, so
 * removing the last one turns the user back into a Guest and publishes {@link UserBecameGuestEvent}.
 */
@Service
@RequiredArgsConstructor
public class ProjectMembershipService {

    private final ProjectMemberRepository projectMemberRepository;
    private final ProjectRepository projectRepository;
    private final GroupRepository groupRepository;
    private final GroupService groupService;
    private final UserRepository userRepository;
    private final ProjectAccessService projectAccessService;
    private final AuditLogService auditLogService;
    private final ApplicationEventPublisher eventPublisher;

    /** Idempotent: an existing active row is kept, an inactive one is re-activated, otherwise a row is created. */
    @Transactional(propagation = Propagation.MANDATORY)
    public ProjectMemberEntity ensureMember(ProjectEntity project, User user, ProjectMemberSource source,
                                            User addedBy) {
        return projectMemberRepository.findByProjectIdAndUserId(project.getId(), user.getId())
                .map(existing -> {
                    if (!Boolean.TRUE.equals(existing.getActive()) || Boolean.TRUE.equals(existing.getDeleted())) {
                        existing.setActive(true);
                        existing.setDeleted(false);
                        existing.setSource(source);
                        existing.setAddedBy(addedBy);
                        return projectMemberRepository.save(existing);
                    }
                    return existing;
                })
                .orElseGet(() -> projectMemberRepository.save(ProjectMemberEntity.builder()
                        .project(project)
                        .user(user)
                        .source(source)
                        .addedBy(addedBy)
                        .build()));
    }

    @Transactional(readOnly = true)
    public List<ProjectMemberResponse> listMembers(Long projectId) {
        ProjectEntity project = loadProject(projectId);
        projectAccessService.assertCanView(currentUser(), project);
        return projectMemberRepository.findByProjectIdAndActiveTrueAndDeletedFalseOrderByIdAsc(projectId).stream()
                .map(member -> ProjectMemberResponse.builder()
                        .userId(member.getUser().getId())
                        .fullName(member.getUser().getFullName())
                        .email(member.getUser().getEmail())
                        .source(member.getSource())
                        .secretary(projectAccessService.isSecretary(member.getUser(), project))
                        .build())
                .toList();
    }

    /**
     * The project lead or secretary removes a member. The successor (another member of the project) takes over every
     * group role and open task of the removed user, and a removed secretary leaves the seat empty.
     */
    @Transactional
    public void removeMember(Long projectId, Long userId, Long successorUserId) {
        User actor = currentUser();
        ProjectEntity project = loadProject(projectId);
        projectAccessService.assertCanManage(actor, project);
        if (successorUserId == null || successorUserId.equals(userId)) {
            throw new IllegalArgumentException("A different successor is required when removing a member");
        }
        User successor = userRepository.findById(successorUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User", successorUserId));
        if (!projectAccessService.isMember(successor, project)) {
            throw new IllegalArgumentException("The successor must be a member of the project");
        }
        ProjectMemberEntity removed = projectMemberRepository.findByProjectIdAndUserId(projectId, userId)
                .filter(member -> Boolean.TRUE.equals(member.getActive()) && !Boolean.TRUE.equals(member.getDeleted()))
                .orElseThrow(() -> new ResourceNotFoundException("Project member", userId));

        for (GroupEntity group : groupRepository.findByProjectIdAndDeletedFalseAndActiveTrue(projectId)) {
            boolean seated = group.getMembers().stream().anyMatch(member -> member.getUser().getId().equals(userId)
                    && !Boolean.FALSE.equals(member.getActive()) && !Boolean.TRUE.equals(member.getDeleted()));
            if (seated) {
                groupService.removeMember(group.getId(), userId, successorUserId);
            }
        }
        if (project.getSecretary() != null && project.getSecretary().getId().equals(userId)) {
            project.setSecretary(null);
            projectRepository.save(project);
        }
        removed.setActive(false);
        projectMemberRepository.save(removed);
        projectMemberRepository.flush();

        auditLogService.log(actor, AuditAction.REMOVE_PROJECT_MEMBER, AuditModule.RESEARCH, "RESEARCH_PROJECT",
                projectId, displayName(actor) + " đã gỡ " + displayName(removed.getUser()) + " khỏi dự án "
                        + project.getTitle() + ", người kế thừa: " + displayName(successor) + ".");
        if (!projectRepository.isMemberOfAnyApprovedProject(userId)) {
            eventPublisher.publishEvent(new UserBecameGuestEvent(userId));
        }
    }

    private ProjectEntity loadProject(Long projectId) {
        return projectRepository.findByIdAndDeletedFalseAndActiveTrue(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project", projectId));
    }

    private User currentUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new org.springframework.security.access.AccessDeniedException("Authentication is required");
        }
        return userRepository.findByUsername(authentication.getName())
                .orElseThrow(() -> new ResourceNotFoundException("User", "username", authentication.getName()));
    }

    private String displayName(User user) {
        return user.getFullName() == null || user.getFullName().isBlank() ? user.getUsername() : user.getFullName();
    }
}
