package com.web.labportalbackend.research.security;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.research.entity.GroupEntity;
import com.web.labportalbackend.research.entity.GroupMemberEntity;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.entity.TaskEntity;
import com.web.labportalbackend.research.enums.GroupRole;
import com.web.labportalbackend.research.repository.GroupMemberRepository;
import com.web.labportalbackend.research.repository.GroupRepository;
import com.web.labportalbackend.research.repository.ProjectRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Task-level permissions. A "manager" of a task is the lead or the secretary of the project that owns it
 * (see {@link ProjectAccessService}); a leader/member comes from the group membership of the task.
 */
@Component
@RequiredArgsConstructor
public class TaskPermissionHelper {

    private final UserRepository userRepository;
    private final ProjectRepository projectRepository;
    private final GroupRepository groupRepository;
    private final GroupMemberRepository groupMemberRepository;
    private final ProjectAccessService projectAccessService;

    public boolean canCreateOfficialTask(Long userId, ProjectEntity project) {
        User user = usableUser(userId);
        if (user == null || !isActiveProjectWithActiveLab(project)) {
            return false;
        }
        return projectAccessService.canManage(user, project);
    }

    public boolean canViewProjectBoard(Long userId, ProjectEntity project) {
        User user = usableUser(userId);
        if (user == null || project == null || project.getId() == null
                || project.getLab() == null || project.getLab().getId() == null
                || !Boolean.TRUE.equals(project.getLab().getActive())
                || Boolean.TRUE.equals(project.getLab().getDeleted())
                || hasInconsistentProjectGroup(project)) {
            return false;
        }
        return projectAccessService.canManage(user, project) || isGroupLeaderOrMemberOfProject(userId, project);
    }

    /**
     * AI-context-specific project visibility. The manager branch checks the lead or secretary of this exact
     * active project.
     */
    public boolean canViewProjectContext(Long userId, ProjectEntity project) {
        User user = usableUser(userId);
        if (user == null || !isActiveProjectWithActiveLab(project) || hasInconsistentProjectGroup(project)) {
            return false;
        }
        return projectAccessService.canManage(user, project) || isGroupLeaderOrMemberOfProject(userId, project);
    }

    private boolean isActiveProjectWithActiveLab(ProjectEntity project) {
        return project != null && project.getId() != null
                && Boolean.TRUE.equals(project.getActive()) && !Boolean.TRUE.equals(project.getDeleted())
                && project.getLab() != null && project.getLab().getId() != null
                && Boolean.TRUE.equals(project.getLab().getActive())
                && !Boolean.TRUE.equals(project.getLab().getDeleted());
    }

    private boolean isGroupLeaderOrMemberOfProject(Long userId, ProjectEntity project) {
        return !groupMemberRepository.findActiveGroupIdsByProjectIdAndUserIdAndRole(
                        project.getId(), userId, GroupRole.LEADER).isEmpty()
                || !groupMemberRepository.findActiveGroupIdsByProjectIdAndUserIdAndRole(
                        project.getId(), userId, GroupRole.MEMBER).isEmpty();
    }

    private boolean hasInconsistentProjectGroup(ProjectEntity project) {
        GroupEntity group = project.getGroup();
        if (group == null) {
            return false;
        }
        return group.getId() == null || !Boolean.TRUE.equals(group.getActive()) || Boolean.TRUE.equals(group.getDeleted())
                || group.getLab() == null || group.getLab().getId() == null
                || !project.getLab().getId().equals(group.getLab().getId())
                || (group.getProject() != null && !project.getId().equals(group.getProject().getId()));
    }

    public boolean canViewTask(Long userId, TaskEntity task) {
        if (!hasUsableUser(userId) || !hasTaskScope(task)) {
            return false;
        }
        return isManagerOfTaskProjectOrLab(userId, task)
                || isLeaderInTaskGroup(userId, task)
                || isMemberInTaskGroup(userId, task)
                || isScopedTaskAssignee(userId, task);
    }

    public boolean canManageTask(Long userId, TaskEntity task) {
        if (!hasUsableUser(userId) || !hasTaskScope(task)) {
            return false;
        }
        return isManagerOfTaskProjectOrLab(userId, task)
                || isLeaderInTaskGroup(userId, task);
    }

    public boolean canUpdateTaskMetadata(Long userId, TaskEntity task) {
        return canManageTask(userId, task);
    }

    public boolean canUpdateTaskStatus(Long userId, TaskEntity task) {
        if (!hasUsableUser(userId) || !hasTaskScope(task)) {
            return false;
        }
        return isManagerOfTaskProjectOrLab(userId, task)
                || isLeaderInTaskGroup(userId, task)
                || isScopedTaskAssignee(userId, task);
    }

    public boolean isTaskAssignee(Long userId, TaskEntity task) {
        return userId != null
                && task != null
                && task.getAssigneeId() != null
                && userId.equals(task.getAssigneeId());
    }

