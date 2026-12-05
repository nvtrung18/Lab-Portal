package com.web.labportalbackend.lab.service;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.common.email.AfterCommitEmailSender;
import com.web.labportalbackend.lab.entity.FacilityManagerEntity;
import com.web.labportalbackend.lab.repository.FacilityManagerRepository;
import com.web.labportalbackend.lab.security.FacilityAccessService;
import com.web.labportalbackend.notification.enums.NotificationEventType;
import com.web.labportalbackend.notification.enums.NotificationTargetModule;
import com.web.labportalbackend.notification.service.NotificationEmitter;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Tells the people in charge of the facilities what happened. The in-app notification is written inside the
 * caller's transaction; the email goes out after it commits and never rolls it back.
 */
@Service
@RequiredArgsConstructor
public class FacilityNotificationService {

    private final FacilityAccessService facilityAccessService;
    private final FacilityManagerRepository facilityManagerRepository;
    private final NotificationEmitter notificationEmitter;
    private final AfterCommitEmailSender emailSender;

    /** Recipients: the facility managers and the admins who assigned them; the Lab Head while there is none. */
    public List<User> recipients() {
        Map<Long, User> recipients = new LinkedHashMap<>();
        for (FacilityManagerEntity row : facilityManagerRepository.findByActiveTrueAndDeletedFalseOrderByUserIdAsc()) {
            recipients.putIfAbsent(row.getUser().getId(), row.getUser());
            if (row.getAssignedBy() != null) {
                recipients.putIfAbsent(row.getAssignedBy().getId(), row.getAssignedBy());
            }
        }
        if (recipients.isEmpty()) {
            facilityAccessService.requestRecipients().forEach(user -> recipients.put(user.getId(), user));
        }
        return List.copyOf(recipients.values());
    }

    /**
     * Notifies every facility recipient: an in-app notification now and, when {@code withEmail}, an email after
     * commit. A recipient that is no longer active is skipped.
     */
    public void notifyFacilityManagers(NotificationEventType eventType, String title, String message,
                                       NotificationTargetModule module, Long targetId, boolean withEmail) {
        List<User> recipients = recipients();
        notificationEmitter.emitToActiveRecipients(
                recipients.stream().map(User::getId).toList(), eventType, title, message, module, targetId, null);
        if (withEmail) {
            emailSender.send(recipients.stream().map(User::getEmail).toList(), title, message);
        }
    }

    public void notifyAssignmentsRemoved(User formerMember, int removedAssignments) {
        String name = formerMember.getFullName() == null || formerMember.getFullName().isBlank()
                ? formerMember.getUsername() : formerMember.getFullName();
        notifyFacilityManagers(NotificationEventType.CLEANING_ASSIGNMENT_REMOVED, "Phân công CSVC đã bị gỡ",
                name + " không còn là thành viên của dự án nào nên " + removedAssignments
                        + " phân công vệ sinh đã được gỡ. Vui lòng phân công lại.",
                NotificationTargetModule.CLEANING, formerMember.getId(), true);
        // The student whose duties were dropped hears about it too (the people in charge already got the email).
        notificationEmitter.emitToActiveRecipients(List.of(formerMember.getId()),
                NotificationEventType.CLEANING_TASK_CANCELLED, "Phân công vệ sinh đã bị gỡ",
                "Bạn không còn là thành viên của dự án nào nên các phân công vệ sinh của bạn đã được gỡ.",
                NotificationTargetModule.CLEANING, formerMember.getId(), null);
    }
}
