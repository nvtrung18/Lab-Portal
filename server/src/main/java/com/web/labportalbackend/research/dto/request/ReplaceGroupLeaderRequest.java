package com.web.labportalbackend.research.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Schema(description = "Request body used by the project lead or secretary to replace the leader of a research group")
public class ReplaceGroupLeaderRequest {

    @NotNull(message = "newLeaderUserId is required")
    @Schema(description = "ID of the user who becomes the group leader; must be a member of the project. "
            + "The previous leader stays in the group as a regular member.",
            requiredMode = Schema.RequiredMode.REQUIRED)
    private Long newLeaderUserId;
}
