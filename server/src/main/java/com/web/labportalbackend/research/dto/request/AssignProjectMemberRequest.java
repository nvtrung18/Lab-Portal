package com.web.labportalbackend.research.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Schema(description = "Request body used by an admin to put a user into an approved project without an application")
public class AssignProjectMemberRequest {

    @NotNull(message = "userId is required")
    @Schema(description = "ID of the user who becomes a member of the project", requiredMode = Schema.RequiredMode.REQUIRED)
    private Long userId;
}
