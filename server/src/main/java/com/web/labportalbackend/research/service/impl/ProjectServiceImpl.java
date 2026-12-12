package com.web.labportalbackend.research.service.impl;

import com.web.labportalbackend.admin.audit.enums.AuditAction;
import com.web.labportalbackend.admin.audit.enums.AuditModule;
import com.web.labportalbackend.admin.audit.service.AuditLogService;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.RoleRepository;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.security.SystemAccessService;
import com.web.labportalbackend.auth.security.SystemRoleNames;
import com.web.labportalbackend.common.exception.ResourceNotFoundException;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.service.LabContextService;
import com.web.labportalbackend.research.dto.request.CreateResearchProjectRequest;
import com.web.labportalbackend.research.dto.request.RejectProjectRequest;
import com.web.labportalbackend.research.dto.response.ProjectCatalogResponse;
import com.web.labportalbackend.research.dto.response.ProjectDetailResponse;
import com.web.labportalbackend.research.dto.response.ProjectResponse;
import com.web.labportalbackend.research.entity.GroupEntity;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.enums.ProjectApprovalStatus;
import com.web.labportalbackend.research.enums.ProjectStatus;
import com.web.labportalbackend.research.mapper.ProjectMapper;
import com.web.labportalbackend.research.repository.GroupRepository;
import com.web.labportalbackend.research.repository.ProjectRepository;
import com.web.labportalbackend.research.security.ProjectAccessService;
import com.web.labportalbackend.research.service.ProjectNotificationService;
import com.web.labportalbackend.research.service.ProjectService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@Service
@RequiredArgsConstructor
public class ProjectServiceImpl implements ProjectService {

    private final ProjectRepository projectRepository;
    private final GroupRepository groupRepository;
    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final AuditLogService auditLogService;
    private final LabContextService labContextService;
    private final ProjectAccessService projectAccessService;
    private final SystemAccessService systemAccessService;
    private final ProjectNotificationService projectNotificationService;

    @Override
    @Transactional
    public ProjectResponse createResearchProject(CreateResearchProjectRequest request) {
        validateDateRange(request.getStartDate(), request.getExpectedEndDate());

        User currentUser = getCurrentUser();
        if (!systemAccessService.canCreateProject(currentUser)) {
            throw new AccessDeniedException("Only a Project Lead can create projects");
        }
        if (request.getStatus() != null && request.getStatus() != ProjectStatus.DRAFT) {
            throw new IllegalArgumentException("A new project must start as DRAFT");
        }

        // Whoever approves projects (Senior Manager, Lab Head) does not wait for an approval of their own project.
        boolean selfApproved = systemAccessService.canApproveProjects(currentUser);
        Instant now = Instant.now();
        ProjectEntity project = ProjectEntity.builder()
                .lab(labContextService.getAlelaNetwork())
                .code(request.getCode())
                .title(request.getTitle())
                .researchDirection(request.getResearchDirection())
                .description(request.getDescription())
                .objective(request.getObjective())
                .status(selfApproved ? ProjectStatus.PLANNED : ProjectStatus.DRAFT)
                .startDate(request.getStartDate())
                .endDate(request.getExpectedEndDate())
                .priority(request.getPriority())
                .requiredProducts(request.getRequiredProducts())
                .evaluationCriteria(request.getEvaluationCriteria())
                .manager(currentUser)
                .createdBy(currentUser)
                .approvalStatus(selfApproved ? ProjectApprovalStatus.APPROVED : ProjectApprovalStatus.DRAFT)
                .build();
        if (selfApproved) {
            markApproved(project, currentUser, now);
        }

        ProjectEntity saved = projectRepository.save(project);
        grantLeadRoleToAdminCreator(currentUser);
        audit(currentUser, AuditAction.CREATE_RESEARCH_PROJECT, saved,
                displayName(currentUser) + " đã tạo dự án " + saved.getTitle() + ".");
        return ProjectMapper.toResponse(saved);
    }

    /**
     * An admin who creates a project leads it as a Project Manager, so they also take the PROJECT_LEAD role, the same
     * way an admin named lead of a project does (task proposals and comments check that role).
     */
    private void grantLeadRoleToAdminCreator(User creator) {
        if (!systemAccessService.isAdmin(creator) || creator.hasRole(SystemRoleNames.PROJECT_LEAD)
                || systemAccessService.isProjectApprover(creator)) {
            return;
        }
        creator.addRole(roleRepository.findByName(SystemRoleNames.PROJECT_LEAD)
                .orElseThrow(() -> new IllegalStateException("Required role is missing: " + SystemRoleNames.PROJECT_LEAD)));
        userRepository.save(creator);
    }

