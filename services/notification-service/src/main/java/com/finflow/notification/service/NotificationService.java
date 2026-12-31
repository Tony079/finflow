package com.finflow.notification.service;

import com.finflow.notification.entity.Notification;
import com.finflow.notification.event.PaymentCreatedEvent;
import com.finflow.notification.repository.NotificationRepository;
import com.finflow.notification.repository.ProcessedEventRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
public class NotificationService {

    private final ProcessedEventRepository processedEventRepository;
    private final NotificationRepository notificationRepository;
    private final NotificationMessageFactory messageFactory;

    public NotificationService(
            ProcessedEventRepository processedEventRepository,
            NotificationRepository notificationRepository,
            NotificationMessageFactory messageFactory) {

        this.processedEventRepository = processedEventRepository;
        this.notificationRepository = notificationRepository;
        this.messageFactory = messageFactory;
    }

    /**
     * Records the notification for an event at most once.
     * The claim comes first so that a concurrent duplicate waits on the primary
     * key instead of racing past a separate "exists" check. If anything after
     * the claim fails, the claim rolls back too and the event can be retried.
     */
    @Transactional
    public ProcessingResult handlePaymentCreated(PaymentCreatedEvent event) {

        Instant now = Instant.now();

        int claimed = processedEventRepository.insertIfAbsent(
                event.eventId(),
                PaymentCreatedEvent.EVENT_TYPE,
                now
        );

        if (claimed == 0) {
            return ProcessingResult.DUPLICATE;
        }

        notificationRepository.save(
                Notification.create(
                        event.userId(),
                        event.paymentId(),
                        messageFactory.paymentCreated(event),
                        now
                )
        );

        return ProcessingResult.CREATED;
    }
}
