package com.web.labportalbackend.lab.dto.request;

import com.web.labportalbackend.common.enums.ApplicationStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import lombok.*;

@Getter @Setter @Builder @AllArgsConstructor
@Schema(description = "Request body for reviewing an application")
public class ReviewApplicationDTO {
    @NotNull(message = "Status is required") @Schema(description = "New application status", example = "APPROVED") private ApplicationStatus status;
    @Schema(description = "Why the application is rejected. Required when the status is REJECTED, ignored otherwise.", nullable = true, maxLength = 1000) @jakarta.validation.constraints.Size(max = 1000) private String rejectionReason;
}