    @Override
    @Transactional
    public ProjectResponse updateResearchProject(Long projectId, CreateResearchProjectRequest request) {
        validateDateRange(request.getStartDate(), request.getExpectedEndDate());

        User currentUser = getCurrentUser();
        ProjectEntity project = loadProject(projectId);
        projectAccessService.assertCanManage(currentUser, project);

        ProjectStatus requestedStatus = request.getStatus();
        if (requestedStatus != null && requestedStatus != project.getStatus()) {
            if (project.getApprovedAt() == null) {
                throw new IllegalArgumentException("The lifecycle status can change only after the project is approved");
            }
            project.setStatus(requestedStatus);
        }

        boolean contentChanged = applyContent(project, request);
        if (contentChanged && project.getApprovalStatus() == ProjectApprovalStatus.APPROVED) {
            if (systemAccessService.canApproveProjects(project.getManager())) {
                markApproved(project, project.getManager(), Instant.now());
            } else {
                project.setApprovalStatus(ProjectApprovalStatus.PENDING);
                project.setSubmittedAt(Instant.now());
                project.setRejectionReason(null);
                project.setReviewedBy(null);
                project.setReviewedAt(null);
            }
        }

        ProjectEntity saved = projectRepository.save(project);
        audit(currentUser, AuditAction.UPDATE_RESEARCH_PROJECT, saved,
                displayName(currentUser) + " đã cập nhật dự án " + saved.getTitle() + ".");
        return ProjectMapper.toResponse(saved);
    }

    @Override
    @Transactional
    public ProjectResponse submit(Long projectId) {
        User currentUser = getCurrentUser();
        ProjectEntity project = loadProject(projectId);
        projectAccessService.assertCanDecide(currentUser, project);
        ProjectApprovalStatus current = project.getApprovalStatus();
        if (current != ProjectApprovalStatus.DRAFT && current != ProjectApprovalStatus.REJECTED) {
            throw new IllegalArgumentException("Only a draft or rejected project can be submitted for approval");
        }

        project.setApprovalStatus(ProjectApprovalStatus.PENDING);
        project.setSubmittedAt(Instant.now());
        project.setRejectionReason(null);
        project.setReviewedBy(null);
        project.setReviewedAt(null);
        ProjectEntity saved = projectRepository.save(project);
        audit(currentUser, AuditAction.SUBMIT_PROJECT, saved,
                displayName(currentUser) + " đã gửi dự án " + saved.getTitle() + " đi phê duyệt.");
        projectNotificationService.projectSubmitted(saved);
        return ProjectMapper.toResponse(saved);
    }

    @Override
    @Transactional
    public void delete(Long projectId) {
        User currentUser = getCurrentUser();
        ProjectEntity project = loadProject(projectId);
        projectAccessService.assertCanDecide(currentUser, project);
        ProjectApprovalStatus current = project.getApprovalStatus();
        boolean beforeApproval = current == ProjectApprovalStatus.DRAFT || current == ProjectApprovalStatus.REJECTED;
        // A project that was approved once has groups, members and work attached: it is never deleted.
        if (!beforeApproval || project.getApprovedAt() != null) {
            throw new IllegalArgumentException("Only a draft or rejected project that was never approved can be deleted");
        }

        project.setActive(false);
        project.setDeleted(true);
        ProjectEntity saved = projectRepository.save(project);
        audit(currentUser, AuditAction.UPDATE_RESEARCH_PROJECT, saved,
                displayName(currentUser) + " đã xóa dự án " + saved.getTitle() + ".");
    }

    @Override
    @Transactional
    public ProjectResponse approve(Long projectId) {
        User currentUser = getCurrentUser();
        assertApprover(currentUser);
        ProjectEntity project = loadProject(projectId);
        assertPending(project);

        markApproved(project, currentUser, Instant.now());
        if (project.getStatus() == ProjectStatus.DRAFT) {
            project.setStatus(ProjectStatus.PLANNED);
        }
        ProjectEntity saved = projectRepository.save(project);
        audit(currentUser, AuditAction.APPROVE_PROJECT, saved,
                displayName(currentUser) + " đã duyệt dự án " + saved.getTitle() + ".");
        projectNotificationService.projectReviewed(saved);
        return ProjectMapper.toResponse(saved);
    }

