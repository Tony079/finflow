package com.finflow.notification.consumer;

import com.finflow.notification.event.PaymentCreatedEvent;
import com.finflow.notification.exception.InvalidEventException;
import com.finflow.notification.observability.NotificationMetrics;
import com.finflow.notification.service.NotificationService;
import com.finflow.notification.service.ProcessingResult;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.stereotype.Component;

import java.util.Set;
import java.util.stream.Collectors;

@Component
public class PaymentEventConsumer {

    private static final Logger log =
            LoggerFactory.getLogger(PaymentEventConsumer.class);

    private final NotificationService notificationService;
    private final Validator validator;
    private final NotificationMetrics metrics;

    public PaymentEventConsumer(
            NotificationService notificationService,
            Validator validator,
            NotificationMetrics metrics) {

        this.notificationService = notificationService;
        this.validator = validator;
        this.metrics = metrics;
    }

    /**
     * The container commits the offset only after this method returns, which is
     * after the database transaction has committed.
     */
    @KafkaListener(
            id = "payment-events-listener",
            idIsGroup = false,
            topics = "${app.kafka.topics.payment-events}"
    )
    public void onPaymentCreated(@Payload PaymentCreatedEvent event) {
        handle(event);
    }

    ProcessingResult handle(PaymentCreatedEvent event) {

        validate(event);

        ProcessingResult result =
                notificationService.handlePaymentCreated(event);

        if (result == ProcessingResult.DUPLICATE) {
            metrics.duplicateSkipped();
            log.info("Duplicate event skipped eventId={} paymentId={}",
                    event.eventId(), event.paymentId());
            return result;
        }

        metrics.eventProcessed();
        log.info("Notification created eventId={} paymentId={}",
                event.eventId(), event.paymentId());

        return result;
    }

    private void validate(PaymentCreatedEvent event) {

        Set<ConstraintViolation<PaymentCreatedEvent>> violations =
                validator.validate(event);

        if (!violations.isEmpty()) {
            // Field names and rules only: rejected values may be sensitive.
            throw new InvalidEventException(
                    violations.stream()
                            .map(violation -> violation.getPropertyPath()
                                    + " " + violation.getMessage())
                            .sorted()
                            .collect(Collectors.joining(
                                    ", ", "Invalid PaymentCreated event: ", ""))
            );
        }
    }
}
