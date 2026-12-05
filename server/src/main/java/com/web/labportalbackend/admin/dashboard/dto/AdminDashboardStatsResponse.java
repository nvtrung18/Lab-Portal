package com.web.labportalbackend.admin.dashboard.dto;

public record AdminDashboardStatsResponse(
        UserStats users,
        ProjectStats projects,
        OperationStats operations,
        ResearchStats research
) {

    public record UserStats(
            long total,
            long active,
            long banned,
            long pendingVerification,
            long students,
            long managers,
            long unassignedManagers
    ) {
    }

    /** Research projects of the single ALELA Network laboratory, counted by approval state. */
    public record ProjectStats(
            long total,
            long approved,
            long pendingApproval,
            long rejected
    ) {
    }

    public record OperationStats(
            long pendingApplications,
            long todaySlots,
            long todayBookings,
            long pendingComplaints,
            long pendingCleaningTasks
    ) {
    }

    public record ResearchStats(
            long activeProjects,
            long activeGroups,
            long pendingReports,
            long submittedProducts,
            double averageEvaluationScore
    ) {
    }
}
