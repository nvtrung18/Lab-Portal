package com.web.labportalbackend.research.service;

import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.security.SystemAccessService;
import com.web.labportalbackend.common.exception.ResourceNotFoundException;
import com.web.labportalbackend.research.dto.request.CreateMilestoneRequest;
import com.web.labportalbackend.research.dto.request.UpdateMilestoneRequest;
import com.web.labportalbackend.research.dto.response.MilestoneResponse;
import com.web.labportalbackend.research.entity.MilestoneEntity;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.entity.GroupEntity;
import com.web.labportalbackend.research.enums.MilestoneStatus;
import com.web.labportalbackend.research.enums.ProjectStatus;
import com.web.labportalbackend.research.enums.GroupRole;
import com.web.labportalbackend.research.repository.GroupMemberRepository;
import com.web.labportalbackend.research.repository.GroupRepository;
import com.web.labportalbackend.research.repository.MilestoneRepository;
import com.web.labportalbackend.research.repository.ProjectMemberRepository;
import com.web.labportalbackend.research.repository.ProjectRepository;
import com.web.labportalbackend.research.repository.ReportRepository;
import com.web.labportalbackend.research.repository.TaskRepository;
import com.web.labportalbackend.research.security.ProjectAccessService;
import com.web.labportalbackend.research.service.impl.MilestoneServiceImpl;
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

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MilestoneServiceImplTest {

    private static final long LEAD_ID = 2L;
    private static final long STUDENT_ID = 3L;
    private static final long OTHER_LEAD_ID = 99L;

    @Mock
    private MilestoneRepository milestoneRepository;

    @Mock
    private ProjectRepository projectRepository;

    @Mock
    private GroupRepository groupRepository;

    @Mock
    private ProjectMemberRepository projectMemberRepository;

    @Mock
    private GroupMemberRepository groupMemberRepository;

    @Mock
    private TaskRepository taskRepository;

    @Mock
    private ReportRepository reportRepository;

    @Mock
    private UserRepository userRepository;

    private MilestoneServiceImpl milestoneService;

    @BeforeEach
    void setUp() {
        ProjectAccessService projectAccessService = new ProjectAccessService(
                projectMemberRepository, groupMemberRepository, new SystemAccessService());
        milestoneService = new MilestoneServiceImpl(
                milestoneRepository,
                projectRepository,
                groupRepository,
                projectAccessService,
                groupMemberRepository,
                taskRepository,
                reportRepository,
                userRepository);
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void createMilestone_savesMilestoneForProjectLead() {
        User lead = authenticate("lead", "PROJECT_LEAD");
        ProjectEntity project = project(10L, ProjectStatus.ONGOING, lead);
        CreateMilestoneRequest request = request(10L);

        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(10L)).thenReturn(Optional.of(project));
        when(milestoneRepository.save(any(MilestoneEntity.class))).thenAnswer(invocation -> {
            MilestoneEntity milestone = invocation.getArgument(0);
            milestone.setId(20L);
            return milestone;
        });

        MilestoneResponse response = milestoneService.createMilestone(request);

        assertEquals(20L, response.getId());
        assertEquals(10L, response.getProjectId());
        assertEquals("Khảo sát mô hình nhận diện khuôn mặt", response.getTitle());
        assertEquals(MilestoneStatus.NOT_STARTED, response.getStatus());
        assertEquals(0, response.getProgressPercent());

        ArgumentCaptor<MilestoneEntity> captor = ArgumentCaptor.forClass(MilestoneEntity.class);
        verify(milestoneRepository).save(captor.capture());
        assertSame(lead, captor.getValue().getCreatedBy());
        assertEquals(LocalDate.of(2026, 6, 10), captor.getValue().getDeadline());
    }

    @Test
    void createMilestone_savesMilestoneForProjectSecretary() {
        User secretary = authenticate("secretary", "STUDENT");
        ProjectEntity project = project(10L, ProjectStatus.ONGOING, user(OTHER_LEAD_ID));
        project.setSecretary(secretary);

        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(10L)).thenReturn(Optional.of(project));
        when(milestoneRepository.save(any(MilestoneEntity.class))).thenAnswer(invocation -> {
            MilestoneEntity milestone = invocation.getArgument(0);
            milestone.setId(20L);
            return milestone;
        });

        MilestoneResponse response = milestoneService.createMilestone(request(10L));

        assertEquals(20L, response.getId());
    }

    @Test
    void createMilestone_savesDocumentFieldsWhenProvided() {
        User lead = authenticate("lead", "PROJECT_LEAD");
        ProjectEntity project = project(10L, ProjectStatus.ONGOING, lead);
        User student = student(12L);
        CreateMilestoneRequest request = request(10L);
        request.setAssignedToStudentId(12L);
        request.setEvidenceUrl("https://github.com/uet/survey");
        request.setManagerComment("Ưu tiên so sánh mô hình theo độ chính xác.");

        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(10L)).thenReturn(Optional.of(project));
        when(userRepository.findById(12L)).thenReturn(Optional.of(student));
        when(projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(10L, 12L))
                .thenReturn(true);
        when(groupMemberRepository.existsActiveMemberByProjectIdAndUserId(10L, 12L)).thenReturn(false);
        when(milestoneRepository.save(any(MilestoneEntity.class))).thenAnswer(invocation -> {
            MilestoneEntity milestone = invocation.getArgument(0);
            milestone.setId(20L);
            return milestone;
        });

        MilestoneResponse response = milestoneService.createMilestone(request);

        assertEquals(12L, response.getAssignedToStudentId());
        assertEquals("https://github.com/uet/survey", response.getEvidenceUrl());
        assertEquals("Ưu tiên so sánh mô hình theo độ chính xác.", response.getManagerComment());
        verify(groupMemberRepository, never())
                .existsByGroupIdAndUserIdAndActiveTrueAndDeletedFalse(any(), any());
    }

    @Test
    void createMilestone_deniesAssigneeWhoIsNotActiveInResolvedGroup() {
        User lead = authenticate("lead", "PROJECT_LEAD");
        ProjectEntity project = project(10L, ProjectStatus.ONGOING, lead);
        GroupEntity group = GroupEntity.builder().project(project).build();
        group.setId(26L);
        project.setGroup(group);
        User student = student(12L);
        CreateMilestoneRequest request = request(10L);
        request.setAssignedToStudentId(12L);

        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(10L)).thenReturn(Optional.of(project));
        when(userRepository.findById(12L)).thenReturn(Optional.of(student));
        when(projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(10L, 12L))
                .thenReturn(true);
        when(groupMemberRepository.existsActiveMemberByProjectIdAndUserId(10L, 12L)).thenReturn(false);
        when(groupMemberRepository.existsByGroupIdAndUserIdAndActiveTrueAndDeletedFalse(26L, 12L))
                .thenReturn(false);

        assertThrows(AccessDeniedException.class, () -> milestoneService.createMilestone(request));

        verify(milestoneRepository, never()).save(any());
    }

    @Test
    void createMilestone_deniesStudent() {
        authenticate("student", "STUDENT");
        ProjectEntity project = project(10L, ProjectStatus.ONGOING, user(OTHER_LEAD_ID));
        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(10L)).thenReturn(Optional.of(project));

        assertThrows(AccessDeniedException.class, () -> milestoneService.createMilestone(request(10L)));
        verify(milestoneRepository, never()).save(any());
    }

    @Test
    void createMilestone_deniesUserWhoIsNotLeadOrSecretaryOfProject() {
        authenticate("lead", "PROJECT_LEAD");
        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(10L))
                .thenReturn(Optional.of(project(10L, ProjectStatus.ONGOING, user(OTHER_LEAD_ID))));

        assertThrows(AccessDeniedException.class, () -> milestoneService.createMilestone(request(10L)));
        verify(milestoneRepository, never()).save(any());
    }

    @Test
    void createMilestone_rejectsCompletedProject() {
        User lead = authenticate("lead", "PROJECT_LEAD");
        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(10L))
                .thenReturn(Optional.of(project(10L, ProjectStatus.COMPLETED, lead)));

        assertThrows(IllegalStateException.class, () -> milestoneService.createMilestone(request(10L)));
        verify(milestoneRepository, never()).save(any());
    }

    @Test
    void createMilestone_rejectsTitleWithOnlyWhitespace() {
        User lead = authenticate("lead", "PROJECT_LEAD");
        CreateMilestoneRequest request = request(10L);
        request.setTitle("   ");
        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(10L))
                .thenReturn(Optional.of(project(10L, ProjectStatus.ONGOING, lead)));

        assertThrows(IllegalArgumentException.class, () -> milestoneService.createMilestone(request));
        verify(milestoneRepository, never()).save(any());
    }

    @Test
    void getByProject_returnsAllMilestonesForGroupLeader() {
        User student = authenticate("student", "STUDENT");
        ProjectEntity project = project(10L, ProjectStatus.ONGOING, user(OTHER_LEAD_ID));
        MilestoneEntity milestone = MilestoneEntity.builder()
                .project(project)
                .title("Mốc 1")
                .deadline(LocalDate.of(2026, 6, 10))
                .status(MilestoneStatus.IN_PROGRESS)
                .progressPercent(35)
                .build();
        milestone.setId(20L);

        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(10L)).thenReturn(Optional.of(project));
        when(groupMemberRepository.findActiveRoleByProjectIdAndUserId(10L, student.getId()))
                .thenReturn(Optional.of(GroupRole.LEADER));
        when(milestoneRepository.findByProjectIdAndDeletedFalseAndActiveTrueOrderByDeadlineAscCreatedAtAsc(10L))
                .thenReturn(List.of(milestone));

        List<MilestoneResponse> result = milestoneService.getByProject(10L);

        assertEquals(1, result.size());
        assertEquals("Mốc 1", result.get(0).getTitle());
        assertEquals(35, result.get(0).getProgressPercent());
    }

    @Test
    void getByProject_deniesStudentOutsideProjectGroup() {
        User student = authenticate("student", "STUDENT");
        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(10L))
                .thenReturn(Optional.of(project(10L, ProjectStatus.ONGOING, user(OTHER_LEAD_ID))));
        when(groupMemberRepository.findActiveRoleByProjectIdAndUserId(10L, student.getId()))
                .thenReturn(Optional.empty());

        assertThrows(AccessDeniedException.class, () -> milestoneService.getByProject(10L));
        verify(milestoneRepository, never())
                .findByProjectIdAndDeletedFalseAndActiveTrueOrderByDeadlineAscCreatedAtAsc(any());
    }

    @Test
    void getByProject_filtersUnassignedMilestonesForRegularMember() {
        User student = authenticate("student", "STUDENT");
        ProjectEntity project = project(10L, ProjectStatus.ONGOING, user(OTHER_LEAD_ID));
        MilestoneEntity mine = milestone(20L, project);
        MilestoneEntity unrelated = milestone(21L, project);

        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(10L)).thenReturn(Optional.of(project));
        when(groupMemberRepository.findActiveRoleByProjectIdAndUserId(10L, student.getId()))
                .thenReturn(Optional.of(GroupRole.MEMBER));
        when(milestoneRepository.findByProjectIdAndDeletedFalseAndActiveTrueOrderByDeadlineAscCreatedAtAsc(10L))
                .thenReturn(List.of(mine, unrelated));
        when(taskRepository.existsByMilestoneIdAndAssigneeIdAndDeletedFalseAndActiveTrue(20L, student.getId()))
                .thenReturn(true);
        when(taskRepository.existsByMilestoneIdAndAssigneeIdAndDeletedFalseAndActiveTrue(21L, student.getId()))
                .thenReturn(false);

        List<MilestoneResponse> result = milestoneService.getByProject(10L);

        assertEquals(1, result.size());
        assertEquals(20L, result.get(0).getId());
    }

    @Test
    void getByProject_throwsWhenProjectMissing() {
        when(projectRepository.findByIdAndDeletedFalseAndActiveTrue(10L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> milestoneService.getByProject(10L));
    }

    @Test
    void getDetail_returnsMilestoneForProjectLead() {
        User lead = authenticate("lead", "PROJECT_LEAD");
        MilestoneEntity milestone = milestone(20L, project(10L, ProjectStatus.ONGOING, lead));

        when(milestoneRepository.findByIdAndDeletedFalseAndActiveTrue(20L)).thenReturn(Optional.of(milestone));

        MilestoneResponse result = milestoneService.getDetail(20L);

        assertEquals(20L, result.getId());
        assertEquals(10L, result.getProjectId());
        assertEquals("Face Recognition", result.getProjectTitle());
    }

    @Test
    void getDetail_returnsMilestoneForGroupLeader() {
        User student = authenticate("student", "STUDENT");
        MilestoneEntity milestone = milestone(20L, project(10L, ProjectStatus.ONGOING, user(OTHER_LEAD_ID)));

        when(milestoneRepository.findByIdAndDeletedFalseAndActiveTrue(20L)).thenReturn(Optional.of(milestone));
        when(groupMemberRepository.findActiveRoleByProjectIdAndUserId(10L, student.getId()))
                .thenReturn(Optional.of(GroupRole.LEADER));

        MilestoneResponse result = milestoneService.getDetail(20L);

        assertEquals(20L, result.getId());
        assertEquals(MilestoneStatus.IN_PROGRESS, result.getStatus());
    }

    @Test
    void getDetail_deniesStudentOutsideProjectGroup() {
        User student = authenticate("student", "STUDENT");
        MilestoneEntity milestone = milestone(20L, project(10L, ProjectStatus.ONGOING, user(OTHER_LEAD_ID)));

        when(milestoneRepository.findByIdAndDeletedFalseAndActiveTrue(20L)).thenReturn(Optional.of(milestone));
        when(groupMemberRepository.findActiveRoleByProjectIdAndUserId(10L, student.getId()))
                .thenReturn(Optional.empty());

        assertThrows(AccessDeniedException.class, () -> milestoneService.getDetail(20L));
    }

    @Test
    void updateMilestone_updatesDocumentFieldsForProjectLead() {
        User lead = authenticate("lead", "PROJECT_LEAD");
        ProjectEntity project = project(10L, ProjectStatus.ONGOING, lead);
        MilestoneEntity milestone = milestone(20L, project);
        User student = student(12L);
        UpdateMilestoneRequest request = updateRequest(12L);

        when(milestoneRepository.findByIdAndDeletedFalseAndActiveTrue(20L)).thenReturn(Optional.of(milestone));
        when(userRepository.findById(12L)).thenReturn(Optional.of(student));
        when(projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(10L, 12L))
                .thenReturn(true);
        when(groupMemberRepository.existsActiveMemberByProjectIdAndUserId(10L, 12L)).thenReturn(false);
        when(milestoneRepository.save(milestone)).thenReturn(milestone);

        MilestoneResponse result = milestoneService.updateMilestone(20L, request);

        assertEquals("Prototype integration", result.getTitle());
        assertEquals(12L, result.getAssignedToStudentId());
        assertEquals("Student Twelve", result.getAssignedToStudentName());
        assertEquals("https://github.com/uet/prototype", result.getEvidenceUrl());
        assertEquals("Bổ sung kết quả thử nghiệm.", result.getManagerComment());
        assertEquals(MilestoneStatus.IN_PROGRESS, result.getStatus());
        assertEquals(40, result.getProgressPercent());
        verify(milestoneRepository).save(milestone);
    }

    @Test
    void updateMilestone_deniesUserWhoIsNotLeadOrSecretaryOfProject() {
        authenticate("lead", "PROJECT_LEAD");
        MilestoneEntity milestone = milestone(20L, project(10L, ProjectStatus.ONGOING, user(OTHER_LEAD_ID)));
        when(milestoneRepository.findByIdAndDeletedFalseAndActiveTrue(20L)).thenReturn(Optional.of(milestone));

        assertThrows(AccessDeniedException.class, () -> milestoneService.updateMilestone(20L, updateRequest(null)));
        verify(milestoneRepository, never()).save(any());
    }

    @Test
    void updateMilestone_deniesAssigneeOutsideProjectMembersAndGroup() {
        User lead = authenticate("lead", "PROJECT_LEAD");
        MilestoneEntity milestone = milestone(20L, project(10L, ProjectStatus.ONGOING, lead));
        User student = student(12L);

        when(milestoneRepository.findByIdAndDeletedFalseAndActiveTrue(20L)).thenReturn(Optional.of(milestone));
        when(userRepository.findById(12L)).thenReturn(Optional.of(student));
        when(projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(10L, 12L))
                .thenReturn(false);
        when(groupMemberRepository.existsActiveMemberByProjectIdAndUserId(10L, 12L)).thenReturn(false);

        assertThrows(AccessDeniedException.class, () -> milestoneService.updateMilestone(20L, updateRequest(12L)));
        verify(milestoneRepository, never()).save(any());
    }

    @Test
    void updateMilestone_deniesStudent() {
        authenticate("student", "STUDENT");
        MilestoneEntity milestone = milestone(20L, project(10L, ProjectStatus.ONGOING, user(OTHER_LEAD_ID)));
        when(milestoneRepository.findByIdAndDeletedFalseAndActiveTrue(20L)).thenReturn(Optional.of(milestone));

        assertThrows(AccessDeniedException.class, () -> milestoneService.updateMilestone(20L, updateRequest(null)));
        verify(milestoneRepository, never()).save(any());
    }

    @Test
    void updateMilestone_requiresFullProgressWhenCompleted() {
        User lead = authenticate("lead", "PROJECT_LEAD");
        MilestoneEntity milestone = milestone(20L, project(10L, ProjectStatus.ONGOING, lead));
        UpdateMilestoneRequest request = updateRequest(null);
        request.setStatus(MilestoneStatus.COMPLETED);

        when(milestoneRepository.findByIdAndDeletedFalseAndActiveTrue(20L)).thenReturn(Optional.of(milestone));

        assertThrows(IllegalArgumentException.class, () -> milestoneService.updateMilestone(20L, request));
        verify(milestoneRepository, never()).save(any());
    }

    @Test
    void updateMilestone_completesWhenReportsApprovedAndTasksComplete() {
        User lead = authenticate("lead", "PROJECT_LEAD");
        MilestoneEntity milestone = milestone(20L, project(10L, ProjectStatus.ONGOING, lead));
        UpdateMilestoneRequest request = updateRequest(null);
        request.setStatus(MilestoneStatus.COMPLETED);
        request.setProgressPercent(100);

        when(milestoneRepository.findByIdAndDeletedFalseAndActiveTrue(20L)).thenReturn(Optional.of(milestone));
        when(reportRepository.existsApprovedByMilestoneId(20L)).thenReturn(true);
        when(reportRepository.existsLatestUnapprovedByMilestoneId(20L)).thenReturn(false);
        when(taskRepository.existsIncompleteTaskByMilestoneId(20L)).thenReturn(false);
        when(taskRepository.existsTaskWithoutApprovedReportByMilestoneId(20L)).thenReturn(false);
        when(milestoneRepository.save(milestone)).thenReturn(milestone);

        MilestoneResponse response = milestoneService.updateMilestone(20L, request);

        assertEquals(MilestoneStatus.COMPLETED, response.getStatus());
        assertEquals(100, response.getProgressPercent());
    }

    @Test
    void updateMilestone_rejectsCompletionWithoutApprovedReport() {
        User lead = authenticate("lead", "PROJECT_LEAD");
        MilestoneEntity milestone = milestone(20L, project(10L, ProjectStatus.ONGOING, lead));
        UpdateMilestoneRequest request = updateRequest(null);
        request.setStatus(MilestoneStatus.COMPLETED);
        request.setProgressPercent(100);

        when(milestoneRepository.findByIdAndDeletedFalseAndActiveTrue(20L)).thenReturn(Optional.of(milestone));

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> milestoneService.updateMilestone(20L, request)
        );

        assertEquals("Cần có báo cáo được duyệt trước khi hoàn thành nhiệm vụ/mốc nghiên cứu.", error.getMessage());
        verify(milestoneRepository, never()).save(any());
    }

    @Test
    void updateMilestone_rejectsCompletionWhileLatestReportRequiresReview() {
        User lead = authenticate("lead", "PROJECT_LEAD");
        MilestoneEntity milestone = milestone(20L, project(10L, ProjectStatus.ONGOING, lead));
        UpdateMilestoneRequest request = updateRequest(null);
        request.setStatus(MilestoneStatus.COMPLETED);
        request.setProgressPercent(100);

        when(milestoneRepository.findByIdAndDeletedFalseAndActiveTrue(20L)).thenReturn(Optional.of(milestone));
        when(reportRepository.existsApprovedByMilestoneId(20L)).thenReturn(true);
        when(reportRepository.existsLatestUnapprovedByMilestoneId(20L)).thenReturn(true);

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> milestoneService.updateMilestone(20L, request)
        );

        assertEquals("Cần có báo cáo được duyệt trước khi hoàn thành nhiệm vụ/mốc nghiên cứu.", error.getMessage());
        verify(milestoneRepository, never()).save(any());
    }

    private User authenticate(String username, String roleName) {
        User user = new User();
        user.setId(roleName.equals("PROJECT_LEAD") ? LEAD_ID : STUDENT_ID);
        user.setUsername(username);
        user.setEmail(username + "@uet.edu.vn");
        user.addRole(new Role(roleName, roleName));
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(username, null, List.of())
        );
        when(userRepository.findByUsername(username)).thenReturn(Optional.of(user));
        return user;
    }

    private User user(Long id) {
        User user = new User();
        user.setId(id);
        return user;
    }

    private ProjectEntity project(Long id, ProjectStatus status, User lead) {
        ProjectEntity project = ProjectEntity.builder()
                .manager(lead)
                .title("Face Recognition")
                .status(status)
                .build();
        project.setId(id);
        return project;
    }

    private MilestoneEntity milestone(Long id, ProjectEntity project) {
        MilestoneEntity milestone = MilestoneEntity.builder()
                .project(project)
                .title("Milestone detail")
                .status(MilestoneStatus.IN_PROGRESS)
                .progressPercent(40)
                .build();
        milestone.setId(id);
        return milestone;
    }

    private User student(Long id) {
        User student = new User();
        student.setId(id);
        student.setFullName("Student Twelve");
        student.setEmail("student12@uet.edu.vn");
        student.addRole(new Role("STUDENT", "STUDENT"));
        return student;
    }

    private UpdateMilestoneRequest updateRequest(Long assignedStudentId) {
        UpdateMilestoneRequest request = new UpdateMilestoneRequest();
        request.setTitle("Prototype integration");
        request.setDescription("Hoàn thiện bản tích hợp thử nghiệm.");
        request.setAssignedToStudentId(assignedStudentId);
        request.setDeadline(LocalDate.of(2026, 7, 10));
        request.setStatus(MilestoneStatus.IN_PROGRESS);
        request.setProgressPercent(40);
        request.setEvidenceUrl("https://github.com/uet/prototype");
        request.setManagerComment("Bổ sung kết quả thử nghiệm.");
        return request;
    }

    private CreateMilestoneRequest request(Long projectId) {
        CreateMilestoneRequest request = new CreateMilestoneRequest();
        request.setProjectId(projectId);
        request.setTitle("Khảo sát mô hình nhận diện khuôn mặt");
        request.setDescription("Tìm hiểu FaceNet, ArcFace và các mô hình liên quan.");
        request.setDeadline(LocalDate.of(2026, 6, 10));
        request.setStatus(MilestoneStatus.NOT_STARTED);
        request.setProgressPercent(0);
        return request;
    }

    @Test
    void getMyMilestonesInGroup_successForStudentMember() {
        User student = authenticate("student", "STUDENT");
        ProjectEntity project = project(10L, ProjectStatus.ONGOING, user(OTHER_LEAD_ID));
        GroupEntity group = GroupEntity.builder().project(project).build();
        group.setId(26L);

        MilestoneEntity milestone = MilestoneEntity.builder()
                .project(project)
                .group(group)
                .title("Mốc 1")
                .deadline(LocalDate.of(2026, 6, 10))
                .status(MilestoneStatus.IN_PROGRESS)
                .progressPercent(35)
                .build();
        milestone.setId(20L);

        when(groupRepository.findByIdAndDeletedFalseAndActiveTrue(26L)).thenReturn(Optional.of(group));
        when(groupMemberRepository.existsByGroupIdAndUserIdAndActiveTrueAndDeletedFalse(26L, student.getId()))
                .thenReturn(true);
        when(milestoneRepository.findByGroupIdAndDeletedFalseAndActiveTrueOrderByDeadlineAscCreatedAtAsc(26L))
                .thenReturn(List.of(milestone));

        // Mock isMemberMilestone checks
        when(taskRepository.existsByMilestoneIdAndAssigneeIdAndDeletedFalseAndActiveTrue(20L, student.getId()))
                .thenReturn(true);

        when(taskRepository.countByMilestoneIdAndAssigneeId(20L, student.getId())).thenReturn(2);
        when(taskRepository.countDoneByMilestoneIdAndAssigneeId(20L, student.getId())).thenReturn(1);

        List<MilestoneResponse> result = milestoneService.getMyMilestonesInGroup(26L);

        assertEquals(1, result.size());
        assertEquals("Mốc 1", result.get(0).getTitle());
        assertEquals(2, result.get(0).getMyTaskCount());
        assertEquals(1, result.get(0).getMyCompletedTaskCount());
    }

    @Test
    void getMyMilestonesInGroup_throwsAccessDeniedForOutsideStudent() {
        User student = authenticate("student", "STUDENT");
        ProjectEntity project = project(10L, ProjectStatus.ONGOING, user(OTHER_LEAD_ID));
        GroupEntity group = GroupEntity.builder().project(project).build();
        group.setId(26L);

        when(groupRepository.findByIdAndDeletedFalseAndActiveTrue(26L)).thenReturn(Optional.of(group));
        when(groupMemberRepository.existsByGroupIdAndUserIdAndActiveTrueAndDeletedFalse(26L, student.getId()))
                .thenReturn(false);

        assertThrows(AccessDeniedException.class, () -> milestoneService.getMyMilestonesInGroup(26L));
    }

    @Test
    void getMyMilestonesInGroup_throwsAccessDeniedForProjectLeadWithoutStudentRole() {
        User lead = authenticate("lead", "PROJECT_LEAD");
        ProjectEntity project = project(10L, ProjectStatus.ONGOING, lead);
        GroupEntity group = GroupEntity.builder().project(project).build();
        group.setId(26L);

        when(groupRepository.findByIdAndDeletedFalseAndActiveTrue(26L)).thenReturn(Optional.of(group));

        assertThrows(AccessDeniedException.class, () -> milestoneService.getMyMilestonesInGroup(26L));
    }
}
