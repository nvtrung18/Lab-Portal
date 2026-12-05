package com.web.labportalbackend.auth.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Schema(description = "Request body used by Root to grant the ADMIN role to a registered user")
public class GrantAdminRequest {

    @NotNull(message = "userId is required")
    @Schema(description = "ID of the registered user who becomes an admin", requiredMode = Schema.RequiredMode.REQUIRED)
    private Long userId;
}
