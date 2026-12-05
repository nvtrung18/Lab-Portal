package com.web.labportalbackend.booking.service.impl;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.booking.dto.response.CleaningResponse;
import com.web.labportalbackend.booking.dto.response.EligibleCleanerResponse;
import com.web.labportalbackend.booking.entity.CleaningEntity;
import com.web.labportalbackend.booking.entity.TimeSlot;
import com.web.labportalbackend.booking.event.BookingEmailType;
import com.web.labportalbackend.booking.mapper.CleaningMapper;
import com.web.labportalbackend.booking.outbox.BookingOutboxService;
import com.web.labportalbackend.booking.repository.BookingRepository;
import com.web.labportalbackend.booking.repository.CleaningRepository;
import com.web.labportalbackend.booking.repository.TimeSlotRepository;
import com.web.labportalbackend.booking.service.CleaningService;
import com.web.labportalbackend.common.enums.BookingStatus;
import com.web.labportalbackend.common.enums.CleaningStatus;
import com.web.labportalbackend.common.enums.TimeSlotStatus;
import com.web.labportalbackend.common.email.AfterCommitEmailSender;
import com.web.labportalbackend.common.email.BookingEmailData;
import com.web.labportalbackend.lab.service.FacilityNotificationService;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.research.repository.ProjectRepository;
import com.web.labportalbackend.lab.repository.LaboratoryRepository;
import com.web.labportalbackend.notification.enums.NotificationEventType;
import com.web.labportalbackend.notification.enums.NotificationTargetModule;
import com.web.labportalbackend.notification.service.NotificationEmitter;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CleaningServiceImpl implements CleaningService {

    private static final List<BookingStatus> ELIGIBLE_BOOKING_STATUSES =
            List.of(BookingStatus.APPROVED, BookingStatus.CHECKED_IN);
    private static final List<CleaningStatus> COMPLETED_CLEANING_STATUSES =
            List.of(CleaningStatus.DONE, CleaningStatus.COMPLETED);
    private static final List<TimeSlotStatus> HIDDEN_SLOT_STATUSES =
            List.of(TimeSlotStatus.CANCELLED, TimeSlotStatus.INACTIVE, TimeSlotStatus.ARCHIVED);

    private final CleaningRepository cleaningRepository;
    private final TimeSlotRepository timeSlotRepository;
    private final UserRepository userRepository;
    private final LaboratoryRepository laboratoryRepository;
    private final BookingRepository bookingRepository;
    private final ProjectRepository projectRepository;
    private final NotificationEmitter notificationEmitter;
    private final BookingOutboxService bookingOutboxService;
    private final com.web.labportalbackend.lab.security.FacilityAccessService facilityAccessService;
    private final FacilityNotificationService facilityNotificationService;
    private final AfterCommitEmailSender emailSender;
    private final com.web.labportalbackend.notification.service.RepeatingAlertLimiter repeatingAlertLimiter;

    private static final DateTimeFormatter SLOT_TIME_FORMAT =
            DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm").withZone(ZoneId.of("Asia/Ho_Chi_Minh"));

    @Override
    @Transactional
    public CleaningResponse createCleaningTask(Long slotId) {
        TimeSlot slot = timeSlotRepository.findById(slotId)
                .orElseThrow(() -> new EntityNotFoundException("Time slot not found: " + slotId));
        Laboratory lab = findLabForCleaningRotation(slot.getLab().getId());
        CleaningEntity cleaning = cleaningRepository.findFirstBySlotId(slotId).orElseGet(() ->
                cleaningRepository.save(CleaningEntity.builder()
                        .slot(slot)
                        .status(CleaningStatus.PENDING)
                        .build()));
        autoAssignStudent(cleaning, lab);
        return toResponse(cleaning);
    }

    private void autoAssignStudent(CleaningEntity cleaning, Laboratory lab) {
        if (cleaning.getStatus() != CleaningStatus.PENDING || cleaning.getStaff() != null) {
            return;
        }

        Long labId = lab.getId();
        List<User> activeStudents = projectRepository.findFacilityMembers()
                .stream()
                .filter(user -> user.getId() != null)
                .filter(user -> user.hasRole("STUDENT"))
                .toList();
        if (activeStudents.isEmpty()) {
            notifyNoCleanerAvailable(cleaning);
            return;
        }

        Integer rotationRound = lab.getCleaningRotationRound();
        if (rotationRound == null || rotationRound < 1) {
            rotationRound = 1;
            lab.setCleaningRotationRound(rotationRound);
        }

        Set<Long> completedStaffIds = new HashSet<>(cleaningRepository
                .findCompletedStaffIdsByLabIdAndRotationRoundAndStatuses(
                        labId, rotationRound, COMPLETED_CLEANING_STATUSES));
        Set<Long> activeStudentIds = activeStudents.stream().map(User::getId).collect(Collectors.toSet());
        if (completedStaffIds.containsAll(activeStudentIds)) {
            rotationRound++;
            lab.setCleaningRotationRound(rotationRound);
            completedStaffIds = new HashSet<>(cleaningRepository
                    .findCompletedStaffIdsByLabIdAndRotationRoundAndStatuses(
                            labId, rotationRound, COMPLETED_CLEANING_STATUSES));
        }

        Set<Long> currentRoundCompletedStaffIds = completedStaffIds;
        Set<Long> assignedStaffIds = new HashSet<>(cleaningRepository.findAssignedStaffIdsByLabIdAndStatuses(
                labId, List.of(CleaningStatus.ASSIGNED)));
        List<User> availableStudents = activeStudents.stream()
                .filter(student -> !currentRoundCompletedStaffIds.contains(student.getId()))
                .filter(student -> !assignedStaffIds.contains(student.getId()))
                .toList();
        if (availableStudents.isEmpty()) {
            notifyNoCleanerAvailable(cleaning);
            return;
        }

        User selected = availableStudents.get(ThreadLocalRandom.current().nextInt(availableStudents.size()));
        cleaning.setRotationRound(rotationRound);
        cleaning.setStaff(selected);
        cleaning.setStatus(CleaningStatus.ASSIGNED);
        cleaning.setStartedAt(Instant.now());
        CleaningEntity saved = cleaningRepository.save(cleaning);
        notifyCleaningAssignment(saved, selected);
    }

    @Override
    @Transactional
    public CleaningResponse assignStaff(Long cleaningId, Long staffId) {
        CleaningEntity cleaning = cleaningRepository.findById(cleaningId)
                .orElseThrow(() -> new EntityNotFoundException("Cleaning task not found: " + cleaningId));
        assertManagerOwnsLab(getCurrentUser(), cleaning.getSlot().getLab());
        Laboratory lab = findLabForCleaningRotation(cleaning.getSlot().getLab().getId());
        assignToStudent(cleaning, staffId, lab.getCleaningRotationRound());
        CleaningEntity saved = cleaningRepository.save(cleaning);
        notifyCleaningAssignment(saved, saved.getStaff());
        return toResponse(saved);
    }

    @Override
    @Transactional
    public List<CleaningResponse> assignCleaningTasks(Long slotId, List<Long> assigneeIds) {
        if (assigneeIds == null || assigneeIds.isEmpty()) {
            throw new IllegalArgumentException("At least one assignee is required");
        }

        TimeSlot slot = timeSlotRepository.findActiveById(slotId)
                .orElseThrow(() -> new EntityNotFoundException("Time slot not found: " + slotId));
        assertManagerOwnsLab(getCurrentUser(), slot.getLab());
        Laboratory lab = findLabForCleaningRotation(slot.getLab().getId());

        return assigneeIds.stream()
                .distinct()
                .map(assigneeId -> assignCleaningForSlot(slot, assigneeId, lab.getCleaningRotationRound()))
                .map(this::toResponse)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<EligibleCleanerResponse> getEligibleCleaners(Long slotId) {
        TimeSlot slot = timeSlotRepository.findActiveById(slotId)
                .orElseThrow(() -> new EntityNotFoundException("Time slot not found: " + slotId));
        assertManagerOwnsLab(getCurrentUser(), slot.getLab());

        return bookingRepository.findBySlotIdAndStatusIn(slotId, ELIGIBLE_BOOKING_STATUSES)
                .stream()
                .map(booking -> EligibleCleanerResponse.builder()
                        .userId(booking.getUser().getId())
                        .fullName(booking.getUser().getFullName())
                        .email(booking.getUser().getEmail())
                        .bookingId(booking.getId())
                        .bookingStatus(booking.getStatus())
                        .checkedIn(booking.getStatus() == BookingStatus.CHECKED_IN)
                        .build())
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<CleaningResponse> getLabCleaningTasks(Long labId) {
        Laboratory lab = laboratoryRepository.findById(labId)
                .orElseThrow(() -> new EntityNotFoundException("Lab not found: " + labId));
        assertManagerOwnsLab(getCurrentUser(), lab);

        List<TimeSlot> slots = timeSlotRepository.findUsableByLabId(labId, Instant.now(), HIDDEN_SLOT_STATUSES);
        if (slots.isEmpty()) {
            return List.of();
        }

        List<Long> slotIds = slots.stream().map(TimeSlot::getId).toList();
        Map<Long, List<CleaningEntity>> cleaningsBySlotId = cleaningRepository
                .findActiveBySlotIdIn(slotIds)
                .stream()
                .collect(Collectors.groupingBy(cleaning -> cleaning.getSlot().getId()));

        List<CleaningResponse> responses = new ArrayList<>();
        for (TimeSlot slot : slots) {
            List<CleaningEntity> cleanings = cleaningsBySlotId.getOrDefault(slot.getId(), List.of());
            if (cleanings.isEmpty()) {
                responses.add(toPendingResponse(slot));
            } else {
                cleanings.stream()
                        .map(this::toResponse)
                        .forEach(responses::add);
            }
        }
        return responses;
    }

    @Override
    @Transactional(readOnly = true)
    public List<CleaningResponse> getMyCleaningTasks() {
        User currentUser = getCurrentUser();
        if (!currentUser.hasRole("STUDENT")) {
            throw new AccessDeniedException("Only students can view their cleaning tasks");
        }
        return cleaningRepository.findActiveByStaffId(currentUser.getId()).stream()
                .map(this::toResponse)
                .toList();
    }

    @Override
    @Transactional
    public CleaningResponse confirmCompleted(Long cleaningId) {
        return completeCleaningTask(cleaningId);
    }

    @Override
    @Transactional
    public CleaningResponse completeCleaningTask(Long cleaningId) {
        CleaningEntity cleaning = cleaningRepository.findById(cleaningId)
                .orElseThrow(() -> new EntityNotFoundException("Cleaning task not found: " + cleaningId));
        User currentUser = getCurrentUser();

        if (!currentUser.hasRole("STUDENT")) {
            throw new AccessDeniedException("Only students can complete cleaning tasks");
        }
        if (cleaning.getStaff() == null || !cleaning.getStaff().getId().equals(currentUser.getId())) {
            throw new AccessDeniedException("Students can only complete their own cleaning tasks");
        }
        if (cleaning.getStatus() == CleaningStatus.PENDING) {
            throw new IllegalStateException("Cleaning task must be assigned before completion");
        }
        if (cleaning.getStatus() == CleaningStatus.CANCELLED) {
            throw new IllegalStateException("Cancelled cleaning task cannot be completed");
        }
        if (cleaning.getStatus() == CleaningStatus.DONE || cleaning.getStatus() == CleaningStatus.COMPLETED) {
            throw new IllegalStateException("Cleaning task has already been completed");
        }

        Laboratory lab = findLabForCleaningRotation(cleaning.getSlot().getLab().getId());
        cleaning.setStatus(CleaningStatus.DONE);
        cleaning.setCompletedAt(Instant.now());
        if (cleaning.getRotationRound() == null) {
            cleaning.setRotationRound(lab.getCleaningRotationRound());
        }
        CleaningEntity saved = cleaningRepository.save(cleaning);
        facilityNotificationService.notifyFacilityManagers(NotificationEventType.CLEANING_TASK_COMPLETED,
                "Đã hoàn thành vệ sinh",
                displayName(currentUser) + " đã hoàn thành vệ sinh sau ca " + slotLabel(saved.getSlot()) + ".",
                NotificationTargetModule.CLEANING, saved.getId(), true);
        return toResponse(saved);
    }

    @Override
    @Transactional
    public CleaningResponse cancelCleaningTask(Long cleaningId) {
        CleaningEntity cleaning = cleaningRepository.findById(cleaningId)
                .orElseThrow(() -> new EntityNotFoundException("Cleaning task not found: " + cleaningId));
        assertManagerOwnsLab(getCurrentUser(), cleaning.getSlot().getLab());
        findLabForCleaningRotation(cleaning.getSlot().getLab().getId());

        if (cleaning.getStatus() == CleaningStatus.DONE || cleaning.getStatus() == CleaningStatus.COMPLETED) {
            throw new IllegalStateException("Completed cleaning task cannot be cancelled");
        }

        cleaning.setStatus(CleaningStatus.CANCELLED);
        CleaningEntity saved = cleaningRepository.save(cleaning);
        notifyCleaningCancelled(saved);
        return toResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public List<CleaningResponse> getPendingCleanings() {
        return getMyCleaningTasks();
    }

    private CleaningEntity assignCleaningForSlot(TimeSlot slot, Long assigneeId, Integer rotationRound) {
        if (cleaningRepository.existsActiveNonCancelledBySlotIdAndStaffId(slot.getId(), assigneeId)) {
            throw new IllegalStateException("Student is already assigned to this cleaning task");
        }

        CleaningEntity cleaning = cleaningRepository.findFirstBySlotIdAndStaffIsNullAndStatus(
                        slot.getId(),
                        CleaningStatus.PENDING
                )
                .orElseGet(() -> CleaningEntity.builder()
                        .slot(slot)
                        .status(CleaningStatus.PENDING)
                        .build());
        assignToStudent(cleaning, assigneeId, rotationRound);
        CleaningEntity saved = cleaningRepository.save(cleaning);
        notifyCleaningAssignment(saved, saved.getStaff());
        return saved;
    }

    private void assignToStudent(CleaningEntity cleaning, Long staffId, Integer rotationRound) {
        User staff = userRepository.findById(staffId)
                .orElseThrow(() -> new EntityNotFoundException("Student not found: " + staffId));

        if (!bookingRepository.existsBySlotIdAndUserIdAndStatusIn(
                cleaning.getSlot().getId(),
                staffId,
                ELIGIBLE_BOOKING_STATUSES
        )) {
            throw new AccessDeniedException("Student is not eligible for this cleaning task");
        }
        if (cleaning.getStatus() == CleaningStatus.DONE || cleaning.getStatus() == CleaningStatus.COMPLETED) {
            throw new IllegalStateException("Completed cleaning task cannot be reassigned");
        }
        if (cleaning.getStatus() == CleaningStatus.CANCELLED) {
            throw new IllegalStateException("Cancelled cleaning task cannot be reassigned");
        }

        cleaning.setStaff(staff);
        cleaning.setStatus(CleaningStatus.ASSIGNED);
        cleaning.setStartedAt(Instant.now());
        cleaning.setRotationRound(rotationRound);
    }

    private Laboratory findLabForCleaningRotation(Long labId) {
        return laboratoryRepository.findByIdForCleaningRotation(labId)
                .orElseThrow(() -> new EntityNotFoundException("Lab not found: " + labId));
    }

    private void notifyCleaningAssignment(CleaningEntity cleaning, User student) {
        TimeSlot slot = cleaning.getSlot();
        notificationEmitter.emit(student.getId(), NotificationEventType.CLEANING_TASK_ASSIGNED,
                "Đã phân công vệ sinh PTN",
                "Bạn được phân công vệ sinh sau ca lab vừa kết thúc.",
                NotificationTargetModule.CLEANING, cleaning.getId(), null);
        bookingOutboxService.enqueueEmail(cleaning.getId(), BookingEmailType.CLEANING_ASSIGNED,
                student.getEmail(), BookingEmailData.builder()
                        .studentName(student.getFullName())
                        .labName(slot.getLab().getLabName())
                        .startTime(slot.getStartTime())
                        .endTime(slot.getEndTime())
                        .status(CleaningStatus.ASSIGNED.name())
                        .build());
    }

    /**
     * Nobody could be picked automatically: the facility managers must assign the task by hand. The scheduler retries
     * every minute, so the alert (in-app and email) is capped by {@link
     * com.web.labportalbackend.notification.service.RepeatingAlertLimiter}; retries beyond the cap stay silent.
     */
    private void notifyNoCleanerAvailable(CleaningEntity cleaning) {
        if (!repeatingAlertLimiter.tryAcquire(NotificationEventType.CLEANING_UNASSIGNED, cleaning.getId())) {
            return;
        }
        facilityNotificationService.notifyFacilityManagers(NotificationEventType.CLEANING_UNASSIGNED,
                "Chưa có người vệ sinh",
                "Không tìm được thành viên phù hợp để tự động phân công vệ sinh sau ca "
                        + slotLabel(cleaning.getSlot()) + ". Vui lòng phân công thủ công.",
                NotificationTargetModule.CLEANING, cleaning.getId(), true);
    }

    /** The student who held the task is told it was cancelled; a task nobody held needs no message. */
    private void notifyCleaningCancelled(CleaningEntity cleaning) {
        User staff = cleaning.getStaff();
        if (staff == null) {
            return;
        }
        String title = "Phân công vệ sinh đã bị hủy";
        String message = "Nhiệm vụ vệ sinh sau ca " + slotLabel(cleaning.getSlot()) + " đã bị Quản lý CSVC hủy.";
        notificationEmitter.emitToActiveRecipients(List.of(staff.getId()), NotificationEventType.CLEANING_TASK_CANCELLED,
                title, message, NotificationTargetModule.CLEANING, cleaning.getId(), null);
        emailSender.send(List.of(staff.getEmail()), title, message);
    }

    private static String slotLabel(TimeSlot slot) {
        return SLOT_TIME_FORMAT.format(slot.getStartTime()) + " - " + SLOT_TIME_FORMAT.format(slot.getEndTime());
    }

    private static String displayName(User user) {
        return user.getFullName() == null || user.getFullName().isBlank() ? user.getUsername() : user.getFullName();
    }

    private CleaningResponse toResponse(CleaningEntity cleaning) {
        long participantCount = bookingRepository.countActiveByTimeSlotIdAndStatusIn(
                cleaning.getSlot().getId(),
                ELIGIBLE_BOOKING_STATUSES
        );
        return CleaningMapper.toResponse(cleaning, participantCount);
    }

    private CleaningResponse toPendingResponse(TimeSlot slot) {
        long participantCount = bookingRepository.countActiveByTimeSlotIdAndStatusIn(
                slot.getId(),
                ELIGIBLE_BOOKING_STATUSES
        );
        return CleaningResponse.builder()
                .id(null)
                .slotId(slot.getId())
                .labId(slot.getLab().getId())
                .labName(slot.getLab().getLabName())
                .startTime(slot.getStartTime())
                .endTime(slot.getEndTime())
                .slotStatus(slot.getStatus())
                .participantCount(participantCount)
                .status(CleaningStatus.PENDING)
                .build();
    }

    private void assertManagerOwnsLab(User currentUser, Laboratory lab) {
        if (!facilityAccessService.canManageFacility(currentUser)) {
            throw new AccessDeniedException("Only facility managers can manage cleaning tasks");
        }
    }

    private User getCurrentUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getName() == null) {
            throw new AccessDeniedException("Authentication is required");
        }
        return userRepository.findByUsername(authentication.getName())
                .orElseThrow(() -> new EntityNotFoundException("Current user not found"));
    }
}
