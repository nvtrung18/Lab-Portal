package com.web.labportalbackend.lab.repository;

import com.web.labportalbackend.common.enums.ApplicationStatus;
import com.web.labportalbackend.lab.entity.Application;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ApplicationRepository extends JpaRepository<Application, Long> {

    /**
     * Find if a user has already applied to a specific laboratory.
     * Checks for non-deleted applications only.
     */
    Optional<Application> findByUserIdAndProjectIdAndDeletedFalse(Long userId, Long projectId);

    /**
     * Find the latest application for a user and laboratory.
     */
    Optional<Application> findTopByUserIdAndProjectIdAndDeletedFalseOrderByCreatedAtDesc(Long userId, Long projectId);

    /**
     * Check if user has existing (non-deleted) application for a lab.
     */
    boolean existsByUserIdAndProjectIdAndDeletedFalse(Long userId, Long projectId);

    /**
     * Check if user has an application with a specific status for a lab.
     */
    boolean existsByUserIdAndProjectIdAndStatusAndDeletedFalse(
            Long userId,
            Long projectId,
            ApplicationStatus status);

    /**
     * Find all applications for a specific laboratory.
     */
    List<Application> findByProjectIdAndDeletedFalse(Long projectId);

    /** Applications to the projects the given user leads, newest first. */
    @Query("SELECT a FROM Application a WHERE a.deleted = false AND a.project.manager.id = :managerId ORDER BY a.createdAt DESC")
    List<Application> findByProjectManagerId(@Param("managerId") Long managerId);

    /**
     * Find all applications by a specific user.
     */
    List<Application> findByUserIdAndDeletedFalse(Long userId);

    /**
     * Find applications by status with pagination.
     */
    Page<Application> findByStatusAndDeletedFalse(ApplicationStatus status, Pageable pageable);

    /**
     * Find all non-deleted applications with pagination.
     */
    Page<Application> findByDeletedFalse(Pageable pageable);

    @Query("SELECT COUNT(a) FROM Application a WHERE a.status = :status AND a.deleted = false")
    long countByStatusAndNotDeleted(@Param("status") ApplicationStatus status);
}
