package com.web.labportalbackend.research.service;

import com.web.labportalbackend.auth.dto.AssignRoleHolderRequest;
import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.RoleRepository;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.service.SystemRoleService;
import com.web.labportalbackend.common.enums.LabStatus;
import com.web.labportalbackend.common.enums.UserStatus;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.repository.LaboratoryRepository;
import com.web.labportalbackend.research.dto.request.CreateGroupRequest;
import com.web.labportalbackend.research.dto.request.CreateResearchProjectRequest;
import com.web.labportalbackend.research.dto.response.GroupResponse;
import com.web.labportalbackend.research.dto.response.ProjectMemberResponse;
import com.web.labportalbackend.research.entity.GroupEntity;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.entity.TaskEntity;
import com.web.labportalbackend.research.enums.GroupRole;
import com.web.labportalbackend.research.enums.TaskStatus;
import com.web.labportalbackend.research.repository.GroupMemberRepository;
import com.web.labportalbackend.research.repository.GroupRepository;
import com.web.labportalbackend.research.repository.ProjectMemberRepository;
import com.web.labportalbackend.research.repository.ProjectRepository;
import com.web.labportalbackend.research.repository.TaskRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Admin operations on leads, secretaries and members, and the successor rules inside groups. */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class ProjectGovernanceIntegrationTest {

    @Autowired
    private ProjectService projectService;
    @Autowired
    private ProjectGovernanceService governanceService;
    @Autowired
    private GroupService groupService;
    @Autowired
    private SystemRoleService systemRoleService;
    @Autowired
    private ProjectRepository projectRepository;
    @Autowired
    private ProjectMemberRepository projectMemberRepository;
    @Autowired
    private GroupRepository groupRepository;
    @Autowired
    private GroupMemberRepository groupMemberRepository;
    @Autowired
    private TaskRepository taskRepository;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private RoleRepository roleRepository;
    @Autowired
    private LaboratoryRepository laboratoryRepository;
    @Autowired
    private EntityManager entityManager;

    private User admin;
    private User approver;
    private User lead;
    private User secondLead;
    private User alice;
    private User bob;
    private User carol;
    private Long projectId;

    @BeforeEach
    void setUp() {
        // Other test classes commit rows into the shared in-memory database, so reuse the laboratory when present.
        if (laboratoryRepository.findFirstByDeletedFalseOrderByIdAsc().isEmpty()) {
            Laboratory lab = new Laboratory();
            lab.setLabName("ALELA Network");
            lab.setLocation("Campus");
            lab.setCapacity(10);
            lab.setStatus(LabStatus.AVAILABLE);
            laboratoryRepository.saveAndFlush(lab);
        }

        admin = saveUser("admin", "ADMIN");
        approver = saveUser("approver", "STUDENT", "PROJECT_APPROVER", "LAB_HEAD");
        lead = saveUser("lead", "STUDENT", "PROJECT_LEAD");
        secondLead = saveUser("lead2", "STUDENT");
        alice = saveUser("alice", "STUDENT");
        bob = saveUser("bob", "STUDENT");
        carol = saveUser("carol", "STUDENT");

        actAs(lead);
        CreateResearchProjectRequest request = new CreateResearchProjectRequest();
        request.setTitle("Governed project");
        projectId = projectService.createResearchProject(request).getId();
        projectService.submit(projectId);
        actAs(approver);
        projectService.approve(projectId);
        actAs(admin);
    }

    @AfterEach
    void clearSecurity() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void assignMember_putsAUserIntoAnApprovedProject_andMakesThemAMember() {
        ProjectMemberResponse member = governanceService.assignMember(projectId, alice.getId());

        assertEquals(alice.getId(), member.getUserId());
        assertTrue(projectRepository.isMemberOfAnyApprovedProject(alice.getId()));
        assertFalse(projectRepository.isMemberOfAnyApprovedProject(bob.getId()));
        assertEquals(1, governanceService.listMembers(projectId).size());
    }

    @Test
    void assignMember_isIdempotent_andRejectsUnapprovedProjectsAndTheLead() {
        governanceService.assignMember(projectId, alice.getId());
        governanceService.assignMember(projectId, alice.getId());
        assertEquals(1, governanceService.listMembers(projectId).size());

        assertThrows(IllegalArgumentException.class, () -> governanceService.assignMember(projectId, lead.getId()));

        actAs(lead);
        CreateResearchProjectRequest request = new CreateResearchProjectRequest();
        request.setTitle("Never approved");
        Long draft = projectService.createResearchProject(request).getId();
        actAs(admin);
        assertThrows(IllegalStateException.class, () -> governanceService.assignMember(draft, bob.getId()));
    }

    @Test
    void setSecretary_requiresAMember_allowsClearing_andRejectsTheLead() {
        assertThrows(IllegalArgumentException.class, () -> governanceService.setSecretary(projectId, alice.getId()));

        governanceService.assignMember(projectId, alice.getId());
        assertEquals(alice.getId(), governanceService.setSecretary(projectId, alice.getId()).getSecretaryId());

        assertNull(governanceService.setSecretary(projectId, null).getSecretaryId());
        assertThrows(IllegalArgumentException.class, () -> governanceService.setSecretary(projectId, lead.getId()));
    }

    @Test
    void replaceLead_movesTheProject_grantsTheRole_andKeepsTheOldLeadAsAMember() {
        governanceService.replaceLead(projectId, secondLead.getId());

        ProjectEntity project = projectRepository.findById(projectId).orElseThrow();
        assertEquals(secondLead.getId(), project.getManager().getId());
        assertTrue(userRepository.findById(secondLead.getId()).orElseThrow().hasRole("PROJECT_LEAD"));
        assertTrue(projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(
                projectId, lead.getId()));
        assertThrows(IllegalArgumentException.class, () -> governanceService.replaceLead(projectId, secondLead.getId()));
    }

    @Test
    void replaceLead_clearsTheSecretaryWhoBecomesTheLead() {
        governanceService.assignMember(projectId, alice.getId());
        governanceService.setSecretary(projectId, alice.getId());

        governanceService.replaceLead(projectId, alice.getId());

        ProjectEntity project = projectRepository.findById(projectId).orElseThrow();
        assertEquals(alice.getId(), project.getManager().getId());
        assertNull(project.getSecretary());
    }

    @Test
    void revokeProjectLead_movesTheRoleAndEveryProjectToTheSuccessor() {
        governanceService.revokeProjectLead(lead.getId(), secondLead.getId());

        assertFalse(userRepository.findById(lead.getId()).orElseThrow().hasRole("PROJECT_LEAD"));
        assertTrue(userRepository.findById(secondLead.getId()).orElseThrow().hasRole("PROJECT_LEAD"));
        assertEquals(secondLead.getId(), projectRepository.findById(projectId).orElseThrow().getManager().getId());
        assertThrows(IllegalArgumentException.class, () -> governanceService.revokeProjectLead(lead.getId(), null));
        assertThrows(IllegalArgumentException.class,
                () -> governanceService.revokeProjectLead(secondLead.getId(), secondLead.getId()));
    }

    @Test
    void vacateProjectLead_leavesLiveProjectsWithoutALead_andDeletesDrafts() {
        actAs(lead);
        CreateResearchProjectRequest request = new CreateResearchProjectRequest();
        request.setTitle("Unsubmitted draft");
        Long draft = projectService.createResearchProject(request).getId();
        actAs(admin);

        governanceService.vacateProjectLead(lead.getId());

        assertFalse(userRepository.findById(lead.getId()).orElseThrow().hasRole("PROJECT_LEAD"));
        assertNull(projectRepository.findById(projectId).orElseThrow().getManager());
        assertTrue(projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(projectId, lead.getId()),
                "the previous lead keeps access to the work as a member");
        assertTrue(projectRepository.findById(draft).orElseThrow().getDeleted());

        governanceService.replaceLead(projectId, secondLead.getId());
        assertEquals(secondLead.getId(), projectRepository.findById(projectId).orElseThrow().getManager().getId());
    }

    @Test
    void vacateProjectApprover_leavesTheirOwnProjectsWithoutALead() {
        actAs(approver);
        CreateResearchProjectRequest request = new CreateResearchProjectRequest();
        request.setTitle("Created by the approver");
        Long ownProject = projectService.createResearchProject(request).getId();

        systemRoleService.vacateProjectApprover(approver.getId());

        assertNull(projectRepository.findById(ownProject).orElseThrow().getManager());
        assertEquals(lead.getId(), projectRepository.findById(projectId).orElseThrow().getManager().getId());
        assertTrue(projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(
                ownProject, approver.getId()));
    }

    @Test
    void anAdminCreatesAProjectAsItsLead_andItStillNeedsApproval() {
        var created = projectService.createResearchProject(titled("Admin led project"));

        assertEquals(admin.getId(), created.getManagerId());
        assertEquals("DRAFT", created.getApprovalStatus().name());
        assertTrue(userRepository.findById(admin.getId()).orElseThrow().hasRole("PROJECT_LEAD"));
        projectService.submit(created.getId());
        actAs(approver);
        assertEquals("APPROVED", projectService.approve(created.getId()).getApprovalStatus().name());
    }

    @Test
    void aMemberWithoutAManagerRoleCannotCreateProjects() {
        actAs(alice);
        assertThrows(AccessDeniedException.class, () -> projectService.createResearchProject(titled("Not allowed")));
    }

    private CreateResearchProjectRequest titled(String title) {
        CreateResearchProjectRequest request = new CreateResearchProjectRequest();
        request.setTitle(title);
        return request;
    }

    @Test
    void aProjectLedByTheSeniorManagerNeedsNoApproval_atCreationNorAfterEdits() {
        actAs(approver);
        CreateResearchProjectRequest request = new CreateResearchProjectRequest();
        request.setTitle("Senior led project");
        var created = projectService.createResearchProject(request);

        assertEquals("APPROVED", created.getApprovalStatus().name());

        request.setTitle("Senior led project, revised");
        request.setDescription("Changed content that would send another manager's project back to approval.");
        var edited = projectService.updateResearchProject(created.getId(), request);

        assertEquals("APPROVED", edited.getApprovalStatus().name());
        assertThrows(IllegalArgumentException.class, () -> projectService.submit(created.getId()));
    }

    @Test
    void grantProjectLead_rejectsADuplicateGrant() {
        governanceService.grantProjectLead(alice.getId());

        assertTrue(userRepository.findById(alice.getId()).orElseThrow().hasRole("PROJECT_LEAD"));
        assertFalse(userRepository.findById(alice.getId()).orElseThrow().hasRole("FACILITY_MANAGER"),
                "facilities are a separate line: leading projects never grants the facility role");
        assertThrows(IllegalArgumentException.class, () -> governanceService.grantProjectLead(alice.getId()));
    }

    @Test
    void replacingProjectLeadOne_movesTheProjectsTheOldApproverCreated() {
        User newApprover = saveUser("new_approver", "STUDENT");
        actAs(approver);
        CreateResearchProjectRequest request = new CreateResearchProjectRequest();
        request.setTitle("Created by the approver");
        Long ownProject = projectService.createResearchProject(request).getId();

        AssignRoleHolderRequest holder = new AssignRoleHolderRequest();
        holder.setUserId(newApprover.getId());
        systemRoleService.assignProjectApprover(holder);

        assertEquals(newApprover.getId(), projectRepository.findById(ownProject).orElseThrow().getManager().getId());
        assertEquals(lead.getId(), projectRepository.findById(projectId).orElseThrow().getManager().getId(),
                "projects created by other leads must stay with their lead");
        assertTrue(projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(
                ownProject, approver.getId()));
    }

    @Test
    void groups_areCreatedByTheLeadFromProjectMembersOnly() {
        governanceService.assignMember(projectId, alice.getId());
        governanceService.assignMember(projectId, bob.getId());

        actAs(lead);
        GroupResponse group = groupService.createGroup(groupRequest(alice, List.of(alice, bob)));
        assertEquals(2, group.getMemberCount());

        assertThrows(AccessDeniedException.class,
                () -> groupService.createGroup(groupRequest(alice, List.of(alice, carol))));
        actAs(alice);
        assertThrows(AccessDeniedException.class,
                () -> groupService.createGroup(groupRequest(alice, List.of(alice, bob))));
    }

    @Test
    void replaceLeader_demotesThePreviousLeaderToMember() {
        Long groupId = groupWithLeaderAliceAndMemberBob();

        actAs(lead);
        GroupResponse replaced = groupService.replaceLeader(groupId, bob.getId());

        assertEquals(bob.getId(), replaced.getLeaderId());
        assertEquals(GroupRole.LEADER, groupMemberRepository.findActiveRoleByGroupIdAndUserId(groupId, bob.getId()).orElseThrow());
        assertEquals(GroupRole.MEMBER, groupMemberRepository.findActiveRoleByGroupIdAndUserId(groupId, alice.getId()).orElseThrow());
        assertThrows(IllegalArgumentException.class, () -> groupService.replaceLeader(groupId, bob.getId()));
    }

    @Test
    void removeMember_requiresASuccessorWhoInheritsTheRoleAndTheOpenTasks() {
        Long groupId = groupWithLeaderAliceAndMemberBob();
        governanceService.assignMember(projectId, carol.getId());
        TaskEntity open = taskRepository.save(task(groupId, alice.getId(), TaskStatus.IN_PROGRESS));
        TaskEntity done = taskRepository.save(task(groupId, alice.getId(), TaskStatus.DONE));

        actAs(lead);
        assertThrows(IllegalArgumentException.class, () -> groupService.removeMember(groupId, alice.getId(), null));
        assertThrows(IllegalArgumentException.class,
                () -> groupService.removeMember(groupId, alice.getId(), alice.getId()));
        GroupResponse after = groupService.removeMember(groupId, alice.getId(), carol.getId());
        entityManager.clear();

        assertEquals(carol.getId(), after.getLeaderId());
        assertEquals(GroupRole.LEADER, groupMemberRepository.findActiveRoleByGroupIdAndUserId(groupId, carol.getId()).orElseThrow());
        assertTrue(groupMemberRepository.findActiveRoleByGroupIdAndUserId(groupId, alice.getId()).isEmpty());
        assertEquals(carol.getId(), taskRepository.findById(open.getId()).orElseThrow().getAssigneeId());
        assertEquals(alice.getId(), taskRepository.findById(done.getId()).orElseThrow().getAssigneeId(),
                "finished work stays attributed to the person who did it");
    }

    @Test
    void removeMember_rejectsASuccessorWhoIsNotAProjectMember() {
        Long groupId = groupWithLeaderAliceAndMemberBob();

        actAs(lead);

        assertThrows(AccessDeniedException.class, () -> groupService.removeMember(groupId, bob.getId(), carol.getId()));
        assertTrue(groupMemberRepository.findActiveRoleByGroupIdAndUserId(groupId, bob.getId()).isPresent());
    }

    private Long groupWithLeaderAliceAndMemberBob() {
        governanceService.assignMember(projectId, alice.getId());
        governanceService.assignMember(projectId, bob.getId());
        actAs(lead);
        Long groupId = groupService.createGroup(groupRequest(alice, List.of(alice, bob))).getId();
        entityManager.flush();
        GroupEntity group = groupRepository.findById(groupId).orElseThrow();
        assertEquals(alice.getId(), group.getLeader().getId());
        actAs(admin);
        return groupId;
    }

    private CreateGroupRequest groupRequest(User leader, List<User> members) {
        CreateGroupRequest request = new CreateGroupRequest();
        request.setProjectId(projectId);
        request.setName("Research group");
        request.setLeaderStudentId(leader.getId());
        request.setMemberIds(members.stream().map(User::getId).toList());
        return request;
    }

    private TaskEntity task(Long groupId, Long assigneeId, TaskStatus status) {
        return TaskEntity.builder()
                .projectId(projectId)
                .groupId(groupId)
                .assigneeId(assigneeId)
                .title("Task " + status)
                .status(status)
                .build();
    }

    private void actAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(user.getUsername(), null, List.of()));
    }

    private User saveUser(String username, String... roleNames) {
        User user = new User();
        String unique = username + "-" + java.util.UUID.randomUUID().toString().substring(0, 8);
        user.setUsername(unique);
        user.setEmail(unique + "@test.com");
        user.setPassword("password123");
        user.setFullName(username);
        user.setStatus(UserStatus.ACTIVE);
        user.setRoles(new HashSet<>());
        for (String roleName : roleNames) {
            Role role = roleRepository.findByName(roleName)
                    .orElseGet(() -> roleRepository.save(new Role(roleName, roleName)));
            user.addRole(role);
        }
        return userRepository.saveAndFlush(user);
    }
}
