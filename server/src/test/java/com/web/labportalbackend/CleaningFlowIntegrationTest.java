package com.web.labportalbackend;

import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.booking.dto.response.CleaningResponse;
import com.web.labportalbackend.booking.entity.CleaningEntity;
import com.web.labportalbackend.booking.entity.TimeSlot;
import com.web.labportalbackend.booking.outbox.BookingOutboxService;
import com.web.labportalbackend.booking.repository.BookingRepository;
import com.web.labportalbackend.booking.repository.CleaningRepository;
import com.web.labportalbackend.booking.repository.TimeSlotRepository;
import com.web.labportalbackend.booking.service.impl.CleaningServiceImpl;
import com.web.labportalbackend.common.enums.BookingStatus;
import com.web.labportalbackend.common.enums.CleaningStatus;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.repository.LaboratoryRepository;
import com.web.labportalbackend.research.repository.ProjectRepository;
import com.web.labportalbackend.notification.service.NotificationEmitter;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CleaningFlowIntegrationTest {

    @Test
    void cleaningFlow_createAssignCompleteTransitionsStatusCorrectly() {
        CleaningRepository cleaningRepository = mock(CleaningRepository.class);
        TimeSlotRepository timeSlotRepository = mock(TimeSlotRepository.class);
        UserRepository userRepository = mock(UserRepository.class);
        LaboratoryRepository laboratoryRepository = mock(LaboratoryRepository.class);
        BookingRepository bookingRepository = mock(BookingRepository.class);
        ProjectRepository projectRepository = mock(ProjectRepository.class);
        NotificationEmitter notificationEmitter = mock(NotificationEmitter.class);
        BookingOutboxService bookingOutboxService = mock(BookingOutboxService.class);
        com.web.labportalbackend.lab.service.FacilityNotificationService facilityNotificationService =
                mock(com.web.labportalbackend.lab.service.FacilityNotificationService.class);
        CleaningServiceImpl cleaningService = new CleaningServiceImpl(
                cleaningRepository,
                timeSlotRepository,
                userRepository,
                laboratoryRepository,
                bookingRepository,
                projectRepository,
                notificationEmitter,
                bookingOutboxService,
                com.web.labportalbackend.lab.security.TestFacilityAccess.service(),
                facilityNotificationService,
                mock(com.web.labportalbackend.common.email.AfterCommitEmailSender.class),
                mock(com.web.labportalbackend.notification.service.RepeatingAlertLimiter.class)
        );

        Map<Long, CleaningEntity> cleanings = new HashMap<>();
        TimeSlot slot = new TimeSlot();
        slot.setId(7L);
        slot.setStartTime(java.time.Instant.parse("2026-12-05T01:00:00Z"));
        slot.setEndTime(java.time.Instant.parse("2026-12-05T03:00:00Z"));
        Laboratory lab = new Laboratory();
        lab.setId(2L);
        lab.setCleaningRotationRound(1);
        slot.setLab(lab);
        User manager = new User();
        manager.setId(9L);
        manager.setUsername("manager");
        Role managerRole = new Role();
        managerRole.setName("LAB_MANAGER");
        manager.addRole(managerRole);
        User staff = new User();
        staff.setId(3L);
        staff.setUsername("staff");
        Role studentRole = new Role();
        studentRole.setName("STUDENT");
        staff.addRole(studentRole);

        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("manager", null)
        );
        when(timeSlotRepository.findById(7L)).thenReturn(Optional.of(slot));
        when(userRepository.findById(3L)).thenReturn(Optional.of(staff));
        when(userRepository.findByUsername("manager")).thenReturn(Optional.of(manager));
        when(userRepository.findByUsername("staff")).thenReturn(Optional.of(staff));
        when(laboratoryRepository.findFirstByManagerIdAndDeletedFalse(9L)).thenReturn(Optional.of(lab));
        when(laboratoryRepository.findByIdForCleaningRotation(2L)).thenReturn(Optional.of(lab));
        when(bookingRepository.existsBySlotIdAndUserIdAndStatusIn(any(Long.class), any(Long.class), any()))
                .thenReturn(true);
        when(bookingRepository.countActiveByTimeSlotIdAndStatusIn(any(Long.class), any()))
                .thenReturn(1L);
        when(cleaningRepository.findFirstBySlotId(7L)).thenAnswer(invocation ->
                cleanings.values().stream()
                        .filter(cleaning -> cleaning.getSlot().getId().equals(7L))
                        .findFirst()
        );
        when(cleaningRepository.findById(any(Long.class))).thenAnswer(invocation ->
                Optional.ofNullable(cleanings.get(invocation.getArgument(0)))
        );
        when(cleaningRepository.save(any(CleaningEntity.class))).thenAnswer(invocation -> {
            CleaningEntity cleaning = invocation.getArgument(0);
            if (cleaning.getId() == null) {
                cleaning.setId(1L);
            }
            cleanings.put(cleaning.getId(), cleaning);
            return cleaning;
        });

        CleaningResponse created = cleaningService.createCleaningTask(7L);
        assertEquals(CleaningStatus.PENDING, created.getStatus());
        assertNull(created.getStaffId());

        CleaningResponse assigned = cleaningService.assignStaff(created.getId(), 3L);
        assertEquals(CleaningStatus.ASSIGNED, assigned.getStatus());
        assertEquals(3L, assigned.getStaffId());
        assertNotNull(assigned.getStartedAt());
        assertEquals(1, cleanings.get(created.getId()).getRotationRound());

        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("staff", null)
        );
        CleaningResponse completed = cleaningService.confirmCompleted(created.getId());
        assertEquals(CleaningStatus.DONE, completed.getStatus());
        // A manual assignment tells the student; finishing tells the people in charge.
        verify(notificationEmitter).emit(eq(3L),
                eq(com.web.labportalbackend.notification.enums.NotificationEventType.CLEANING_TASK_ASSIGNED),
                any(), any(), any(), any(), any());
        verify(facilityNotificationService).notifyFacilityManagers(
                eq(com.web.labportalbackend.notification.enums.NotificationEventType.CLEANING_TASK_COMPLETED),
                any(), any(), any(), any(), eq(true));
        assertNotNull(completed.getCompletedAt());
        assertEquals(1, cleanings.get(created.getId()).getRotationRound());
        SecurityContextHolder.clearContext();
    }
}
