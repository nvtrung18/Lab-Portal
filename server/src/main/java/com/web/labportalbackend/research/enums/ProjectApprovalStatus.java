package com.web.labportalbackend.research.enums;

/** Approval workflow of a project, kept apart from the lifecycle {@link ProjectStatus}. */
public enum ProjectApprovalStatus {
    /** Created by a Project Manager, not yet submitted. */
    DRAFT,
    /** Submitted and waiting for the Senior Manager. */
    PENDING,
    APPROVED,
    /** Rejected with a reason; the lead may edit and submit again. */
    REJECTED
}
