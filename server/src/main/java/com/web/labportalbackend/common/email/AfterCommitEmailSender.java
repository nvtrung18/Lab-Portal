package com.web.labportalbackend.common.email;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.util.Collection;
import java.util.List;

/**
 * Sends a plain-text email once the caller's transaction has committed, so a rolled-back business change never
 * announces itself and a mail failure never rolls the business change back. Failures are logged without the
 * recipient or the body; there is no retry (use the booking outbox when delivery must be guaranteed).
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AfterCommitEmailSender {

    private final EmailService emailService;
    private final ApplicationEventPublisher eventPublisher;

    /** Queues one email per distinct, non-blank address. Does nothing when there is no address. */
    public void send(Collection<String> recipients, String subject, String body) {
        List<String> to = recipients.stream()
                .filter(address -> address != null && !address.isBlank())
                .distinct()
                .toList();
        if (!to.isEmpty()) {
            eventPublisher.publishEvent(new QueuedEmail(to, subject, body));
        }
    }

    // fallbackExecution: a caller without a transaction (for example a scheduled job) still sends the email.
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void deliver(QueuedEmail email) {
        for (String to : email.to()) {
            try {
                emailService.sendEmail(to, email.subject(), email.body());
            } catch (RuntimeException ex) {
                log.warn("Notification email could not be sent: {}", ex.getClass().getSimpleName());
            }
        }
    }

    /** Holds only strings, so it is safe to read after the persistence session has closed. */
    public record QueuedEmail(List<String> to, String subject, String body) {
    }
}
