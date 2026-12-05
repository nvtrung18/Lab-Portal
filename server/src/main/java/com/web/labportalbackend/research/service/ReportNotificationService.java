package com.web.labportalbackend.research.service;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.common.email.AfterCommitEmailSender;
import com.web.labportalbackend.notification.enums.NotificationEventType;
import com.web.labportalbackend.notification.enums.NotificationTargetModule;
import com.web.labportalbackend.notification.service.NotificationEmitter;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.entity.ReportEntity;
import com.web.labportalbackend.research.enums.ReportStatus;
import com.web.labportalbackend.research.repository.GroupMemberRepository;
import com.web.labportalbackend.research.repository.TaskRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Tells the right people about every step of a report. In-app notifications are written in the caller's
 * transaction; emails go out after it commits (see {@link AfterCommitEmailSender}).
 *
 * <p>Who reviews a report: the leaders of its group, or the project's Project Manager when the submitter is
 * the group leader (or the group has no other leader). The Project Manager always makes the final decision.
 */
@Service
@RequiredArgsConstructor
public class ReportNotificationService {

    private final NotificationEmitter notificationEmitter;
    private final AfterCommitEmailSender emailSender;
    private final GroupMemberRepository groupMemberRepository;
    private final TaskRepository taskRepository;

    /** A new report or a new version: the submitter gets a confirmation, the reviewers get an email too. */
    public void reportSubmitted(ReportEntity report, User submitter, ProjectEntity project) {
        notificationEmitter.emitToActiveRecipients(List.of(submitter.getId()), NotificationEventType.REPORT_SUBMITTED,
                "Đã nộp báo cáo", "Báo cáo v" + report.getVersion() + " của bạn đã được nộp và đang chờ duyệt.",
                NotificationTargetModule.REPORT, report.getId(), null);
        List<User> reviewers = firstReviewers(report, submitter, project);
        String title = "Có báo cáo mới cần duyệt";
        String message = displayName(submitter) + " đã nộp báo cáo v" + report.getVersion() + " cho nhiệm vụ "
                + taskTitle(report) + ".";
        notifyUsers(reviewers, NotificationEventType.REPORT_SUBMITTED, title, message, report, true);
    }

    /** The submitter replaced a report that is still waiting for review. */
    public void reportReplaced(ReportEntity report, User submitter, ProjectEntity project) {
        notifyUsers(firstReviewers(report, submitter, project), NotificationEventType.REPORT_REPLACED,
                "Báo cáo đã được cập nhật",
                displayName(submitter) + " đã cập nhật báo cáo v" + report.getVersion() + " cho nhiệm vụ "
                        + taskTitle(report) + " khi đang chờ duyệt.",
                report, false);
    }

    /**
     * The group leader decided. The submitter always hears the outcome; when the leader accepted the report the
     * Project Manager is told that it now waits for the final decision.
     */
    public void leaderReviewed(ReportEntity report, User submitter, ProjectEntity project, String comment) {
        notifyUsers(List.of(submitter), NotificationEventType.REPORT_REVIEWED, "Báo cáo đã được trưởng nhóm xử lý",
                resultMessage(report, comment), report, true);
        User lead = project.getManager();
        if (report.getStatus() == ReportStatus.LEADER_REVIEWED && lead != null
                && !lead.getId().equals(submitter.getId())) {
            notifyUsers(List.of(lead), NotificationEventType.REPORT_AWAITING_FINAL_REVIEW,
                    "Báo cáo chờ bạn duyệt cuối",
                    "Báo cáo v" + report.getVersion() + " của " + displayName(submitter) + " cho nhiệm vụ "
                            + taskTitle(report) + " đã được trưởng nhóm chấp nhận và đang chờ bạn quyết định.",
                    report, true);
        }
    }

    /** The Project Manager made the final decision: the submitter and the group leaders are told. */
    public void managerReviewed(ReportEntity report, User submitter, String comment) {
        List<User> recipients = new ArrayList<>(List.of(submitter));
        groupLeaders(report, submitter.getId()).forEach(recipients::add);
        notifyUsers(recipients, NotificationEventType.REPORT_REVIEWED, "Báo cáo đã được Quản lý dự án xử lý",
                resultMessage(report, comment), report, true);
    }

    private String resultMessage(ReportEntity report, String comment) {
        String text = "Báo cáo v" + report.getVersion() + " cho nhiệm vụ " + taskTitle(report) + ": "
                + statusLabel(report.getStatus()) + ".";
        return StringUtils.hasText(comment) ? text + " Nhận xét: " + comment : text;
    }

    /** Leaders of the group other than the submitter; the project's lead when there is none. */
    private List<User> firstReviewers(ReportEntity report, User submitter, ProjectEntity project) {
        List<User> leaders = groupLeaders(report, submitter.getId());
        if (!leaders.isEmpty()) {
            return leaders;
        }
        User lead = project.getManager();
        return lead != null && !lead.getId().equals(submitter.getId()) ? List.of(lead) : List.of();
    }

    private List<User> groupLeaders(ReportEntity report, Long exceptUserId) {
        if (report.getGroupId() == null) {
            return List.of();
        }
        return groupMemberRepository.findActiveLeaderUsersByGroupId(report.getGroupId()).stream()
                .filter(user -> !user.getId().equals(exceptUserId))
                .toList();
    }

    private void notifyUsers(List<User> users, NotificationEventType type, String title, String message,
                             ReportEntity report, boolean withEmail) {
        Set<User> distinct = new LinkedHashSet<>(users);
        notificationEmitter.emitToActiveRecipients(distinct.stream().map(User::getId).toList(), type, title, message,
                NotificationTargetModule.REPORT, report.getId(), null);
        if (withEmail) {
            emailSender.send(distinct.stream().map(User::getEmail).toList(), title, message);
        }
    }

    private String taskTitle(ReportEntity report) {
        return report.getTaskId() == null ? "" : taskRepository.findById(report.getTaskId())
                .map(task -> task.getTitle()).orElse("");
    }

    private static String displayName(User user) {
        return StringUtils.hasText(user.getFullName()) ? user.getFullName() : user.getUsername();
    }

    static String statusLabel(ReportStatus status) {
        return switch (status) {
            case SUBMITTED -> "đang chờ trưởng nhóm kiểm tra";
            case LEADER_REVIEWED -> "trưởng nhóm đã chấp nhận, đang chờ Quản lý dự án duyệt";
            case NEEDS_REVISION -> "cần chỉnh sửa và nộp lại";
            case LEADER_REJECTED -> "bị trưởng nhóm từ chối";
            case APPROVED -> "đã được duyệt";
            case MANAGER_REJECTED -> "bị Quản lý dự án từ chối";
        };
    }
}
