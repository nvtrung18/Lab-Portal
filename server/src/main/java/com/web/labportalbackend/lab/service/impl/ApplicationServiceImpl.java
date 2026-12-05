package com.web.labportalbackend.lab.service.impl;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.admin.audit.enums.AuditAction;
import com.web.labportalbackend.admin.audit.enums.AuditModule;
import com.web.labportalbackend.admin.audit.service.AuditLogService;
import com.web.labportalbackend.lab.dto.response.ApplicationResponseDTO;
import com.web.labportalbackend.common.enums.ApplicationStatus;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.enums.ProjectMemberSource;
import com.web.labportalbackend.research.repository.ProjectRepository;
import com.web.labportalbackend.research.security.ProjectAccessService;
import com.web.labportalbackend.research.service.ProjectMembershipService;
import com.web.labportalbackend.research.service.ProjectNotificationService;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import com.web.labportalbackend.common.exception.ApplicationAlreadyReviewedException;
import com.web.labportalbackend.common.exception.DuplicateApplicationException;
import com.web.labportalbackend.common.exception.ResourceNotFoundException;
import com.web.labportalbackend.lab.entity.Application;
import com.web.labportalbackend.lab.repository.ApplicationRepository;
import com.web.labportalbackend.lab.service.ApplicationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class ApplicationServiceImpl implements ApplicationService {
    private static final long MAX_CV_FILE_SIZE = 10 * 1024 * 1024;
    private static final Set<String> ALLOWED_CV_EXTENSIONS = Set.of("pdf", "doc", "docx");

    private final ApplicationRepository applicationRepository;
    private final UserRepository userRepository;
    private final ProjectRepository projectRepository;
    private final ProjectAccessService projectAccessService;
    private final ProjectMembershipService projectMembershipService;
    private final AuditLogService auditLogService;
    private final ProjectNotificationService projectNotificationService;

    @Value("${app.storage.cv-path:uploads/cv}")
    private String cvStoragePath;

    @Override @Transactional
    public ApplicationResponseDTO apply(Long projectId, Long userId, String cvUrl, MultipartFile cvFile) {
        log.info("Processing application: userId={}, projectId={}", userId, projectId);
        String normalizedCvUrl = normalizeCvUrl(cvUrl);
        boolean hasCvFile = cvFile != null && !cvFile.isEmpty();

        if ((normalizedCvUrl == null || normalizedCvUrl.isBlank()) && !hasCvFile) {
            throw new IllegalArgumentException("CV URL hoặc CV file là bắt buộc.");
        }
        if (normalizedCvUrl != null) {
            validateCvUrl(normalizedCvUrl);
        }

        User user = userRepository.findById(userId).orElseThrow(() -> new ResourceNotFoundException("User", userId));
        if (!projectAccessService.canApplyToProjects(user)) {
            throw new AccessDeniedException("Managers and admins do not apply to projects");
        }
        ProjectEntity project = projectRepository.findByIdAndDeletedFalseAndActiveTrue(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project", projectId));
        if (project.getApprovalStatus() != com.web.labportalbackend.research.enums.ProjectApprovalStatus.APPROVED) {
            throw new IllegalArgumentException("Only approved projects can receive applications.");
        }
        if (projectAccessService.isMember(user, project)) {
            throw new DuplicateApplicationException("User is already a member of this project.");
        }
        if (applicationRepository.existsByUserIdAndProjectIdAndStatusAndDeletedFalse(userId, projectId, ApplicationStatus.PENDING)) {
            throw new DuplicateApplicationException("User already has a pending application for this project.");
        }
        StoredCvFile storedCvFile = hasCvFile ? storeCvFile(cvFile) : null;
        Application app = new Application();
        app.setUser(user);
        app.setProject(project);
        app.setCvUrl(normalizedCvUrl);
        if (storedCvFile != null) {
            app.setCvFileUrl(storedCvFile.url());
            app.setCvFileName(storedCvFile.originalFileName());
            app.setCvContentType(storedCvFile.contentType());
            app.setCvSize(storedCvFile.size());
        }
        Application saved = applicationRepository.save(app);
        projectNotificationService.applicationSubmitted(saved);
        log.info("Application created: id={}", saved.getId());
        return mapToDTO(saved);
    }

    @Override @Transactional
    public ApplicationResponseDTO review(Long applicationId, ApplicationStatus newStatus, String rejectionReason) {
        Application app = applicationRepository.findById(applicationId)
                .orElseThrow(() -> new ResourceNotFoundException("Application", applicationId));
        User reviewer = currentUser();
        projectAccessService.assertCanDecide(reviewer, app.getProject());
        if (app.getStatus() != ApplicationStatus.PENDING) throw new ApplicationAlreadyReviewedException(applicationId);
        if (newStatus != ApplicationStatus.APPROVED && newStatus != ApplicationStatus.REJECTED) {
            throw new IllegalArgumentException("An application can only be approved or rejected.");
        }
        if (newStatus == ApplicationStatus.REJECTED && (rejectionReason == null || rejectionReason.isBlank())) {
            throw new IllegalArgumentException("A rejection reason is required.");
        }
        app.setStatus(newStatus);
        app.setRejectionReason(newStatus == ApplicationStatus.REJECTED ? rejectionReason.trim() : null);
        app.setReviewedBy(reviewer);
        app.setReviewedAt(java.time.Instant.now());
        Application updated = applicationRepository.save(app);
        if (newStatus == ApplicationStatus.APPROVED) {
            projectMembershipService.ensureMember(app.getProject(), app.getUser(), ProjectMemberSource.APPLICATION, reviewer);
            log.info("Project membership granted: userId={}, projectId={}", app.getUser().getId(), app.getProject().getId());
        }
        projectNotificationService.applicationReviewed(updated);
        auditLogService.logCurrentUser(
                AuditAction.REVIEW_APPLICATION,
                AuditModule.LAB,
                "APPLICATION",
                updated.getId(),
                "Trưởng dự án đã duyệt hồ sơ ứng tuyển của " + displayName(app.getUser())
                        + " vào dự án " + app.getProject().getTitle() + " với kết quả " + newStatus + "."
        );
        return mapToDTO(updated);
    }

    private String displayName(User user) {
        return user.getFullName() == null || user.getFullName().isBlank()
                ? user.getUsername()
                : user.getFullName();
    }

    @Override @Transactional(readOnly = true)
    public Page<ApplicationResponseDTO> getApplications(Pageable pageable) {
        User current = currentUser();
        return toPage(applicationRepository.findByProjectManagerId(current.getId()).stream().map(this::mapToDTO).toList(), pageable);
    }

    @Override @Transactional(readOnly = true)
    public ApplicationResponseDTO getApplicationById(Long applicationId) {
        Application app = applicationRepository.findById(applicationId)
                .orElseThrow(() -> new ResourceNotFoundException("Application", applicationId));
        User current = currentUser();
        if (!app.getUser().getId().equals(current.getId()) && !projectAccessService.canDecide(current, app.getProject())) {
            throw new AccessDeniedException("Cannot access this application");
        }
        return mapToDTO(app);
    }

    @Override @Transactional(readOnly = true)
    public Page<ApplicationResponseDTO> getApplicationsByUserId(Long userId, Pageable pageable) {
        if (!userRepository.existsById(userId)) throw new ResourceNotFoundException("User", userId);
        if (!currentUser().getId().equals(userId)) {
            throw new AccessDeniedException("Cannot access another user's applications");
        }
        return toPage(applicationRepository.findByUserIdAndDeletedFalse(userId).stream().map(this::mapToDTO).toList(), pageable);
    }

    @Override @Transactional(readOnly = true)
    public Page<ApplicationResponseDTO> getApplicationsByProjectId(Long projectId, Pageable pageable) {
        ProjectEntity project = projectRepository.findByIdAndDeletedFalseAndActiveTrue(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project", projectId));
        projectAccessService.assertCanDecide(currentUser(), project);
        return toPage(applicationRepository.findByProjectIdAndDeletedFalse(projectId).stream().map(this::mapToDTO).toList(), pageable);
    }

    private User currentUser() {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new AccessDeniedException("Authentication is required");
        }
        return userRepository.findByUsername(authentication.getName())
                .orElseThrow(() -> new ResourceNotFoundException("User", "username", authentication.getName()));
    }

    private ApplicationResponseDTO mapToDTO(Application app) {
        return ApplicationResponseDTO.builder()
                .id(app.getId()).userId(app.getUser().getId())
                .applicantName(app.getUser().getFullName())
                .applicantEmail(app.getUser().getEmail())
                .projectId(app.getProject().getId())
                .projectTitle(app.getProject().getTitle())
                .rejectionReason(app.getRejectionReason())
                .reviewedAt(app.getReviewedAt())
                .cvUrl(app.getCvUrl())
                .cvFileUrl(app.getCvFileUrl())
                .cvFileName(app.getCvFileName())
                .cvContentType(app.getCvContentType())
                .cvSize(app.getCvSize())
                .status(app.getStatus())
                .createdAt(app.getCreatedAt()).updatedAt(app.getUpdatedAt()).build();
    }

    private String normalizeCvUrl(String cvUrl) {
        if (cvUrl == null || cvUrl.isBlank()) {
            return null;
        }
        return cvUrl.trim();
    }

    private void validateCvUrl(String cvUrl) {
        try {
            URI uri = URI.create(cvUrl);
            String scheme = uri.getScheme();
            if (scheme == null || (!scheme.equalsIgnoreCase("http") && !scheme.equalsIgnoreCase("https")) || uri.getHost() == null) {
                throw new IllegalArgumentException("CV URL không hợp lệ.");
            }
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException("CV URL không hợp lệ.");
        }
    }

    private StoredCvFile storeCvFile(MultipartFile cvFile) {
        validateCvFile(cvFile);

        String originalFileName = Paths.get(cvFile.getOriginalFilename() == null ? "cv" : cvFile.getOriginalFilename())
                .getFileName()
                .toString();
        String extension = getExtension(originalFileName);
        String safeOriginalName = originalFileName.replaceAll("[^A-Za-z0-9._-]", "_");
        String storedFileName = UUID.randomUUID() + "_" + safeOriginalName;
        Path uploadDirectory = Paths.get(cvStoragePath).toAbsolutePath().normalize();
        Path target = uploadDirectory.resolve(storedFileName).normalize();
        if (!target.startsWith(uploadDirectory)) {
            throw new IllegalArgumentException("Invalid CV storage path");
        }

        try {
            Files.createDirectories(uploadDirectory);
            cvFile.transferTo(target);
        } catch (IOException ex) {
            throw new IllegalStateException("Cannot store CV file.", ex);
        }

        return new StoredCvFile(
                "/api/uploads/cv/" + storedFileName,
                originalFileName,
                cvFile.getContentType(),
                cvFile.getSize(),
                extension);
    }

    private void validateCvFile(MultipartFile cvFile) {
        if (cvFile == null || cvFile.isEmpty()) {
            throw new IllegalArgumentException("CV file không hợp lệ.");
        }
        if (cvFile.getSize() > MAX_CV_FILE_SIZE) {
            throw new IllegalArgumentException("CV file không được vượt quá 10MB.");
        }

        String extension = getExtension(cvFile.getOriginalFilename());
        if (!ALLOWED_CV_EXTENSIONS.contains(extension)) {
            throw new IllegalArgumentException("CV file chỉ hỗ trợ định dạng pdf, doc hoặc docx.");
        }
    }

    private String getExtension(String fileName) {
        if (fileName == null || !fileName.contains(".")) {
            return "";
        }
        return fileName.substring(fileName.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
    }

    private record StoredCvFile(
            String url,
            String originalFileName,
            String contentType,
            Long size,
            String extension) {
    }

    private <T> Page<T> toPage(List<T> list, Pageable pageable) {
        int from = (int) pageable.getOffset();
        int to = Math.min(from + pageable.getPageSize(), list.size());
        return new PageImpl<>(from <= list.size() ? list.subList(from, to) : Collections.emptyList(), pageable, list.size());
    }
}
