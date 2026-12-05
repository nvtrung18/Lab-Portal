package com.web.labportalbackend.research.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Schema(description = "Request body used by Senior Manager to reject a submitted project")
public class RejectProjectRequest {

    @NotBlank(message = "Rejection reason is required")
    @Size(max = 1000, message = "Rejection reason must not exceed 1000 characters")
    @Schema(description = "Why the project is rejected; shown to the project lead, who may edit and submit again",
            requiredMode = Schema.RequiredMode.REQUIRED, maxLength = 1000)
    private String reason;
}
