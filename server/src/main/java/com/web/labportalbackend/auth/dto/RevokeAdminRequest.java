package com.web.labportalbackend.auth.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Schema(description = "Request body used by Root to revoke the ADMIN role; the successor and the new Lab Head may be left empty")
public class RevokeAdminRequest {

    @Schema(description = "ID of the user who receives the ADMIN role in the same operation. Must be a different, "
            + "active user. Null leaves nobody in charge of the revoked admin's work.", nullable = true)
    private Long successorUserId;

    @Schema(description = "ID of the new Lab Head. Only allowed when the revoked admin is the current Lab Head; "
            + "the new Lab Head must be an admin after the operation (the successor may be chosen). "
            + "Null while revoking the Lab Head leaves the Lab Head position empty.",
            nullable = true)
    private Long newLabHeadUserId;
}
