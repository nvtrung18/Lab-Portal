package com.web.labportalbackend.research.repository;

import com.web.labportalbackend.research.entity.ProjectEntity;
import com.web.labportalbackend.ai.service.AiResearchContext;
import com.web.labportalbackend.research.enums.ProjectStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ProjectRepository extends JpaRepository<ProjectEntity, Long> {

    @Query("""
            SELECT DISTINCT new com.web.labportalbackend.ai.service.AiResearchToolCandidateResource(
                p.id, p.title, p.id)
            FROM ProjectEntity p JOIN p.lab l
            WHERE p.active = true AND p.deleted = false AND l.active = true AND l.deleted = false
              AND EXISTS (SELECT r.id FROM User roleActor JOIN roleActor.roles r
                          WHERE roleActor.id = :actorId AND r.name = :selectedRoleName)
              AND ((:selectedRoleName = 'LAB_MANAGER' AND l.manager.id = :actorId)
                   OR (:selectedRoleName = 'STUDENT' AND (p.manager.id = :actorId OR p.secretary.id = :actorId))
                   OR (:selectedRoleName = 'STUDENT' AND (
                       EXISTS (SELECT gm.id FROM GroupMemberEntity gm JOIN gm.group g
                               WHERE gm.user.id = :actorId AND gm.active = true AND gm.deleted = false
                                 AND g.active = true AND g.deleted = false AND g.lab.id = l.id
                                 AND (g.project.id = p.id OR p.group.id = g.id))
                       OR EXISTS (SELECT t.id FROM TaskEntity t
                                  WHERE t.projectId = p.id AND t.assigneeId = :actorId
                                    AND t.active = true AND t.deleted = false))))
            ORDER BY p.id ASC
            """)
    List<com.web.labportalbackend.ai.service.AiResearchToolCandidateResource> findAiToolCandidateProjects(
            @Param("actorId") Long actorId,
            @Param("selectedRoleName") String selectedRoleName,
            org.springframework.data.domain.Pageable pageable);

    @Lock(LockModeType.PESSIMISTIC_READ)
    @Query("""
            SELECT p
            FROM ProjectEntity p
            WHERE p.id = :id
              AND p.deleted = false
              AND p.active = true
            """)
    Optional<ProjectEntity> findByIdForStatusAuthorization(@Param("id") Long id);

    @EntityGraph(attributePaths = {"group", "topic", "manager", "createdBy"})
    List<ProjectEntity> findByGroupIdAndDeletedFalseAndActiveTrue(Long groupId);

    @EntityGraph(attributePaths = {"lab", "group", "topic", "manager", "createdBy"})
    List<ProjectEntity> findByLabIdAndDeletedFalseAndActiveTrue(Long labId);

    @EntityGraph(attributePaths = "group")
    List<ProjectEntity> findByGroupId(Long groupId);

    @EntityGraph(attributePaths = {"lab", "group", "group.lab", "topic", "manager", "createdBy", "secretary", "reviewedBy"})
    Optional<ProjectEntity> findByIdAndDeletedFalseAndActiveTrue(Long id);

    @EntityGraph(attributePaths = {"lab", "topic", "manager", "createdBy", "secretary"})
    @Query("""
            SELECT p FROM ProjectEntity p
            WHERE p.deleted = false AND p.active = true
            ORDER BY p.id DESC
            """)
    List<ProjectEntity> findAllVisibleToAdmin();

    /** Projects the user leads, assists as secretary, belongs to, or whose group the user belongs to. */
    @EntityGraph(attributePaths = {"lab", "topic", "manager", "createdBy", "secretary"})
    @Query("""
            SELECT DISTINCT p FROM ProjectEntity p
            WHERE p.deleted = false AND p.active = true
              AND (p.manager.id = :userId OR p.secretary.id = :userId
                   OR (p.approvedAt IS NOT NULL
                       AND (EXISTS (SELECT m.id FROM ProjectMemberEntity m
                                    WHERE m.project.id = p.id AND m.user.id = :userId
                                      AND m.active = true AND m.deleted = false)
                            OR EXISTS (SELECT gm.id FROM GroupMemberEntity gm JOIN gm.group g
                                       WHERE gm.user.id = :userId AND gm.active = true AND gm.deleted = false
                                         AND g.active = true AND g.deleted = false
                                         AND (g.project.id = p.id OR p.group.id = g.id)))))
            ORDER BY p.id DESC
            """)
    List<ProjectEntity> findVisibleToUser(@Param("userId") Long userId);

    /** Projects the Senior Manager sees: waiting for review, plus the ones created by themselves. */
    @EntityGraph(attributePaths = {"lab", "topic", "manager", "createdBy", "secretary"})
    @Query("""
            SELECT p FROM ProjectEntity p
            WHERE p.deleted = false AND p.active = true
              AND (p.approvalStatus = com.web.labportalbackend.research.enums.ProjectApprovalStatus.PENDING
                   OR p.manager.id = :userId OR p.createdBy.id = :userId)
            ORDER BY p.id DESC
            """)
    List<ProjectEntity> findVisibleToApprover(@Param("userId") Long userId);

    @EntityGraph(attributePaths = {"lab", "topic", "manager"})
    @Query("""
            SELECT p FROM ProjectEntity p
            WHERE p.deleted = false AND p.active = true
              AND p.approvalStatus = com.web.labportalbackend.research.enums.ProjectApprovalStatus.APPROVED
            ORDER BY p.id DESC
            """)
    List<ProjectEntity> findApprovedCatalog();

    /** A user is a Member when they lead, assist, or belong to at least one project that has been approved. */
    @Query("""
            SELECT COUNT(p) > 0 FROM ProjectEntity p
            WHERE p.deleted = false AND p.active = true
              AND p.approvedAt IS NOT NULL
              AND (p.manager.id = :userId OR p.secretary.id = :userId
                   OR EXISTS (SELECT m.id FROM ProjectMemberEntity m
                              WHERE m.project.id = p.id AND m.user.id = :userId
                                AND m.active = true AND m.deleted = false))
            """)
    boolean isMemberOfAnyApprovedProject(@Param("userId") Long userId);

    @Query("""
            SELECT p FROM ProjectEntity p
            WHERE p.deleted = false AND p.active = true AND p.manager.id = :managerId
            """)
    List<ProjectEntity> findByManagerId(@Param("managerId") Long managerId);

    @Query("""
            SELECT p FROM ProjectEntity p
            WHERE p.deleted = false AND p.active = true AND p.secretary.id = :secretaryId
            """)
    List<ProjectEntity> findBySecretaryId(@Param("secretaryId") Long secretaryId);

    /** Active users who count as Members, in a stable order; used to rotate cleaning duty. */
    @Query("""
            SELECT u FROM User u
            WHERE u.active = true AND u.deleted = false
              AND EXISTS (SELECT p.id FROM ProjectEntity p
                          WHERE p.deleted = false AND p.active = true AND p.approvedAt IS NOT NULL
                            AND (p.manager.id = u.id OR p.secretary.id = u.id
                                 OR EXISTS (SELECT m.id FROM ProjectMemberEntity m
                                            WHERE m.project.id = p.id AND m.user.id = u.id
                                              AND m.active = true AND m.deleted = false)))
            ORDER BY u.id ASC
            """)
    List<com.web.labportalbackend.auth.entity.User> findFacilityMembers();

    long countByGroupIdAndDeletedFalseAndActiveTrue(Long groupId);

    @Query("SELECT COUNT(p) FROM ProjectEntity p WHERE p.status = :status AND p.deleted = false AND p.active = true")
    long countActiveByStatus(@Param("status") ProjectStatus status);

    @Query("SELECT COUNT(p) FROM ProjectEntity p WHERE p.deleted = false AND p.active = true")
    long countAllActive();

    @Query("SELECT COUNT(p) FROM ProjectEntity p WHERE p.approvalStatus = :status AND p.deleted = false AND p.active = true")
    long countActiveByApprovalStatus(@Param("status") com.web.labportalbackend.research.enums.ProjectApprovalStatus status);

    @Query("SELECT COUNT(p) FROM ProjectEntity p WHERE p.lab.id = :labId AND p.status = :status AND p.deleted = false AND p.active = true")
    long countActiveByLabIdAndStatus(
            @Param("labId") Long labId,
            @Param("status") ProjectStatus status
    );

    @Query("""
            SELECT new com.web.labportalbackend.ai.service.AiResearchContext$Project(
                p.id, p.code, p.title, p.status, p.startDate, p.endDate)
            FROM ProjectEntity p JOIN p.lab l
            WHERE p.id = :projectId AND l.id = :labId
              AND p.active = true AND p.deleted = false AND l.active = true AND l.deleted = false
              AND EXISTS (SELECT a.id FROM User a WHERE a.id = :actorId AND a.active = true
                          AND a.deleted = false AND a.status = com.web.labportalbackend.common.enums.UserStatus.ACTIVE)
              AND EXISTS (SELECT r.id FROM User roleActor JOIN roleActor.roles r
                          WHERE roleActor.id = :actorId AND r.name = :selectedRoleName)
              AND ((:selectedRoleName = 'LAB_MANAGER' AND l.manager.id = :actorId)
                   OR (:selectedRoleName = 'STUDENT' AND (p.manager.id = :actorId OR p.secretary.id = :actorId))
                   OR (:selectedRoleName = 'STUDENT' AND (EXISTS (SELECT gm.id FROM GroupMemberEntity gm JOIN gm.group g
                              WHERE gm.user.id = :actorId AND gm.active = true AND gm.deleted = false
                                AND g.active = true AND g.deleted = false
                                AND g.lab.id = l.id
                                AND (g.project.id = p.id OR p.group.id = g.id)
                                AND (g.project IS NULL OR g.project.id = p.id)
                                AND (p.group IS NULL OR p.group.id = g.id))
                   OR EXISTS (SELECT t.id FROM TaskEntity t
                              JOIN MilestoneEntity m ON m.id = t.milestoneId
                              JOIN GroupEntity g ON g.id = t.groupId
                              WHERE t.projectId = p.id AND t.assigneeId = :actorId
                                AND t.active = true AND t.deleted = false
                                AND m.active = true AND m.deleted = false AND m.project.id = p.id AND m.group.id = g.id
                                AND g.active = true AND g.deleted = false AND g.lab.id = l.id
                                AND (g.project.id = p.id OR p.group.id = g.id)
                                AND (g.project IS NULL OR g.project.id = p.id)
                                AND (p.group IS NULL OR p.group.id = g.id)))))
            """)
    Optional<AiResearchContext.Project> findAiContextProject(@Param("actorId") Long actorId,
                                                               @Param("labId") Long labId,
                                                               @Param("projectId") Long projectId,
                                                               @Param("selectedRoleName") String selectedRoleName);
}
