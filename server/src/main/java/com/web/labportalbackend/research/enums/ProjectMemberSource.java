package com.web.labportalbackend.research.enums;

/** How a user became a member of a project. */
public enum ProjectMemberSource {
    /** The join application was approved by the project lead. */
    APPLICATION,
    /** An admin assigned the user from the user list. */
    ADMIN_ASSIGNMENT
}
