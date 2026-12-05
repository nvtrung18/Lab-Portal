package com.web.labportalbackend.research.dto.response;

import com.web.labportalbackend.research.enums.ProjectApprovalStatus;
import com.web.labportalbackend.research.enums.ProjectStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Builder;
import lombok.Getter;

import java.time.Instant;
import java.time.LocalDate;

@Getter
@Builder
public class ProjectDetailResponse {
    private Long id;
    private Long labId;
    private Long groupId;
    private Long topicId;
    private String code;
    private String title;
    private String researchDirection;
    private String description;
    private String objective;
    private ProjectStatus status;
    private String createdByName;
    private String managerName;
    private com.web.labportalbackend.research.enums.ResearchPriority priority;
    private String requiredProducts;
    private String evaluationCriteria;
    private LocalDate startDate;
    private LocalDate endDate;
    private LocalDate expectedEndDate;
    private Instant createdAt;
    private Instant updatedAt;

    @Schema(description = "Approval state of the project, independent of the lifecycle status")
    private ProjectApprovalStatus approvalStatus;

    @Schema(description = "Reason given by Senior Manager when the project was rejected; null otherwise", nullable = true)
    private String rejectionReason;

    @Schema(description = "ID of the Project Manager who leads this project", nullable = true)
    private Long managerId;

    @Schema(description = "ID of the project secretary; null when the project has none yet", nullable = true)
    private Long secretaryId;

    @Schema(description = "Display name of the project secretary; null when the project has none yet", nullable = true)
    private String secretaryName;

    @Schema(description = "When the lead last submitted the project for approval; null if never submitted", nullable = true)
    private Instant submittedAt;
}
