package com.web.labportalbackend.research.dto.response;

import com.web.labportalbackend.research.enums.ProjectMemberSource;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
@Schema(description = "A member of a project")
public class ProjectMemberResponse {

    @Schema(description = "User ID")
    private Long userId;

    @Schema(description = "Full name of the member", nullable = true)
    private String fullName;

    @Schema(description = "Email address of the member")
    private String email;

    @Schema(description = "How the user became a member")
    private ProjectMemberSource source;

    @Schema(description = "True when the member is the secretary of the project")
    private boolean secretary;
}
