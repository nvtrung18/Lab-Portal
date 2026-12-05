package com.web.labportalbackend.lab.service;

import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.RoleRepository;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.common.enums.ApplicationStatus;
import com.web.labportalbackend.common.enums.LabStatus;
import com.web.labportalbackend.common.enums.UserStatus;
import com.web.labportalbackend.common.exception.ApplicationAlreadyReviewedException;
import com.web.labportalbackend.common.exception.DuplicateApplicationException;
import com.web.labportalbackend.lab.dto.response.ApplicationResponseDTO;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.repository.LaboratoryRepository;
import com.web.labportalbackend.lab.repository.MembershipRepository;
import com.web.labportalbackend.research.dto.request.CreateResearchProjectRequest;
import com.web.labportalbackend.research.repository.ProjectRepository;
import com.web.labportalbackend.research.service.ProjectGovernanceService;
import com.web.labportalbackend.research.service.ProjectService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.domain.PageRequest;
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

/** Guests and members apply to approved projects; only the lead of a project decides. */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class ProjectApplicationServiceTest {

    private static final String CV_URL = "https://example.com/cv.pdf";

    @Autowired
    private ApplicationService applicationService;
    @Autowired
    private ProjectService projectService;
    @Autowired
    private ProjectGovernanceService governanceService;
    @Autowired
    private ProjectRepository projectRepository;
    @Autowired
    private MembershipRepository membershipRepository;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private RoleRepository roleRepository;
    @Autowired
    private LaboratoryRepository laboratoryRepository;

    private User approver;
    private User lead;
    private User otherLead;
    private User admin;
    private User guest;
    private User member;
    private Long projectId;
    private Long otherProjectId;

    @BeforeEach
    void setUp() {
        laboratoryRepository.deleteAll();
        Laboratory lab = new Laboratory();
        lab.setLabName("ALELA Network");
        lab.setLocation("Campus");
        lab.setCapacity(10);
        lab.setStatus(LabStatus.AVAILABLE);
        laboratoryRepository.saveAndFlush(lab);

        approver = saveUser("approver", "STUDENT", "PROJECT_APPROVER");
        lead = saveUser("lead", "STUDENT", "PROJECT_LEAD");
        otherLead = saveUser("lead2", "STUDENT", "PROJECT_LEAD");
        admin = saveUser("admin", "ADMIN");
        guest = saveUser("guest", "STUDENT");
        member = saveUser("member", "STUDENT");

        projectId = approvedProject(lead, "Project one");
        otherProjectId = approvedProject(otherLead, "Project two");
        actAs(admin);
        governanceService.assignMember(projectId, member.getId());
    }

    @AfterEach
    void clearSecurity() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void aGuestAppliesToAnApprovedProject() {
        actAs(guest);

        ApplicationResponseDTO application = applicationService.apply(projectId, guest.getId(), CV_URL, null);

        assertEquals(ApplicationStatus.PENDING, application.getStatus());
        assertEquals(projectId, application.getProjectId());
        assertEquals("Project one", application.getProjectTitle());
    }

    @Test
    void managersAndAdminsNeitherApplyToNorBrowseEachOthersProjects() {
        for (User manager : List.of(lead, otherLead, approver, admin)) {
            actAs(manager);
            assertThrows(AccessDeniedException.class,
                    () -> applicationService.apply(projectId, manager.getId(), CV_URL, null));
            assertTrue(projectService.getCatalog().isEmpty(), "managers do not browse the apply catalog");
        }
        actAs(guest);
        assertEquals(2, projectService.getCatalog().size());
    }

    @Test
    void anApplicationNeedsAnApprovedProjectAndACv() {
        actAs(lead);
        CreateResearchProjectRequest request = new CreateResearchProjectRequest();
        request.setTitle("Draft only");
        Long draft = projectService.createResearchProject(request).getId();

        actAs(guest);
        assertThrows(IllegalArgumentException.class, () -> applicationService.apply(draft, guest.getId(), CV_URL, null));
        assertThrows(IllegalArgumentException.class, () -> applicationService.apply(projectId, guest.getId(), null, null));
    }

    @Test
    void aSecondPendingApplicationToTheSameProjectIsRejected() {
        actAs(guest);
        applicationService.apply(projectId, guest.getId(), CV_URL, null);

        assertThrows(DuplicateApplicationException.class,
                () -> applicationService.apply(projectId, guest.getId(), CV_URL, null));
    }

    @Test
    void aMemberCannotApplyToTheirOwnProjectButMayApplyToAnotherOne() {
        actAs(member);

        assertThrows(DuplicateApplicationException.class,
                () -> applicationService.apply(projectId, member.getId(), CV_URL, null));
        assertEquals(otherProjectId, applicationService.apply(otherProjectId, member.getId(), CV_URL, null).getProjectId());
    }

    @Test
    void approving_turnsTheGuestIntoAMember() {
        actAs(guest);
        Long applicationId = applicationService.apply(projectId, guest.getId(), CV_URL, null).getId();
        assertFalse(projectRepository.isMemberOfAnyApprovedProject(guest.getId()));
        assertFalse(membershipRepository.existsByUserIdAndActiveTrueAndDeletedFalse(guest.getId()));

        actAs(lead);
        ApplicationResponseDTO reviewed = applicationService.review(applicationId, ApplicationStatus.APPROVED, null);

        assertEquals(ApplicationStatus.APPROVED, reviewed.getStatus());
        assertTrue(projectRepository.isMemberOfAnyApprovedProject(guest.getId()));
        assertTrue(membershipRepository.existsByUserIdAndActiveTrueAndDeletedFalse(guest.getId()));
        assertThrows(ApplicationAlreadyReviewedException.class,
                () -> applicationService.review(applicationId, ApplicationStatus.REJECTED, "late"));
    }

    @Test
    void rejecting_needsAReason_keepsTheUserAGuest_andAllowsApplyingAgain() {
        actAs(guest);
        Long applicationId = applicationService.apply(projectId, guest.getId(), CV_URL, null).getId();

        actAs(lead);
        assertThrows(IllegalArgumentException.class,
                () -> applicationService.review(applicationId, ApplicationStatus.REJECTED, "  "));
        ApplicationResponseDTO rejected = applicationService.review(applicationId, ApplicationStatus.REJECTED, " Not enough experience ");

        assertEquals("Not enough experience", rejected.getRejectionReason());
        assertFalse(projectRepository.isMemberOfAnyApprovedProject(guest.getId()));
        actAs(guest);
        assertEquals(ApplicationStatus.PENDING, applicationService.apply(projectId, guest.getId(), CV_URL, null).getStatus());
    }

    @Test
    void onlyTheLeadOfTheProjectMayReview() {
        actAs(guest);
        Long applicationId = applicationService.apply(projectId, guest.getId(), CV_URL, null).getId();

        for (User outsider : List.of(otherLead, admin, member, guest)) {
            actAs(outsider);
            assertThrows(AccessDeniedException.class,
                    () -> applicationService.review(applicationId, ApplicationStatus.APPROVED, null));
        }
        assertFalse(projectRepository.isMemberOfAnyApprovedProject(guest.getId()));
    }

    @Test
    void theSecretaryCannotReviewApplications() {
        actAs(admin);
        governanceService.setSecretary(projectId, member.getId());
        actAs(guest);
        Long applicationId = applicationService.apply(projectId, guest.getId(), CV_URL, null).getId();

        actAs(member);

        assertThrows(AccessDeniedException.class,
                () -> applicationService.review(applicationId, ApplicationStatus.APPROVED, null));
    }

    @Test
    void applicationsAreVisibleOnlyToTheApplicantAndTheLead() {
        actAs(guest);
        Long applicationId = applicationService.apply(projectId, guest.getId(), CV_URL, null).getId();
        assertEquals(1, applicationService.getApplicationsByUserId(guest.getId(), PageRequest.of(0, 10)).getTotalElements());
        assertThrows(AccessDeniedException.class,
                () -> applicationService.getApplicationsByUserId(member.getId(), PageRequest.of(0, 10)));

        actAs(lead);
        assertEquals(applicationId, applicationService.getApplicationById(applicationId).getId());
        assertEquals(1, applicationService.getApplications(PageRequest.of(0, 10)).getTotalElements());
        assertEquals(1, applicationService.getApplicationsByProjectId(projectId, PageRequest.of(0, 10)).getTotalElements());

        actAs(otherLead);
        assertThrows(AccessDeniedException.class, () -> applicationService.getApplicationById(applicationId));
        assertThrows(AccessDeniedException.class,
                () -> applicationService.getApplicationsByProjectId(projectId, PageRequest.of(0, 10)));
        assertEquals(0, applicationService.getApplications(PageRequest.of(0, 10)).getTotalElements());
        assertNull(applicationService.getApplicationsByUserId(otherLead.getId(), PageRequest.of(0, 1)).stream().findFirst().orElse(null));
    }

    private Long approvedProject(User projectLead, String title) {
        actAs(projectLead);
        CreateResearchProjectRequest request = new CreateResearchProjectRequest();
        request.setTitle(title);
        Long id = projectService.createResearchProject(request).getId();
        projectService.submit(id);
        actAs(approver);
        projectService.approve(id);
        return id;
    }

    private void actAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(user.getUsername(), null, List.of()));
    }

    private User saveUser(String username, String... roleNames) {
        User user = new User();
        user.setUsername(username);
        user.setEmail(username + "@test.com");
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
