package com.finflow.fraud.messaging;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finflow.fraud.exception.InvalidEventException;
import com.finflow.fraud.service.PaymentScreeningService;
import jakarta.validation.Validator;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.util.stream.Collectors;

@Component
public class PaymentCreatedListener {

    private final ObjectMapper objectMapper;
    private final Validator validator;
    private final PaymentScreeningService paymentScreeningService;

    public PaymentCreatedListener(
            ObjectMapper objectMapper,
            Validator validator,
            PaymentScreeningService paymentScreeningService) {

        this.objectMapper = objectMapper;
        this.validator = validator;
        this.paymentScreeningService = paymentScreeningService;
    }

    /** The offset is committed only after this method returns normally. */
    @KafkaListener(
            id = "fraud-payment-events",
            idIsGroup = false,
            topics = "${app.kafka.topics.payment-events}"
    )
    public void consume(@Payload(required = false) byte[] payload) {
        handle(payload);
    }

    /** @return false if the event had already been screened */
    boolean handle(byte[] payload) {

        PaymentCreatedEvent event = parse(payload);

        validate(event);

        return paymentScreeningService.screen(event);
    }

    private PaymentCreatedEvent parse(byte[] payload) {

        PaymentCreatedEvent event;

        try {
            event = payload == null
                    ? null
                    : objectMapper.readValue(payload, PaymentCreatedEvent.class);
        } catch (IOException exception) {
            // No cause: Jackson messages quote the offending value.
            throw new InvalidEventException(
                    "Unreadable PaymentCreated event: "
                            + exception.getClass().getSimpleName());
        }

        if (event == null) {
            throw new InvalidEventException("PaymentCreated event is empty");
        }

        return event;
    }

    private void validate(PaymentCreatedEvent event) {

        var violations = validator.validate(event);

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
