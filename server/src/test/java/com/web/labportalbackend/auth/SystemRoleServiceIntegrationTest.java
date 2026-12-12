package com.web.labportalbackend.auth;

import com.web.labportalbackend.auth.dto.AssignRoleHolderRequest;
import com.web.labportalbackend.auth.dto.GrantAdminRequest;
import com.web.labportalbackend.auth.dto.RevokeAdminRequest;
import com.web.labportalbackend.auth.dto.UserResponse;
import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.RoleRepository;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.security.SystemRoleNames;
import com.web.labportalbackend.auth.service.AuthService;
import com.web.labportalbackend.auth.service.SystemRoleService;
import com.web.labportalbackend.common.enums.UserStatus;
import jakarta.persistence.EntityNotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
@WithMockUser(username = "root_user", roles = {"ROOT"})
class SystemRoleServiceIntegrationTest {

    @Autowired
    private SystemRoleService systemRoleService;
    @Autowired
    private AuthService authService;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private RoleRepository roleRepository;

    private User root;
    private User admin;
    private User labHead;
    private User member;
    private User otherMember;

    @BeforeEach
    void setUp() {
        for (String name : List.of("ROOT", "ADMIN", "LAB_HEAD", "PROJECT_APPROVER", "STUDENT")) {
            ensureRole(name);
        }
        root = saveUser("root_user", SystemRoleNames.ROOT);
        admin = saveUser("plain_admin", SystemRoleNames.ADMIN);
        labHead = saveUser("lab_head", SystemRoleNames.ADMIN, SystemRoleNames.LAB_HEAD);
        member = saveUser("member_one", SystemRoleNames.STUDENT);
        otherMember = saveUser("member_two", SystemRoleNames.STUDENT);
    }

    @Test
    void grantAdmin_addsAdminRole() {
        GrantAdminRequest request = new GrantAdminRequest();
        request.setUserId(member.getId());

        UserResponse response = systemRoleService.grantAdmin(request);

        assertTrue(response.getRoles().contains("ADMIN"));
        assertTrue(userRepository.findById(member.getId()).orElseThrow().hasRole("ADMIN"));
    }

    @Test
    void grantAdmin_rejectsUserWhoIsAlreadyAdmin() {
        GrantAdminRequest request = new GrantAdminRequest();
        request.setUserId(admin.getId());

        assertThrows(IllegalArgumentException.class, () -> systemRoleService.grantAdmin(request));
    }

    @Test
    void grantAdmin_rejectsRootAccount() {
        GrantAdminRequest request = new GrantAdminRequest();
        request.setUserId(root.getId());

        assertThrows(EntityNotFoundException.class, () -> systemRoleService.grantAdmin(request));
    }

    @Test
    void grantAdmin_rejectsSuspendedUser() {
        member.setStatus(UserStatus.SUSPENDED);
        userRepository.saveAndFlush(member);
        GrantAdminRequest request = new GrantAdminRequest();
        request.setUserId(member.getId());

        assertThrows(IllegalArgumentException.class, () -> systemRoleService.grantAdmin(request));
    }

    @Test
    void revokeAdmin_movesAdminRoleToSuccessor() {
        RevokeAdminRequest request = new RevokeAdminRequest();
        request.setSuccessorUserId(member.getId());

        systemRoleService.revokeAdmin(admin.getId(), request);

        assertFalse(userRepository.findById(admin.getId()).orElseThrow().hasRole("ADMIN"));
        assertTrue(userRepository.findById(member.getId()).orElseThrow().hasRole("ADMIN"));
    }

    @Test
    void revokeAdmin_requiresSuccessorDifferentFromRevokedAdmin() {
        RevokeAdminRequest request = new RevokeAdminRequest();
        request.setSuccessorUserId(admin.getId());

        assertThrows(IllegalArgumentException.class, () -> systemRoleService.revokeAdmin(admin.getId(), request));
        assertTrue(userRepository.findById(admin.getId()).orElseThrow().hasRole("ADMIN"));
    }

