package com.web.labportalbackend.research.service;

import com.web.labportalbackend.research.dto.request.CreateResearchProjectRequest;
import com.web.labportalbackend.research.dto.request.RejectProjectRequest;
import com.web.labportalbackend.research.dto.response.ProjectCatalogResponse;
import com.web.labportalbackend.research.dto.response.ProjectDetailResponse;
import com.web.labportalbackend.research.dto.response.ProjectResponse;

import java.util.List;

public interface ProjectService {

    /** Project Manager creates a draft; Senior Manager creates an already approved project. */
    ProjectResponse createResearchProject(CreateResearchProjectRequest request);

    /** Editing the content of an approved project sends it back to approval, except for Senior Manager. */
    ProjectResponse updateResearchProject(Long projectId, CreateResearchProjectRequest request);

    /** DRAFT or REJECTED to PENDING; only the project lead (not the secretary) may submit. */
    ProjectResponse submit(Long projectId);

    /** Soft-deletes a draft or rejected project that was never approved; only the project lead (not the secretary). */
    void delete(Long projectId);

    /** PENDING to APPROVED; Senior Manager only. */
    ProjectResponse approve(Long projectId);

    /** PENDING to REJECTED with a mandatory reason; Senior Manager only. */
    ProjectResponse reject(Long projectId, RejectProjectRequest request);

    /** Projects the current user may see, according to their role. */
    List<ProjectResponse> getVisibleProjects();

    /** Kept for existing clients; the laboratory must be ALELA Network. */
    List<ProjectResponse> getByLab(Long labId);

    List<ProjectResponse> getByGroup(Long groupId);

    ProjectDetailResponse getDetail(Long projectId);

    /** Approved projects, open to every signed-in user including guests. */
    List<ProjectCatalogResponse> getCatalog();
}
