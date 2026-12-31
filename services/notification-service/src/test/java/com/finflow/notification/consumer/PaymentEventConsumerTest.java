package com.finflow.notification.consumer;

import com.finflow.notification.event.PaymentCreatedEvent;
import com.finflow.notification.exception.InvalidEventException;
import com.finflow.notification.observability.NotificationMetrics;
import com.finflow.notification.service.NotificationService;
import com.finflow.notification.service.ProcessingResult;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PaymentEventConsumerTest {

    @Mock
    private NotificationService notificationService;

    private ValidatorFactory validatorFactory;
    private SimpleMeterRegistry registry;
    private PaymentEventConsumer consumer;

    @BeforeEach
    void setUp() {

        validatorFactory = Validation.buildDefaultValidatorFactory();
        registry = new SimpleMeterRegistry();

        consumer = new PaymentEventConsumer(
                notificationService,
                validatorFactory.getValidator(),
                new NotificationMetrics(registry)
        );
    }

    @AfterEach
    void tearDown() {
        validatorFactory.close();
    }

    @Test
    void shouldProcessValidEvent() {

        PaymentCreatedEvent event = event(new BigDecimal("1000.00"), "INR");

        when(notificationService.handlePaymentCreated(event))
                .thenReturn(ProcessingResult.CREATED);

        consumer.onPaymentCreated(event);

        assertEquals(1, count("processed"));
        assertEquals(0, count("duplicates"));
    }

    @Test
    void shouldAcceptEveryAmountAndCurrencyPaymentServiceStores() {

        // Trimmed currency, and an amount numeric(19,2) rounds down to fit.
        PaymentCreatedEvent event =
                event(new BigDecimal("99999999999999999.994"), "A");

        when(notificationService.handlePaymentCreated(event))
                .thenReturn(ProcessingResult.CREATED);

        consumer.onPaymentCreated(event);

        assertEquals(1, count("processed"));
    }

    @Test
    void shouldCountDuplicateWithoutCountingItAsProcessed() {

        PaymentCreatedEvent event = event(new BigDecimal("1000.00"), "INR");

        when(notificationService.handlePaymentCreated(event))
                .thenReturn(ProcessingResult.DUPLICATE);

        consumer.onPaymentCreated(event);

        assertEquals(0, count("processed"));
        assertEquals(1, count("duplicates"));
    }

    @Test
    void shouldRejectInvalidEventWithoutLeakingValues() {

        PaymentCreatedEvent event = event(new BigDecimal("-42.17"), "RUPEES");

        InvalidEventException exception = assertThrows(
                InvalidEventException.class,
                () -> consumer.onPaymentCreated(event)
        );

        assertTrue(exception.getMessage().contains("amount"));
        assertTrue(exception.getMessage().contains("currency"));
        assertFalse(exception.getMessage().contains("42.17"));
        assertFalse(exception.getMessage().contains("RUPEES"));
        verifyNoInteractions(notificationService);
    }

    @Test
    void shouldRejectEventWithMissingFields() {

        PaymentCreatedEvent event =
                new PaymentCreatedEvent(null, null, null, null, null, null);

        InvalidEventException exception = assertThrows(
                InvalidEventException.class,
                () -> consumer.onPaymentCreated(event)
        );

        for (String field : new String[]{"eventId", "paymentId", "userId",
                "amount", "currency", "occurredAt"}) {
            assertTrue(exception.getMessage().contains(field), field);
        }
    }

    private double count(String name) {
        return registry
                .get("finflow.notification.events." + name)
                .counter()
                .count();
    }

    private static PaymentCreatedEvent event(BigDecimal amount, String currency) {

        return new PaymentCreatedEvent(
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                amount,
                currency,
                LocalDateTime.now()
        );
    }
}
