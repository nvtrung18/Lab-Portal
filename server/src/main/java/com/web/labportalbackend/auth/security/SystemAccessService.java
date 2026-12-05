package com.web.labportalbackend.auth.security;

import com.web.labportalbackend.auth.entity.User;
import org.springframework.stereotype.Service;

/**
 * Pure role predicates of the system tier. Contains no persistence so it can be used from any service.
 */
@Service("sys")
public class SystemAccessService {

    public boolean isRoot(User user) {
        return user != null && user.hasRole(SystemRoleNames.ROOT);
    }

    /** Admin tier: ADMIN or LAB_HEAD (the Lab Head always holds ADMIN as well). */
    public boolean isAdmin(User user) {
        return user != null && (user.hasRole(SystemRoleNames.ADMIN) || user.hasRole(SystemRoleNames.LAB_HEAD));
    }

    public boolean isLabHead(User user) {
        return user != null && user.hasRole(SystemRoleNames.LAB_HEAD);
    }

    public boolean isProjectApprover(User user) {
        return user != null && user.hasRole(SystemRoleNames.PROJECT_APPROVER);
    }

    /**
     * Project Manager capability, the system-wide Senior Manager who acts as one in own projects, or a Facility
     * Manager: their project is a draft that the Senior Manager must approve, like any Project Manager's. Creating
     * a project never grants the facility role to a Project Manager, and the facility role grants nothing in the
     * projects of others.
     */
    public boolean canCreateProject(User user) {
        return user != null
                && (user.hasRole(SystemRoleNames.PROJECT_LEAD) || user.hasRole(SystemRoleNames.PROJECT_APPROVER)
                    || user.hasRole(SystemRoleNames.FACILITY_MANAGER));
    }
}
