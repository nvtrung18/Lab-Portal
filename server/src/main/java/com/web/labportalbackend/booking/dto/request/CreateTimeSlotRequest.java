package com.web.labportalbackend.booking.dto.request;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.web.labportalbackend.common.enums.TimeSlotStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;

/**
 * Request DTO for creating a new time slot.
 */
@Getter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreateTimeSlotRequest {
    @NotNull(message = "Lab ID is required") @JsonProperty("labId") @JsonAlias("lab_id") private Long labId;
    @Schema(description = "Start of the session (UTC instant). Must be in the future.")
    @NotNull(message = "Start time is required") @JsonProperty("startTime") @JsonAlias("start_time") private Instant startTime;
    @Schema(description = "End of the session (UTC instant). Must be after startTime, may fall on a later day, "
            + "and at most 7 days after startTime.")
    @NotNull(message = "End time is required") @JsonProperty("endTime") @JsonAlias("end_time") private Instant endTime;
    @NotNull(message = "Capacity is required") @Min(value = 1, message = "Capacity must be at least 1") @JsonProperty("capacity") private Integer capacity;
    @JsonProperty("status") private TimeSlotStatus status;
}
