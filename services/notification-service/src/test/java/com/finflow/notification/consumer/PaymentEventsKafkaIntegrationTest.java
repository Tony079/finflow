package com.finflow.notification.consumer;

import com.finflow.notification.entity.Notification;
import com.finflow.notification.event.PaymentCreatedEvent;
import com.finflow.notification.repository.NotificationRepository;
import com.finflow.notification.repository.ProcessedEventRepository;
import com.finflow.notification.support.IntegrationTestSupport;
import io.micrometer.core.instrument.MeterRegistry;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.consumer.Consumer;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.clients.producer.RecordMetadata;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.header.Header;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.TransientDataAccessResourceException;
import org.springframework.kafka.core.ConsumerFactory;
import org.springframework.kafka.core.KafkaAdmin;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.support.KafkaHeaders;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.stream.IntStream;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.*;

@ExtendWith(OutputCaptureExtension.class)
class PaymentEventsKafkaIntegrationTest extends IntegrationTestSupport {

    private static final String TOPIC = "payment-events";
    private static final String DLT = "payment-events.notification-service.DLT";
    private static final String GROUP = "notification-service-group";
    private static final Duration TIMEOUT = Duration.ofSeconds(20);

    @Autowired
    private KafkaTemplate<String, byte[]> kafkaTemplate;

    @Autowired
    private ConsumerFactory<String, byte[]> consumerFactory;

    @Autowired
    private KafkaAdmin kafkaAdmin;

    @Autowired
    private NotificationRepository notificationRepository;

    @Autowired
    private ProcessedEventRepository processedEventRepository;

    @Autowired
    private MeterRegistry meterRegistry;

    @Autowired
    private DeadLetterReplayer deadLetterReplayer;

    private final UUID eventId = UUID.randomUUID();
    private final UUID paymentId = UUID.randomUUID();

    @Test
    void shouldStoreNotificationAndCommitOffset() throws Exception {

        // Integer amount and nanosecond timestamp, as seen on the real topic.
        RecordMetadata sent = send(json("15000"));

        awaitProcessed();

        assertThat(notifications()).singleElement().satisfies(n ->
                assertThat(n.getMessage()).isEqualTo(
                        "Your payment of INR 15000.00 was successfully created."));

        await().atMost(TIMEOUT).untilAsserted(() ->
                assertThat(committedOffset(sent.partition()))
                        .isGreaterThan(sent.offset()));
    }

    @Test
    void shouldIgnoreDuplicateDelivery() throws Exception {

        double duplicates = count("duplicates");

        send(json("1000.00"));
        send(json("1000.00"));

        await().atMost(TIMEOUT).untilAsserted(() ->
                assertThat(count("duplicates")).isEqualTo(duplicates + 1));

        assertThat(notifications()).hasSize(1);
    }

    @Test
    void shouldRetryTransientFailureUntilItSucceeds() throws Exception {

        double retries = count("retries");

        doThrow(new TransientDataAccessResourceException("simulated"))
                .doThrow(new TransientDataAccessResourceException("simulated"))
                .doCallRealMethod()
                .when(messageFactory).paymentCreated(thisEvent());

        send(json("1000.00"));

        awaitProcessed();

        assertThat(notifications()).hasSize(1);
        assertThat(count("retries")).isEqualTo(retries + 2);
    }

    @Test
    void shouldDeadLetterOriginalMessageWhenRetriesAreExhausted()
            throws Exception {

        double deadLettered = count("dead.lettered");
        String payload = json("1000.00");

        doThrow(new TransientDataAccessResourceException("simulated"))
                .when(messageFactory).paymentCreated(thisEvent());

        RecordMetadata sent = send(payload);
        ConsumerRecord<String, byte[]> dead = awaitDeadLetter();

        assertThat(dead.value()).isEqualTo(payload.getBytes(UTF_8));
        assertThat(dead.partition()).isEqualTo(sent.partition());
        assertThat(header(dead, "correlation-id")).isEqualTo("test-correlation");
        assertThat(header(dead, KafkaHeaders.DLT_ORIGINAL_TOPIC)).isEqualTo(TOPIC);
        assertThat(header(dead, KafkaHeaders.DLT_EXCEPTION_CAUSE_FQCN))
                .isEqualTo(TransientDataAccessResourceException.class.getName());

        // First delivery plus three retries.
        verify(messageFactory, times(4)).paymentCreated(thisEvent());
        assertThat(processedEventRepository.existsById(eventId)).isFalse();
        assertThat(notifications()).isEmpty();
        await().atMost(TIMEOUT).untilAsserted(() ->
                assertThat(count("dead.lettered")).isEqualTo(deadLettered + 1));
    }

    @Test
    void shouldDeadLetterMalformedJsonWithoutRetryAndKeepConsuming()
            throws Exception {

        assertDeadLetteredWithoutRetry("{\"eventId\": not json");

        // Same key, so same partition: the bad record must not block it.
        send(json("1000.00"));
        awaitProcessed();
    }

    @Test
    void shouldNotLogValuesFromUnreadableMessage(CapturedOutput output)
            throws Exception {

        send(json("1000.00").replace(
                "550e8400-e29b-41d4-a716-446655440000", "sensitive-value"));

        awaitDeadLetter();
        await().atMost(TIMEOUT).until(() -> output.getAll().contains(
                "dead letter topic eventId=" + eventId));
        assertThat(output.getAll()).doesNotContain("sensitive-value");
    }

