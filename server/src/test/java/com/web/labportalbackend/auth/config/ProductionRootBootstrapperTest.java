package com.web.labportalbackend.auth.config;

import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.RoleRepository;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.common.enums.UserStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class ProductionRootBootstrapperTest {

    private static final String STRONG_PASSWORD = "a-strong-password-123";

    @Autowired
    private UserRepository userRepository;
    @Autowired
    private RoleRepository roleRepository;
    @Autowired
    private PasswordEncoder passwordEncoder;

    private ProductionAdminBootstrapper bootstrapper;

    @BeforeEach
    void setUp() {
        ensureRole("ROOT");
        ensureRole("ADMIN");
        bootstrapper = new ProductionAdminBootstrapper(userRepository, roleRepository, passwordEncoder);
        ReflectionTestUtils.setField(bootstrapper, "bootstrapUsername", "site-owner");
        ReflectionTestUtils.setField(bootstrapper, "bootstrapEmail", "owner@example.com");
        ReflectionTestUtils.setField(bootstrapper, "bootstrapPassword", STRONG_PASSWORD);
    }

    @Test
    void createsRootAccountThatHoldsNoOtherRole() {
        bootstrapper.run(null);

        User root = userRepository.findByUsername("site-owner").orElseThrow();
        assertEquals(1, root.getRoles().size());
        assertTrue(root.hasRole("ROOT"));
        assertTrue(passwordEncoder.matches(STRONG_PASSWORD, root.getPassword()));
    }

    @Test
    void convertsAnExistingBootstrapAdministratorToRoot() {
        User admin = new User();
        admin.setUsername("site-owner");
        admin.setEmail("owner@example.com");
        admin.setPassword("encoded");
        admin.setStatus(UserStatus.ACTIVE);
        admin.setRoles(new HashSet<>());
        admin.addRole(ensureRole("ADMIN"));
        userRepository.saveAndFlush(admin);

        bootstrapper.run(null);

        User converted = userRepository.findByUsername("site-owner").orElseThrow();
        assertTrue(converted.hasRole("ROOT"));
        assertFalse(converted.hasRole("ADMIN"));
    }

    @Test
    void refusesTheBuiltInRootSeedUsername() {
        ReflectionTestUtils.setField(bootstrapper, "bootstrapUsername", "root");

        assertThrows(IllegalStateException.class, () -> bootstrapper.run(null));
    }

    private Role ensureRole(String name) {
        return roleRepository.findByName(name).orElseGet(() -> roleRepository.save(new Role(name, name)));
    }
}
