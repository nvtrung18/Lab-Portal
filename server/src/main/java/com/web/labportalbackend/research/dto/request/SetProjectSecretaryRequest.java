package com.web.labportalbackend.research.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Schema(description = "Request body used by an admin to choose, replace or clear the secretary of a project")
public class SetProjectSecretaryRequest {

    @Schema(description = "ID of the member of the project who becomes the secretary. Null clears the secretary, "
            + "which is allowed (a project may temporarily have none).", nullable = true)
    private Long secretaryUserId;
}
