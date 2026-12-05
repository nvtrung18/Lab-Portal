package com.web.labportalbackend.research.entity;

import com.web.labportalbackend.auth.entity.User;
import com.web.labportalbackend.common.entity.BaseEntity;
import com.web.labportalbackend.lab.entity.Laboratory;
import com.web.labportalbackend.research.enums.ProjectApprovalStatus;
import com.web.labportalbackend.research.enums.ProjectStatus;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "projects", indexes = {
        @Index(name = "idx_project_group", columnList = "group_id"),
        @Index(name = "idx_project_status", columnList = "status")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ProjectEntity extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "lab_id", nullable = false)
    private Laboratory lab;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "group_id")
    private GroupEntity group;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "topic_id")
    private ResearchTopicEntity topic;

    @Column(length = 50)
    private String code;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(name = "research_direction", length = 200)
    private String researchDirection;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(columnDefinition = "TEXT")
    private String objective;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ProjectStatus status = ProjectStatus.DRAFT;

    @Column(name = "start_date")
    @JdbcTypeCode(SqlTypes.LOCAL_DATE)
    private LocalDate startDate;

    @Column(name = "end_date")
    @JdbcTypeCode(SqlTypes.LOCAL_DATE)
    private LocalDate endDate;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private com.web.labportalbackend.research.enums.ResearchPriority priority =
            com.web.labportalbackend.research.enums.ResearchPriority.MEDIUM;

    @Column(name = "required_products", columnDefinition = "TEXT")
    private String requiredProducts;

    @Column(name = "evaluation_criteria", columnDefinition = "TEXT")
    private String evaluationCriteria;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "manager_id")
    private User manager;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    /** Approval state, independent of the lifecycle {@link #status}. */
    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(name = "approval_status", nullable = false, length = 20)
    private ProjectApprovalStatus approvalStatus = ProjectApprovalStatus.DRAFT;

    @Column(name = "rejection_reason", columnDefinition = "TEXT")
    private String rejectionReason;

    @Column(name = "submitted_at")
    private Instant submittedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reviewed_by")
    private User reviewedBy;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    /**
     * Set on the first approval and never cleared. Membership and facility access depend on it, so a later
     * edit that sends the project back to PENDING does not turn its members into guests.
     */
    @Column(name = "approved_at")
    private Instant approvedAt;

    /** Optional (0..1); must be an active member of this project. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "secretary_id")
    private User secretary;
}
