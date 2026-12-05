package com.web.labportalbackend.lab.security;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.security.SystemAccessService;
import com.web.labportalbackend.auth.security.SystemRoleNames;
import com.web.labportalbackend.lab.entity.FacilityManagerEntity;
import com.web.labportalbackend.lab.repository.FacilityManagerRepository;
import com.web.labportalbackend.research.repository.ProjectRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;

/**
 * Facility (CSVC) permissions of PTN ALELA Network. A parent role does the work of its child inside the same tier,
 * so Admin and Lab Head manage facilities too, and so does the Senior Manager (besides the projects they lead). Using the facilities (booking a shift, being rostered for cleaning)
 * needs a Member of at least one approved project.
 */
@Service
@RequiredArgsConstructor
public class FacilityAccessService {

    private final SystemAccessService systemAccessService;
    private final FacilityManagerRepository facilityManagerRepository;
    private final UserRepository userRepository;
    private final ProjectRepository projectRepository;

    public boolean canManageFacility(User user) {
        return user != null
                && (user.hasRole(SystemRoleNames.FACILITY_MANAGER) || systemAccessService.isAdmin(user)
                    || user.hasRole(SystemRoleNames.PROJECT_APPROVER));
    }

    @Transactional(readOnly = true)
    public boolean canUseFacility(User user) {
        return user != null && (canManageFacility(user) || projectRepository.isMemberOfAnyApprovedProject(user.getId()));
    }

    /** Active facility managers, oldest assignment first. */
    @Transactional(readOnly = true)
    public List<User> facilityManagers() {
        return facilityManagerRepository.findByActiveTrueAndDeletedFalseOrderByUserIdAsc().stream()
                .map(FacilityManagerEntity::getUser)
                .filter(user -> Boolean.TRUE.equals(user.getActive()) && !Boolean.TRUE.equals(user.getDeleted()))
                .toList();
    }

    /**
     * Who receives facility requests (shift bookings, QR check-in): every facility manager, or the Lab Head while
     * there is none.
     */
    @Transactional(readOnly = true)
    public List<User> requestRecipients() {
        List<User> managers = facilityManagers();
        if (!managers.isEmpty()) {
            return managers;
        }
        return userRepository.findByRoleName(SystemRoleNames.LAB_HEAD).stream()
                .filter(user -> Boolean.TRUE.equals(user.getActive()) && !Boolean.TRUE.equals(user.getDeleted()))
                .toList();
    }

    /** The one person a QR check-in request is addressed to. */
    @Transactional(readOnly = true)
    public Optional<User> primaryRecipient() {
        return requestRecipients().stream().findFirst();
    }
}