    @Test
    void shouldDeadLetterInvalidEventWithoutRetry() throws Exception {
        assertDeadLetteredWithoutRetry(json("-5"));
    }

    @Test
    void shouldDeadLetterEmptyRecordWithoutRetry() throws Exception {
        assertDeadLetteredWithoutRetry(null);
    }

    @Test
    void shouldDeadLetterJsonNullWithoutRetry() throws Exception {
        assertDeadLetteredWithoutRetry("null");
    }

    @Test
    void shouldCreateNotificationForDeadLetteredEventOnReplay()
            throws Exception {

        doThrow(new TransientDataAccessResourceException("simulated"))
                .when(messageFactory).paymentCreated(thisEvent());

        // An unreadable dead letter ahead of it must not block the replay.
        send("not json");
        send(json("1000.00"));
        awaitDeadLetter(json("1000.00"));

        // Still failing: reported, and still available for the next replay.
        assertThat(deadLetterReplayer.replay().failed()).isEqualTo(1);
        assertThat(notifications()).isEmpty();

        reset(messageFactory);

        var recovered = deadLetterReplayer.replay();
        assertThat(recovered.processed()).isPositive();
        assertThat(recovered.invalid()).isPositive();
        assertThat(recovered.failed()).isZero();
        assertThat(notifications()).hasSize(1);

        var repeated = deadLetterReplayer.replay();
        assertThat(repeated.processed()).isZero();
        assertThat(repeated.alreadyProcessed()).isPositive();
        assertThat(notifications()).hasSize(1);
    }

    @Test
    void shouldExposeConsumerLagMetric() {

        await().atMost(TIMEOUT).untilAsserted(() ->
                assertThat(meterRegistry
                        .find("kafka.consumer.fetch.manager.records.lag.max")
                        .gauges()).isNotEmpty());
    }

    private void assertDeadLetteredWithoutRetry(String payload)
            throws Exception {

        double retries = count("retries");

        send(payload);
        ConsumerRecord<String, byte[]> dead = awaitDeadLetter();

        assertThat(dead.value())
                .isEqualTo(payload == null ? null : payload.getBytes(UTF_8));
        assertThat(count("retries")).isEqualTo(retries);
        assertThat(notifications()).isEmpty();
    }

    private RecordMetadata send(String payload) throws Exception {

        ProducerRecord<String, byte[]> record = new ProducerRecord<>(
                TOPIC,
                paymentId.toString(),
                payload == null ? null : payload.getBytes(UTF_8)
        );
        record.headers().add("correlation-id", "test-correlation".getBytes(UTF_8));

        return kafkaTemplate.send(record).get().getRecordMetadata();
    }

    private String json(String amount) {

        return """
                {"eventId":"%s","paymentId":"%s",\
                "userId":"550e8400-e29b-41d4-a716-446655440000",\
                "amount":%s,"currency":"INR",\
                "occurredAt":"2026-12-26T06:12:54.227767882"}"""
                .formatted(eventId, paymentId, amount);
    }

    private PaymentCreatedEvent thisEvent() {
        return argThat(event ->
                event != null && eventId.equals(event.eventId()));
    }

    private void awaitProcessed() {
        await().atMost(TIMEOUT).until(() ->
                processedEventRepository.existsById(eventId));
    }

    private List<Notification> notifications() {

        return notificationRepository.findAll().stream()
                .filter(n -> n.getPaymentId().equals(paymentId))
                .toList();
    }

    private double count(String name) {
        return meterRegistry
                .get("finflow.notification.events." + name)
                .counter()
                .count();
    }

    private long committedOffset(int partition) throws Exception {

        try (Admin admin = Admin.create(kafkaAdmin.getConfigurationProperties())) {

            var offset = admin.listConsumerGroupOffsets(GROUP)
                    .partitionsToOffsetAndMetadata()
                    .get()
                    .get(new TopicPartition(TOPIC, partition));

            return offset == null ? -1 : offset.offset();
        }
    }

    private ConsumerRecord<String, byte[]> awaitDeadLetter() {
        return awaitDeadLetter(record -> true);
    }

    private void awaitDeadLetter(String payload) {
        awaitDeadLetter(record ->
                Arrays.equals(payload.getBytes(UTF_8), record.value()));
    }

    private ConsumerRecord<String, byte[]> awaitDeadLetter(
            Predicate<ConsumerRecord<String, byte[]>> condition) {

        try (Consumer<String, byte[]> consumer =
                     consumerFactory.createConsumer("dlt-reader", "test")) {

            List<TopicPartition> partitions = IntStream.range(0, 3)
                    .mapToObj(p -> new TopicPartition(DLT, p))
                    .toList();
            consumer.assign(partitions);
            consumer.seekToBeginning(partitions);

            return await().atMost(TIMEOUT).until(() -> {
                for (var record : consumer.poll(Duration.ofMillis(200))) {
                    if (paymentId.toString().equals(record.key())
                            && condition.test(record)) {
                        return record;
                    }
                }
                return null;
            }, Objects::nonNull);
        }
    }

    private static String header(ConsumerRecord<?, ?> record, String name) {
        Header header = record.headers().lastHeader(name);
        return header == null ? null : new String(header.value(), UTF_8);
    }
}
