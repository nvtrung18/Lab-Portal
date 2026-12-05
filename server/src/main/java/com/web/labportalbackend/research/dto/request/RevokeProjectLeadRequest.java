package com.web.labportalbackend.research.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Schema(description = "Request body used by an admin to revoke the PROJECT_LEAD role; a successor is required only "
        + "while the revoked user leads an approved or submitted project")
public class RevokeProjectLeadRequest {

    @Schema(description = "ID of the user who receives the PROJECT_LEAD role and every project led by the revoked user. "
            + "Omit it when the revoked user leads no approved or submitted project: their unapproved drafts are deleted.",
            requiredMode = Schema.RequiredMode.NOT_REQUIRED, nullable = true)
    private Long successorUserId;
}
