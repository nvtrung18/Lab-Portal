package com.web.labportalbackend.auth.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Schema(description = "Request body that names the user who takes over a single-holder role "
        + "(Lab Head or Senior Manager); the previous holder loses the role in the same operation")
public class AssignRoleHolderRequest {

    @NotNull(message = "userId is required")
    @Schema(description = "ID of the user who becomes the new holder of the role",
            requiredMode = Schema.RequiredMode.REQUIRED)
    private Long userId;
}
