package com.web.labportalbackend.booking.service.impl;

import com.web.labportalbackend.admin.audit.enums.AuditAction;
import com.web.labportalbackend.admin.audit.enums.AuditModule;
import com.web.labportalbackend.admin.audit.service.AuditLogService;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.booking.dto.request.StudentSelfCheckinRequest;
import com.web.labportalbackend.booking.dto.response.BookingResponse;
import com.web.labportalbackend.booking.dto.response.CheckinQrResponse;
import com.web.labportalbackend.booking.dto.response.CheckinQrHistoryResponse;
import com.web.labportalbackend.booking.dto.response.CheckinQrRequestResponse;
import com.web.labportalbackend.booking.entity.Booking;
import com.web.labportalbackend.booking.entity.StudentSelfCheckinLogEntity;
import com.web.labportalbackend.booking.event.BookingEmailType;
import com.web.labportalbackend.booking.outbox.BookingOutboxService;
import com.web.labportalbackend.booking.mapper.BookingMapper;
import com.web.labportalbackend.booking.repository.BookingRepository;
import com.web.labportalbackend.booking.repository.StudentSelfCheckinLogRepository;
import com.web.labportalbackend.booking.service.CheckinService;
import com.web.labportalbackend.booking.service.CheckinWindowPolicy;
import com.web.labportalbackend.common.enums.BookingStatus;
import com.web.labportalbackend.common.email.AfterCommitEmailSender;
import com.web.labportalbackend.common.email.BookingEmailData;
import com.web.labportalbackend.common.enums.TimeSlotStatus;
import com.web.labportalbackend.common.location.GeoDistance;
import com.web.labportalbackend.common.network.IpNetworkMatcher;
import com.web.labportalbackend.face.entity.FaceCheckinLogEntity;
import com.web.labportalbackend.face.enums.FaceCheckinMethod;
import com.web.labportalbackend.face.enums.FaceCheckinResult;
import com.web.labportalbackend.face.enums.FaceFallbackReason;
import com.web.labportalbackend.face.repository.FaceCheckinLogRepository;
import com.web.labportalbackend.face.service.FaceFallbackPolicy;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.entity.LaboratoryAllowedNetwork;
import com.web.labportalbackend.lab.repository.LaboratoryRepository;
import com.web.labportalbackend.lab.repository.LaboratoryAllowedNetworkRepository;
import com.web.labportalbackend.notification.enums.NotificationEventType;
import com.web.labportalbackend.notification.enums.NotificationTargetModule;
import com.web.labportalbackend.notification.service.NotificationEmitter;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.nio.charset.StandardCharsets;
import java.math.BigDecimal;
import java.math.RoundingMode;

@Service
@RequiredArgsConstructor
public class CheckinServiceImpl implements CheckinService {

    private static final String TOKEN_PREFIX = "checkin:token:";
    private static final String QR_REQUEST_PREFIX = "checkin:qr-request:";
    private static final String QR_REQUEST_BOOKING_PREFIX = "checkin:qr-request:booking:";
    private static final String QR_REQUEST_LAB_PREFIX = "checkin:qr-request:lab:";
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final BookingRepository bookingRepository;
    private final UserRepository userRepository;
    private final LaboratoryRepository laboratoryRepository;
    private final StringRedisTemplate redisTemplate;
    private final CheckinWindowPolicy checkinWindowPolicy;
    private final FaceFallbackPolicy faceFallbackPolicy;
    private final FaceCheckinLogRepository faceCheckinLogRepository;
    private final LaboratoryAllowedNetworkRepository laboratoryAllowedNetworkRepository;
    private final StudentSelfCheckinLogRepository studentSelfCheckinLogRepository;
    private final AuditLogService auditLogService;
    private final NotificationEmitter notificationEmitter;
    private final BookingOutboxService bookingOutboxService;
    private final com.web.labportalbackend.lab.security.FacilityAccessService facilityAccessService;
    private final AfterCommitEmailSender emailSender;

