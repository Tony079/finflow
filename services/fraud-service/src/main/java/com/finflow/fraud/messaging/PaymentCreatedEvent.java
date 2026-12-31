package com.finflow.fraud.messaging;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Only the fields screening needs are validated. An invalid event is not
 * screened, so an odd value in any other field must not reject it.
 */
public record PaymentCreatedEvent(

        @NotNull
        UUID eventId,

        @NotNull
        UUID paymentId,

        UUID userId,

        @NotNull
        @DecimalMin("0.01")
        BigDecimal amount,

        String currency,

        LocalDateTime occurredAt
) {
}
