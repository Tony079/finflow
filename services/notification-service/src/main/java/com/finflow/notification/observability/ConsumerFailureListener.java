package com.finflow.notification.observability;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.finflow.notification.config.KafkaConsumerProperties;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.kafka.listener.RetryListener;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.util.UUID;

/** Logs every failed delivery and the outcome of dead letter publication. */
@Component
public class ConsumerFailureListener implements RetryListener {

    private static final Logger log =
            LoggerFactory.getLogger(ConsumerFailureListener.class);

    private static final String UNKNOWN = "unknown";

    private final NotificationMetrics metrics;
    private final ObjectMapper objectMapper;
    private final int maxRetries;
    private final String deadLetterTopic;

    public ConsumerFailureListener(
            NotificationMetrics metrics,
            ObjectMapper objectMapper,
            KafkaConsumerProperties properties) {

        this.metrics = metrics;
        this.objectMapper = objectMapper;
        this.maxRetries = properties.retry().maxRetries();
        this.deadLetterTopic = properties.deadLetter().topic();
    }

    @Override
    public void failedDelivery(
            ConsumerRecord<?, ?> record,
            Exception exception,
            int deliveryAttempt) {

        log.warn("Event processing failed eventId={} topic={} "
                        + "partition={} offset={} attempt={} maxRetries={} "
                        + "exception={}",
                eventId(record), record.topic(), record.partition(),
                record.offset(), deliveryAttempt, maxRetries,
                rootCauseType(exception));
    }

    @Override
    public void recovered(ConsumerRecord<?, ?> record, Exception exception) {

        metrics.deadLettered();
        log.error("Event sent to dead letter topic eventId={} topic={} "
                        + "partition={} offset={} deadLetterTopic={} "
                        + "exception={}",
                eventId(record), record.topic(), record.partition(),
                record.offset(), deadLetterTopic, rootCauseType(exception),
                loggable(exception));
    }

    @Override
    public void recoveryFailed(
            ConsumerRecord<?, ?> record,
            Exception original,
            Exception failure) {

        log.error("Dead letter publication failed, event stays uncommitted "
                        + "eventId={} topic={} partition={} offset={} "
                        + "deadLetterTopic={} originalException={}",
                eventId(record), record.topic(), record.partition(),
                record.offset(), deadLetterTopic, rootCauseType(original),
                failure);
    }

    /** Jackson messages quote the offending value, so they are not logged. */
    private static Exception loggable(Exception exception) {

        for (Throwable cause = exception; cause != null; cause = cause.getCause()) {
            if (cause instanceof JsonProcessingException) {
                return null;
            }
        }

        return exception;
    }

    private static String rootCauseType(Exception exception) {
        return NestedExceptionUtils.getMostSpecificCause(exception)
                .getClass()
                .getName();
    }

    /** Best effort, because the failure may be that the JSON is unreadable. */
    private String eventId(ConsumerRecord<?, ?> record) {

        if (!(record.value() instanceof byte[] value)) {
            return UNKNOWN;
        }

        try {
            JsonNode eventId = objectMapper.readTree(value).path("eventId");
            // Only ever log a real UUID, never arbitrary text from the message.
            return UUID.fromString(eventId.asText()).toString();
        } catch (IOException | IllegalArgumentException exception) {
            return UNKNOWN;
        }
    }
}