    @Override
    @Transactional
    public BookingResponse selfCheckinByCurrentStudent(StudentSelfCheckinRequest request, String clientIp) {
        User student = getCurrentUser();
        if (!student.hasRole("STUDENT")) {
            throw new AccessDeniedException("Chỉ sinh viên mới được tự check-in.");
        }

        Booking booking = bookingRepository.findById(request.bookingId())
                .orElseThrow(() -> new EntityNotFoundException("Không tìm thấy đăng ký sử dụng PTN."));
        if (booking.getUser() == null || !Objects.equals(booking.getUser().getId(), student.getId())) {
            throw new AccessDeniedException("Bạn không có quyền check-in cho đăng ký này.");
        }
        validateBookingCanCheckIn(booking);
        checkinWindowPolicy.validate(booking, Instant.now());

        Laboratory laboratory = booking.getLab();
        if (laboratory == null || laboratory.getId() == null
                || !Boolean.TRUE.equals(laboratory.getCheckinEnabled())) {
            throw new IllegalStateException("PTN chưa bật tự check-in bằng vị trí và mạng.");
        }
        validateCheckinPolicy(laboratory);

        String normalizedClientIp = IpNetworkMatcher.normalizeAddress(clientIp);
        if (!isAllowedNetwork(laboratory.getId(), normalizedClientIp)) {
            throw new AccessDeniedException("Sai IP/mạng: mạng hiện tại không được phép check-in tại PTN này.");
        }
        if (request.accuracyMeters().compareTo(BigDecimal.valueOf(laboratory.getCheckinMaxAccuracyMeters())) > 0) {
            throw new IllegalStateException("Sai GPS: độ chính xác GPS hiện tại chưa đạt yêu cầu của PTN.");
        }

        double distance = GeoDistance.distanceMeters(
                request.latitude().doubleValue(), request.longitude().doubleValue(),
                laboratory.getCheckinLatitude().doubleValue(), laboratory.getCheckinLongitude().doubleValue());
        if (distance > laboratory.getCheckinRadiusMeters()) {
            throw new AccessDeniedException("Sai GPS: vị trí hiện tại nằm ngoài bán kính check-in của PTN.");
        }

        booking.setStatus(BookingStatus.CHECKED_IN);
        Booking saved = bookingRepository.save(booking);
        studentSelfCheckinLogRepository.save(StudentSelfCheckinLogEntity.builder()
                .booking(saved)
                .user(student)
                .lab(laboratory)
                .clientIp(normalizedClientIp)
                .latitude(request.latitude())
                .longitude(request.longitude())
                .accuracyMeters(request.accuracyMeters())
                .distanceMeters(BigDecimal.valueOf(distance).setScale(2, RoundingMode.HALF_UP))
                .build());
        notifyCheckedIn(saved, "GPS và mạng sinh viên");
        auditLogService.log(student, AuditAction.STUDENT_SELF_CHECKIN, AuditModule.BOOKING,
                "BOOKING", saved.getId(), "Student self check-in passed network and GPS validation");
        return BookingMapper.toResponse(saved);
    }

