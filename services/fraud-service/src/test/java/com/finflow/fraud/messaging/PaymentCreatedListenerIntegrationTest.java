package com.finflow.fraud.messaging;

import com.finflow.fraud.domain.FraudDecision;
import com.finflow.fraud.domain.InboxStatus;
import com.finflow.fraud.repository.FraudResultRepository;
import com.finflow.fraud.repository.InboxEventRepository;
import com.finflow.fraud.service.FraudDetectionService;
import com.finflow.fraud.support.IntegrationTestSupport;
import org.apache.kafka.clients.consumer.Consumer;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.common.TopicPartition;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.TransientDataAccessResourceException;
import org.springframework.kafka.core.ConsumerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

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
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(OutputCaptureExtension.class)
class PaymentCreatedListenerIntegrationTest extends IntegrationTestSupport {

    private static final String TOPIC = "payment-events";
    private static final String DLT = "payment-events.fraud-service.DLT";
    private static final Duration TIMEOUT = Duration.ofSeconds(20);

    @Autowired
    private KafkaTemplate<String, byte[]> kafkaTemplate;

    @Autowired
    private ConsumerFactory<String, byte[]> consumerFactory;

    @Autowired
    private FraudResultRepository fraudResultRepository;

    @Autowired
    private InboxEventRepository inboxEventRepository;

    @Autowired
    private DeadLetterReplayer deadLetterReplayer;

    @MockitoSpyBean
    private FraudDetectionService fraudDetectionService;

    private final UUID eventId = UUID.randomUUID();
    private final UUID paymentId = UUID.randomUUID();

    @ParameterizedTest
    @CsvSource({
            "15000, APPROVED",
            "100000.00, REVIEW",
            "1000000.00, REJECTED"
    })
    void shouldScreenPaymentFromKafka(String amount, FraudDecision decision)
            throws Exception {

        send(json(amount));

        awaitDecision(decision);
        assertThat(inboxEventRepository.findByEventId(eventId)).get()
                .satisfies(inbox -> assertThat(inbox.getStatus())
                        .isEqualTo(InboxStatus.COMPLETED));
    }

    @Test
    void shouldScreenPaymentWhateverItsCurrencyLooksLike() throws Exception {

        // Older events can carry currencies payment-service now rejects.
        send(json("1500000").replace("INR", "A"));

        awaitDecision(FraudDecision.REJECTED);
    }

    @Test
    void shouldNotLogValuesFromUnreadableMessage(CapturedOutput output)
            throws Exception {

        send(json("1000.00").replace(
                "550e8400-e29b-41d4-a716-446655440000", "sensitive-value"));

        awaitDeadLetter();
        await().atMost(TIMEOUT).until(() -> output.getAll().contains(
                "dead letter topic paymentId=" + paymentId));
        assertThat(output.getAll()).doesNotContain("sensitive-value");
    }

    @Test
    void shouldScreenDuplicateEventOnce() throws Exception {

        send(json("1000.00"));
        send(json("1000.00"));
        // Same key, so this is handled after both duplicates.
        send("not json");
        awaitDeadLetter();

        verify(fraudDetectionService, times(1)).process(any());
        assertThat(fraudResultRepository.existsByEventId(eventId)).isTrue();
    }

    @Test
    void shouldScreenPaymentAfterTransientFailure() throws Exception {

        // Fails after the inbox insert: the retry must not look like a duplicate.
        doThrow(new TransientDataAccessResourceException("simulated"))
                .doCallRealMethod()
                .when(fraudDetectionService).process(any());

        send(json("1000.00"));

        awaitDecision(FraudDecision.APPROVED);
        verify(fraudDetectionService, times(2)).process(any());
    }

    @Test
    void shouldDeadLetterAndRollBackWhenRetriesAreExhausted() throws Exception {

        doThrow(new TransientDataAccessResourceException("simulated"))
                .when(fraudDetectionService).process(any());

        send(json("1000.00"));

        assertThat(awaitDeadLetter().value())
                .isEqualTo(json("1000.00").getBytes(UTF_8));
        // First delivery plus two retries.
        verify(fraudDetectionService, times(3)).process(any());
        assertThat(inboxEventRepository.existsByEventId(eventId)).isFalse();
        assertThat(fraudResultRepository.existsByEventId(eventId)).isFalse();
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"null", "{broken", "{}", "{\"amount\":-5}"})
    void shouldDeadLetterInvalidMessage(String payload) throws Exception {

        send(payload);

        assertThat(awaitDeadLetter().value())
                .isEqualTo(payload == null ? null : payload.getBytes(UTF_8));
        verify(fraudDetectionService, never()).process(any());
    }

    @Test
    void shouldScreenDeadLetteredPaymentOnReplay() throws Exception {

        doThrow(new TransientDataAccessResourceException("simulated"))
                .when(fraudDetectionService).process(any());

        // An unreadable dead letter ahead of it must not block the replay.
        send("not json");
        send(json("1000.00"));
        awaitDeadLetter(json("1000.00"));

        // Still failing: reported, and still available for the next replay.
        assertThat(deadLetterReplayer.replay().failed()).isPositive();
        assertThat(fraudResultRepository.existsByEventId(eventId)).isFalse();

        reset(fraudDetectionService);

        var recovered = deadLetterReplayer.replay();
        assertThat(recovered.processed()).isPositive();
        assertThat(recovered.invalid()).isPositive();
        assertThat(recovered.failed()).isZero();
        assertThat(fraudResultRepository.existsByEventId(eventId)).isTrue();

        var repeated = deadLetterReplayer.replay();
        assertThat(repeated.processed()).isZero();
        assertThat(repeated.alreadyProcessed()).isPositive();
    }

    private void send(String payload) throws Exception {
        kafkaTemplate.send(
                TOPIC,
                paymentId.toString(),
                payload == null ? null : payload.getBytes(UTF_8)
        ).get();
    }

    private String json(String amount) {

        return """
                {"eventId":"%s","paymentId":"%s",\
                "userId":"550e8400-e29b-41d4-a716-446655440000",\
                "amount":%s,"currency":"INR",\
                "occurredAt":"2026-12-26T06:12:54.227767882"}"""
                .formatted(eventId, paymentId, amount);
    }

    private void awaitDecision(FraudDecision decision) {

        await().atMost(TIMEOUT).untilAsserted(() ->
                assertThat(fraudResultRepository.findByEventId(eventId)).get()
                        .satisfies(result -> assertThat(result.getDecision())
                                .isEqualTo(decision)));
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
}
