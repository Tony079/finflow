package com.finflow.notification.event;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Consumer-side copy of the event written by payment-service's outbox.
 * The constraints mirror what payment-service accepts and stores, so a
 * violation means the message is malformed and retrying cannot help.
 */
public record PaymentCreatedEvent(

        @NotNull
        UUID eventId,

        @NotNull
        UUID paymentId,

        @NotNull
        UUID userId,

        @NotNull
        @DecimalMin("0.01")
        // Rounded to numeric(19,2) by payment-service, so 17 integer digits.
        @DecimalMax(value = "100000000000000000", inclusive = false)
        BigDecimal amount,

        // Events from before payment-service required 3 letters can be shorter.
        @NotBlank
        @Size(max = 3)
        String currency,

        // The producer sends a local date-time without a zone offset.
        @NotNull
        LocalDateTime occurredAt
) {

    public static final String EVENT_TYPE = "PaymentCreated";
}
