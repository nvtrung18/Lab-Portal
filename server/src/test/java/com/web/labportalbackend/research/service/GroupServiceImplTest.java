package com.web.labportalbackend.research.service;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.security.SystemAccessService;
import com.web.labportalbackend.common.exception.DuplicateMemberException;
import com.web.labportalbackend.common.exception.ResourceNotFoundException;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.service.LabContextService;
import com.web.labportalbackend.research.dto.request.AddMemberRequest;
import com.web.labportalbackend.research.dto.request.CreateGroupRequest;
import com.web.labportalbackend.research.dto.response.GroupMemberResponse;
import com.web.labportalbackend.research.dto.response.GroupResponse;
import com.web.labportalbackend.research.entity.GroupEntity;
import com.web.labportalbackend.research.entity.GroupMemberEntity;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.enums.GroupRole;
import com.web.labportalbackend.research.enums.GroupStatus;
import com.web.labportalbackend.research.repository.GroupMemberRepository;
import com.web.labportalbackend.research.repository.GroupRepository;
import com.web.labportalbackend.research.repository.ProjectMemberRepository;
import com.web.labportalbackend.research.repository.ProjectRepository;
import com.web.labportalbackend.research.repository.ResearchTopicRepository;
import com.web.labportalbackend.research.repository.TaskRepository;
import com.web.labportalbackend.research.security.ProjectAccessService;
import com.web.labportalbackend.admin.audit.service.AuditLogService;
import com.web.labportalbackend.research.service.impl.GroupServiceImpl;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class GroupServiceImplTest {

    private static final long OTHER_LEAD_ID = 99L;

    @Mock
    private GroupRepository groupRepository;

    @Mock
    private GroupMemberRepository groupMemberRepository;

    @Mock
    private ProjectMemberRepository projectMemberRepository;

    @Mock
    private TaskRepository taskRepository;

    @Mock
    private LabContextService labContextService;

    @Mock
    private ProjectRepository projectRepository;

    @Mock
    private ResearchTopicRepository topicRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private AuditLogService auditLogService;

    private GroupServiceImpl groupService;

    @BeforeEach
    void setUp() {
        SystemAccessService systemAccessService = new SystemAccessService();
        groupService = new GroupServiceImpl(
                groupRepository,
                groupMemberRepository,
                projectRepository,
                topicRepository,
                taskRepository,
                userRepository,
                auditLogService,
                labContextService,
                new ProjectAccessService(projectMemberRepository, groupMemberRepository, systemAccessService),
                systemAccessService);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void createGroup_savesGroupAndAddsLeaderAsMember() {
        User projectLead = authenticateManager();
        ProjectEntity project = ProjectEntity.builder()
                .lab(laboratory(1L)).manager(projectLead).title("Đề tài AI").build();
        project.setId(20L);
        project.setApprovedAt(Instant.now());
        User leader = student(4L, "leader@uet.edu.vn");

        CreateGroupRequest request = new CreateGroupRequest();
        request.setProjectId(20L);
        request.setName("AI Research Group");
        request.setLeaderStudentId(4L);
        request.setMemberIds(List.of(4L));

        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(20L)).thenReturn(Optional.of(project));
        when(userRepository.findById(4L)).thenReturn(Optional.of(leader));
        when(projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(20L, 4L))
                .thenReturn(true);
        when(groupRepository.save(any(GroupEntity.class))).thenAnswer(invocation -> {
            GroupEntity group = invocation.getArgument(0);
            group.setId(10L);
            return group;
        });
        when(groupMemberRepository.save(any(GroupMemberEntity.class))).thenAnswer(invocation -> {
            GroupMemberEntity member = invocation.getArgument(0);
            member.setId(20L);
            return member;
        });

        GroupResponse response = groupService.createGroup(request);

        assertEquals(10L, response.getId());
        assertEquals(1, response.getMembers().size());
        assertEquals(GroupRole.LEADER, response.getMembers().get(0).getRole());

        verify(groupRepository).save(any(GroupEntity.class));
        ArgumentCaptor<GroupMemberEntity> memberCaptor = ArgumentCaptor.forClass(GroupMemberEntity.class);
        verify(groupMemberRepository).save(memberCaptor.capture());

        GroupMemberEntity savedMember = memberCaptor.getValue();
        assertEquals(GroupRole.LEADER, savedMember.getRole());
        assertSame(leader, savedMember.getUser());
        assertEquals(10L, savedMember.getGroup().getId());
    }

    @Test
    void addMember_savesMemberWithMemberRole() {
        User manager = authenticateManager();
        GroupEntity group = projectGroup(10L, laboratory(1L), manager);
        User user = new User();
        user.setId(3L);
        user.addRole(new Role("STUDENT", "Student"));

        AddMemberRequest request = new AddMemberRequest();
        request.setUserId(3L);

        when(groupRepository.findByIdAndDeletedFalseAndActiveTrue(10L)).thenReturn(Optional.of(group));
        when(groupMemberRepository.existsByGroupIdAndUserId(10L, 3L)).thenReturn(false);
        when(userRepository.findById(3L)).thenReturn(Optional.of(user));
        when(projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(20L, 3L))
                .thenReturn(true);
        when(groupMemberRepository.save(any(GroupMemberEntity.class))).thenAnswer(invocation -> {
            GroupMemberEntity member = invocation.getArgument(0);
            member.setId(30L);
            return member;
        });

        GroupMemberResponse response = groupService.addMember(10L, request);

        assertEquals(30L, response.getId());
        assertEquals(10L, response.getGroupId());
        assertEquals(3L, response.getUserId());
        assertEquals(GroupRole.MEMBER, response.getRole());
        verify(groupMemberRepository).save(any(GroupMemberEntity.class));
    }

    @Test
    void addMember_throwsDuplicateMemberExceptionWhenUserAlreadyInGroup() {
        User manager = authenticateManager();
        GroupEntity group = projectGroup(10L, laboratory(1L), manager);

        AddMemberRequest request = new AddMemberRequest();
        request.setUserId(3L);

        when(groupRepository.findByIdAndDeletedFalseAndActiveTrue(10L)).thenReturn(Optional.of(group));
        when(groupMemberRepository.existsByGroupIdAndUserId(10L, 3L)).thenReturn(true);

        assertThrows(DuplicateMemberException.class, () -> groupService.addMember(10L, request));

        verify(userRepository, never()).findById(any());
        verify(groupMemberRepository, never()).save(any());
    }

    @Test
    void getMyGroupsByLab_queriesOnlySelectedLabForActiveStudentMember() {
        User student = authenticateStudent();
        when(labContextService.getAlelaNetwork()).thenReturn(laboratory(1L));
        when(groupMemberRepository
                .findByUserIdAndGroupLabIdAndActiveTrueAndDeletedFalseAndGroupActiveTrueAndGroupDeletedFalse(
                        student.getId(),
                        1L
                ))
                .thenReturn(List.of());

        List<GroupResponse> response = groupService.getMyGroupsByLab(1L);

        assertTrue(response.isEmpty());
        verify(groupMemberRepository)
                .findByUserIdAndGroupLabIdAndActiveTrueAndDeletedFalseAndGroupActiveTrueAndGroupDeletedFalse(
                        student.getId(),
                        1L
                );
    }

    @Test
    void getMyGroupsByLab_rejectsLabOtherThanAlelaNetwork() {
        when(labContextService.getAlelaNetwork()).thenReturn(laboratory(1L));

        assertThrows(ResourceNotFoundException.class, () -> groupService.getMyGroupsByLab(2L));
        verify(groupMemberRepository, never())
                .findByUserIdAndGroupLabIdAndActiveTrueAndDeletedFalseAndGroupActiveTrueAndGroupDeletedFalse(
                        any(),
                        any()
                );
    }

    @Test
    void getDetail_returnsProjectGroupForProjectLead() {
        User manager = authenticateManager();
        GroupEntity group = projectGroup(10L, laboratory(1L), manager);
        when(groupRepository.findByIdAndDeletedFalseAndActiveTrue(10L)).thenReturn(Optional.of(group));

        GroupResponse response = groupService.getDetail(10L);

        assertEquals(10L, response.getId());
        assertEquals(group.getProject().getId(), response.getProjectId());
    }

    @Test
    void getDetail_deniesUserWhoIsNotLeadSecretaryOrMemberOfProjectGroup() {
        authenticateManager();
        when(groupRepository.findByIdAndDeletedFalseAndActiveTrue(10L))
                .thenReturn(Optional.of(projectGroup(10L, laboratory(1L), student(OTHER_LEAD_ID, "other@uet.edu.vn"))));

        assertThrows(AccessDeniedException.class, () -> groupService.getDetail(10L));
    }

    @Test
    void getDetail_returnsGroupForActiveStudentMember() {
        User student = authenticateStudent();
        GroupEntity group = projectGroup(10L, laboratory(1L), student(OTHER_LEAD_ID, "other@uet.edu.vn"));
        when(groupRepository.findByIdAndDeletedFalseAndActiveTrue(10L)).thenReturn(Optional.of(group));
        when(groupMemberRepository.existsByGroupIdAndUserIdAndActiveTrueAndDeletedFalse(10L, student.getId()))
                .thenReturn(true);

        GroupResponse response = groupService.getDetail(10L);

        assertEquals(10L, response.getId());
    }

    @Test
    void getDetail_deniesStudentOutsideGroup() {
        User student = authenticateStudent();
        when(groupRepository.findByIdAndDeletedFalseAndActiveTrue(10L))
                .thenReturn(Optional.of(projectGroup(10L, laboratory(1L), student(OTHER_LEAD_ID, "other@uet.edu.vn"))));
        when(groupMemberRepository.existsByGroupIdAndUserIdAndActiveTrueAndDeletedFalse(10L, student.getId()))
                .thenReturn(false);

        assertThrows(AccessDeniedException.class, () -> groupService.getDetail(10L));
    }

    @Test
    void updateResearchGroup_updatesMembersAndLeaderForProjectLead() {
        User manager = authenticateManager();
        GroupEntity group = projectGroup(10L, laboratory(1L), manager);
        User formerLeader = student(4L, "old@uet.edu.vn");
        User newLeader = student(5L, "new@uet.edu.vn");
        GroupMemberEntity removedMember = member(group, formerLeader, GroupRole.LEADER);
        GroupMemberEntity promotedMember = member(group, newLeader, GroupRole.MEMBER);
        group.getMembers().addAll(List.of(removedMember, promotedMember));
        group.setLeader(formerLeader);

        CreateGroupRequest request = updateRequest(newLeader.getId(), List.of(newLeader.getId()));
        when(groupRepository.findByIdAndDeletedFalseAndActiveTrue(10L)).thenReturn(Optional.of(group));
        when(userRepository.findById(newLeader.getId())).thenReturn(Optional.of(newLeader));
        when(projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(20L, newLeader.getId()))
                .thenReturn(true);
        when(groupRepository.save(group)).thenReturn(group);

        GroupResponse response = groupService.updateResearchGroup(10L, request);

        assertEquals("Nhóm cập nhật", response.getName());
        assertSame(newLeader, group.getLeader());
        assertFalse(removedMember.getActive());
        assertEquals(GroupRole.LEADER, promotedMember.getRole());
        assertEquals(1, response.getMembers().size());
        verify(groupMemberRepository).saveAll(group.getMembers());
    }

    @Test
    void updateResearchGroup_deniesUserWhoIsNotLeadOrSecretaryOfProject() {
        authenticateManager();
        when(groupRepository.findByIdAndDeletedFalseAndActiveTrue(10L))
                .thenReturn(Optional.of(projectGroup(10L, laboratory(1L), student(OTHER_LEAD_ID, "other@uet.edu.vn"))));

        assertThrows(AccessDeniedException.class,
                () -> groupService.updateResearchGroup(10L, updateRequest(5L, List.of(5L))));
        verify(groupRepository, never()).save(any());
    }

    @Test
    void updateResearchGroup_deniesStudentWhoIsNotProjectMember() {
        User manager = authenticateManager();
        User selectedStudent = student(5L, "selected@uet.edu.vn");
        when(groupRepository.findByIdAndDeletedFalseAndActiveTrue(10L))
                .thenReturn(Optional.of(projectGroup(10L, laboratory(1L), manager)));
        when(userRepository.findById(selectedStudent.getId())).thenReturn(Optional.of(selectedStudent));
        when(projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(20L, selectedStudent.getId()))
                .thenReturn(false);

        assertThrows(AccessDeniedException.class,
                () -> groupService.updateResearchGroup(10L, updateRequest(selectedStudent.getId(), List.of(selectedStudent.getId()))));
        verify(groupRepository, never()).save(any());
    }

    private User authenticateManager() {
        User manager = new User();
        manager.setId(2L);
        manager.setUsername("manager");
        manager.addRole(new Role("PROJECT_LEAD", "Project lead"));
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("manager", "password", List.of())
        );
        when(userRepository.findByUsername("manager")).thenReturn(Optional.of(manager));
        return manager;
    }

    private User authenticateStudent() {
        User student = new User();
        student.setId(3L);
        student.setUsername("student");
        student.addRole(new Role("STUDENT", "Student"));
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("student", "password", List.of())
        );
        when(userRepository.findByUsername("student")).thenReturn(Optional.of(student));
        return student;
    }

    private Laboratory laboratory(Long id) {
        Laboratory lab = new Laboratory();
        lab.setId(id);
        return lab;
    }

    private GroupEntity projectGroup(Long id, Laboratory lab, User projectLead) {
        User leader = new User();
        leader.setId(4L);
        leader.setEmail("leader@uet.edu.vn");
        ProjectEntity project = ProjectEntity.builder().lab(lab).manager(projectLead).title("Đề tài AI").build();
        project.setId(20L);
        GroupEntity group = GroupEntity.builder()
                .lab(lab)
                .project(project)
                .leader(leader)
                .name("Nhóm AI")
                .build();
        group.setId(id);
        return group;
    }

    private User student(Long id, String email) {
        User user = new User();
        user.setId(id);
        user.setEmail(email);
        user.addRole(new Role("STUDENT", "Student"));
        return user;
    }

    private GroupMemberEntity member(GroupEntity group, User user, GroupRole role) {
        GroupMemberEntity member = GroupMemberEntity.builder().group(group).user(user).role(role).build();
        member.setActive(true);
        member.setDeleted(false);
        return member;
    }

    private CreateGroupRequest updateRequest(Long leaderId, List<Long> memberIds) {
        CreateGroupRequest request = new CreateGroupRequest();
        request.setName("Nhóm cập nhật");
        request.setObjective("Mục tiêu mới");
        request.setPlan("Kế hoạch mới");
        request.setLeaderStudentId(leaderId);
        request.setMemberIds(memberIds);
        request.setStatus(GroupStatus.ACTIVE);
        return request;
    }
}
