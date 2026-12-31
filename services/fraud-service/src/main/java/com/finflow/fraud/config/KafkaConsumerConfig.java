package com.finflow.fraud.config;

import com.finflow.fraud.exception.InvalidEventException;
import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.config.TopicConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.KafkaException;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.DeadLetterPublishingRecoverer;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.kafka.listener.RetryListener;
import org.springframework.kafka.support.ExponentialBackOffWithMaxRetries;

import java.time.Duration;

/** Spring Boot applies these beans to its listener container factory. */
@Configuration
public class KafkaConsumerConfig {

    private static final Logger log =
            LoggerFactory.getLogger(KafkaConsumerConfig.class);

    private static final Duration DEAD_LETTER_RETENTION = Duration.ofDays(14);

    @Bean
    public NewTopic paymentEventsDeadLetterTopic(
            @Value("${app.kafka.topics.dead-letter}") String topic,
            @Value("${app.kafka.dead-letter-replicas}") int replicas) {

        return TopicBuilder.name(topic)
                .partitions(3)
                .replicas(replicas)
                .config(TopicConfig.RETENTION_MS_CONFIG,
                        String.valueOf(DEAD_LETTER_RETENTION.toMillis()))
                .build();
    }

    /** Blocking retries keep the partition in order, then the DLT. */
    @Bean
    public DefaultErrorHandler kafkaErrorHandler(
            KafkaTemplate<?, ?> kafkaTemplate,
            @Value("${app.kafka.topics.dead-letter}") String deadLetterTopic,
            @Value("${app.kafka.retry.max-retries}") int maxRetries,
            @Value("${app.kafka.retry.initial-interval}") Duration initialInterval,
            @Value("${app.kafka.retry.multiplier}") double multiplier,
            @Value("${app.kafka.retry.max-interval}") Duration maxInterval) {

        DeadLetterPublishingRecoverer recoverer =
                new DeadLetterPublishingRecoverer(
                        kafkaTemplate,
                        (record, exception) -> new TopicPartition(
                                deadLetterTopic, record.partition())
                );
        // If the DLT write fails, keep the offset uncommitted and try again.
        recoverer.setFailIfSendResultIsError(true);

        ExponentialBackOffWithMaxRetries backOff =
                new ExponentialBackOffWithMaxRetries(maxRetries);
        backOff.setInitialInterval(initialInterval.toMillis());
        backOff.setMultiplier(multiplier);
        backOff.setMaxInterval(maxInterval.toMillis());

        DefaultErrorHandler errorHandler =
                new DefaultErrorHandler(recoverer, backOff);
        errorHandler.addNotRetryableExceptions(InvalidEventException.class);
        errorHandler.setRetryListeners(new FailureLogger());
        // FailureLogger reports failures; avoid a second stack trace.
        errorHandler.setLogLevel(KafkaException.Level.DEBUG);

        return errorHandler;
    }

    /** The record key is the payment id, so it identifies the failed event. */
    private static class FailureLogger implements RetryListener {

        @Override
        public void failedDelivery(
                ConsumerRecord<?, ?> record, Exception exception, int attempt) {

            log.warn("Fraud screening failed paymentId={} partition={} "
                            + "offset={} attempt={}",
                    record.key(), record.partition(), record.offset(), attempt);
        }

        @Override
        public void recovered(ConsumerRecord<?, ?> record, Exception exception) {

            log.error("Payment not screened, event sent to dead letter topic "
                            + "paymentId={} partition={} offset={}",
                    record.key(), record.partition(), record.offset(), exception);
        }

        @Override
        public void recoveryFailed(
                ConsumerRecord<?, ?> record,
                Exception original,
                Exception failure) {

            log.error("Dead letter publication failed, event stays uncommitted "
                            + "paymentId={} partition={} offset={}",
                    record.key(), record.partition(), record.offset(), failure);
        }
    }
}
