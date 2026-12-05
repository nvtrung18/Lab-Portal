package com.web.labportalbackend.common.email;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;

import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

@ExtendWith(MockitoExtension.class)
class AfterCommitEmailSenderTest {

    @Mock
    private EmailService emailService;
    @Mock
    private ApplicationEventPublisher eventPublisher;

    private AfterCommitEmailSender sender;

    @BeforeEach
    void setUp() {
        sender = new AfterCommitEmailSender(emailService, eventPublisher);
    }

    @Test
    void send_queuesOneEventWithDistinctNonBlankAddresses() {
        sender.send(Arrays.asList("a@test.com", null, " ", "a@test.com", "b@test.com"), "Tiêu đề", "Nội dung");

        ArgumentCaptor<Object> captor = ArgumentCaptor.forClass(Object.class);
        verify(eventPublisher).publishEvent(captor.capture());
        var queued = (AfterCommitEmailSender.QueuedEmail) captor.getValue();
        assertEquals(List.of("a@test.com", "b@test.com"), queued.to());
        assertEquals("Tiêu đề", queued.subject());
    }

    @Test
    void send_doesNothingWithoutAnyAddress() {
        sender.send(Arrays.asList(null, ""), "Tiêu đề", "Nội dung");

        verify(eventPublisher, never()).publishEvent(any(Object.class));
    }

    @Test
    void deliver_keepsSendingWhenOneRecipientFails() {
        doThrow(new IllegalStateException("smtp down")).when(emailService).sendEmail("a@test.com", "S", "B");

        assertDoesNotThrow(() -> sender.deliver(
                new AfterCommitEmailSender.QueuedEmail(List.of("a@test.com", "b@test.com"), "S", "B")));

        verify(emailService).sendEmail("b@test.com", "S", "B");
        verify(emailService, org.mockito.Mockito.times(2)).sendEmail(anyString(), anyString(), anyString());
    }
}