    public boolean isLeaderInTaskGroup(Long userId, TaskEntity task) {
        return taskGroupRole(userId, task) == GroupRole.LEADER;
    }

    public boolean isMemberInTaskGroup(Long userId, TaskEntity task) {
        GroupRole role = taskGroupRole(userId, task);
        return role == GroupRole.LEADER || role == GroupRole.MEMBER;
    }

    /** True when the user is the lead or the secretary of the project that owns the task. */
    public boolean isManagerOfTaskProjectOrLab(Long userId, TaskEntity task) {
        if (userId == null || task == null) {
            return false;
        }
        User user = userRepository.findById(userId).orElse(null);
        if (user == null) {
            return false;
        }

        ProjectEntity project = null;
        boolean invalidScope = false;
        if (task.getProjectId() != null) {
            project = projectRepository.findByIdAndDeletedFalseAndActiveTrue(task.getProjectId()).orElse(null);
            if (project == null) {
                invalidScope = true;
            }
        }

        if (task.getGroupId() != null) {
            GroupEntity group = groupRepository.findByIdAndDeletedFalseAndActiveTrue(task.getGroupId()).orElse(null);
            if (group == null) {
                invalidScope = true;
            } else if (project == null && task.getProjectId() == null) {
                project = group.getProject();
                if (project == null) {
                    invalidScope = true;
                }
            } else if (project != null && group.getProject() != null
                    && !project.getId().equals(group.getProject().getId())) {
                invalidScope = true;
            }
        }

        if (invalidScope || project == null) {
            return false;
        }
        return projectAccessService.canManage(user, project);
    }

    /**
     * Resolve current task scope in the fixed project -> group lock order. The caller already owns task and
     * actor locks and calls the membership method only after this method returns.
     */
    public StatusAuthorizationScope resolveStatusAuthorizationScope(TaskEntity task) {
        if (task == null || (task.getProjectId() == null && task.getGroupId() == null)) {
            return StatusAuthorizationScope.invalid();
        }

        Long projectId = null;
        boolean invalidScope = false;
        if (task.getProjectId() != null) {
            ProjectEntity project = projectRepository.findByIdForStatusAuthorization(task.getProjectId())
                    .orElse(null);
            if (project == null) {
                invalidScope = true;
            } else {
                projectId = project.getId();
            }
        }

        if (task.getGroupId() != null) {
            GroupEntity group = groupRepository.findByIdForStatusAuthorization(task.getGroupId()).orElse(null);
            if (group == null) {
                invalidScope = true;
            } else if (projectId == null) {
                if (group.getProject() == null) {
                    invalidScope = true;
                } else {
                    projectId = group.getProject().getId();
                }
            } else if (group.getProject() != null && !projectId.equals(group.getProject().getId())) {
                invalidScope = true;
            }
        }

        if (invalidScope || projectId == null) {
            return StatusAuthorizationScope.invalid();
        }
        return new StatusAuthorizationScope(true, projectId);
    }

    public boolean isProjectManagedByForStatusAuthorization(Long projectId, Long userId) {
        if (projectId == null || userId == null) {
            return false;
        }
        User user = userRepository.findById(userId).orElse(null);
        return user != null
                && projectRepository.findByIdForStatusAuthorization(projectId)
                        .filter(project -> projectAccessService.canManage(user, project))
                        .isPresent();
    }

    public GroupRole findGroupRoleForStatusAuthorization(Long userId, TaskEntity task) {
        if (userId == null || task == null || task.getGroupId() == null) {
            return null;
        }
        return groupMemberRepository.findActiveForStatusAuthorization(task.getGroupId(), userId)
                .map(GroupMemberEntity::getRole)
                .orElse(null);
    }

    public record StatusAuthorizationScope(boolean valid, Long projectId) {
        private static StatusAuthorizationScope invalid() {
            return new StatusAuthorizationScope(false, null);
        }
    }

    private boolean isScopedTaskAssignee(Long userId, TaskEntity task) {
        return task != null && task.getGroupId() != null && isTaskAssignee(userId, task);
    }

    private GroupRole taskGroupRole(Long userId, TaskEntity task) {
        if (userId == null || task == null || task.getGroupId() == null) {
            return null;
        }
        return groupMemberRepository.findActiveRoleByGroupIdAndUserId(task.getGroupId(), userId)
                .orElse(null);
    }

    private User usableUser(Long userId) {
        if (userId == null) {
            return null;
        }
        return userRepository.findById(userId)
                .filter(user -> Boolean.TRUE.equals(user.getActive()))
                .filter(user -> !Boolean.TRUE.equals(user.getDeleted()))
                .orElse(null);
    }

    private boolean hasUsableUser(Long userId) {
        return usableUser(userId) != null;
    }

    private boolean hasTaskScope(TaskEntity task) {
        return task != null && (task.getProjectId() != null || task.getGroupId() != null);
    }
}
