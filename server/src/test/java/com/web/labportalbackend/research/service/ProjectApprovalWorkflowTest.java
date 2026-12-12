package com.web.labportalbackend.research.service;

import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.RoleRepository;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.common.enums.LabStatus;
import com.web.labportalbackend.common.enums.UserStatus;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.repository.LaboratoryRepository;
import com.web.labportalbackend.research.dto.request.CreateResearchProjectRequest;
import com.web.labportalbackend.research.dto.request.RejectProjectRequest;
import com.web.labportalbackend.research.dto.response.ProjectCatalogResponse;
import com.web.labportalbackend.research.dto.response.ProjectResponse;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.enums.ProjectApprovalStatus;
import com.web.labportalbackend.research.enums.ProjectMemberSource;
import com.web.labportalbackend.research.enums.ProjectStatus;
import com.web.labportalbackend.research.repository.ProjectRepository;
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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Project creation, approval, rejection, re-approval and visibility (spec Phan-quyen-Lab-Portal.md, mục 4.1). */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class ProjectApprovalWorkflowTest {

    @Autowired
    private ProjectService projectService;
    @Autowired
    private ProjectGovernanceService governanceService;
    @Autowired
    private ProjectRepository projectRepository;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private RoleRepository roleRepository;
    @Autowired
    private LaboratoryRepository laboratoryRepository;
    @Autowired
    private ProjectMembershipService projectMembershipService;

    private User approver;
    private User lead;
    private User admin;
    private User stranger;
    private User member;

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

        approver = saveUser("approver", "STUDENT", "PROJECT_APPROVER");
        lead = saveUser("lead", "STUDENT", "PROJECT_LEAD");
        admin = saveUser("admin", "ADMIN");
        stranger = saveUser("stranger", "STUDENT");
        member = saveUser("member", "STUDENT");
    }

    @AfterEach
    void clearSecurity() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void projectLead_createsADraftThatHeLeads() {
        actAs(lead);

        ProjectResponse created = projectService.createResearchProject(request("Smart campus"));

        assertEquals(ProjectApprovalStatus.DRAFT, created.getApprovalStatus());
        assertEquals(ProjectStatus.DRAFT, created.getStatus());
        assertEquals(lead.getId(), created.getManagerId());
        assertNull(created.getSecretaryId());
    }

    @Test
    void projectLeadOne_createsAnAlreadyApprovedProject() {
        actAs(approver);

        ProjectResponse created = projectService.createResearchProject(request("Lab roadmap"));

        assertEquals(ProjectApprovalStatus.APPROVED, created.getApprovalStatus());
        assertEquals(ProjectStatus.PLANNED, created.getStatus());
        assertNotNull(projectRepository.findById(created.getId()).orElseThrow().getApprovedAt());
    }

    @Test
    void userWithoutProjectLeadRole_cannotCreateProjects() {
        actAs(stranger);

        assertThrows(AccessDeniedException.class, () -> projectService.createResearchProject(request("No rights")));
    }

    @Test
    void newProjectCannotStartWithALifecycleStatusOtherThanDraft() {
        actAs(lead);
        CreateResearchProjectRequest request = request("Wrong start");
        request.setStatus(ProjectStatus.ONGOING);

        assertThrows(IllegalArgumentException.class, () -> projectService.createResearchProject(request));
    }

    @Test
    void submit_movesADraftToPending_andOnlyTheLeadMaySubmit() {
        actAs(lead);
        Long id = projectService.createResearchProject(request("Submit me")).getId();

        actAs(stranger);
        assertThrows(AccessDeniedException.class, () -> projectService.submit(id));

        actAs(lead);
        ProjectResponse submitted = projectService.submit(id);
        assertEquals(ProjectApprovalStatus.PENDING, submitted.getApprovalStatus());
        assertNotNull(submitted.getSubmittedAt());
        assertThrows(IllegalArgumentException.class, () -> projectService.submit(id));
    }

    @Test
    void secretary_cannotSubmitTheProject() {
        actAs(lead);
        Long id = projectService.createResearchProject(request("Secretary cannot submit")).getId();
        makeSecretary(id, member);

        actAs(member);

        assertThrows(AccessDeniedException.class, () -> projectService.submit(id));
    }

    @Test
    void approve_requiresProjectLeadOne_andMovesPendingToApproved() {
        Long id = submittedProject("Approve me");

        actAs(lead);
        assertThrows(AccessDeniedException.class, () -> projectService.approve(id));

        actAs(approver);
        ProjectResponse approved = projectService.approve(id);
        assertEquals(ProjectApprovalStatus.APPROVED, approved.getApprovalStatus());
        assertEquals(ProjectStatus.PLANNED, approved.getStatus());
        assertNotNull(projectRepository.findById(id).orElseThrow().getApprovedAt());
        assertThrows(IllegalArgumentException.class, () -> projectService.approve(id));
    }

    @Test
    void labHead_approvesAndRejectsLikeTheSeniorManager_butAPlainAdminCannot() {
        User labHead = saveUser("lab_head", "ADMIN", "LAB_HEAD");
        Long toApprove = submittedProject("Approved by the Lab Head");
        Long toReject = submittedProject("Rejected by the Lab Head");

        actAs(admin);
        assertThrows(AccessDeniedException.class, () -> projectService.approve(toApprove));

        actAs(labHead);
        assertEquals(ProjectApprovalStatus.APPROVED, projectService.approve(toApprove).getApprovalStatus());
        RejectProjectRequest reason = new RejectProjectRequest();
        reason.setReason("Chưa rõ mục tiêu");
        assertEquals(ProjectApprovalStatus.REJECTED, projectService.reject(toReject, reason).getApprovalStatus());
    }

    @Test
    void labHead_createsAnAlreadyApprovedProject() {
        actAs(saveUser("lab_head_creator", "ADMIN", "LAB_HEAD"));

        ProjectResponse created = projectService.createResearchProject(request("Lab Head roadmap"));

        assertEquals(ProjectApprovalStatus.APPROVED, created.getApprovalStatus());
        assertEquals(ProjectStatus.PLANNED, created.getStatus());
    }

    @Test
    void reject_storesTheReason_andTheLeadMayEditAndSubmitAgain() {
        Long id = submittedProject("Reject me");

        actAs(approver);
        RejectProjectRequest reject = new RejectProjectRequest();
        reject.setReason("  Missing objectives  ");
        ProjectResponse rejected = projectService.reject(id, reject);
        assertEquals(ProjectApprovalStatus.REJECTED, rejected.getApprovalStatus());
        assertEquals("Missing objectives", rejected.getRejectionReason());

        actAs(lead);
        CreateResearchProjectRequest fix = request("Reject me");
        fix.setObjective("Clear objectives");
        projectService.updateResearchProject(id, fix);
        ProjectResponse resubmitted = projectService.submit(id);

        assertEquals(ProjectApprovalStatus.PENDING, resubmitted.getApprovalStatus());
        assertNull(resubmitted.getRejectionReason());
    }

    @Test
    void editingTheContentOfAnApprovedProject_sendsItBackToApproval() {
        Long id = approvedProject("Approved once");

        actAs(lead);
        CreateResearchProjectRequest edit = request("Approved once");
        edit.setDescription("A new description");
        ProjectResponse updated = projectService.updateResearchProject(id, edit);

        assertEquals(ProjectApprovalStatus.PENDING, updated.getApprovalStatus());
        assertNotNull(projectRepository.findById(id).orElseThrow().getApprovedAt(),
                "membership must survive the new approval round");
    }

    @Test
    void changingOnlyTheLifecycleStatusOfAnApprovedProject_doesNotNeedApprovalAgain() {
        Long id = approvedProject("Lifecycle");

        actAs(lead);
        CreateResearchProjectRequest edit = request("Lifecycle");
        edit.setStatus(ProjectStatus.ONGOING);
        ProjectResponse updated = projectService.updateResearchProject(id, edit);

        assertEquals(ProjectApprovalStatus.APPROVED, updated.getApprovalStatus());
        assertEquals(ProjectStatus.ONGOING, updated.getStatus());
    }

    @Test
    void lifecycleStatusCannotChangeBeforeTheFirstApproval() {
        actAs(lead);
        Long id = projectService.createResearchProject(request("Too early")).getId();
        CreateResearchProjectRequest edit = request("Too early");
        edit.setStatus(ProjectStatus.ONGOING);

        assertThrows(IllegalArgumentException.class, () -> projectService.updateResearchProject(id, edit));
    }

    @Test
    void editingAnApprovedProjectOfProjectLeadOne_keepsItApproved() {
        actAs(approver);
        Long id = projectService.createResearchProject(request("Own project")).getId();
        CreateResearchProjectRequest edit = request("Own project");
        edit.setDescription("Changed by the approver");

        ProjectResponse updated = projectService.updateResearchProject(id, edit);

        assertEquals(ProjectApprovalStatus.APPROVED, updated.getApprovalStatus());
    }

    @Test
    void visibility_followsTheRoleOfTheCurrentUser() {
        actAs(lead);
        Long draft = projectService.createResearchProject(request("Lead draft")).getId();
        Long approved = approvedProject("Approved for members");
        governanceService.assignMember(approved, member.getId());

        actAs(admin);
        // Other test classes may have committed projects, so assert on ids rather than totals.
        List<Long> adminSees = projectService.getVisibleProjects().stream().map(ProjectResponse::getId).toList();
        assertTrue(adminSees.containsAll(List.of(draft, approved)));

        actAs(lead);
        List<Long> leadSees = projectService.getVisibleProjects().stream().map(ProjectResponse::getId).toList();
        assertEquals(2, leadSees.size());
        assertTrue(leadSees.containsAll(List.of(draft, approved)));

        actAs(member);
        List<Long> memberSees = projectService.getVisibleProjects().stream().map(ProjectResponse::getId).toList();
        assertEquals(List.of(approved), memberSees);

        actAs(stranger);
        assertTrue(projectService.getVisibleProjects().isEmpty());
        assertThrows(AccessDeniedException.class, () -> projectService.getDetail(draft));
    }

    @Test
    void approver_seesProjectsWaitingForReview_butNotOthersDrafts() {
        actAs(lead);
        Long draft = projectService.createResearchProject(request("Draft")).getId();
        Long pending = submittedProject("Pending");

        actAs(approver);
        List<Long> visible = projectService.getVisibleProjects().stream().map(ProjectResponse::getId).toList();

        assertTrue(visible.contains(pending));
        assertFalse(visible.contains(draft));
    }

    @Test
    void catalog_listsOnlyApprovedProjects_toAnySignedInUser() {
        Long approved = approvedProject("Open for applications");
        submittedProject("Still waiting");

        actAs(stranger);
        List<ProjectCatalogResponse> catalog = projectService.getCatalog();

        assertEquals(1, catalog.size());
        assertEquals(approved, catalog.get(0).getId());
    }

    private Long submittedProject(String title) {
        actAs(lead);
        Long id = projectService.createResearchProject(request(title)).getId();
        projectService.submit(id);
        return id;
    }

    private Long approvedProject(String title) {
        Long id = submittedProject(title);
        actAs(approver);
        projectService.approve(id);
        return id;
    }

    private void makeSecretary(Long projectId, User secretary) {
        ProjectEntity project = projectRepository.findById(projectId).orElseThrow();
        project.setApprovedAt(java.time.Instant.now());
        project.setApprovalStatus(ProjectApprovalStatus.APPROVED);
        projectMembershipService.ensureMember(project, secretary, ProjectMemberSource.ADMIN_ASSIGNMENT, null);
        project.setSecretary(secretary);
        projectRepository.saveAndFlush(project);
    }

    private CreateResearchProjectRequest request(String title) {
        CreateResearchProjectRequest request = new CreateResearchProjectRequest();
        request.setTitle(title);
        request.setDescription("Description");
        return request;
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
