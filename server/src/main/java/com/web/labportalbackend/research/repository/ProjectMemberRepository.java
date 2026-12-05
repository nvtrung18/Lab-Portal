package com.web.labportalbackend.research.repository;

import com.web.labportalbackend.research.entity.ProjectMemberEntity;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ProjectMemberRepository extends JpaRepository<ProjectMemberEntity, Long> {

    /** Includes inactive rows so a returning member re-activates the existing row. */
    Optional<ProjectMemberEntity> findByProjectIdAndUserId(Long projectId, Long userId);

    boolean existsByProjectIdAndUserIdAndActiveTrueAndDeletedFalse(Long projectId, Long userId);

    @EntityGraph(attributePaths = "user")
    List<ProjectMemberEntity> findByProjectIdAndActiveTrueAndDeletedFalseOrderByIdAsc(Long projectId);

    @Query("""
            SELECT m FROM ProjectMemberEntity m
            WHERE m.user.id = :userId AND m.active = true AND m.deleted = false
            """)
    List<ProjectMemberEntity> findActiveByUserId(@Param("userId") Long userId);
}
