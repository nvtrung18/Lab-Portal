package com.web.labportalbackend.booking.event;

import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.booking.entity.CleaningEntity;
import com.web.labportalbackend.booking.repository.CleaningRepository;
import com.web.labportalbackend.common.enums.CleaningStatus;
import com.web.labportalbackend.lab.service.FacilityNotificationService;
import com.web.labportalbackend.research.event.UserBecameGuestEvent;
import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Set;

/**
 * A user who is a Guest again cannot hold facility duties. The cleaning assignments are dropped in the same
 * transaction as the membership removal, so both succeed or fail together.
 */
@Component
@RequiredArgsConstructor
public class UserBecameGuestListener {

    private static final Set<CleaningStatus> OPEN = Set.of(CleaningStatus.PENDING, CleaningStatus.ASSIGNED);

    private final CleaningRepository cleaningRepository;
    private final UserRepository userRepository;
    private final FacilityNotificationService facilityNotificationService;

    @EventListener
    public void onUserBecameGuest(UserBecameGuestEvent event) {
        List<CleaningEntity> open = cleaningRepository.findActiveByStaffId(event.userId()).stream()
                .filter(cleaning -> OPEN.contains(cleaning.getStatus()))
                .toList();
        if (open.isEmpty()) {
            return;
        }
        for (CleaningEntity cleaning : open) {
            cleaning.setStaff(null);
            cleaning.setStatus(CleaningStatus.PENDING);
            cleaningRepository.save(cleaning);
        }
        userRepository.findById(event.userId())
                .ifPresent(user -> facilityNotificationService.notifyAssignmentsRemoved(user, open.size()));
    }
}