    @Override
    @Transactional
    public ProjectResponse reject(Long projectId, RejectProjectRequest request) {
        User currentUser = getCurrentUser();
        assertApprover(currentUser);
        ProjectEntity project = loadProject(projectId);
        assertPending(project);

        project.setApprovalStatus(ProjectApprovalStatus.REJECTED);
        project.setRejectionReason(request.getReason().trim());
        project.setReviewedBy(currentUser);
        project.setReviewedAt(Instant.now());
        ProjectEntity saved = projectRepository.save(project);
        audit(currentUser, AuditAction.REJECT_PROJECT, saved,
                displayName(currentUser) + " đã từ chối dự án " + saved.getTitle() + ".");
        projectNotificationService.projectReviewed(saved);
        return ProjectMapper.toResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ProjectResponse> getVisibleProjects() {
        User currentUser = getCurrentUser();
        Map<Long, ProjectEntity> visible = new LinkedHashMap<>();
        if (systemAccessService.isAdmin(currentUser)) {
            projectRepository.findAllVisibleToAdmin().forEach(project -> visible.put(project.getId(), project));
        } else {
            if (systemAccessService.isProjectApprover(currentUser)) {
                projectRepository.findVisibleToApprover(currentUser.getId())
                        .forEach(project -> visible.put(project.getId(), project));
            }
            projectRepository.findVisibleToUser(currentUser.getId())
                    .forEach(project -> visible.putIfAbsent(project.getId(), project));
        }
        return visible.values().stream().map(ProjectMapper::toResponse).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<ProjectResponse> getByLab(Long labId) {
        Laboratory alela = labContextService.getAlelaNetwork();
        if (!alela.getId().equals(labId)) {
            throw new ResourceNotFoundException("Laboratory", labId);
        }
        return getVisibleProjects();
    }

    @Override
    @Transactional(readOnly = true)
    public List<ProjectResponse> getByGroup(Long groupId) {
        User currentUser = getCurrentUser();
        GroupEntity group = groupRepository.findByIdAndDeletedFalseAndActiveTrue(groupId)
                .orElseThrow(() -> new ResourceNotFoundException("Research group", groupId));

        return projectRepository.findByGroupIdAndDeletedFalseAndActiveTrue(group.getId()).stream()
                .filter(project -> projectAccessService.canView(currentUser, project))
                .map(ProjectMapper::toResponse)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public ProjectDetailResponse getDetail(Long projectId) {
        ProjectEntity project = loadProject(projectId);
        projectAccessService.assertCanView(getCurrentUser(), project);
        return ProjectMapper.toDetailResponse(project);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ProjectCatalogResponse> getCatalog() {
        // The catalog is where Guests and Members find projects to apply to; managers do not browse each other's.
        if (!projectAccessService.canApplyToProjects(getCurrentUser())) {
            return List.of();
        }
        return projectRepository.findApprovedCatalog().stream()
                .map(project -> ProjectCatalogResponse.builder()
                        .id(project.getId())
                        .title(project.getTitle())
                        .description(project.getDescription())
                        .managerName(project.getManager() == null ? null : displayName(project.getManager()))
                        .status(project.getStatus())
                        .build())
                .toList();
    }

    /** Copies the editable content and reports whether any of it actually changed. */
    private boolean applyContent(ProjectEntity project, CreateResearchProjectRequest request) {
        boolean changed = !Objects.equals(project.getCode(), request.getCode())
                || !Objects.equals(project.getTitle(), request.getTitle())
                || !Objects.equals(project.getResearchDirection(), request.getResearchDirection())
                || !Objects.equals(project.getDescription(), request.getDescription())
                || !Objects.equals(project.getObjective(), request.getObjective())
                || !Objects.equals(project.getStartDate(), request.getStartDate())
                || !Objects.equals(project.getEndDate(), request.getExpectedEndDate())
                || !Objects.equals(project.getPriority(), request.getPriority())
                || !Objects.equals(project.getRequiredProducts(), request.getRequiredProducts())
                || !Objects.equals(project.getEvaluationCriteria(), request.getEvaluationCriteria());

        project.setCode(request.getCode());
        project.setTitle(request.getTitle());
        project.setResearchDirection(request.getResearchDirection());
        project.setDescription(request.getDescription());
        project.setObjective(request.getObjective());
        project.setStartDate(request.getStartDate());
        project.setEndDate(request.getExpectedEndDate());
        project.setPriority(request.getPriority());
        project.setRequiredProducts(request.getRequiredProducts());
        project.setEvaluationCriteria(request.getEvaluationCriteria());
        return changed;
    }

    private void markApproved(ProjectEntity project, User reviewer, Instant now) {
        project.setApprovalStatus(ProjectApprovalStatus.APPROVED);
        project.setRejectionReason(null);
        project.setReviewedBy(reviewer);
        project.setReviewedAt(now);
        if (project.getApprovedAt() == null) {
            project.setApprovedAt(now);
        }
    }

    private void assertApprover(User user) {
        if (!systemAccessService.canApproveProjects(user)) {
            throw new AccessDeniedException("Only the Senior Manager or the Lab Head can approve or reject projects");
        }
    }

    private void assertPending(ProjectEntity project) {
        if (project.getApprovalStatus() != ProjectApprovalStatus.PENDING) {
            throw new IllegalArgumentException("Only a project waiting for approval can be reviewed");
        }
    }

    private ProjectEntity loadProject(Long projectId) {
        return projectRepository.findByIdAndDeletedFalseAndActiveTrue(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project", projectId));
    }

    private void validateDateRange(LocalDate startDate, LocalDate endDate) {
        if (startDate != null && endDate != null && !endDate.isAfter(startDate)) {
            throw new IllegalArgumentException("Expected end date must be after start date");
        }
    }

    private void audit(User actor, AuditAction action, ProjectEntity project, String description) {
        auditLogService.log(actor, action, AuditModule.RESEARCH, "RESEARCH_PROJECT", project.getId(), description);
    }

    private User getCurrentUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new AccessDeniedException("Authentication is required");
        }
        return userRepository.findByUsername(authentication.getName())
                .orElseThrow(() -> new ResourceNotFoundException("User", "username", authentication.getName()));
    }

    private String displayName(User user) {
        return user.getFullName() == null || user.getFullName().isBlank()
                ? user.getUsername()
                : user.getFullName();
    }
}