    @Override
    @Transactional
    public CheckinQrResponse requestQrForCurrentStudent(Long bookingId, FaceFallbackReason fallbackReason, String customReason) {
        User currentUser = getCurrentUser();
        if (!currentUser.hasRole("STUDENT")) {
            throw new AccessDeniedException("Chỉ sinh viên mới được tạo mã QR check-in.");
        }

        Booking booking = bookingRepository.findById(bookingId)
                .orElseThrow(() -> new EntityNotFoundException("Không tìm thấy đăng ký sử dụng PTN."));
        validateStudentCanCreateQr(booking, currentUser);
        faceFallbackPolicy.assertQrAllowed(booking, fallbackReason);
        String normalizedReason = fallbackReason == FaceFallbackReason.OTHER
                ? normalizeCustomReason(customReason) : fallbackReason.name();

        Instant now = Instant.now();
        Instant requestExpiresAt = booking.getEndTime();
        Duration ttl = Duration.between(now, requestExpiresAt);
        if (ttl.isNegative() || ttl.isZero()) {
            throw new IllegalStateException("Đã quá thời gian check-in.");
        }

        List<User> managers = facilityAccessService.requestRecipients();
        if (managers.isEmpty()) {
            throw new IllegalStateException("PTN chưa có quản lý để duyệt yêu cầu QR.");
        }
        String existingRequestId = redisTemplate.opsForValue().get(qrRequestBookingKey(bookingId));
        QrRequest existing = existingRequestId == null ? null : readQrRequest(existingRequestId);
        if (existing != null && existing.studentId().equals(currentUser.getId()) && !"REJECTED".equals(existing.status())) {
            return toStudentResponse(existing, "Yêu cầu QR đã được gửi trước đó.");
        }

        String requestId = UUID.randomUUID().toString();
        QrRequest request = new QrRequest(requestId, bookingId, currentUser.getId(), booking.getLab().getId(),
                fallbackReason, normalizedReason, "PENDING", null, requestExpiresAt);
        // Every facility manager hears about the request, so whoever is on duty can review it.
        String requestTitle = "Yêu cầu QR check-in";
        String requestMessage = currentUser.getFullName() + " xin QR cho ca #" + booking.getId()
                + ". Lý do: " + normalizedReason;
        notificationEmitter.emitToActiveRecipients(managers.stream().map(User::getId).toList(),
                NotificationEventType.QR_CHECKIN_REQUESTED, requestTitle, requestMessage,
                NotificationTargetModule.FACE, booking.getId(), null);
        emailSender.send(managers.stream().map(User::getEmail).toList(), requestTitle, requestMessage);
        writeQrRequest(request, ttl);
        redisTemplate.opsForValue().set(qrRequestBookingKey(bookingId), requestId, ttl);
        redisTemplate.opsForSet().add(qrRequestLabKey(booking.getLab().getId()), requestId);
        redisTemplate.expire(qrRequestLabKey(booking.getLab().getId()), ttl);
        return CheckinQrResponse.builder()
                .requestId(requestId)
                .status("PENDING")
                .expiresAt(requestExpiresAt)
                .message("Đã gửi yêu cầu QR tới quản lý PTN.")
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public CheckinQrResponse getCurrentStudentQrRequest(Long bookingId) {
        User student = getCurrentUser();
        String requestId = redisTemplate.opsForValue().get(qrRequestBookingKey(bookingId));
        QrRequest request = requestId == null ? null : readQrRequest(requestId);
        if (request == null || !request.studentId().equals(student.getId())) {
            throw new EntityNotFoundException("Không tìm thấy yêu cầu QR còn hiệu lực.");
        }
        String message = switch (request.status()) {
            case "APPROVED" -> "Quản lý đã duyệt yêu cầu QR.";
            case "REJECTED" -> "Quản lý đã từ chối yêu cầu QR.";
            default -> "Yêu cầu QR đang chờ quản lý duyệt.";
        };
        if ("USED".equals(request.status())) {
            message = "Mã QR đã được sử dụng để check-in.";
        }
        return toStudentResponse(request, message);
    }

    @Override
    @Transactional(readOnly = true)
    public List<CheckinQrHistoryResponse> getCurrentStudentQrHistory() {
        User student = getCurrentUser();
        Instant now = Instant.now();
        return bookingRepository.findCurrentQrHistoryBookingsForUser(student.getId(), now).stream()
                .map(booking -> {
                    String requestId = redisTemplate.opsForValue().get(qrRequestBookingKey(booking.getId()));
                    QrRequest request = requestId == null ? null : readQrRequest(requestId);
                    if (request == null || !request.studentId().equals(student.getId())) {
                        return null;
                    }
                    return new CheckinQrHistoryResponse(
                            request.requestId(), request.bookingId(), request.fallbackReason(), request.reason(),
                            request.status(), request.token(), request.expiresAt());
                })
                .filter(Objects::nonNull)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<CheckinQrRequestResponse> getPendingQrRequestsForCurrentManager() {
        Laboratory lab = getManagedLab(getCurrentUser());
        Set<String> requestIds = redisTemplate.opsForSet().members(qrRequestLabKey(lab.getId()));
        if (requestIds == null) return List.of();
        return requestIds.stream().map(this::readQrRequest).filter(Objects::nonNull)
                .filter(request -> "PENDING".equals(request.status()))
                .map(this::toManagerResponse).toList();
    }

    @Override
    @Transactional
    public CheckinQrRequestResponse reviewQrRequestByCurrentManager(String requestId, boolean approved) {
        Laboratory lab = getManagedLab(getCurrentUser());
        QrRequest request = readQrRequest(requestId);
        if (request == null) throw new EntityNotFoundException("Yêu cầu QR không tồn tại hoặc đã hết hạn.");
        if (!request.labId().equals(lab.getId())) throw new AccessDeniedException("Bạn không có quyền duyệt yêu cầu QR của PTN này.");
        if (!"PENDING".equals(request.status())) throw new IllegalStateException("Yêu cầu QR đã được xử lý.");
        Duration remaining = Duration.between(Instant.now(), request.expiresAt());
        if (remaining.isNegative() || remaining.isZero()) throw new IllegalStateException("Yêu cầu QR đã hết hạn.");

        String token = null;
        Instant reviewedExpiresAt = request.expiresAt();
        if (approved) {
            token = createToken();
            redisTemplate.opsForValue().set(tokenKey(token), request.bookingId() + "|"
                    + request.fallbackReason().name() + "|" + encode(request.reason()), remaining);
        }
        QrRequest reviewed = new QrRequest(request.requestId(), request.bookingId(), request.studentId(), request.labId(),
                request.fallbackReason(), request.reason(), approved ? "APPROVED" : "REJECTED", token, reviewedExpiresAt);
        writeQrRequest(reviewed, remaining);
        String reviewTitle = approved ? "Yêu cầu QR đã được duyệt" : "Yêu cầu QR đã bị từ chối";
        String reviewMessage = approved ? "Quản lý CSVC đã duyệt yêu cầu QR check-in của bạn."
                : "Quản lý CSVC đã từ chối yêu cầu QR check-in của bạn.";
        notificationEmitter.emit(request.studentId(), NotificationEventType.QR_CHECKIN_REVIEWED,
                reviewTitle, reviewMessage, NotificationTargetModule.FACE, request.bookingId(), null);
        userRepository.findById(request.studentId())
                .ifPresent(student -> emailSender.send(List.of(student.getEmail()), reviewTitle, reviewMessage));
        return toManagerResponse(reviewed);
    }

    @Override
    @Transactional
    public BookingResponse confirmByCurrentManager(String token) {
        User currentUser = getCurrentUser();
        if (!facilityAccessService.canManageFacility(currentUser)) {
            throw new AccessDeniedException("Chỉ Quản lý CSVC mới được xác nhận có mặt.");
        }

        String normalizedToken = token == null ? "" : token.trim();
        String redisKey = tokenKey(normalizedToken);
        String tokenValue = redisTemplate.opsForValue().get(redisKey);
        if (tokenValue == null) {
            throw invalidQrToken();
        }
        QrFallbackToken fallbackToken = parseTokenValue(tokenValue);

        Booking booking = bookingRepository.findById(fallbackToken.bookingId())
                .orElseThrow(() -> new EntityNotFoundException("Không tìm thấy đăng ký sử dụng PTN."));
        validateManagerCanConfirmQr(booking, currentUser);
        faceFallbackPolicy.assertQrAllowed(booking, fallbackToken.reason());
        if (!Boolean.TRUE.equals(redisTemplate.delete(redisKey))) {
            throw invalidQrToken();
        }
        markQrRequestUsed(fallbackToken.bookingId(), normalizedToken);

        booking.setStatus(BookingStatus.CHECKED_IN);
        Booking saved = bookingRepository.save(booking);
        recordFallback(saved, currentUser, FaceCheckinMethod.QR_FALLBACK, fallbackToken.reasonText());
        notifyCheckedIn(saved, "QR fallback");
        auditLogService.log(currentUser, AuditAction.QR_FALLBACK_CHECKIN, AuditModule.FACE,
                "BOOKING", saved.getId(), "QR fallback check-in: " + fallbackToken.reasonText());
        return BookingMapper.toResponse(saved);
    }

    @Override
    @Transactional
    public BookingResponse manualCheckinByCurrentManager(Long bookingId, String reason) {
        User currentUser = getCurrentUser();
        if (!facilityAccessService.canManageFacility(currentUser)) {
            throw new AccessDeniedException("Chỉ Quản lý CSVC mới được check-in thủ công.");
        }
        String normalizedReason = normalizeManualReason(reason);
        Booking booking = bookingRepository.findById(bookingId)
                .orElseThrow(() -> new EntityNotFoundException("Không tìm thấy đăng ký sử dụng PTN."));
        validateManagerCanConfirm(booking, currentUser);
        faceFallbackPolicy.assertManualAllowed();

        booking.setStatus(BookingStatus.CHECKED_IN);
        Booking saved = bookingRepository.save(booking);
        recordFallback(saved, currentUser, FaceCheckinMethod.MANUAL, normalizedReason);
        notifyCheckedIn(saved, "Check-in thủ công");
        auditLogService.log(currentUser, AuditAction.MANUAL_CHECKIN, AuditModule.FACE,
                "BOOKING", saved.getId(), "Manual check-in override: " + normalizedReason);
        return BookingMapper.toResponse(saved);
    }

    private void validateStudentCanCreateQr(Booking booking, User student) {
        if (!booking.getUser().getId().equals(student.getId())) {
            throw new AccessDeniedException("Bạn không có quyền tạo mã QR cho đăng ký này.");
        }
        validateBookingCanCheckIn(booking);
        checkinWindowPolicy.validate(booking, Instant.now());
    }

    private void notifyCheckedIn(Booking booking, String method) {
        notificationEmitter.emit(booking.getUser().getId(), NotificationEventType.BOOKING_CHECKED_IN,
                "Đã xác nhận check-in", "Bạn đã được xác nhận check-in tại " + booking.getLab().getLabName() + ".",
                NotificationTargetModule.BOOKING, booking.getId(), null);
        bookingOutboxService.enqueueEmail(booking.getId(), BookingEmailType.CHECKED_IN, booking.getUser().getEmail(),
                BookingEmailData.builder()
                        .studentName(booking.getUser().getFullName())
                        .labName(booking.getLab().getLabName())
                        .startTime(booking.getStartTime())
                        .endTime(booking.getEndTime())
                        .status(booking.getStatus().name())
                        .note(method)
                        .build());
    }

    private void validateManagerCanConfirm(Booking booking, User manager) {
        if (!facilityAccessService.canManageFacility(manager)) {
            throw new AccessDeniedException("Bạn không có quyền xác nhận cho PTN này.");
        }
        validateBookingCanCheckIn(booking);
        checkinWindowPolicy.validate(booking, Instant.now());
    }

    private void validateManagerCanConfirmQr(Booking booking, User manager) {
        if (!facilityAccessService.canManageFacility(manager)) {
            throw new AccessDeniedException("Bạn không có quyền xác nhận cho PTN này.");
        }
        validateBookingCanCheckIn(booking);
        Instant now = Instant.now();
        if (now.isBefore(checkinWindowPolicy.opensAt(booking))) {
            throw new IllegalStateException("Chưa đến giờ check-in. Có thể check-in trước giờ bắt đầu 5 phút.");
        }
        if (booking.getEndTime() == null || !now.isBefore(booking.getEndTime())) {
            throw new IllegalStateException("Ca sử dụng PTN đã kết thúc.");
        }
    }

    private void validateBookingCanCheckIn(Booking booking) {
        if (booking.getStatus() == BookingStatus.CHECKED_IN) {
            throw new IllegalStateException("Đã xác nhận có mặt.");
        }
        if (booking.getStatus() != BookingStatus.APPROVED) {
            throw new IllegalStateException("Đăng ký chưa được phê duyệt.");
        }
        if (booking.getTimeSlot() == null || booking.getTimeSlot().getStatus() == TimeSlotStatus.CANCELLED) {
            throw new IllegalStateException("Khung giờ sử dụng đã bị hủy.");
        }
    }

    private void validateCheckinPolicy(Laboratory laboratory) {
        if (laboratory.getCheckinLatitude() == null || laboratory.getCheckinLongitude() == null
                || laboratory.getCheckinRadiusMeters() == null || laboratory.getCheckinMaxAccuracyMeters() == null
                || laboratory.getCheckinRadiusMeters() <= 0 || laboratory.getCheckinMaxAccuracyMeters() <= 0) {
            throw new IllegalStateException("Cấu hình vị trí và độ chính xác GPS của PTN chưa đầy đủ.");
        }
    }

    private boolean isAllowedNetwork(Long laboratoryId, String clientIp) {
        return laboratoryAllowedNetworkRepository
                .findByLaboratoryIdAndActiveTrueAndDeletedFalseOrderByCreatedAtAscIdAsc(laboratoryId)
                .stream()
                .map(LaboratoryAllowedNetwork::getNetworkValue)
                .anyMatch(network -> {
                    try {
                        return IpNetworkMatcher.matches(clientIp, network);
                    } catch (IllegalArgumentException ignored) {
                        return false;
                    }
                });
    }

    private String createToken() {
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String tokenKey(String token) {
        return TOKEN_PREFIX + token;
    }

    private String qrRequestKey(String requestId) {
        return QR_REQUEST_PREFIX + requestId;
    }

    private String qrRequestBookingKey(Long bookingId) {
        return QR_REQUEST_BOOKING_PREFIX + bookingId;
    }

    private String qrRequestLabKey(Long labId) {
        return QR_REQUEST_LAB_PREFIX + labId;
    }

    private String encode(String value) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value.getBytes(StandardCharsets.UTF_8));
    }

    private String decode(String value) {
        return new String(Base64.getUrlDecoder().decode(value), StandardCharsets.UTF_8);
    }

    private void writeQrRequest(QrRequest request, Duration ttl) {
        String value = String.join("|", request.bookingId().toString(), request.studentId().toString(),
                request.labId().toString(), request.fallbackReason().name(), encode(request.reason()),
                request.status(), request.token() == null ? "" : request.token(), request.expiresAt().toString());
        redisTemplate.opsForValue().set(qrRequestKey(request.requestId()), value, ttl);
    }

    private QrRequest readQrRequest(String requestId) {
        String value = redisTemplate.opsForValue().get(qrRequestKey(requestId));
        if (value == null) return null;
        String[] parts = value.split("\\|", -1);
        if (parts.length != 8) return null;
        try {
            return new QrRequest(requestId, Long.valueOf(parts[0]), Long.valueOf(parts[1]), Long.valueOf(parts[2]),
                    FaceFallbackReason.valueOf(parts[3]), decode(parts[4]), parts[5],
                    parts[6].isBlank() ? null : parts[6], Instant.parse(parts[7]));
        } catch (IllegalArgumentException exception) {
            return null;
        }
    }

    private void markQrRequestUsed(Long bookingId, String token) {
        String requestId = redisTemplate.opsForValue().get(qrRequestBookingKey(bookingId));
        QrRequest request = requestId == null ? null : readQrRequest(requestId);
        if (request == null || !"APPROVED".equals(request.status()) || !token.equals(request.token())) {
            return;
        }
        Duration remaining = Duration.between(Instant.now(), request.expiresAt());
        if (remaining.isNegative() || remaining.isZero()) {
            return;
        }
        writeQrRequest(new QrRequest(
                request.requestId(), request.bookingId(), request.studentId(), request.labId(),
                request.fallbackReason(), request.reason(), "USED", null, request.expiresAt()), remaining);
    }

    private CheckinQrResponse toStudentResponse(QrRequest request, String message) {
        return CheckinQrResponse.builder().requestId(request.requestId()).status(request.status())
                .token(request.token()).expiresAt(request.expiresAt()).message(message).build();
    }

    private CheckinQrRequestResponse toManagerResponse(QrRequest request) {
        Booking booking = bookingRepository.findById(request.bookingId())
                .orElseThrow(() -> new EntityNotFoundException("Không tìm thấy đăng ký sử dụng PTN."));
        return new CheckinQrRequestResponse(request.requestId(), request.bookingId(), request.studentId(),
                booking.getUser().getFullName(), request.fallbackReason(), request.reason(), request.status(), request.expiresAt());
    }

    private Laboratory getManagedLab(User manager) {
        if (!facilityAccessService.canManageFacility(manager)) throw new AccessDeniedException("Chỉ Quản lý CSVC mới được xử lý yêu cầu QR.");
        return laboratoryRepository.findFirstByDeletedFalseOrderByIdAsc()
                .orElseThrow(() -> new AccessDeniedException("PTN ALELA Network chưa được khởi tạo."));
    }

    private QrFallbackToken parseTokenValue(String tokenValue) {
        String[] parts = tokenValue.split("\\|", -1);
        if (parts.length != 3) {
            throw invalidQrToken();
        }
        try {
            String reason = new String(Base64.getUrlDecoder().decode(parts[2]), java.nio.charset.StandardCharsets.UTF_8);
            return new QrFallbackToken(Long.valueOf(parts[0]), FaceFallbackReason.valueOf(parts[1]), reason);
        } catch (IllegalArgumentException exception) {
            throw invalidQrToken();
        }
    }

    private String normalizeCustomReason(String reason) {
        String normalized = reason == null ? "" : reason.trim();
        if (normalized.isEmpty()) throw new IllegalArgumentException("Vui lòng cung cấp lý do khác.");
        if (normalized.length() > 1000) throw new IllegalArgumentException("Lý do khác không được vượt quá 1000 ký tự.");
        return normalized;
    }

    private IllegalArgumentException invalidQrToken() {
        return new IllegalArgumentException("Mã QR không hợp lệ hoặc đã hết hạn.");
    }

    private String normalizeManualReason(String reason) {
        String normalized = reason == null ? "" : reason.trim();
        if (normalized.isEmpty()) {
            throw new IllegalArgumentException("Vui lòng cung cấp lý do check-in thủ công.");
        }
        if (normalized.length() > 1000) {
            throw new IllegalArgumentException("Lý do check-in thủ công không được vượt quá 1000 ký tự.");
        }
        return normalized;
    }

    private void recordFallback(Booking booking, User actor, FaceCheckinMethod method, String reason) {
        faceCheckinLogRepository.save(FaceCheckinLogEntity.builder()
                .booking(booking)
                .user(booking.getUser())
                .lab(booking.getLab())
                .checkedInBy(actor)
                .checkinMethod(method)
                .result(FaceCheckinResult.SUCCESS)
                .fallbackReason(reason)
                .build());
    }

    private User getCurrentUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new AccessDeniedException("Yêu cầu đăng nhập.");
        }
        return userRepository.findByUsername(authentication.getName())
                .orElseThrow(() -> new EntityNotFoundException("Không tìm thấy người dùng hiện tại."));
    }

    private record QrFallbackToken(Long bookingId, FaceFallbackReason reason, String reasonText) {
    }

    private record QrRequest(String requestId, Long bookingId, Long studentId, Long labId,
                             FaceFallbackReason fallbackReason, String reason, String status,
                             String token, Instant expiresAt) {
    }
}
