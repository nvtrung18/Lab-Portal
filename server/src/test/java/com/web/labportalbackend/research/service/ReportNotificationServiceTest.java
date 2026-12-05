package com.web.labportalbackend.research.service;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.common.email.AfterCommitEmailSender;
import com.web.labportalbackend.notification.enums.NotificationEventType;
import com.web.labportalbackend.notification.enums.NotificationTargetModule;
import com.web.labportalbackend.notification.service.NotificationEmitter;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.entity.ReportEntity;
import com.web.labportalbackend.research.entity.TaskEntity;
import com.web.labportalbackend.research.enums.ReportStatus;
import com.web.labportalbackend.research.repository.GroupMemberRepository;
import com.web.labportalbackend.research.repository.TaskRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Who is told, and by which channel, at every step of a report. */
@ExtendWith(MockitoExtension.class)
class ReportNotificationServiceTest {

    @Mock
    private NotificationEmitter notificationEmitter;
    @Mock
    private AfterCommitEmailSender emailSender;
    @Mock
    private GroupMemberRepository groupMemberRepository;
    @Mock
    private TaskRepository taskRepository;

    private ReportNotificationService service;
    private User submitter;
    private User leader;
    private User lead;
    private ProjectEntity project;
    private ReportEntity report;

    @BeforeEach
    void setUp() {
        service = new ReportNotificationService(notificationEmitter, emailSender, groupMemberRepository, taskRepository);
        submitter = user(1L, "member@test.com");
        leader = user(2L, "leader@test.com");
        lead = user(3L, "lead@test.com");
        project = new ProjectEntity();
        project.setManager(lead);
        report = ReportEntity.builder().groupId(50L).taskId(60L).submittedById(1L).version(2).build();
        report.setId(70L);
        report.setStatus(ReportStatus.SUBMITTED);
        TaskEntity task = new TaskEntity();
        task.setTitle("Thu thập dữ liệu");
        org.mockito.Mockito.lenient().when(taskRepository.findById(60L)).thenReturn(Optional.of(task));
    }

    private static User user(Long id, String email) {
        User user = new User();
        user.setId(id);
        user.setEmail(email);
        user.setUsername("u" + id);
        return user;
    }

    @SuppressWarnings("unchecked")
    private Collection<Long> recipientsOf(NotificationEventType type) {
        ArgumentCaptor<Collection<Long>> captor = ArgumentCaptor.forClass(Collection.class);
        verify(notificationEmitter, org.mockito.Mockito.atLeastOnce()).emitToActiveRecipients(
                captor.capture(), eq(type), anyString(), anyString(), eq(NotificationTargetModule.REPORT), eq(70L), any());
        return captor.getAllValues().get(captor.getAllValues().size() - 1);
    }

    @Test
    void submitted_tellsTheGroupLeaderByNotificationAndEmail_andConfirmsToTheSubmitter() {
        when(groupMemberRepository.findActiveLeaderUsersByGroupId(50L)).thenReturn(List.of(leader));

        service.reportSubmitted(report, submitter, project);

        verify(notificationEmitter).emitToActiveRecipients(eq(List.of(1L)), eq(NotificationEventType.REPORT_SUBMITTED),
                anyString(), anyString(), eq(NotificationTargetModule.REPORT), eq(70L), any());
        assertEquals(List.of(2L), List.copyOf(recipientsOf(NotificationEventType.REPORT_SUBMITTED)).subList(0, 1));
        verify(emailSender).send(eq(List.of("leader@test.com")), anyString(), anyString());
    }

    @Test
    void submitted_byTheGroupLeader_goesStraightToTheProjectLead() {
        when(groupMemberRepository.findActiveLeaderUsersByGroupId(50L)).thenReturn(List.of(submitter));

        service.reportSubmitted(report, submitter, project);

        verify(emailSender).send(eq(List.of("lead@test.com")), anyString(), anyString());
    }

    @Test
    void replaced_notifiesTheReviewersWithoutEmail() {
        when(groupMemberRepository.findActiveLeaderUsersByGroupId(50L)).thenReturn(List.of(leader));

        service.reportReplaced(report, submitter, project);

        assertEquals(List.of(2L), List.copyOf(recipientsOf(NotificationEventType.REPORT_REPLACED)));
        verify(emailSender, never()).send(anyCollection(), anyString(), anyString());
    }

    @Test
    void leaderAccepted_tellsTheSubmitterAndAsksTheProjectLeadForTheFinalDecision() {
        report.setStatus(ReportStatus.LEADER_REVIEWED);

        service.leaderReviewed(report, submitter, project, "Đạt yêu cầu");

        assertEquals(List.of(1L), List.copyOf(recipientsOf(NotificationEventType.REPORT_REVIEWED)));
        assertEquals(List.of(3L), List.copyOf(recipientsOf(NotificationEventType.REPORT_AWAITING_FINAL_REVIEW)));
        verify(emailSender).send(eq(List.of("member@test.com")), anyString(), org.mockito.ArgumentMatchers.contains("Đạt yêu cầu"));
        verify(emailSender).send(eq(List.of("lead@test.com")), anyString(), anyString());
    }

    @Test
    void leaderAskedForARevision_doesNotBotherTheProjectLead() {
        report.setStatus(ReportStatus.NEEDS_REVISION);

        service.leaderReviewed(report, submitter, project, "Cần bổ sung");

        verify(notificationEmitter, never()).emitToActiveRecipients(anyCollection(),
                eq(NotificationEventType.REPORT_AWAITING_FINAL_REVIEW), anyString(), anyString(), any(), any(), any());
    }

    @Test
    void finalDecision_tellsTheSubmitterAndTheGroupLeaders() {
        report.setStatus(ReportStatus.APPROVED);
        when(groupMemberRepository.findActiveLeaderUsersByGroupId(50L)).thenReturn(List.of(leader));

        service.managerReviewed(report, submitter, "Tốt");

        assertEquals(List.of(1L, 2L), List.copyOf(recipientsOf(NotificationEventType.REPORT_REVIEWED)));
        verify(emailSender).send(eq(List.of("member@test.com", "leader@test.com")), anyString(), anyString());
        assertTrue(ReportNotificationService.statusLabel(ReportStatus.APPROVED).contains("duyệt"));
    }
}
