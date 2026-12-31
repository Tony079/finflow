package com.finflow.notification.service;

import com.finflow.notification.domain.NotificationStatus;
import com.finflow.notification.entity.Notification;
import com.finflow.notification.event.PaymentCreatedEvent;
import com.finflow.notification.repository.NotificationRepository;
import com.finflow.notification.repository.ProcessedEventRepository;
import com.finflow.notification.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;

class NotificationServiceIntegrationTest extends IntegrationTestSupport {

    @Autowired
    private NotificationService notificationService;

    @Autowired
    private NotificationRepository notificationRepository;

    @Autowired
    private ProcessedEventRepository processedEventRepository;

    @Test
    void shouldStoreNotificationAndProcessedEvent() {

        PaymentCreatedEvent event = event();

        assertThat(notificationService.handlePaymentCreated(event))
                .isEqualTo(ProcessingResult.CREATED);

        assertThat(notificationsFor(event)).singleElement().satisfies(n -> {
            assertThat(n.getUserId()).isEqualTo(event.userId());
            assertThat(n.getMessage()).isEqualTo(
                    "Your payment of INR 1000.00 was successfully created.");
            assertThat(n.getStatus()).isEqualTo(NotificationStatus.PENDING);
        });
        assertThat(processedEventRepository.findById(event.eventId()))
                .get()
                .satisfies(p -> assertThat(p.getEventType())
                        .isEqualTo("PaymentCreated"));
    }

    @Test
    void shouldRollBackProcessedEventWhenNotificationFails() {

        PaymentCreatedEvent event = event();

        doThrow(new IllegalStateException("simulated failure"))
                .when(messageFactory).paymentCreated(event);

        assertThatThrownBy(() -> notificationService.handlePaymentCreated(event))
                .hasMessage("simulated failure");

        assertThat(processedEventRepository.existsById(event.eventId())).isFalse();
        assertThat(notificationsFor(event)).isEmpty();

        // The rolled back claim must not block the redelivery.
        reset(messageFactory);

        assertThat(notificationService.handlePaymentCreated(event))
                .isEqualTo(ProcessingResult.CREATED);
        assertThat(notificationsFor(event)).hasSize(1);
    }

    @Test
    void shouldCreateOneNotificationForConcurrentDuplicates() throws Exception {

        int threads = 8;
        PaymentCreatedEvent event = event();
        CountDownLatch start = new CountDownLatch(1);
        List<ProcessingResult> results = new ArrayList<>();

        try (ExecutorService executor = Executors.newFixedThreadPool(threads)) {

            List<Future<ProcessingResult>> futures = new ArrayList<>();
            for (int i = 0; i < threads; i++) {
                futures.add(executor.submit(() -> {
                    start.await();
                    return notificationService.handlePaymentCreated(event);
                }));
            }

            start.countDown();

            for (Future<ProcessingResult> future : futures) {
                results.add(future.get(20, TimeUnit.SECONDS));
            }
        }

        assertThat(results)
                .filteredOn(result -> result == ProcessingResult.CREATED)
                .hasSize(1);
        assertThat(notificationsFor(event)).hasSize(1);
    }

    private List<Notification> notificationsFor(PaymentCreatedEvent event) {

        return notificationRepository.findAll().stream()
                .filter(n -> n.getPaymentId().equals(event.paymentId()))
                .toList();
    }

    private static PaymentCreatedEvent event() {

        return new PaymentCreatedEvent(
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                new BigDecimal("1000.00"),
                "INR",
                LocalDateTime.now()
        );
    }
}
