package com.web.labportalbackend.notification.repository;

import com.web.labportalbackend.notification.entity.RepeatingAlertEntity;
import com.web.labportalbackend.notification.enums.NotificationEventType;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RepeatingAlertRepository extends JpaRepository<RepeatingAlertEntity, Long> {

    Optional<RepeatingAlertEntity> findByEventTypeAndTargetId(NotificationEventType eventType, Long targetId);
}
