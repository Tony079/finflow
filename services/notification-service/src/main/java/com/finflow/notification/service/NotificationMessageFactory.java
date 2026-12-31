package com.finflow.notification.service;

import com.finflow.notification.event.PaymentCreatedEvent;
import org.springframework.stereotype.Component;

import java.math.RoundingMode;

/** Builds the user-facing text, independent of any delivery channel. */
@Component
public class NotificationMessageFactory {

    // payment-service stores amounts as numeric(19,2), but the event carries
    // whatever scale the caller sent, e.g. 1000 instead of 1000.00.
    private static final int AMOUNT_SCALE = 2;

    public String paymentCreated(PaymentCreatedEvent event) {

        String amount = event.amount()
                .setScale(AMOUNT_SCALE, RoundingMode.HALF_UP)
                .toPlainString();

        return "Your payment of %s %s was successfully created."
                .formatted(event.currency(), amount);
    }
}
