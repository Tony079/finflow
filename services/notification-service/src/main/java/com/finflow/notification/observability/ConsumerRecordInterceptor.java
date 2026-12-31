package com.finflow.notification.observability;

import org.apache.kafka.clients.consumer.Consumer;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.common.TopicPartition;
import org.slf4j.MDC;
import org.springframework.kafka.listener.RecordInterceptor;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Counts deliveries and adds the record's position to every log line. */
@Component
public class ConsumerRecordInterceptor
        implements RecordInterceptor<Object, Object> {

    private static final String TOPIC = "kafka.topic";
    private static final String PARTITION = "kafka.partition";
    private static final String OFFSET = "kafka.offset";

    private final NotificationMetrics metrics;

    // Retries block the partition, so a redelivery is always the next record
    // seen on that partition after its failure. At most one entry each.
    private final Map<TopicPartition, Long> lastFailedOffsets =
            new ConcurrentHashMap<>();

    public ConsumerRecordInterceptor(NotificationMetrics metrics) {
        this.metrics = metrics;
    }

    @Override
    public ConsumerRecord<Object, Object> intercept(
            ConsumerRecord<Object, Object> record,
            Consumer<Object, Object> consumer) {

        MDC.put(TOPIC, record.topic());
        MDC.put(PARTITION, String.valueOf(record.partition()));
        MDC.put(OFFSET, String.valueOf(record.offset()));

        metrics.eventConsumed();

        Long failedOffset = lastFailedOffsets.remove(partitionOf(record));
        if (failedOffset != null && failedOffset == record.offset()) {
            metrics.retryAttempted();
        }

        return record;
    }

    @Override
    public void failure(
            ConsumerRecord<Object, Object> record,
            Exception exception,
            Consumer<Object, Object> consumer) {

        metrics.processingFailed();
        lastFailedOffsets.put(partitionOf(record), record.offset());
    }

    @Override
    public void afterRecord(
            ConsumerRecord<Object, Object> record,
            Consumer<Object, Object> consumer) {

        MDC.remove(TOPIC);
        MDC.remove(PARTITION);
        MDC.remove(OFFSET);
    }

    private static TopicPartition partitionOf(ConsumerRecord<?, ?> record) {
        return new TopicPartition(record.topic(), record.partition());
    }
}
