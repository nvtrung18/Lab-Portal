package com.web.labportalbackend.lab.service;

import com.web.labportalbackend.common.enums.ApplicationStatus;
import com.web.labportalbackend.lab.dto.response.ApplicationResponseDTO;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.web.multipart.MultipartFile;

/**
 * Applications of users (guests or members) to join an approved project. Only the lead of the project decides.
 */
public interface ApplicationService {

    ApplicationResponseDTO apply(Long projectId, Long userId, String cvUrl, MultipartFile cvFile);

    /** APPROVED makes the applicant a project member; REJECTED needs a reason and the user may apply again. */
    ApplicationResponseDTO review(Long applicationId, ApplicationStatus newStatus, String rejectionReason);

    /** Applications to the projects the current user leads. */
    Page<ApplicationResponseDTO> getApplications(Pageable pageable);

    /** Visible to the applicant and to the lead of the project. */
    ApplicationResponseDTO getApplicationById(Long applicationId);

    /** A user may list only their own applications. */
    Page<ApplicationResponseDTO> getApplicationsByUserId(Long userId, Pageable pageable);

    /** Only the lead of the project may list its applications. */
    Page<ApplicationResponseDTO> getApplicationsByProjectId(Long projectId, Pageable pageable);
}
