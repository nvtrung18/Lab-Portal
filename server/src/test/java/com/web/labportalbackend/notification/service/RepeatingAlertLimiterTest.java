package com.web.labportalbackend.notification.service;

import com.web.labportalbackend.notification.entity.RepeatingAlertEntity;
import com.web.labportalbackend.notification.enums.NotificationEventType;
import com.web.labportalbackend.notification.repository.RepeatingAlertRepository;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class RepeatingAlertLimiterTest {

    private static final NotificationEventType EVENT = NotificationEventType.CLEANING_UNASSIGNED;
    private static final Long TARGET = 700L;
    private static final Instant START = Instant.parse("2026-12-05T04:00:00Z");

    @Test
    void sendsAtMostFiveTimesFourHoursApartThenStaysSilent() {
        MutableClock clock = new MutableClock(START);
        RepeatingAlertLimiter limiter = limiter(clock);

        int sent = 0;
        // The scheduler retries every minute for two full days.
        for (int minute = 0; minute < 2 * 24 * 60; minute++) {
            clock.set(START.plus(Duration.ofMinutes(minute)));
            if (limiter.tryAcquire(EVENT, TARGET)) {
                sent++;
                assertEquals(0, minute % (4 * 60), "an alert goes out only once four hours have passed");
            }
        }

        assertEquals(5, sent);
    }

    @Test
    void refusesARepeatBeforeTheIntervalHasPassed() {
        MutableClock clock = new MutableClock(START);
        RepeatingAlertLimiter limiter = limiter(clock);

        assertTrue(limiter.tryAcquire(EVENT, TARGET));
        clock.set(START.plus(Duration.ofHours(4)).minusSeconds(1));
        assertFalse(limiter.tryAcquire(EVENT, TARGET));
        clock.set(START.plus(Duration.ofHours(4)));
        assertTrue(limiter.tryAcquire(EVENT, TARGET));
    }

    @Test
    void countsEachTargetSeparately() {
        RepeatingAlertLimiter limiter = limiter(new MutableClock(START));

        assertTrue(limiter.tryAcquire(EVENT, TARGET));
        assertTrue(limiter.tryAcquire(EVENT, TARGET + 1));
        assertFalse(limiter.tryAcquire(EVENT, TARGET));
    }

    /** Backed by an in-memory row so the test exercises the real read-check-update sequence. */
    private static RepeatingAlertLimiter limiter(Clock clock) {
        RepeatingAlertRepository repository = mock(RepeatingAlertRepository.class);
        java.util.Map<String, RepeatingAlertEntity> rows = new java.util.HashMap<>();
        when(repository.findByEventTypeAndTargetId(any(), any())).thenAnswer(invocation ->
                Optional.ofNullable(rows.get(invocation.getArgument(0) + ":" + invocation.getArgument(1))));
        when(repository.save(any(RepeatingAlertEntity.class))).thenAnswer(invocation -> {
            RepeatingAlertEntity row = invocation.getArgument(0);
            rows.put(row.getEventType() + ":" + row.getTargetId(), row);
            return row;
        });
        return new RepeatingAlertLimiter(repository, 5, Duration.ofHours(4), clock);
    }

    private static final class MutableClock extends Clock {
        private final AtomicReference<Instant> now;

        private MutableClock(Instant start) {
            this.now = new AtomicReference<>(start);
        }

        void set(Instant instant) {
            now.set(instant);
        }

        @Override
        public Instant instant() {
            return now.get();
        }

        @Override
        public java.time.ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }
    }
}
