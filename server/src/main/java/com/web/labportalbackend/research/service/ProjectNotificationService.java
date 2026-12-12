package com.web.labportalbackend.research.service;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.security.SystemRoleNames;
import com.web.labportalbackend.common.email.AfterCommitEmailSender;
import com.web.labportalbackend.common.enums.ApplicationStatus;
import com.web.labportalbackend.lab.entity.Application;
import com.web.labportalbackend.lab.repository.ApplicationRepository;
import com.web.labportalbackend.notification.enums.NotificationEventType;
import com.web.labportalbackend.notification.enums.NotificationTargetModule;
import com.web.labportalbackend.notification.service.NotificationEmitter;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.enums.ProjectApprovalStatus;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Tells the right people about applications to projects, the approval of projects and changes of roles.
 * In-app notifications are written in the caller's transaction; emails go out after it commits (see
 * {@link AfterCommitEmailSender}). Only identifiers are logged, never addresses or message text.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ProjectNotificationService {

    private final NotificationEmitter notificationEmitter;
    private final AfterCommitEmailSender emailSender;
    private final UserRepository userRepository;
    private final ApplicationRepository applicationRepository;

    /** The lead and the secretary hear about a new application; the applicant gets an in-app confirmation. */
    public void applicationSubmitted(Application application) {
        ProjectEntity project = application.getProject();
        User applicant = application.getUser();
        send(List.of(applicant), NotificationEventType.APPLICATION_SUBMITTED, NotificationTargetModule.APPLICATION,
                application.getId(), "Đã gửi đơn xin vào dự án",
                "Đơn của bạn xin vào dự án " + project.getTitle() + " đã được gửi và đang chờ duyệt.", false);
        send(leadAndSecretary(project), NotificationEventType.APPLICATION_SUBMITTED,
                NotificationTargetModule.APPLICATION, application.getId(), "Có đơn xin vào dự án mới",
                displayName(applicant) + " vừa gửi đơn xin vào dự án " + project.getTitle() + ".", true);
    }

    /** The applicant hears the outcome, with the reason when the application was rejected. */
    public void applicationReviewed(Application application) {
        boolean approved = application.getStatus() == ApplicationStatus.APPROVED;
        String message = "Đơn xin vào dự án " + application.getProject().getTitle()
                + (approved ? " đã được duyệt. Bạn đã là thành viên của dự án." : " đã bị từ chối.");
        if (!approved && StringUtils.hasText(application.getRejectionReason())) {
            message += " Lý do: " + application.getRejectionReason();
        }
        send(List.of(application.getUser()), NotificationEventType.APPLICATION_REVIEWED,
                NotificationTargetModule.APPLICATION, application.getId(),
                approved ? "Đơn xin vào dự án đã được duyệt" : "Đơn xin vào dự án bị từ chối", message, true);
    }

    /**
     * The Senior Manager and the Lab Head, who both may decide, are asked to. Nobody holds either role: the step
     * still succeeds. The lead who submitted is never asked to decide their own project.
     */
    public void projectSubmitted(ProjectEntity project) {
        Map<Long, User> deciders = new LinkedHashMap<>();
        for (String role : List.of(SystemRoleNames.PROJECT_APPROVER, SystemRoleNames.LAB_HEAD)) {
            userRepository.findByRoleName(role).forEach(user -> deciders.putIfAbsent(user.getId(), user));
        }
        if (project.getManager() != null) {
            deciders.remove(project.getManager().getId());
        }
        List<User> approvers = List.copyOf(deciders.values());
        if (approvers.isEmpty()) {
            log.warn("Project {} submitted but nobody else may approve it", project.getId());
            return;
        }
        String lead = project.getManager() == null ? "" : displayName(project.getManager()) + " ";
        send(approvers, NotificationEventType.PROJECT_SUBMITTED, NotificationTargetModule.PROJECT, project.getId(),
                "Có dự án chờ bạn duyệt", lead + "đã gửi dự án " + project.getTitle() + " đi phê duyệt.", true);
    }

    /** The lead and the secretary hear whether the project was approved; the reason follows a rejection. */
    public void projectReviewed(ProjectEntity project) {
        boolean approved = project.getApprovalStatus() == ProjectApprovalStatus.APPROVED;
        String message = "Dự án " + project.getTitle() + (approved ? " đã được duyệt." : " đã bị từ chối.");
        if (!approved && StringUtils.hasText(project.getRejectionReason())) {
            message += " Lý do: " + project.getRejectionReason();
        }
        send(leadAndSecretary(project), NotificationEventType.PROJECT_REVIEWED, NotificationTargetModule.PROJECT,
                project.getId(), approved ? "Dự án đã được duyệt" : "Dự án bị từ chối", message, true);
    }

    public void roleGranted(User user, String roleLabel) {
        send(List.of(user), NotificationEventType.ROLE_CHANGED, NotificationTargetModule.ACCOUNT, user.getId(),
                "Bạn được cấp vai trò " + roleLabel, "Bạn vừa được cấp vai trò " + roleLabel + ".", true);
    }

    /** The user who lost a role hears it, and who took over the work when someone did. */
    public void roleRemoved(User user, String roleLabel, User successor) {
        String message = "Vai trò " + roleLabel + " của bạn đã được gỡ."
                + (successor == null ? "" : " Công việc của bạn được chuyển cho " + displayName(successor) + ".");
        send(List.of(user), NotificationEventType.ROLE_CHANGED, NotificationTargetModule.ACCOUNT, user.getId(),
                "Vai trò " + roleLabel + " đã được gỡ", message, true);
    }

    /**
     * The successor hears how much work arrived: the projects and the applications still waiting for a decision.
     * Call it after the projects were moved, inside the same transaction.
     */
    public void projectsInherited(User successor, User previousHolder, List<ProjectEntity> projects) {
        if (successor == null || projects.isEmpty()) {
            return;
        }
        Set<Long> projectIds = projects.stream().map(ProjectEntity::getId).collect(Collectors.toSet());
        long waiting = applicationRepository.findByProjectManagerId(successor.getId()).stream()
                .filter(application -> application.getStatus() == ApplicationStatus.PENDING)
                .filter(application -> projectIds.contains(application.getProject().getId()))
                .count();
        String from = previousHolder == null ? "" : " từ " + displayName(previousHolder);
        String message = "Bạn vừa nhận " + projects.size() + " dự án" + from + " và " + waiting
                + " đơn xin vào dự án đang chờ duyệt.";
        send(List.of(successor), NotificationEventType.ROLE_CHANGED, NotificationTargetModule.PROJECT,
                projects.size() == 1 ? projects.get(0).getId() : null, "Bạn được giao dự án", message, true);
    }

    /** The previous lead of one project is told who took it over; they stay a member of the project. */
    public void leadHandedOver(ProjectEntity project, User previousLead, User newLead) {
        if (previousLead == null) {
            return;
        }
        send(List.of(previousLead), NotificationEventType.ROLE_CHANGED, NotificationTargetModule.PROJECT,
                project.getId(), "Dự án đã được giao cho người khác",
                "Dự án " + project.getTitle() + " được giao cho " + displayName(newLead)
                        + ". Bạn vẫn là thành viên của dự án.", true);
    }

    /** A project has a new secretary, or none: the new one is told, and the previous one when there was one. */
    public void secretaryChanged(ProjectEntity project, User previous, User current) {
        if (current != null && (previous == null || !previous.getId().equals(current.getId()))) {
            send(List.of(current), NotificationEventType.ROLE_CHANGED, NotificationTargetModule.PROJECT,
                    project.getId(), "Bạn là thư ký của dự án",
                    "Bạn được chọn làm thư ký của dự án " + project.getTitle() + ".", true);
        }
        if (previous != null && (current == null || !previous.getId().equals(current.getId()))) {
            send(List.of(previous), NotificationEventType.ROLE_CHANGED, NotificationTargetModule.PROJECT,
                    project.getId(), "Bạn không còn là thư ký của dự án",
                    "Bạn không còn là thư ký của dự án " + project.getTitle() + ".", true);
        }
    }

    private List<User> leadAndSecretary(ProjectEntity project) {
        Set<User> people = new LinkedHashSet<>();
        if (project.getManager() != null) {
            people.add(project.getManager());
        }
        if (project.getSecretary() != null) {
            people.add(project.getSecretary());
        }
        return List.copyOf(people);
    }

    private void send(List<User> users, NotificationEventType type, NotificationTargetModule module, Long targetId,
                      String title, String message, boolean withEmail) {
        List<User> distinct = users.stream().filter(Objects::nonNull).distinct().toList();
        if (distinct.isEmpty()) {
            return;
        }
        notificationEmitter.emitToActiveRecipients(distinct.stream().map(User::getId).toList(), type, title, message,
                module, targetId, null);
        if (withEmail) {
            emailSender.send(distinct.stream().map(User::getEmail).toList(), title, message);
        }
    }

    private static String displayName(User user) {
        return StringUtils.hasText(user.getFullName()) ? user.getFullName() : user.getUsername();
    }
}
