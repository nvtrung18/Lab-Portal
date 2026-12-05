package com.web.labportalbackend.research.security;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.security.SystemAccessService;
import com.web.labportalbackend.research.entity.GroupMemberEntity;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.enums.ProjectApprovalStatus;
import com.web.labportalbackend.research.repository.GroupMemberRepository;
import com.web.labportalbackend.research.repository.ProjectMemberRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Objects;

/**
 * Who may see or change what inside one project. The lead of a project is {@code project.manager}; the optional
 * secretary is one of its members and has every lead right except the ones in {@link #canDecide}.
 * Admins never write inside a project; they only read it.
 */
@Service
@RequiredArgsConstructor
public class ProjectAccessService {

    private final ProjectMemberRepository projectMemberRepository;
    private final GroupMemberRepository groupMemberRepository;
    private final SystemAccessService systemAccessService;

    public boolean isLead(User user, ProjectEntity project) {
        return user != null && project != null && project.getManager() != null
                && Objects.equals(project.getManager().getId(), user.getId());
    }

    public boolean isSecretary(User user, ProjectEntity project) {
        return user != null && project != null && project.getSecretary() != null
                && Objects.equals(project.getSecretary().getId(), user.getId());
    }

    /** Groups, milestones, tasks, evaluations, products and members of the project. */
    public boolean canManage(User user, ProjectEntity project) {
        return isLead(user, project) || isSecretary(user, project);
    }

    /** Join applications and the final review of reports: lead only, never the secretary. */
    public boolean canDecide(User user, ProjectEntity project) {
        return isLead(user, project);
    }

    @Transactional(readOnly = true)
    public boolean isMember(User user, ProjectEntity project) {
        if (user == null || project == null || project.getId() == null) {
            return false;
        }
        return canManage(user, project)
                || projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(
                        project.getId(), user.getId());
    }

    @Transactional(readOnly = true)
    public boolean canView(User user, ProjectEntity project) {
        if (user == null || project == null) {
            return false;
        }
        if (systemAccessService.isAdmin(user) || canManage(user, project)) {
            return true;
        }
        if (systemAccessService.isProjectApprover(user)
                && (project.getApprovalStatus() == ProjectApprovalStatus.PENDING || project.getCreatedBy() != null
                        && Objects.equals(project.getCreatedBy().getId(), user.getId()))) {
            return true;
        }
        if (project.getApprovedAt() == null) {
            return false;
        }
        return isMember(user, project) || belongsToProjectGroup(user, project);
    }

    /**
     * Applying to join a project is for Guests and Members. Managers (Project Manager, Senior Manager) and the
     * admin tier work on projects through their own role, so they neither apply to nor browse each other's projects;
     * only admins see every project, in their own screens.
     */
    public boolean canApplyToProjects(User user) {
        return user != null
                && !systemAccessService.isRoot(user)
                && !systemAccessService.isAdmin(user)
                && !systemAccessService.isProjectApprover(user)
                && !user.hasRole(com.web.labportalbackend.auth.security.SystemRoleNames.PROJECT_LEAD);
    }

    public void assertCanManage(User user, ProjectEntity project) {
        if (!canManage(user, project)) {
            throw new AccessDeniedException("Only the project lead or secretary can manage this project");
        }
    }

    public void assertCanDecide(User user, ProjectEntity project) {
        if (!canDecide(user, project)) {
            throw new AccessDeniedException("Only the project lead can do this");
        }
    }

    public void assertCanView(User user, ProjectEntity project) {
        if (!canView(user, project)) {
            throw new AccessDeniedException("Cannot access this research project");
        }
    }

    private boolean belongsToProjectGroup(User user, ProjectEntity project) {
        return groupMemberRepository
                .findByUserIdAndActiveTrueAndDeletedFalseAndGroupActiveTrueAndGroupDeletedFalse(user.getId())
                .stream()
                .map(GroupMemberEntity::getGroup)
                .anyMatch(group -> (group.getProject() != null && project.getId().equals(group.getProject().getId()))
                        || (project.getGroup() != null && project.getGroup().getId().equals(group.getId())));
    }
}
