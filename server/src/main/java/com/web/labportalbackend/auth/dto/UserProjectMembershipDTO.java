package com.web.labportalbackend.auth.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
@Schema(description = "A project the current user leads, assists as secretary, or belongs to")
public class UserProjectMembershipDTO {

    @Schema(description = "Project ID", example = "7")
    private Long projectId;

    @Schema(description = "Project title", example = "Smart campus")
    private String projectTitle;

    @Schema(description = "Role in the project: LEAD, SECRETARY or MEMBER", example = "MEMBER")
    private String role;

    @Schema(description = "True while the project has been approved at least once; only then does it make the user a Member")
    private boolean approved;
}
