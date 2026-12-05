package com.web.labportalbackend.research.security;

import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.security.SystemAccessService;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.repository.LaboratoryRepository;
import com.web.labportalbackend.research.entity.GroupEntity;
import com.web.labportalbackend.research.entity.GroupMemberEntity;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.entity.TaskEntity;
import com.web.labportalbackend.research.enums.GroupRole;
import com.web.labportalbackend.research.enums.TaskStatus;
import com.web.labportalbackend.research.repository.GroupMemberRepository;
import com.web.labportalbackend.research.repository.GroupRepository;
import com.web.labportalbackend.research.repository.ProjectMemberRepository;
import com.web.labportalbackend.research.repository.ProjectRepository;
import com.web.labportalbackend.research.repository.ReportRepository;
import com.web.labportalbackend.research.repository.TaskRepository;
import jakarta.persistence.LockModeType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.data.jpa.repository.Lock;

import java.lang.reflect.Method;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * A task "manager" is the lead or the secretary of the project that owns the task; leaders and members come from
 * the group of the task.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TaskPermissionHelperTest {

    private static final long LEAD_ID = 7L;
    private static final long SECRETARY_ID = 8L;
    private static final long OUTSIDER_ID = 9L;

    @Mock
    private UserRepository userRepository;
    @Mock
    private ProjectRepository projectRepository;
    @Mock
    private GroupRepository groupRepository;
    @Mock
    private GroupMemberRepository groupMemberRepository;
    @Mock
    private ProjectMemberRepository projectMemberRepository;

    private TaskPermissionHelper helper;
    private Laboratory lab;
    private ProjectEntity project;
    private GroupEntity group;

    @BeforeEach
    void setUp() {
        ProjectAccessService access = new ProjectAccessService(
                projectMemberRepository, groupMemberRepository, new SystemAccessService());
        helper = new TaskPermissionHelper(userRepository, projectRepository, groupRepository,
                groupMemberRepository, access);

        lab = lab(1L);
        User lead = user(LEAD_ID, "STUDENT", "PROJECT_LEAD");
        User secretary = user(SECRETARY_ID, "STUDENT");
        project = ProjectEntity.builder().lab(lab).manager(lead).secretary(secretary).build();
        project.setId(50L);
        group = GroupEntity.builder().lab(lab).project(project).build();
        group.setId(100L);

        for (long id : new long[]{LEAD_ID, SECRETARY_ID, OUTSIDER_ID}) {
            User user = id == LEAD_ID ? lead : id == SECRETARY_ID ? secretary : user(id, "STUDENT");
            when(userRepository.findById(id)).thenReturn(Optional.of(user));
        }
        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(50L)).thenReturn(Optional.of(project));
        when(projectRepository.findByIdForStatusAuthorization(50L)).thenReturn(Optional.of(project));
        when(groupRepository.findByIdAndDeletedFalseAndActiveTrue(100L)).thenReturn(Optional.of(group));
        when(groupRepository.findByIdForStatusAuthorization(100L)).thenReturn(Optional.of(group));
        when(groupMemberRepository.findActiveGroupIdsByProjectIdAndUserIdAndRole(any(), any(), any()))
                .thenReturn(List.of());
    }

    @Test
    void leadAndSecretaryCanCreateOfficialTasksAndViewTheBoard() {
        assertTrue(helper.canCreateOfficialTask(LEAD_ID, project));
        assertTrue(helper.canCreateOfficialTask(SECRETARY_ID, project));
        assertTrue(helper.canViewProjectBoard(LEAD_ID, project));
        assertTrue(helper.canViewProjectBoard(SECRETARY_ID, project));
    }

    @Test
    void anOutsiderCanNeitherCreateTasksNorViewTheBoard() {
        assertFalse(helper.canCreateOfficialTask(OUTSIDER_ID, project));
        assertFalse(helper.canViewProjectBoard(OUTSIDER_ID, project));
    }

    @Test
    void groupLeaderAndMemberCanViewTheBoardButNotCreateOfficialTasks() {
        when(groupMemberRepository.findActiveGroupIdsByProjectIdAndUserIdAndRole(50L, OUTSIDER_ID, GroupRole.MEMBER))
                .thenReturn(List.of(100L));

        assertTrue(helper.canViewProjectBoard(OUTSIDER_ID, project));
        assertFalse(helper.canCreateOfficialTask(OUTSIDER_ID, project));
    }

    @Test
    void officialTaskCreationFailsClosedForInactiveActorsAndResources() {
        User inactive = user(11L, "STUDENT", "PROJECT_LEAD");
        inactive.setActive(false);
        when(userRepository.findById(11L)).thenReturn(Optional.of(inactive));
        ProjectEntity inactiveProject = ProjectEntity.builder().lab(lab).manager(user(LEAD_ID, "PROJECT_LEAD")).build();
        inactiveProject.setId(51L);
        inactiveProject.setActive(false);
        Laboratory closedLab = lab(2L);
        closedLab.setDeleted(true);
        ProjectEntity deletedLabProject = ProjectEntity.builder().lab(closedLab).manager(user(LEAD_ID, "PROJECT_LEAD")).build();
        deletedLabProject.setId(52L);

        assertFalse(helper.canCreateOfficialTask(11L, project));
        assertFalse(helper.canCreateOfficialTask(LEAD_ID, inactiveProject));
        assertFalse(helper.canCreateOfficialTask(LEAD_ID, deletedLabProject));
        assertFalse(helper.canCreateOfficialTask(null, project));
        assertFalse(helper.canCreateOfficialTask(LEAD_ID, null));
    }

    @Test
    void contextVisibilityUsesTheLeadOfTheExactProjectAndDeniesInactiveProjects() {
        assertTrue(helper.canViewProjectContext(LEAD_ID, project));
        assertFalse(helper.canViewProjectContext(OUTSIDER_ID, project));

        project.setActive(false);
        assertFalse(helper.canViewProjectContext(LEAD_ID, project));
    }

    @Test
    void boardFailsClosedForInactiveLabOrInconsistentProjectGroup() {
        Laboratory otherLab = lab(2L);
        GroupEntity otherLabGroup = GroupEntity.builder().lab(otherLab).project(project).build();
        otherLabGroup.setId(101L);
        project.setGroup(otherLabGroup);
        assertFalse(helper.canViewProjectBoard(LEAD_ID, project));

        project.setGroup(null);
        lab.setActive(false);
        assertFalse(helper.canViewProjectBoard(LEAD_ID, project));
    }

    @Test
    void leadAndSecretaryManageTheTaskOfTheirProject() {
        TaskEntity task = task();

        assertTrue(helper.isManagerOfTaskProjectOrLab(LEAD_ID, task));
        assertTrue(helper.isManagerOfTaskProjectOrLab(SECRETARY_ID, task));
        assertTrue(helper.canManageTask(LEAD_ID, task));
        assertTrue(helper.canUpdateTaskStatus(SECRETARY_ID, task));
        assertFalse(helper.isManagerOfTaskProjectOrLab(OUTSIDER_ID, task));
        assertFalse(helper.canViewTask(OUTSIDER_ID, task));
    }

    @Test
    void groupLeaderManagesAndMemberOnlyViewsTheTask() {
        TaskEntity task = task();
        when(groupMemberRepository.findActiveRoleByGroupIdAndUserId(100L, 20L)).thenReturn(Optional.of(GroupRole.LEADER));
        when(groupMemberRepository.findActiveRoleByGroupIdAndUserId(100L, 21L)).thenReturn(Optional.of(GroupRole.MEMBER));
        when(userRepository.findById(20L)).thenReturn(Optional.of(user(20L, "STUDENT")));
        when(userRepository.findById(21L)).thenReturn(Optional.of(user(21L, "STUDENT")));

        assertTrue(helper.canManageTask(20L, task));
        assertTrue(helper.canViewTask(21L, task));
        assertFalse(helper.canManageTask(21L, task));
        assertFalse(helper.canUpdateTaskMetadata(21L, task));
    }

    @Test
    void assigneeCanUpdateOwnTaskStatusWhenTheTaskHasGroupScope() {
        TaskEntity task = task();
        task.setAssigneeId(OUTSIDER_ID);

        assertTrue(helper.canUpdateTaskStatus(OUTSIDER_ID, task));
        assertTrue(helper.canViewTask(OUTSIDER_ID, task));
    }

    @Test
    void taskWithoutProjectOrGroupFailsClosed() {
        TaskEntity task = TaskEntity.builder().title("Orphan").status(TaskStatus.TODO).build();

        assertFalse(helper.canViewTask(LEAD_ID, task));
        assertFalse(helper.isManagerOfTaskProjectOrLab(LEAD_ID, task));
    }

    @Test
    void managerResolutionFailsClosedWhenProjectOrGroupCannotBeResolved() {
        TaskEntity missingProject = task();
        missingProject.setProjectId(404L);
        TaskEntity missingGroup = task();
        missingGroup.setGroupId(404L);
        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(404L)).thenReturn(Optional.empty());
        when(groupRepository.findByIdAndDeletedFalseAndActiveTrue(404L)).thenReturn(Optional.empty());

        assertFalse(helper.isManagerOfTaskProjectOrLab(LEAD_ID, missingProject));
        assertFalse(helper.isManagerOfTaskProjectOrLab(LEAD_ID, missingGroup));
    }

    @Test
    void managerResolutionFailsClosedWhenTheGroupBelongsToAnotherProject() {
        ProjectEntity other = ProjectEntity.builder().lab(lab).build();
        other.setId(60L);
        group.setProject(other);

        assertFalse(helper.isManagerOfTaskProjectOrLab(LEAD_ID, task()));
    }

    @Test
    void managerResolutionFallsBackToTheGroupProjectOnlyWhenTheProjectIdIsNull() {
        TaskEntity task = task();
        task.setProjectId(null);

        assertTrue(helper.isManagerOfTaskProjectOrLab(LEAD_ID, task));
        assertFalse(helper.isManagerOfTaskProjectOrLab(OUTSIDER_ID, task));
    }

    @Test
    void lockedStatusScopeUsesProjectThenGroupReads() {
        TaskPermissionHelper.StatusAuthorizationScope scope = helper.resolveStatusAuthorizationScope(task());

        assertTrue(scope.valid());
        assertEquals(50L, scope.projectId());
        var order = inOrder(projectRepository, groupRepository);
        order.verify(projectRepository).findByIdForStatusAuthorization(50L);
        order.verify(groupRepository).findByIdForStatusAuthorization(100L);
    }

    @Test
    void lockedStatusScopeFailsClosedWhenEitherNonNullScopeCannotResolve() {
        TaskEntity missingProject = task();
        missingProject.setProjectId(404L);
        TaskEntity missingGroup = task();
        missingGroup.setGroupId(404L);
        when(projectRepository.findByIdForStatusAuthorization(404L)).thenReturn(Optional.empty());
        when(groupRepository.findByIdForStatusAuthorization(404L)).thenReturn(Optional.empty());

        assertFalse(helper.resolveStatusAuthorizationScope(missingProject).valid());
        assertFalse(helper.resolveStatusAuthorizationScope(missingGroup).valid());
        assertFalse(helper.resolveStatusAuthorizationScope(null).valid());
    }

    @Test
    void lockedStatusScopeFailsClosedWhenProjectAndGroupDisagree() {
        ProjectEntity other = ProjectEntity.builder().lab(lab).build();
        other.setId(60L);
        group.setProject(other);

        assertFalse(helper.resolveStatusAuthorizationScope(task()).valid());
    }

    @Test
    void lockedStatusScopeFallsBackToTheGroupProjectOnlyWhenTheProjectIdIsNull() {
        TaskEntity task = task();
        task.setProjectId(null);

        TaskPermissionHelper.StatusAuthorizationScope scope = helper.resolveStatusAuthorizationScope(task);

        assertTrue(scope.valid());
        assertEquals(50L, scope.projectId());
        verify(projectRepository, never()).findByIdForStatusAuthorization(any());
        verify(groupRepository).findByIdForStatusAuthorization(100L);
    }

    @Test
    void lockedStatusManagerCheckUsesTheLockedProjectRead() {
        assertTrue(helper.isProjectManagedByForStatusAuthorization(50L, LEAD_ID));
        assertTrue(helper.isProjectManagedByForStatusAuthorization(50L, SECRETARY_ID));
        assertFalse(helper.isProjectManagedByForStatusAuthorization(50L, OUTSIDER_ID));
        assertFalse(helper.isProjectManagedByForStatusAuthorization(null, LEAD_ID));
        verify(projectRepository, never()).findByIdAndDeletedFalseAndActiveTrue(any());
    }

    @Test
    void finalAuthorizationRepositoriesDeclareTaskFirstCurrentLockingReads() throws Exception {
        assertLock(TaskRepository.class, "findByIdForUpdate", LockModeType.PESSIMISTIC_WRITE, Long.class);
        assertLock(UserRepository.class, "findByIdForStatusAuthorization", LockModeType.PESSIMISTIC_READ, Long.class);
        assertLock(ProjectRepository.class, "findByIdForStatusAuthorization", LockModeType.PESSIMISTIC_READ, Long.class);
        assertLock(GroupRepository.class, "findByIdForStatusAuthorization", LockModeType.PESSIMISTIC_READ, Long.class);
        assertLock(LaboratoryRepository.class, "findByIdForStatusAuthorization",
                LockModeType.PESSIMISTIC_READ, Long.class);
        assertLock(GroupMemberRepository.class, "findActiveForStatusAuthorization",
                LockModeType.PESSIMISTIC_READ, Long.class, Long.class);
        assertLock(ReportRepository.class, "findLatestApprovedForStatusAuthorization",
                LockModeType.PESSIMISTIC_READ, Long.class);
    }

    @Test
    void lockedStatusMembershipUsesOnlyCurrentLockingRead() {
        GroupMemberEntity membership = GroupMemberEntity.builder().role(GroupRole.LEADER).build();
        when(groupMemberRepository.findActiveForStatusAuthorization(100L, 7L)).thenReturn(Optional.of(membership));

        assertEquals(GroupRole.LEADER, helper.findGroupRoleForStatusAuthorization(7L, task()));

        verify(groupMemberRepository).findActiveForStatusAuthorization(100L, 7L);
        verify(groupMemberRepository, never()).findActiveRoleByGroupIdAndUserId(any(), any());
        assertNull(helper.findGroupRoleForStatusAuthorization(7L, TaskEntity.builder().projectId(50L).build()));
    }

    @Test
    void cancelledStatusIsNotMappedToBlockedForScopeChecks() {
        TaskEntity cancelled = task();
        cancelled.setStatus(TaskStatus.CANCELLED);
        TaskEntity blocked = task();
        blocked.setStatus(TaskStatus.BLOCKED);
        cancelled.setAssigneeId(OUTSIDER_ID);
        blocked.setAssigneeId(OUTSIDER_ID);

        assertTrue(helper.canUpdateTaskStatus(OUTSIDER_ID, cancelled));
        assertTrue(helper.canUpdateTaskStatus(OUTSIDER_ID, blocked));
        assertFalse(cancelled.getStatus() == blocked.getStatus());
    }

    private void assertLock(Class<?> repositoryType, String methodName, LockModeType expected,
                            Class<?>... parameterTypes) throws Exception {
        Method method = repositoryType.getMethod(methodName, parameterTypes);
        Lock lock = method.getAnnotation(Lock.class);
        assertNotNull(lock, repositoryType.getSimpleName() + "." + methodName);
        assertEquals(expected, lock.value(), repositoryType.getSimpleName() + "." + methodName);
    }

    private TaskEntity task() {
        return TaskEntity.builder()
                .projectId(50L)
                .groupId(100L)
                .milestoneId(10L)
                .title("Prepare dataset")
                .status(TaskStatus.TODO)
                .build();
    }

    private User user(Long id, String... roleNames) {
        User user = new User();
        user.setId(id);
        for (String roleName : roleNames) {
            user.addRole(new Role(roleName, roleName));
        }
        return user;
    }

    private Laboratory lab(Long id) {
        Laboratory laboratory = new Laboratory();
        laboratory.setId(id);
        return laboratory;
    }
}
