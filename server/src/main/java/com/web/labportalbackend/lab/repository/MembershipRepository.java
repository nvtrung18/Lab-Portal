package com.web.labportalbackend.lab.repository;

import com.web.labportalbackend.lab.entity.Membership;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/**
 * Kept for the consumers that still ask "is this user an active member?". The two {@code exists...} checks no
 * longer read the memberships table: a user is a member when they lead, assist or belong to an approved project
 * (see V79). The table itself is no longer written.
 */
@Repository
public interface MembershipRepository extends JpaRepository<Membership, Long> {

    /**
     * Find a membership by user and laboratory.
     * Checks for non-deleted memberships only.
     */
    Optional<Membership> findByUserIdAndLaboratoryIdAndDeletedFalse(Long userId, Long labId);

    /**
     * Check if a user is a member of a laboratory.
     */
    boolean existsByUserIdAndLaboratoryIdAndDeletedFalse(Long userId, Long labId);

    /**
     * Check if a user is an active member of a laboratory.
     */
    @Query("""
            SELECT COUNT(p) > 0 FROM ProjectEntity p
            WHERE p.deleted = false AND p.active = true AND p.approvedAt IS NOT NULL
              AND p.lab.id = :labId
              AND (p.manager.id = :userId OR p.secretary.id = :userId
                   OR EXISTS (SELECT m.id FROM ProjectMemberEntity m
                              WHERE m.project.id = p.id AND m.user.id = :userId
                                AND m.active = true AND m.deleted = false))
            """)
    boolean existsByUserIdAndLaboratoryIdAndActiveTrueAndDeletedFalse(@Param("userId") Long userId,
                                                                    @Param("labId") Long labId);

    /**
     * Check if a user has been admitted to at least one laboratory.
     */
    @Query("""
            SELECT COUNT(p) > 0 FROM ProjectEntity p
            WHERE p.deleted = false AND p.active = true AND p.approvedAt IS NOT NULL
              AND (p.manager.id = :userId OR p.secretary.id = :userId
                   OR EXISTS (SELECT m.id FROM ProjectMemberEntity m
                              WHERE m.project.id = p.id AND m.user.id = :userId
                                AND m.active = true AND m.deleted = false))
            """)
    boolean existsByUserIdAndActiveTrueAndDeletedFalse(@Param("userId") Long userId);

    /**
     * Find all members of a laboratory.
     */
    List<Membership> findByLaboratoryIdAndDeletedFalse(Long labId);

    List<Membership> findByLaboratoryIdAndActiveTrueAndDeletedFalseOrderByCreatedAtAscIdAsc(Long labId);

    /**
     * Find all laboratory memberships for a user.
     */
    List<Membership> findByUserIdAndDeletedFalse(Long userId);
}
