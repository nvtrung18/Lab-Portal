package com.web.labportalbackend.lab.security;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.auth.repository.UserRepository;
import com.web.labportalbackend.auth.security.SystemAccessService;
import com.web.labportalbackend.lab.repository.FacilityManagerRepository;
import com.web.labportalbackend.research.repository.ProjectRepository;

import java.util.List;
import java.util.Optional;

import static org.mockito.Mockito.mock;

/**
 * Unit-test double of {@link FacilityAccessService} for the booking tests that mock {@link User}: besides the real
 * rules it accepts the legacy LAB_MANAGER role those mocks carry, and it returns the given request recipients.
 */
public final class TestFacilityAccess {

    private TestFacilityAccess() {
    }

    public static FacilityAccessService service(User... recipients) {
        return new FacilityAccessService(new SystemAccessService(), mock(FacilityManagerRepository.class),
                mock(UserRepository.class), mock(ProjectRepository.class)) {
            @Override
            public boolean canManageFacility(User user) {
                return user != null && (user.hasRole("LAB_MANAGER") || super.canManageFacility(user));
            }

            @Override
            public List<User> requestRecipients() {
                return List.of(recipients);
            }

            @Override
            public Optional<User> primaryRecipient() {
                return List.of(recipients).stream().findFirst();
            }
        };
    }
}
