package com.web.labportalbackend.research.service;

import com.web.labportalbackend.auth.dto.AssignRoleHolderRequest;
import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.RoleRepository;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.service.SystemRoleService;
import com.web.labportalbackend.common.email.AfterCommitEmailSender;
import com.web.labportalbackend.common.enums.ApplicationStatus;
import com.web.labportalbackend.common.enums.LabStatus;
import com.web.labportalbackend.common.enums.UserStatus;
import com.web.labportalbackend.lab.entity.Application;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.repository.ApplicationRepository;
import com.web.labportalbackend.lab.repository.LaboratoryRepository;
import com.web.labportalbackend.lab.service.ApplicationService;
import com.web.labportalbackend.notification.enums.NotificationEventType;
import com.web.labportalbackend.notification.enums.NotificationTargetModule;
import com.web.labportalbackend.notification.service.NotificationEmitter;
import com.web.labportalbackend.research.dto.request.CreateResearchProjectRequest;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.repository.ProjectMemberRepository;
import com.web.labportalbackend.research.repository.ProjectRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.HashSet;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/**
 * When a role moves from one person to another, the successor must find the projects and the waiting
 * applications in the same queries their screens use, and everyone involved is told.
 */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class ProjectRoleInheritanceIntegrationTest {

    @Autowired
    private ProjectService projectService;
    @Autowired
    private ProjectGovernanceService governanceService;
    @Autowired
    private ApplicationService applicationService;
    @Autowired
    private SystemRoleService systemRoleService;
    @Autowired
    private ProjectRepository projectRepository;
    @Autowired
    private ProjectMemberRepository projectMemberRepository;
    @Autowired
    private ApplicationRepository applicationRepository;
    @Autowired
    private LaboratoryRepository laboratoryRepository;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private RoleRepository roleRepository;
    @MockitoBean
    private NotificationEmitter notificationEmitter;
    @MockitoBean
    private AfterCommitEmailSender emailSender;

    private User admin;
    private User approver;
    private User lead;
    private User successor;
    private User applicant;
    private Long projectId;

    @BeforeEach
    void setUp() {
        laboratoryRepository.deleteAll();
        Laboratory lab = new Laboratory();
        lab.setLabName("ALELA Network");
        lab.setLocation("Campus");
        lab.setCapacity(10);
        lab.setStatus(LabStatus.AVAILABLE);
        laboratoryRepository.saveAndFlush(lab);

        admin = saveUser("admin", "ADMIN");
        approver = saveUser("approver", "STUDENT", "PROJECT_APPROVER");
        lead = saveUser("lead", "STUDENT", "PROJECT_LEAD");
        successor = saveUser("successor", "STUDENT");
        applicant = saveUser("applicant", "STUDENT");

        actAs(lead);
        projectId = projectService.createResearchProject(request("Dự án mẫu")).getId();
        projectService.submit(projectId);
        actAs(approver);
        projectService.approve(projectId);
    }

    @AfterEach
    void clearSecurity() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void submitAndApproveTellTheApproverAndThenTheLead() {
        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(approver.getId())),
                eq(NotificationEventType.PROJECT_SUBMITTED), anyString(), anyString(),
                eq(NotificationTargetModule.PROJECT), eq(projectId), any());
        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(lead.getId())),
                eq(NotificationEventType.PROJECT_REVIEWED), anyString(), anyString(),
                eq(NotificationTargetModule.PROJECT), eq(projectId), any());
        verify(emailSender, org.mockito.Mockito.atLeastOnce()).send(anyCollection(), anyString(), anyString());
    }

    @Test
    void applyingTellsTheLeadAndTheApplicantAndReviewingTellsTheApplicant() {
        actAs(applicant);
        Long applicationId = applicationService.apply(projectId, applicant.getId(), "https://example.com/cv.pdf", null)
                .getId();

        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(lead.getId())),
                eq(NotificationEventType.APPLICATION_SUBMITTED), anyString(), anyString(),
                eq(NotificationTargetModule.APPLICATION), eq(applicationId), any());
        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(applicant.getId())),
                eq(NotificationEventType.APPLICATION_SUBMITTED), anyString(), anyString(),
                eq(NotificationTargetModule.APPLICATION), eq(applicationId), any());

        actAs(lead);
        applicationService.review(applicationId, ApplicationStatus.REJECTED, "Chưa phù hợp");

        ArgumentCaptor<String> message = ArgumentCaptor.forClass(String.class);
        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(applicant.getId())),
                eq(NotificationEventType.APPLICATION_REVIEWED), anyString(), message.capture(),
                eq(NotificationTargetModule.APPLICATION), eq(applicationId), any());
        assertTrue(message.getValue().contains("Chưa phù hợp"));
    }

    @Test
    void deletingADraftProjectTellsNobody() {
        actAs(lead);
        Long draftId = projectService.createResearchProject(request("Bản nháp")).getId();
        clearInvocations(notificationEmitter, emailSender);

        projectService.delete(draftId);

        verify(notificationEmitter, never()).emitToActiveRecipients(anyCollection(), any(), anyString(), anyString(),
                any(), any(), any());
        verify(emailSender, never()).send(anyCollection(), anyString(), anyString());
    }

    @Test
    void successorOfAProjectManagerFindsTheProjectAndTheWaitingApplication() {
        Application waiting = waitingApplication();
        clearInvocations(notificationEmitter);

        actAs(admin);
        governanceService.revokeProjectLead(lead.getId(), successor.getId());

        ProjectEntity moved = projectRepository.findById(projectId).orElseThrow();
        assertEquals(successor.getId(), moved.getManager().getId());
        assertTrue(userRepository.findById(successor.getId()).orElseThrow().hasRole("PROJECT_LEAD"));
        assertTrue(applicationRepository.findByProjectManagerId(successor.getId()).stream()
                .anyMatch(application -> application.getId().equals(waiting.getId())));
        assertTrue(applicationRepository.findByProjectManagerId(lead.getId()).isEmpty());
        assertTrue(projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(
                projectId, lead.getId()));
        assertTrue(!userRepository.findById(lead.getId()).orElseThrow().hasRole("PROJECT_LEAD"));

        ArgumentCaptor<String> successorMessage = ArgumentCaptor.forClass(String.class);
        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(successor.getId())),
                eq(NotificationEventType.ROLE_CHANGED), anyString(), successorMessage.capture(),
                eq(NotificationTargetModule.PROJECT), eq(projectId), any());
        assertTrue(successorMessage.getValue().contains("1 dự án"));
        assertTrue(successorMessage.getValue().contains("1 đơn"));
        ArgumentCaptor<String> leaverMessage = ArgumentCaptor.forClass(String.class);
        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(lead.getId())),
                eq(NotificationEventType.ROLE_CHANGED), anyString(), leaverMessage.capture(),
                eq(NotificationTargetModule.ACCOUNT), eq(lead.getId()), any());
        assertTrue(leaverMessage.getValue().contains("successor"));
    }

    @Test
    void replacingTheLeadOfAProjectMovesTheWaitingApplicationAndTellsBothLeads() {
        Application waiting = waitingApplication();
        clearInvocations(notificationEmitter);

        actAs(admin);
        governanceService.replaceLead(projectId, successor.getId());

        assertTrue(applicationRepository.findByProjectManagerId(successor.getId()).stream()
                .anyMatch(application -> application.getId().equals(waiting.getId())));
        assertTrue(projectMemberRepository.existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(
                projectId, lead.getId()));
        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(successor.getId())),
                eq(NotificationEventType.ROLE_CHANGED), anyString(), anyString(),
                eq(NotificationTargetModule.PROJECT), eq(projectId), any());
        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(lead.getId())),
                eq(NotificationEventType.ROLE_CHANGED), anyString(), anyString(),
                eq(NotificationTargetModule.PROJECT), eq(projectId), any());
    }

    @Test
    void newSeniorManagerInheritsTheProjectsTheOldOneCreated() {
        actAs(approver);
        Long ownProjectId = projectService.createResearchProject(request("Dự án của Quản lý cấp cao")).getId();
        User newApprover = saveUser("newapprover", "STUDENT");
        clearInvocations(notificationEmitter);

        AssignRoleHolderRequest request = new AssignRoleHolderRequest();
        request.setUserId(newApprover.getId());
        actAs(admin);
        systemRoleService.assignProjectApprover(request);

        ProjectEntity moved = projectRepository.findById(ownProjectId).orElseThrow();
        assertEquals(newApprover.getId(), moved.getManager().getId());
        @SuppressWarnings("unchecked")
        ArgumentCaptor<Collection<Long>> recipients = ArgumentCaptor.forClass(Collection.class);
        verify(notificationEmitter, org.mockito.Mockito.atLeastOnce()).emitToActiveRecipients(recipients.capture(),
                eq(NotificationEventType.ROLE_CHANGED), anyString(), anyString(), any(), any(), any());
        assertTrue(recipients.getAllValues().stream().anyMatch(ids -> ids.contains(newApprover.getId())));
        assertTrue(recipients.getAllValues().stream().anyMatch(ids -> ids.contains(approver.getId())));
    }

    private Application waitingApplication() {
        Application application = new Application();
        application.setUser(applicant);
        application.setProject(projectRepository.findById(projectId).orElseThrow());
        application.setCvUrl("https://example.com/cv.pdf");
        application.setStatus(ApplicationStatus.PENDING);
        return applicationRepository.saveAndFlush(application);
    }

    private static CreateResearchProjectRequest request(String title) {
        CreateResearchProjectRequest request = new CreateResearchProjectRequest();
        request.setTitle(title);
        return request;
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
        roleRepository.findByName("PROJECT_LEAD")
                .orElseGet(() -> roleRepository.save(new Role("PROJECT_LEAD", "Project lead")));
        return userRepository.saveAndFlush(user);
    }
}