    @Test
    void revokeAdmin_withoutSuccessorOnlyRemovesTheRole() {
        systemRoleService.revokeAdmin(admin.getId(), new RevokeAdminRequest());

        assertFalse(userRepository.findById(admin.getId()).orElseThrow().hasRole("ADMIN"));
        assertFalse(userRepository.findById(member.getId()).orElseThrow().hasRole("ADMIN"));
        assertFalse(userRepository.findById(otherMember.getId()).orElseThrow().hasRole("ADMIN"));
    }

    @Test
    void revokeAdmin_ofLabHeadWithoutNewLabHeadLeavesThePositionEmpty() {
        RevokeAdminRequest request = new RevokeAdminRequest();
        request.setSuccessorUserId(admin.getId());

        systemRoleService.revokeAdmin(labHead.getId(), request);

        User oldHead = userRepository.findById(labHead.getId()).orElseThrow();
        assertFalse(oldHead.hasRole("ADMIN"));
        assertFalse(oldHead.hasRole("LAB_HEAD"));
        assertTrue(userRepository.findByRoleName("LAB_HEAD").isEmpty());
    }

    @Test
    void vacateLabHead_keepsAdminAndLeavesNoLabHead() {
        systemRoleService.vacateLabHead(labHead.getId());

        User oldHead = userRepository.findById(labHead.getId()).orElseThrow();
        assertTrue(oldHead.hasRole("ADMIN"));
        assertFalse(oldHead.hasRole("LAB_HEAD"));
        assertTrue(userRepository.findByRoleName("LAB_HEAD").isEmpty());
        assertThrows(IllegalArgumentException.class, () -> systemRoleService.vacateLabHead(admin.getId()));
    }

    @Test
    void vacateProjectApprover_leavesThePositionEmpty() {
        AssignRoleHolderRequest request = new AssignRoleHolderRequest();
        request.setUserId(member.getId());
        systemRoleService.assignProjectApprover(request);

        systemRoleService.vacateProjectApprover(member.getId());

        assertFalse(userRepository.findById(member.getId()).orElseThrow().hasRole("PROJECT_APPROVER"));
        assertTrue(userRepository.findByRoleName("PROJECT_APPROVER").isEmpty());
        assertThrows(IllegalArgumentException.class, () -> systemRoleService.vacateProjectApprover(member.getId()));
    }

    @Test
    void revokeAdmin_ofLabHeadMovesLabHeadToChosenAdmin() {
        RevokeAdminRequest request = new RevokeAdminRequest();
        request.setSuccessorUserId(member.getId());
        request.setNewLabHeadUserId(admin.getId());

        systemRoleService.revokeAdmin(labHead.getId(), request);

        User oldHead = userRepository.findById(labHead.getId()).orElseThrow();
        assertFalse(oldHead.hasRole("ADMIN"));
        assertFalse(oldHead.hasRole("LAB_HEAD"));
        assertTrue(userRepository.findById(admin.getId()).orElseThrow().hasRole("LAB_HEAD"));
        assertEquals(1, userRepository.findByRoleName("LAB_HEAD").size());
    }

    @Test
    void revokeAdmin_ofLabHeadAllowsSuccessorToBecomeNewLabHead() {
        RevokeAdminRequest request = new RevokeAdminRequest();
        request.setSuccessorUserId(member.getId());
        request.setNewLabHeadUserId(member.getId());

        systemRoleService.revokeAdmin(labHead.getId(), request);

        User newHead = userRepository.findById(member.getId()).orElseThrow();
        assertTrue(newHead.hasRole("ADMIN"));
        assertTrue(newHead.hasRole("LAB_HEAD"));
    }

    @Test
    void revokeAdmin_rejectsNewLabHeadWhoIsNotAdmin() {
        RevokeAdminRequest request = new RevokeAdminRequest();
        request.setSuccessorUserId(admin.getId());
        request.setNewLabHeadUserId(member.getId());

        assertThrows(IllegalArgumentException.class, () -> systemRoleService.revokeAdmin(labHead.getId(), request));
    }

