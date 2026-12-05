package com.web.labportalbackend.notification.service;

import com.web.labportalbackend.notification.entity.RepeatingAlertEntity;
import com.web.labportalbackend.notification.enums.NotificationEventType;
import com.web.labportalbackend.notification.repository.RepeatingAlertRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Caps alerts that a background job would otherwise repeat on every run (for example "nobody could be assigned to
 * clean after this session"): one (event, target) pair is announced at most {@code maxSends} times, at least
 * {@code minInterval} apart. After that the job keeps running silently.
 */
@Service
public class RepeatingAlertLimiter {

    private final RepeatingAlertRepository repository;
    private final int maxSends;
    private final Duration minInterval;
    private final Clock clock;

    @Autowired
    public RepeatingAlertLimiter(RepeatingAlertRepository repository,
                                 @Value("${notification.repeating-alert.max-sends:5}") int maxSends,
                                 @Value("${notification.repeating-alert.min-interval-hours:4}") long minIntervalHours) {
        this(repository, maxSends, Duration.ofHours(minIntervalHours), Clock.systemUTC());
    }

    RepeatingAlertLimiter(RepeatingAlertRepository repository, int maxSends, Duration minInterval, Clock clock) {
        this.repository = repository;
        this.maxSends = maxSends;
        this.minInterval = minInterval;
        this.clock = clock;
    }

    /**
     * Returns {@code true} and records the send when the alert may go out now; {@code false} when the cap is reached
     * or the previous send was less than {@code minInterval} ago.
     */
    @Transactional
    public boolean tryAcquire(NotificationEventType eventType, Long targetId) {
        Instant now = clock.instant();
        Optional<RepeatingAlertEntity> existing = repository.findByEventTypeAndTargetId(eventType, targetId);
        if (existing.isEmpty()) {
            if (maxSends < 1) {
                return false;
            }
            repository.save(RepeatingAlertEntity.builder()
                    .eventType(eventType)
                    .targetId(targetId)
                    .sentCount(1)
                    .lastSentAt(now)
                    .build());
            return true;
        }
        RepeatingAlertEntity alert = existing.get();
        if (alert.getSentCount() >= maxSends || now.isBefore(alert.getLastSentAt().plus(minInterval))) {
            return false;
        }
        alert.recordSent(now);
        repository.save(alert);
        return true;
    }
}
