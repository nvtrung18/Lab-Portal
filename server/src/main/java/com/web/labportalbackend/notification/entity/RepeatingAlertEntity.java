package com.web.labportalbackend.notification.entity;

import com.web.labportalbackend.notification.enums.NotificationEventType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** How many times a repeating background alert about one target has been sent, and when it was last sent. */
@Entity
@Table(name = "repeating_alerts", uniqueConstraints = {
        @UniqueConstraint(name = "uk_repeating_alert_event_target", columnNames = {"event_type", "target_id"})
})
@Getter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RepeatingAlertEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(name = "event_type", nullable = false, length = 100)
    private NotificationEventType eventType;

    @Column(name = "target_id", nullable = false)
    private Long targetId;

    @Column(name = "sent_count", nullable = false)
    private int sentCount;

    @Column(name = "last_sent_at", nullable = false)
    private Instant lastSentAt;

    public void recordSent(Instant now) {
        sentCount++;
        lastSentAt = now;
    }
}
