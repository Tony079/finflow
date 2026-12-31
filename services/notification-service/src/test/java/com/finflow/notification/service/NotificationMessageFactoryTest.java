package com.finflow.notification.service;

import com.finflow.notification.event.PaymentCreatedEvent;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

class NotificationMessageFactoryTest {

    private final NotificationMessageFactory factory =
            new NotificationMessageFactory();

    @ParameterizedTest
    @CsvSource({
            "1000.00, INR, Your payment of INR 1000.00 was successfully created.",
            "15000,   INR, Your payment of INR 15000.00 was successfully created.",
            "1.5E+3,  USD, Your payment of USD 1500.00 was successfully created.",
            "10.555,  EUR, Your payment of EUR 10.56 was successfully created."
    })
    void shouldUseAmountAndCurrencyFromEvent(
            String amount,
            String currency,
            String expected) {

        PaymentCreatedEvent event = new PaymentCreatedEvent(
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                new BigDecimal(amount),
                currency,
                LocalDateTime.now()
        );

        assertEquals(expected, factory.paymentCreated(event));
    }
}
