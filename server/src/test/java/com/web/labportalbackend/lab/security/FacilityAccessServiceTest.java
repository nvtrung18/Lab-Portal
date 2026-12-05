package com.web.labportalbackend.lab.security;

import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.RoleRepository;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.common.enums.LabStatus;
import com.web.labportalbackend.common.enums.UserStatus;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.repository.FacilityManagerRepository;
import com.web.labportalbackend.lab.repository.LaboratoryRepository;
import com.web.labportalbackend.lab.service.FacilityManagerService;
import com.web.labportalbackend.research.dto.request.CreateResearchProjectRequest;
import com.web.labportalbackend.research.service.ProjectGovernanceService;
import com.web.labportalbackend.research.service.ProjectService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Facility (CSVC) permissions: admins manage, Members use, everybody else is kept out. */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class FacilityAccessServiceTest {

    @Autowired
    private FacilityAccessService facilityAccessService;
    @Autowired
    private FacilityManagerService facilityManagerService;
    @Autowired
    private FacilityManagerRepository facilityManagerRepository;
    @Autowired
    private ProjectService projectService;
    @Autowired
    private ProjectGovernanceService governanceService;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private RoleRepository roleRepository;
    @Autowired
    private LaboratoryRepository laboratoryRepository;

    private User admin;
    private User labHead;
    private User approver;
    private User lead;
    private User member;
    private User guest;

    @BeforeEach
    void setUp() {
        laboratoryRepository.deleteAll();
        Laboratory lab = new Laboratory();
        lab.setLabName("ALELA Network");
        lab.setLocation("Campus");
        lab.setCapacity(10);
        lab.setStatus(LabStatus.AVAILABLE);
        laboratoryRepository.saveAndFlush(lab);

        admin = saveUser("admin", "ADMIN");
        labHead = saveUser("labhead", "ADMIN", "LAB_HEAD");
        approver = saveUser("approver", "STUDENT", "PROJECT_APPROVER");
        lead = saveUser("lead", "STUDENT", "PROJECT_LEAD");
        member = saveUser("member", "STUDENT");
        guest = saveUser("guest", "STUDENT");

        actAs(lead);
        CreateResearchProjectRequest request = new CreateResearchProjectRequest();
        request.setTitle("Facility project");
        Long projectId = projectService.createResearchProject(request).getId();
        projectService.submit(projectId);
        actAs(approver);
        projectService.approve(projectId);
        actAs(admin);
        governanceService.assignMember(projectId, member.getId());
    }

    @AfterEach
    void clearSecurity() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void adminLabHeadAndSeniorManagerManageFacilities_butLeadsMembersAndGuestsDoNot() {
        assertTrue(facilityAccessService.canManageFacility(admin));
        assertTrue(facilityAccessService.canManageFacility(labHead));
        assertTrue(facilityAccessService.canManageFacility(approver));
        assertFalse(facilityAccessService.canManageFacility(lead));
        assertFalse(facilityAccessService.canManageFacility(member));
        assertFalse(facilityAccessService.canManageFacility(guest));
        assertFalse(facilityAccessService.canManageFacility(null));
    }

    @Test
    void facilityManagerProposesAProjectThatStillNeedsTheSeniorManagersApproval() {
        User facility = saveUser("facility", "STUDENT", "FACILITY_MANAGER");
        actAs(facility);
        CreateResearchProjectRequest request = new CreateResearchProjectRequest();
        request.setTitle("Proposed by a facility manager");

        var created = projectService.createResearchProject(request);
        Long projectId = created.getId();

        assertEquals("DRAFT", created.getApprovalStatus().name());
        assertEquals("PENDING", projectService.submit(projectId).getApprovalStatus().name());
        actAs(approver);
        assertEquals("APPROVED", projectService.approve(projectId).getApprovalStatus().name());
        // Proposing projects is not project leadership over anyone else's project, and leading projects
        // never grants the facility role.
        assertFalse(facilityAccessService.canManageFacility(lead));
    }

    @Test
    void onlyMembersOfAnApprovedProjectUseFacilities() {
        assertTrue(facilityAccessService.canUseFacility(member));
        assertTrue(facilityAccessService.canUseFacility(lead), "the lead of an approved project counts as a member");
        assertTrue(facilityAccessService.canUseFacility(admin));
        assertFalse(facilityAccessService.canUseFacility(guest));
    }

    @Test
    void assigningAFacilityManager_grantsTheRole_andRecordsWhoAssignedIt() {
        facilityManagerService.add(guest.getId());

        assertTrue(userRepository.findById(guest.getId()).orElseThrow().hasRole("FACILITY_MANAGER"));
        assertTrue(facilityAccessService.canManageFacility(userRepository.findById(guest.getId()).orElseThrow()));
        assertEquals(admin.getId(), facilityManagerRepository.findByUserId(guest.getId()).orElseThrow().getAssignedBy().getId());
        assertThrows(IllegalArgumentException.class, () -> facilityManagerService.add(guest.getId()));
    }

    @Test
    void removingTheLastFacilityManager_needsNoSuccessor_andRequestsFallBackToTheLabHead() {
        facilityManagerService.add(guest.getId());
        assertEquals(List.of(guest.getId()), facilityAccessService.requestRecipients().stream().map(User::getId).toList());

        facilityManagerService.remove(guest.getId());

        assertFalse(userRepository.findById(guest.getId()).orElseThrow().hasRole("FACILITY_MANAGER"));
        assertEquals(List.of(labHead.getId()), facilityAccessService.requestRecipients().stream().map(User::getId).toList());
        assertThrows(IllegalArgumentException.class, () -> facilityManagerService.remove(guest.getId()));
    }

    @Test
    void aRemovedFacilityManagerCanBeAssignedAgain() {
        facilityManagerService.add(guest.getId());
        facilityManagerService.remove(guest.getId());

        facilityManagerService.add(guest.getId());

        assertEquals(1, facilityManagerService.list().size());
    }

    private void actAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(user.getUsername(), null, List.of()));
    }

    private User saveUser(String username, String... roleNames) {
        User user = new User();
        user.setUsername(username);
        user.setEmail(username + "@test.com");
        user.setPassword("password123");
        user.setFullName(username);
        user.setStatus(UserStatus.ACTIVE);
        user.setRoles(new HashSet<>());
        for (String roleName : roleNames) {
            Role role = roleRepository.findByName(roleName)
                    .orElseGet(() -> roleRepository.save(new Role(roleName, roleName)));
            user.addRole(role);
        }
        roleRepository.findByName("FACILITY_MANAGER").orElseGet(() -> roleRepository.save(new Role("FACILITY_MANAGER", "Facility manager")));
        return userRepository.saveAndFlush(user);
    }
}
