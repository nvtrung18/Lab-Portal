package com.web.labportalbackend.research.service;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.common.email.AfterCommitEmailSender;
import com.web.labportalbackend.common.enums.ApplicationStatus;
import com.web.labportalbackend.lab.entity.Application;
import com.web.labportalbackend.lab.repository.ApplicationRepository;
import com.web.labportalbackend.notification.enums.NotificationEventType;
import com.web.labportalbackend.notification.enums.NotificationTargetModule;
import com.web.labportalbackend.notification.service.NotificationEmitter;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.enums.ProjectApprovalStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Who is told, and by which channel, at the steps of applications, projects and roles. */
@ExtendWith(MockitoExtension.class)
class ProjectNotificationServiceTest {

    @Mock
    private NotificationEmitter notificationEmitter;
    @Mock
    private AfterCommitEmailSender emailSender;
    @Mock
    private UserRepository userRepository;
    @Mock
    private ApplicationRepository applicationRepository;

    private ProjectNotificationService service;
    private User lead;
    private User secretary;
    private User applicant;
    private ProjectEntity project;

    @BeforeEach
    void setUp() {
        service = new ProjectNotificationService(notificationEmitter, emailSender, userRepository, applicationRepository);
        lead = user(1L, "lead@test.com");
        secretary = user(2L, "secretary@test.com");
        applicant = user(3L, "applicant@test.com");
        project = new ProjectEntity();
        project.setId(10L);
        project.setTitle("Dự án mẫu");
        project.setManager(lead);
        project.setSecretary(secretary);
    }

    @Test
    void newApplicationTellsTheLeadAndTheSecretaryByEmailAndTheApplicantOnlyInTheApp() {
        Application application = application(ApplicationStatus.PENDING);

        service.applicationSubmitted(application);

        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(3L)), eq(NotificationEventType.APPLICATION_SUBMITTED),
                anyString(), anyString(), eq(NotificationTargetModule.APPLICATION), eq(20L), any());
        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(1L, 2L)),
                eq(NotificationEventType.APPLICATION_SUBMITTED), anyString(), anyString(),
                eq(NotificationTargetModule.APPLICATION), eq(20L), any());
        verify(emailSender).send(eq(List.of("lead@test.com", "secretary@test.com")), anyString(), anyString());
        verify(emailSender, never()).send(eq(List.of("applicant@test.com")), anyString(), anyString());
    }

    @Test
    void rejectedApplicationGivesTheApplicantTheReason() {
        Application application = application(ApplicationStatus.REJECTED);
        application.setRejectionReason("Chưa phù hợp");

        service.applicationReviewed(application);

        ArgumentCaptor<String> message = ArgumentCaptor.forClass(String.class);
        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(3L)), eq(NotificationEventType.APPLICATION_REVIEWED),
                anyString(), message.capture(), eq(NotificationTargetModule.APPLICATION), eq(20L), any());
        assertTrue(message.getValue().contains("bị từ chối"));
        assertTrue(message.getValue().contains("Chưa phù hợp"));
        verify(emailSender).send(eq(List.of("applicant@test.com")), anyString(), anyString());
    }

    @Test
    void submittedProjectGoesToEverySeniorManager() {
        User senior = user(4L, "senior@test.com");
        when(userRepository.findByRoleName("PROJECT_APPROVER")).thenReturn(List.of(senior));

        service.projectSubmitted(project);

        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(4L)), eq(NotificationEventType.PROJECT_SUBMITTED),
                anyString(), anyString(), eq(NotificationTargetModule.PROJECT), eq(10L), any());
        verify(emailSender).send(eq(List.of("senior@test.com")), anyString(), anyString());
    }

    @Test
    void submittedProjectAlsoGoesToTheLabHead_butNeverToTheLeadWhoSubmitted() {
        User senior = user(4L, "senior@test.com");
        User labHead = user(5L, "labhead@test.com");
        when(userRepository.findByRoleName("PROJECT_APPROVER")).thenReturn(List.of(senior));
        when(userRepository.findByRoleName("LAB_HEAD")).thenReturn(List.of(labHead, lead));

        service.projectSubmitted(project);

        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(4L, 5L)), eq(NotificationEventType.PROJECT_SUBMITTED),
                anyString(), anyString(), eq(NotificationTargetModule.PROJECT), eq(10L), any());
        verify(emailSender).send(eq(List.of("senior@test.com", "labhead@test.com")), anyString(), anyString());
    }

    @Test
    void submittedProjectWithoutASeniorManagerStillSucceedsAndTellsNobody() {
        when(userRepository.findByRoleName("PROJECT_APPROVER")).thenReturn(List.of());

        service.projectSubmitted(project);

        verify(notificationEmitter, never()).emitToActiveRecipients(anyCollection(), any(), anyString(), anyString(),
                any(), any(), any());
        verify(emailSender, never()).send(anyCollection(), anyString(), anyString());
    }

    @Test
    void rejectedProjectTellsTheLeadAndTheSecretaryWhy() {
        project.setApprovalStatus(ProjectApprovalStatus.REJECTED);
        project.setRejectionReason("Thiếu kế hoạch");

        service.projectReviewed(project);

        ArgumentCaptor<String> message = ArgumentCaptor.forClass(String.class);
        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(1L, 2L)), eq(NotificationEventType.PROJECT_REVIEWED),
                anyString(), message.capture(), eq(NotificationTargetModule.PROJECT), eq(10L), any());
        assertTrue(message.getValue().contains("Thiếu kế hoạch"));
    }

    @Test
    void successorHearsHowManyProjectsAndWaitingApplicationsArrived() {
        User successor = user(5L, "successor@test.com");
        Application waiting = application(ApplicationStatus.PENDING);
        Application decided = application(ApplicationStatus.APPROVED);
        when(applicationRepository.findByProjectManagerId(5L)).thenReturn(List.of(waiting, decided));

        service.projectsInherited(successor, lead, List.of(project));

        ArgumentCaptor<String> message = ArgumentCaptor.forClass(String.class);
        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(5L)), eq(NotificationEventType.ROLE_CHANGED),
                anyString(), message.capture(), eq(NotificationTargetModule.PROJECT), eq(10L), any());
        assertEquals("Bạn vừa nhận 1 dự án từ " + lead.getUsername() + " và 1 đơn xin vào dự án đang chờ duyệt.",
                message.getValue());
    }

    @Test
    void removedRoleNamesTheSuccessor() {
        User successor = user(5L, "successor@test.com");

        service.roleRemoved(lead, "Quản lý dự án", successor);

        ArgumentCaptor<String> message = ArgumentCaptor.forClass(String.class);
        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(1L)), eq(NotificationEventType.ROLE_CHANGED),
                anyString(), message.capture(), eq(NotificationTargetModule.ACCOUNT), eq(1L), any());
        assertTrue(message.getValue().contains(successor.getUsername()));
    }

    private Application application(ApplicationStatus status) {
        Application application = new Application();
        application.setId(20L);
        application.setUser(applicant);
        application.setProject(project);
        application.setStatus(status);
        return application;
    }

    private static User user(Long id, String email) {
        User user = new User();
        user.setId(id);
        user.setEmail(email);
        user.setUsername("u" + id);
        return user;
    }
}
