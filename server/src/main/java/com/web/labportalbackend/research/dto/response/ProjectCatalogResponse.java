package com.web.labportalbackend.research.dto.response;

import com.web.labportalbackend.research.enums.ProjectStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
@Schema(description = "Approved project as shown to guests who may apply to join it")
public class ProjectCatalogResponse {

    @Schema(description = "Project ID")
    private Long id;

    @Schema(description = "Project title")
    private String title;

    @Schema(description = "Project description", nullable = true)
    private String description;

    @Schema(description = "Display name of the Project Manager who leads the project", nullable = true)
    private String managerName;

    @Schema(description = "Lifecycle status of the project")
    private ProjectStatus status;
}