    @Test
    void revokeAdmin_rejectsNewLabHeadWhenRevokedAdminIsNotLabHead() {
        RevokeAdminRequest request = new RevokeAdminRequest();
        request.setSuccessorUserId(member.getId());
        request.setNewLabHeadUserId(labHead.getId());

        assertThrows(IllegalArgumentException.class, () -> systemRoleService.revokeAdmin(admin.getId(), request));
    }

    @Test
    void assignLabHead_requiresAdminAndKeepsExactlyOneHolder() {
        AssignRoleHolderRequest notAdmin = new AssignRoleHolderRequest();
        notAdmin.setUserId(member.getId());
        assertThrows(IllegalArgumentException.class, () -> systemRoleService.assignLabHead(notAdmin));

        AssignRoleHolderRequest request = new AssignRoleHolderRequest();
        request.setUserId(admin.getId());
        systemRoleService.assignLabHead(request);

        Set<String> holders = new HashSet<>();
        userRepository.findByRoleName("LAB_HEAD").forEach(user -> holders.add(user.getUsername()));
        assertEquals(Set.of("plain_admin"), holders);
        assertTrue(userRepository.findById(labHead.getId()).orElseThrow().hasRole("ADMIN"));
    }

    @Test
    void assignProjectApprover_replacesPreviousHolder() {
        AssignRoleHolderRequest first = new AssignRoleHolderRequest();
        first.setUserId(member.getId());
        systemRoleService.assignProjectApprover(first);

        AssignRoleHolderRequest second = new AssignRoleHolderRequest();
        second.setUserId(otherMember.getId());
        systemRoleService.assignProjectApprover(second);

        assertFalse(userRepository.findById(member.getId()).orElseThrow().hasRole("PROJECT_APPROVER"));
        assertTrue(userRepository.findById(otherMember.getId()).orElseThrow().hasRole("PROJECT_APPROVER"));
        assertEquals(1, userRepository.findByRoleName("PROJECT_APPROVER").size());
    }

    @Test
    void assignProjectApprover_rejectsCurrentHolder() {
        AssignRoleHolderRequest request = new AssignRoleHolderRequest();
        request.setUserId(member.getId());
        systemRoleService.assignProjectApprover(request);

        assertThrows(IllegalArgumentException.class, () -> systemRoleService.assignProjectApprover(request));
    }

    @Test
    void listUsers_neverIncludesRoot() {
        List<String> usernames = systemRoleService.listUsers().stream().map(UserResponse::getUsername).toList();

        assertFalse(usernames.contains("root_user"));
        assertTrue(usernames.contains("plain_admin"));
    }

    @Test
    void userManagementHidesRootAdminAndLabHead() {
        List<String> usernames = authService.getAllUsers().stream().map(UserResponse::getUsername).toList();

        assertFalse(usernames.contains("root_user"));
        assertFalse(usernames.contains("plain_admin"));
        assertFalse(usernames.contains("lab_head"));
        assertTrue(usernames.contains("member_one"));
        assertThrows(EntityNotFoundException.class, () -> authService.getUserById(root.getId()));
        assertThrows(IllegalArgumentException.class, () -> authService.banUser(root.getId()));
    }

    private Role ensureRole(String name) {
        return roleRepository.findByName(name).orElseGet(() -> roleRepository.save(new Role(name, name)));
    }

    private User saveUser(String username, String... roleNames) {
        User user = new User();
        user.setUsername(username);
        user.setEmail(username + "@test.com");
        user.setPassword("password123");
        user.setStatus(UserStatus.ACTIVE);
        user.setRoles(new HashSet<>());
        for (String roleName : roleNames) {
            user.addRole(ensureRole(roleName));
        }
        return userRepository.saveAndFlush(user);
    }
}
