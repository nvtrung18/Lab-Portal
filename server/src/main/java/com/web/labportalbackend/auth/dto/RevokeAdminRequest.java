package com.web.labportalbackend.auth.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Schema(description = "Request body used by Root to revoke the ADMIN role; a successor is always required")
public class RevokeAdminRequest {

    @NotNull(message = "successorUserId is required")
    @Schema(description = "ID of the user who receives the ADMIN role in the same operation. "
            + "Must be a different, active user.", requiredMode = Schema.RequiredMode.REQUIRED)
    private Long successorUserId;

    @Schema(description = "ID of the new Lab Head. Required if and only if the revoked admin is the current Lab Head; "
            + "the new Lab Head must be an admin after the operation (the successor may be chosen).",
            nullable = true)
    private Long newLabHeadUserId;
}
