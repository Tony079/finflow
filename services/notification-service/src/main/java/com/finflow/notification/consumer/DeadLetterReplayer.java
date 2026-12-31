package com.finflow.notification.consumer;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finflow.notification.config.KafkaConsumerProperties;
import com.finflow.notification.event.PaymentCreatedEvent;
import com.finflow.notification.exception.InvalidEventException;
import com.finflow.notification.service.ProcessingResult;
import org.apache.kafka.clients.consumer.Consumer;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.common.TopicPartition;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.core.ConsumerFactory;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Map;

/**
 * Runs every event in this service's dead letter topic through normal
 * processing again. It always reads the whole topic and commits no offsets:
 * events that were already handled are skipped by their event id.
 */
@Component
public class DeadLetterReplayer {

    private static final Logger log =
            LoggerFactory.getLogger(DeadLetterReplayer.class);

    private static final Duration POLL_TIMEOUT = Duration.ofSeconds(1);
    private static final Duration STALL_TIMEOUT = Duration.ofSeconds(60);

    private final ConsumerFactory<String, byte[]> consumerFactory;
    private final PaymentEventConsumer paymentEventConsumer;
    private final ObjectMapper objectMapper;
    private final String topic;

    public DeadLetterReplayer(
            ConsumerFactory<String, byte[]> consumerFactory,
            PaymentEventConsumer paymentEventConsumer,
            ObjectMapper objectMapper,
            KafkaConsumerProperties properties) {

        this.consumerFactory = consumerFactory;
        this.paymentEventConsumer = paymentEventConsumer;
        this.objectMapper = objectMapper;
        this.topic = properties.deadLetter().topic();
    }

    /** Replays the events present when it starts, then returns. */
    public Summary replay() {

        Summary summary = new Summary();

        try (Consumer<String, byte[]> consumer =
                     consumerFactory.createConsumer("notification-dlt-replay", null)) {

            List<TopicPartition> partitions = consumer.partitionsFor(topic)
                    .stream()
                    .map(info -> new TopicPartition(topic, info.partition()))
                    .toList();

            consumer.assign(partitions);
            consumer.seekToBeginning(partitions);

            // Fixed up front, so events dead-lettered meanwhile cannot keep
            // the replay running forever.
            Map<TopicPartition, Long> endOffsets =
                    consumer.endOffsets(partitions);

            long lastProgress = System.nanoTime();

            while (hasRemaining(consumer, endOffsets)) {

                var records = consumer.poll(POLL_TIMEOUT);

                for (ConsumerRecord<String, byte[]> record : records) {
                    TopicPartition partition = new TopicPartition(
                            record.topic(), record.partition());
                    if (record.offset() < endOffsets.get(partition)) {
                        replay(record, summary);
                    }
                }

                if (!records.isEmpty()) {
                    lastProgress = System.nanoTime();
                } else if (System.nanoTime() - lastProgress
                        > STALL_TIMEOUT.toNanos()) {
                    throw new IllegalStateException(
                            "No records received from " + topic + " for "
                                    + STALL_TIMEOUT.toSeconds() + " seconds");
                }
            }
        }

        log.info("Dead letter replay finished topic={} processed={} "
                        + "alreadyProcessed={} invalid={} failed={}",
                topic, summary.processed, summary.alreadyProcessed,
                summary.invalid, summary.failed);

        return summary;
    }

    private static boolean hasRemaining(
            Consumer<?, ?> consumer,
            Map<TopicPartition, Long> endOffsets) {

        return endOffsets.entrySet().stream()
                .anyMatch(end -> consumer.position(end.getKey()) < end.getValue());
    }

    private void replay(ConsumerRecord<String, byte[]> record, Summary summary) {

        try {
            if (process(record.value())) {
                summary.processed++;
            } else {
                summary.alreadyProcessed++;
            }
        } catch (InvalidEventException exception) {
            summary.invalid++;
            log.warn("Dead letter is invalid, skipped partition={} offset={} "
                            + "reason={}",
                    record.partition(), record.offset(), exception.getMessage());
        } catch (RuntimeException exception) {
            // Keep going: one bad event must not block the ones after it.
            summary.failed++;
            log.error("Dead letter failed again partition={} offset={}",
                    record.partition(), record.offset(), exception);
        }
    }

    private boolean process(byte[] payload) {
        return paymentEventConsumer.handle(parse(payload))
                == ProcessingResult.CREATED;
    }

    private PaymentCreatedEvent parse(byte[] payload) {

        PaymentCreatedEvent event;

        try {
            event = payload == null
                    ? null
                    : objectMapper.readValue(payload, PaymentCreatedEvent.class);
        } catch (IOException exception) {
            throw new InvalidEventException("Unreadable PaymentCreated event");
        }

        if (event == null) {
            throw new InvalidEventException("PaymentCreated event is empty");
        }

        return event;
    }

    public static class Summary {

        private int processed;
        private int alreadyProcessed;
        private int invalid;
        private int failed;

        public int processed() {
            return processed;
        }

        public int alreadyProcessed() {
            return alreadyProcessed;
        }

        public int invalid() {
            return invalid;
        }

        public int failed() {
            return failed;
        }
    }
}
