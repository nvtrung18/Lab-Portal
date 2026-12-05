package com.web.labportalbackend.booking.service.impl;

import com.web.labportalbackend.admin.systemconfig.dto.SystemConfigResponse;
import com.web.labportalbackend.admin.systemconfig.service.SystemConfigService;
import com.web.labportalbackend.booking.entity.Booking;
import com.web.labportalbackend.booking.entity.PenaltyEntity;
import com.web.labportalbackend.booking.entity.TimeSlot;
import com.web.labportalbackend.booking.event.BookingEmailType;
import com.web.labportalbackend.booking.outbox.BookingOutboxService;
import com.web.labportalbackend.booking.repository.BookingRepository;
import com.web.labportalbackend.booking.repository.CleaningRepository;
import com.web.labportalbackend.booking.repository.PenaltyRepository;
import com.web.labportalbackend.booking.repository.TimeSlotRepository;
import com.web.labportalbackend.booking.service.BookingTaskService;
import com.web.labportalbackend.booking.service.CleaningService;
import com.web.labportalbackend.booking.service.PenaltyService;
import com.web.labportalbackend.common.enums.BookingStatus;
import com.web.labportalbackend.common.enums.CleaningStatus;
import com.web.labportalbackend.common.enums.PenaltyStatus;
import com.web.labportalbackend.common.enums.PenaltyType;
import com.web.labportalbackend.common.enums.TimeSlotStatus;
import com.web.labportalbackend.common.email.BookingEmailData;
import com.web.labportalbackend.lab.service.FacilityNotificationService;
import com.web.labportalbackend.notification.enums.NotificationEventType;
import com.web.labportalbackend.notification.enums.NotificationTargetModule;
import com.web.labportalbackend.notification.service.NotificationEmitter;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class BookingTaskServiceImpl implements BookingTaskService {

    private static final String NO_SHOW_REASON = "Vắng mặt không thông báo";
    private static final List<TimeSlotStatus> HIDDEN_SLOT_STATUSES =
            List.of(TimeSlotStatus.CANCELLED, TimeSlotStatus.INACTIVE, TimeSlotStatus.ARCHIVED);

    private final BookingRepository bookingRepository;
    private final PenaltyRepository penaltyRepository;
    private final PenaltyService penaltyService;
    private final TimeSlotRepository timeSlotRepository;
    private final CleaningRepository cleaningRepository;
    private final CleaningService cleaningService;
    private final SystemConfigService systemConfigService;
    private final NotificationEmitter notificationEmitter;
    private final BookingOutboxService bookingOutboxService;
    private final FacilityNotificationService facilityNotificationService;

    private static final DateTimeFormatter SLOT_TIME_FORMAT =
            DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm").withZone(ZoneId.of("Asia/Ho_Chi_Minh"));

    @Override
    @Scheduled(cron = "${booking.task.cron:0 * * * * *}")
    @Transactional
    public int processNoShows() {
        Instant cutoff = checkinCutoff();
        List<Booking> candidates = bookingRepository.findNoShowCandidates(BookingStatus.APPROVED, cutoff);
        Map<Long, List<Booking>> noShowsBySlot = new LinkedHashMap<>();

        for (Booking booking : candidates) {
            booking.setStatus(BookingStatus.NO_SHOW);
            bookingRepository.save(booking);

            if (!penaltyRepository.existsByBookingIdAndTypeAndStatus(
                    booking.getId(),
                    PenaltyType.NO_SHOW,
                    PenaltyStatus.ACTIVE
            )) {
                PenaltyEntity penalty = PenaltyEntity.builder()
                        .user(booking.getUser())
                        .lab(booking.getLab())
                        .slot(booking.getTimeSlot())
                        .booking(booking)
                        .type(PenaltyType.NO_SHOW)
                        .point(1)
                        .reason(NO_SHOW_REASON)
                        .amount(penaltyService.getCurrentPenaltyAmount())
                        .status(PenaltyStatus.ACTIVE)
                        .build();
                penaltyRepository.save(penalty);
            }
            notificationEmitter.emit(booking.getUser().getId(), NotificationEventType.BOOKING_NO_SHOW,
                    "Vắng mặt không thông báo", "Bạn đã không check-in cho ca sử dụng tại "
                            + booking.getLab().getLabName() + ". Hệ thống đã ghi nhận vi phạm vắng mặt không thông báo.",
                    NotificationTargetModule.BOOKING, booking.getId(), null);
            enqueueBookingEmail(booking, BookingEmailType.NO_SHOW, NO_SHOW_REASON);
            noShowsBySlot.computeIfAbsent(booking.getTimeSlot().getId(), id -> new ArrayList<>()).add(booking);
        }
        noShowsBySlot.values().forEach(this::notifyFacilityOfNoShows);

        if (!candidates.isEmpty()) {
            log.info("Processed {} no-show booking(s)", candidates.size());
        }
        return candidates.size();
    }

    /** One message per session, however many students did not show up, so the people in charge are not flooded. */
    private void notifyFacilityOfNoShows(List<Booking> noShows) {
        TimeSlot slot = noShows.get(0).getTimeSlot();
        String names = noShows.stream()
                .map(booking -> booking.getUser().getFullName() == null || booking.getUser().getFullName().isBlank()
                        ? booking.getUser().getUsername() : booking.getUser().getFullName())
                .collect(Collectors.joining(", "));
        facilityNotificationService.notifyFacilityManagers(NotificationEventType.BOOKING_NO_SHOW_REPORTED,
                "Sinh viên vắng mặt trong ca sử dụng",
                noShows.size() + " sinh viên không check-in cho ca " + SLOT_TIME_FORMAT.format(slot.getStartTime())
                        + " - " + SLOT_TIME_FORMAT.format(slot.getEndTime()) + ": " + names
                        + ". Hệ thống đã ghi nhận vi phạm vắng mặt không thông báo.",
                NotificationTargetModule.BOOKING, slot.getId(), true);
    }

    @Override
    @Scheduled(cron = "${booking.task.cron:0 * * * * *}")
    @Transactional
    public int expirePastCheckinSlots() {
        List<TimeSlot> expiredSlots = timeSlotRepository.findCheckinExpiredSlots(
                List.of(TimeSlotStatus.AVAILABLE, TimeSlotStatus.FULL),
                checkinCutoff());
        expiredSlots.forEach(slot -> slot.setStatus(TimeSlotStatus.EXPIRED));
        if (!expiredSlots.isEmpty()) {
            timeSlotRepository.saveAll(expiredSlots);
            log.info("Expired {} time slot(s) after the check-in window", expiredSlots.size());
        }
        return expiredSlots.size();
    }

    @Override
    @Scheduled(cron = "${booking.task.cron:0 * * * * *}")
    public int createCleaningTasksForEndedSlots() {
        Instant cutoff = Instant.now();
        List<TimeSlot> newEndedSlots = timeSlotRepository.findEndedSlotsWithoutCleaning(
                cutoff, HIDDEN_SLOT_STATUSES);
        newEndedSlots.forEach(slot -> cleaningService.createCleaningTask(slot.getId()));

        List<Long> pendingSlotIds = cleaningRepository.findPendingUnassignedEndedSlotIds(
                cutoff, HIDDEN_SLOT_STATUSES, CleaningStatus.PENDING);
        pendingSlotIds.forEach(cleaningService::createCleaningTask);
        int created = newEndedSlots.size();

        if (created > 0) {
            log.info("Created {} cleaning task(s) for ended slots and retried {} pending assignment(s)",
                    created, pendingSlotIds.size());
        } else if (!pendingSlotIds.isEmpty()) {
            log.info("Retried {} pending cleaning assignment(s)", pendingSlotIds.size());
        }
        return created;
    }

    @Override
    @Scheduled(cron = "${booking.task.cron:0 * * * * *}")
    @Transactional
    public int completeEndedSessions() {
        Instant now = Instant.now();
        List<Booking> endedSessions = bookingRepository.findEndedSessionCandidates(
                List.of(BookingStatus.CHECKED_IN, BookingStatus.IN_PROGRESS), now);
        endedSessions.forEach(booking -> booking.setStatus(BookingStatus.COMPLETED));
        if (!endedSessions.isEmpty()) {
            bookingRepository.saveAll(endedSessions);
            endedSessions.forEach(booking -> notificationEmitter.emit(
                    booking.getUser().getId(),
                    NotificationEventType.BOOKING_SESSION_COMPLETED,
                    "Ca sử dụng đã kết thúc",
                    "Ca sử dụng tại " + booking.getLab().getLabName() + " đã tự động kết thúc theo lịch.",
                    NotificationTargetModule.BOOKING,
                    booking.getId(),
                    null
            ));
            endedSessions.forEach(booking -> enqueueBookingEmail(booking, BookingEmailType.SESSION_COMPLETED,
                    "Ca sử dụng đã tự động kết thúc theo lịch."));
            log.info("Automatically completed {} ended lab session(s)", endedSessions.size());
        }
        List<TimeSlot> endedSlots = timeSlotRepository.findEndedSessionSlots(
                List.of(TimeSlotStatus.AVAILABLE, TimeSlotStatus.FULL, TimeSlotStatus.EXPIRED), now);
        endedSlots.forEach(slot -> slot.setStatus(TimeSlotStatus.CLOSED));
        if (!endedSlots.isEmpty()) {
            timeSlotRepository.saveAll(endedSlots);
            log.info("Automatically closed {} ended lab slot(s)", endedSlots.size());
        }
        return endedSessions.size();
    }

    private void enqueueBookingEmail(Booking booking, BookingEmailType emailType, String note) {
        bookingOutboxService.enqueueEmail(booking.getId(), emailType, booking.getUser().getEmail(),
                BookingEmailData.builder()
                        .studentName(booking.getUser().getFullName())
                        .labName(booking.getLab().getLabName())
                        .startTime(booking.getStartTime())
                        .endTime(booking.getEndTime())
                        .status(booking.getStatus().name())
                        .note(note)
                        .build());
    }

    private Instant checkinCutoff() {
        SystemConfigResponse config = systemConfigService.getConfig();
        if (config == null || config.booking() == null || config.booking().checkinWindowMinutes() <= 0) {
            throw new IllegalStateException("Valid booking check-in configuration is required");
        }
        return Instant.now().minus(config.booking().checkinWindowMinutes(), ChronoUnit.MINUTES);
    }
}
