package com.web.labportalbackend.research.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Schema(description = "Request body used by an admin to give a project to a new Project Manager")
public class ReplaceProjectLeadRequest {

    @NotNull(message = "newLeadUserId is required")
    @Schema(description = "ID of the user who becomes the lead of the project. The user receives the PROJECT_LEAD role "
            + "when missing; the previous lead stays in the project as a regular member.",
            requiredMode = Schema.RequiredMode.REQUIRED)
    private Long newLeadUserId;
}
