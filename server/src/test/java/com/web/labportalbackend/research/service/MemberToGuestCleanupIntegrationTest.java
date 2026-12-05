package com.web.labportalbackend.research.service;

import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.RoleRepository;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.booking.entity.CleaningEntity;
import com.web.labportalbackend.booking.entity.TimeSlot;
import com.web.labportalbackend.booking.repository.CleaningRepository;
import com.web.labportalbackend.booking.repository.TimeSlotRepository;
import com.web.labportalbackend.common.enums.CleaningStatus;
import com.web.labportalbackend.common.enums.LabStatus;
import com.web.labportalbackend.common.enums.TimeSlotStatus;
import com.web.labportalbackend.common.enums.UserStatus;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.lab.repository.LaboratoryRepository;
import com.web.labportalbackend.lab.service.FacilityManagerService;
import com.web.labportalbackend.notification.enums.NotificationEventType;
import com.web.labportalbackend.notification.enums.NotificationTargetModule;
import com.web.labportalbackend.notification.service.NotificationEmitter;
import com.web.labportalbackend.research.dto.request.CreateResearchProjectRequest;
import com.web.labportalbackend.research.repository.ProjectRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.HashSet;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/** A member who loses their last project turns back into a Guest and loses the cleaning duties. */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class MemberToGuestCleanupIntegrationTest {

    @Autowired
    private ProjectService projectService;
    @Autowired
    private ProjectGovernanceService governanceService;
    @Autowired
    private ProjectMembershipService membershipService;
    @Autowired
    private FacilityManagerService facilityManagerService;
    @Autowired
    private ProjectRepository projectRepository;
    @Autowired
    private CleaningRepository cleaningRepository;
    @Autowired
    private TimeSlotRepository timeSlotRepository;
    @Autowired
    private LaboratoryRepository laboratoryRepository;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private RoleRepository roleRepository;
    @MockitoBean
    private NotificationEmitter notificationEmitter;

    private User admin;
    private User approver;
    private User lead;
    private User secretaryMember;
    private User leaving;
    private User facilityManager;
    private Long projectId;
    private Long otherProjectId;
    private CleaningEntity cleaning;

    @BeforeEach
    void setUp() {
        laboratoryRepository.deleteAll();
        Laboratory lab = new Laboratory();
        lab.setLabName("ALELA Network");
        lab.setLocation("Campus");
        lab.setCapacity(10);
        lab.setStatus(LabStatus.AVAILABLE);
        lab = laboratoryRepository.saveAndFlush(lab);

        admin = saveUser("admin", "ADMIN");
        approver = saveUser("approver", "STUDENT", "PROJECT_APPROVER");
        lead = saveUser("lead", "STUDENT", "PROJECT_LEAD");
        secretaryMember = saveUser("successor", "STUDENT");
        leaving = saveUser("leaving", "STUDENT");
        facilityManager = saveUser("facility", "STUDENT");

        projectId = approvedProject("First project");
        otherProjectId = approvedProject("Second project");
        actAs(admin);
        governanceService.assignMember(projectId, secretaryMember.getId());
        governanceService.assignMember(projectId, leaving.getId());
        facilityManagerService.add(facilityManager.getId());

        TimeSlot slot = timeSlotRepository.saveAndFlush(TimeSlot.builder().lab(lab)
                .startTime(Instant.now().plusSeconds(3600)).endTime(Instant.now().plusSeconds(7200))
                .capacity(5).status(TimeSlotStatus.AVAILABLE).build());
        cleaning = cleaningRepository.saveAndFlush(CleaningEntity.builder()
                .slot(slot).staff(leaving).status(CleaningStatus.ASSIGNED).build());
    }

    @AfterEach
    void clearSecurity() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void removingTheLastMembership_dropsTheCleaningDutyAndNotifiesTheFacilityPeople() {
        actAs(lead);

        membershipService.removeMember(projectId, leaving.getId(), secretaryMember.getId());

        assertFalse(projectRepository.isMemberOfAnyApprovedProject(leaving.getId()));
        CleaningEntity after = cleaningRepository.findById(cleaning.getId()).orElseThrow();
        assertNull(after.getStaff());
        assertEquals(CleaningStatus.PENDING, after.getStatus());
        verify(notificationEmitter).emitToActiveRecipients(
                org.mockito.ArgumentMatchers.argThat(ids -> ids.containsAll(List.of(facilityManager.getId(), admin.getId()))),
                eq(NotificationEventType.CLEANING_ASSIGNMENT_REMOVED), any(), any(),
                eq(NotificationTargetModule.CLEANING), eq(leaving.getId()), any());
        // The student who lost the duty is told as well.
        verify(notificationEmitter).emitToActiveRecipients(
                eq(List.of(leaving.getId())), eq(NotificationEventType.CLEANING_TASK_CANCELLED), any(), any(),
                eq(NotificationTargetModule.CLEANING), eq(leaving.getId()), any());
    }

    @Test
    void aMemberOfAnotherProject_keepsTheirDutyAndNobodyIsNotified() {
        actAs(admin);
        governanceService.assignMember(otherProjectId, leaving.getId());
        actAs(lead);
        // Setting the projects up already told people about submissions and roles; only the removal matters here.
        org.mockito.Mockito.clearInvocations(notificationEmitter);

        membershipService.removeMember(projectId, leaving.getId(), secretaryMember.getId());

        assertTrue(projectRepository.isMemberOfAnyApprovedProject(leaving.getId()));
        assertEquals(leaving.getId(), cleaningRepository.findById(cleaning.getId()).orElseThrow().getStaff().getId());
        verify(notificationEmitter, never()).emit(any(), any(), any(), any(), any(), any(), any());
        verify(notificationEmitter, never()).emitToActiveRecipients(any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void removingAMember_needsASuccessorWhoBelongsToTheProject_andOnlyTheLeadOrSecretaryMayDoIt() {
        actAs(lead);
        assertThrows(IllegalArgumentException.class, () -> membershipService.removeMember(projectId, leaving.getId(), null));
        assertThrows(IllegalArgumentException.class,
                () -> membershipService.removeMember(projectId, leaving.getId(), leaving.getId()));
        assertThrows(IllegalArgumentException.class,
                () -> membershipService.removeMember(projectId, leaving.getId(), facilityManager.getId()));

        actAs(secretaryMember);
        assertThrows(AccessDeniedException.class,
                () -> membershipService.removeMember(projectId, leaving.getId(), secretaryMember.getId()));
        assertTrue(projectRepository.isMemberOfAnyApprovedProject(leaving.getId()));
    }

    @Test
    void removingTheSecretary_leavesTheSeatEmpty() {
        actAs(admin);
        governanceService.setSecretary(projectId, leaving.getId());
        actAs(lead);

        membershipService.removeMember(projectId, leaving.getId(), secretaryMember.getId());

        assertNull(projectRepository.findById(projectId).orElseThrow().getSecretary());
    }

    @Test
    void withoutAnyFacilityManager_theLabHeadIsNotified() {
        actAs(admin);
        facilityManagerService.remove(facilityManager.getId());
        User labHead = saveUser("labhead", "ADMIN", "LAB_HEAD");
        actAs(lead);

        membershipService.removeMember(projectId, leaving.getId(), secretaryMember.getId());

        verify(notificationEmitter).emitToActiveRecipients(
                org.mockito.ArgumentMatchers.argThat(ids -> ids.contains(labHead.getId())),
                eq(NotificationEventType.CLEANING_ASSIGNMENT_REMOVED), any(), any(),
                eq(NotificationTargetModule.CLEANING), eq(leaving.getId()), any());
    }

    private Long approvedProject(String title) {
        actAs(lead);
        CreateResearchProjectRequest request = new CreateResearchProjectRequest();
        request.setTitle(title);
        Long id = projectService.createResearchProject(request).getId();
        projectService.submit(id);
        actAs(approver);
        projectService.approve(id);
        return id;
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
        roleRepository.findByName("FACILITY_MANAGER")
                .orElseGet(() -> roleRepository.save(new Role("FACILITY_MANAGER", "Facility manager")));
        return userRepository.saveAndFlush(user);
    }
}
