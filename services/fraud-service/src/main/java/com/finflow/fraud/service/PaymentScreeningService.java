package com.finflow.fraud.service;

import com.finflow.fraud.messaging.PaymentCreatedEvent;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PaymentScreeningService {

    private final InboxService inboxService;
    private final FraudDetectionService fraudDetectionService;

    public PaymentScreeningService(
            InboxService inboxService,
            FraudDetectionService fraudDetectionService) {

        this.inboxService = inboxService;
        this.fraudDetectionService = fraudDetectionService;
    }

    /**
     * One transaction for the inbox row and the fraud result. If screening
     * fails, the inbox row rolls back too; otherwise the Kafka retry would be
     * skipped as a duplicate and the payment never screened.
     *
     * @return false if the event had already been screened
     */
    @Transactional
    public boolean screen(PaymentCreatedEvent event) {

        boolean newEvent = inboxService.createInboxEvent(
                event.eventId(),
                "PaymentCreated",
                "Payment",
                event.paymentId()
        );

        if (!newEvent) {
            return false;
        }

        inboxService.markProcessing(event.eventId());

        fraudDetectionService.process(event);

        inboxService.markCompleted(event.eventId());

        return true;
    }
}
