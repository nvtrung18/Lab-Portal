package com.web.labportalbackend.lab.repository;

import com.web.labportalbackend.lab.entity.FacilityManagerEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface FacilityManagerRepository extends JpaRepository<FacilityManagerEntity, Long> {

    Optional<FacilityManagerEntity> findByUserId(Long userId);

    List<FacilityManagerEntity> findByActiveTrueAndDeletedFalseOrderByUserIdAsc();

    /** When an admin is removed, the facility managers they assigned are now attributed to the successor. */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE FacilityManagerEntity f SET f.assignedBy.id = :successorId WHERE f.assignedBy.id = :adminId")
    int reassignAssigner(@Param("adminId") Long adminId, @Param("successorId") Long successorId);
}
