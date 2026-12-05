package com.web.labportalbackend.auth.service.impl;

import com.web.labportalbackend.auth.dto.UpdateProfileRequest;
import com.web.labportalbackend.auth.dto.ManagedLabDTO;
import com.web.labportalbackend.auth.dto.UserMembershipDTO;
import com.web.labportalbackend.auth.dto.UserProfileDTO;
import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.service.UserService;
import com.web.labportalbackend.auth.dto.UserProjectMembershipDTO;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.repository.LaboratoryRepository;
import com.web.labportalbackend.lab.service.LabContextService;
import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.research.repository.ProjectMemberRepository;
import com.web.labportalbackend.research.repository.ProjectRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class UserServiceImpl implements UserService {

    private final UserRepository userRepository;
    private final ProjectRepository projectRepository;
    private final ProjectMemberRepository projectMemberRepository;
    private final LabContextService labContextService;
    private final LaboratoryRepository laboratoryRepository;

    @Override
    @Transactional(readOnly = true)
    public UserProfileDTO getCurrentUser() {
        User user = userRepository.findByUsername(getCurrentUsername())
                .orElseThrow(() -> new EntityNotFoundException("Current user not found"));
        return mapToUserProfileDTO(user);
    }

    @Override @Transactional
    public UserProfileDTO updateProfile(UpdateProfileRequest updateRequest) {
        User user = userRepository.findByUsername(getCurrentUsername())
                .orElseThrow(() -> new EntityNotFoundException("Current user not found"));
        user.setFullName(updateRequest.getFullName());
        user.setPhone(updateRequest.getPhone());
        User saved = userRepository.save(user);
        log.info("User profile updated: {}", saved.getUsername());
        return mapToUserProfileDTO(saved);
    }

    private String getCurrentUsername() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) throw new IllegalStateException("No active authentication found");
        return auth.getName();
    }

    private static final Set<String> WORKING_ROLES = Set.of(
            "FACILITY_MANAGER", "LAB_MANAGER", "PROJECT_LEAD", "PROJECT_APPROVER", "ADMIN", "LAB_HEAD");

    private UserProfileDTO mapToUserProfileDTO(User user) {
        Set<String> roleNames = user.getRoles().stream().map(Role::getName).collect(Collectors.toSet());
        // Facility managers, project leads and admins work in the single ALELA Network laboratory.
        Laboratory managedLab = roleNames.stream().anyMatch(WORKING_ROLES::contains)
                ? labContextService.getAlelaNetwork()
                : laboratoryRepository.findFirstByManagerIdAndDeletedFalse(user.getId()).orElse(null);
        boolean member = projectRepository.isMemberOfAnyApprovedProject(user.getId());

        return UserProfileDTO.builder()
                .id(user.getId()).email(user.getEmail()).username(user.getUsername())
                .fullName(user.getFullName()).phone(user.getPhone()).status(user.getStatus().name())
                .roles(roleNames)
                .memberships(member ? List.of(alelaMembership()) : List.of())
                .member(member)
                .projectMemberships(projectMemberships(user))
                .managedLabId(managedLab != null ? managedLab.getId() : null)
                .managedLab(managedLab != null
                        ? ManagedLabDTO.builder().id(managedLab.getId()).name(managedLab.getLabName()).build()
                        : null)
                .createdAt(user.getCreatedAt()).updatedAt(user.getUpdatedAt()).build();
    }

    /** Compatibility view of the single laboratory for clients that still read the lab memberships. */
    private UserMembershipDTO alelaMembership() {
        Laboratory alela = labContextService.getAlelaNetwork();
        return UserMembershipDTO.builder()
                .labId(alela.getId())
                .labName(alela.getLabName())
                .role("MEMBER")
                .status("ACTIVE")
                .build();
    }

    private List<UserProjectMembershipDTO> projectMemberships(User user) {
        List<UserProjectMembershipDTO> result = new ArrayList<>();
        projectRepository.findByManagerId(user.getId()).forEach(project -> result.add(toMembership(project, "LEAD")));
        projectRepository.findBySecretaryId(user.getId()).forEach(project -> result.add(toMembership(project, "SECRETARY")));
        projectMemberRepository.findActiveByUserId(user.getId()).forEach(
                member -> result.add(toMembership(member.getProject(), "MEMBER")));
        return result;
    }

    private UserProjectMembershipDTO toMembership(ProjectEntity project, String role) {
        return UserProjectMembershipDTO.builder()
                .projectId(project.getId())
                .projectTitle(project.getTitle())
                .role(role)
                .approved(project.getApprovedAt() != null)
                .build();
    }
}
