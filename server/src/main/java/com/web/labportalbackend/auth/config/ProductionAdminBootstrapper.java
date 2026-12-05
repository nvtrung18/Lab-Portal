package com.web.labportalbackend.auth.config;

import com.web.labportalbackend.auth.entity.Role;
import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.RoleRepository;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.security.SystemRoleNames;
import com.web.labportalbackend.common.enums.UserStatus;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.Locale;
import java.util.Set;

/**
 * Creates the production Root account once, without assigning a built-in seed password.
 * Root only grants the ADMIN role and assigns the Lab Head; it holds no other role.
 * The BOOTSTRAP_ADMIN_* variables keep their names so existing deployments need no change.
 */
@Slf4j
@Component
@Profile("prod")
@RequiredArgsConstructor
public class ProductionAdminBootstrapper implements ApplicationRunner {

    private static final Set<String> RESERVED_SEED_USERNAMES = Set.of(
            "admin", "root", "labhead", "approver", "lab_manager", "user1",
            "manager01", "manager02", "manager03", "manager04", "manager05",
            "student01", "student02", "student03", "student04", "student05"
    );

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${app.auth.bootstrap-admin.username:}")
    private String bootstrapUsername;

    @Value("${app.auth.bootstrap-admin.email:}")
    private String bootstrapEmail;

    @Value("${app.auth.bootstrap-admin.password:}")
    private String bootstrapPassword;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        String username = requireText(bootstrapUsername, "BOOTSTRAP_ADMIN_USERNAME")
                .trim()
                .toLowerCase(Locale.ROOT);
        if (username.length() < 3 || username.length() > 50) {
            throw new IllegalStateException("BOOTSTRAP_ADMIN_USERNAME must be between 3 and 50 characters.");
        }
        if (RESERVED_SEED_USERNAMES.contains(username)) {
            throw new IllegalStateException(
                    "BOOTSTRAP_ADMIN_USERNAME must not use a built-in development seed username.");
        }

        User existing = userRepository.findByUsername(username).orElse(null);
        if (existing != null) {
            if ((!existing.hasRole(SystemRoleNames.ROOT) && !existing.hasRole(SystemRoleNames.ADMIN))
                    || !Boolean.TRUE.equals(existing.getActive())
                    || Boolean.TRUE.equals(existing.getDeleted())
                    || existing.getStatus() != UserStatus.ACTIVE) {
                throw new IllegalStateException(
                        "BOOTSTRAP_ADMIN_USERNAME already exists but is not an active Root or administrator account.");
            }
            if (!existing.hasRole(SystemRoleNames.ROOT)) {
                // Account created before the Root role existed: it becomes Root, which holds no other role.
                Role rootRole = requireRole(SystemRoleNames.ROOT);
                existing.getRoles().clear();
                existing.addRole(rootRole);
                userRepository.save(existing);
                log.info("Converted the production bootstrap administrator to the Root account.");
                return;
            }
            log.info("Production Root account already exists.");
            return;
        }

        String email = requireText(bootstrapEmail, "BOOTSTRAP_ADMIN_EMAIL")
                .trim()
                .toLowerCase(Locale.ROOT);
        if (email.length() > 100) {
            throw new IllegalStateException("BOOTSTRAP_ADMIN_EMAIL must be at most 100 characters.");
        }
        String password = requireText(bootstrapPassword, "BOOTSTRAP_ADMIN_PASSWORD");
        if (password.length() < 16 || password.length() > 100) {
            throw new IllegalStateException("BOOTSTRAP_ADMIN_PASSWORD must be between 16 and 100 characters.");
        }
        if (userRepository.existsByEmail(email)) {
            throw new IllegalStateException(
                    "BOOTSTRAP_ADMIN_EMAIL is already assigned to a different user.");
        }

        Role rootRole = requireRole(SystemRoleNames.ROOT);

        User root = new User();
        root.setEmail(email);
        root.setUsername(username);
        root.setPassword(passwordEncoder.encode(password));
        root.setFullName("Root Account");
        root.setStatus(UserStatus.ACTIVE);
        root.setActive(true);
        root.setDeleted(false);
        root.addRole(rootRole);
        userRepository.save(root);

        log.info("Created the initial production Root account.");
    }

    private Role requireRole(String roleName) {
        return roleRepository.findByName(roleName)
                .orElseThrow(() -> new IllegalStateException("Required " + roleName + " role is missing."));
    }

    private String requireText(String value, String environmentVariable) {
        if (!StringUtils.hasText(value)) {
            throw new IllegalStateException(environmentVariable + " must be configured for the first production startup.");
        }
        return value;
    }
}
