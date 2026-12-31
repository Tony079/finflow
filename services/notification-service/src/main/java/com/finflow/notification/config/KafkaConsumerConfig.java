package com.finflow.notification.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finflow.notification.exception.InvalidEventException;
import com.finflow.notification.observability.ConsumerFailureListener;
import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.config.TopicConfig;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.KafkaException;
import org.springframework.kafka.config.ConcurrentKafkaListenerContainerFactory;
import org.springframework.kafka.config.ContainerCustomizer;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.ConcurrentMessageListenerContainer;
import org.springframework.kafka.listener.DeadLetterPublishingRecoverer;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.kafka.support.ExponentialBackOffWithMaxRetries;
import org.springframework.kafka.support.converter.ByteArrayJsonMessageConverter;
import org.springframework.kafka.support.converter.ConversionException;
import org.springframework.kafka.support.converter.RecordMessageConverter;

import java.lang.reflect.Type;

/**
 * Spring Boot applies these beans to its auto-configured listener container
 * factory; everything that can be a property lives in application.yaml.
 */
@Configuration
public class KafkaConsumerConfig {

    private static final long CONTAINER_SHUTDOWN_TIMEOUT_MS = 25_000;

    @Bean
    public RecordMessageConverter recordMessageConverter(
            ObjectMapper objectMapper) {

        // The target type comes from the listener signature, because the
        // producer sends plain JSON without type headers.
        return new ByteArrayJsonMessageConverter(objectMapper) {

            @Override
            protected Object extractAndConvertValue(
                    ConsumerRecord<?, ?> record, Type type) {

                Object value = super.extractAndConvertValue(record, type);

                // The JSON literal null. Without this Spring fails later with
                // an IllegalArgumentException, which would be retried.
                if (value == null) {
                    throw new ConversionException(
                            "JSON payload is null", record, null);
                }

                return value;
            }
        };
    }

    @Bean
    public NewTopic paymentEventsDeadLetterTopic(
            KafkaConsumerProperties properties) {

        KafkaConsumerProperties.DeadLetter deadLetter = properties.deadLetter();

        return TopicBuilder.name(deadLetter.topic())
                .partitions(deadLetter.partitions())
                .replicas(deadLetter.replicas())
                .config(TopicConfig.RETENTION_MS_CONFIG,
                        String.valueOf(deadLetter.retention().toMillis()))
                .build();
    }

    @Bean
    public DeadLetterPublishingRecoverer deadLetterPublishingRecoverer(
            KafkaTemplate<?, ?> kafkaTemplate,
            KafkaConsumerProperties properties) {

        String topic = properties.deadLetter().topic();

        DeadLetterPublishingRecoverer recoverer =
                new DeadLetterPublishingRecoverer(
                        kafkaTemplate,
                        (record, exception) ->
                                new TopicPartition(topic, record.partition())
                );

        // If the DLT write fails, keep the offset uncommitted and try again.
        recoverer.setFailIfSendResultIsError(true);

        return recoverer;
    }

    /**
     * Blocking retries: the partition waits, so event order is kept. Conversion
     * errors are already classified as fatal by DefaultErrorHandler.
     */
    @Bean
    public DefaultErrorHandler kafkaErrorHandler(
            DeadLetterPublishingRecoverer recoverer,
            ConsumerFailureListener failureListener,
            KafkaConsumerProperties properties) {

        KafkaConsumerProperties.Retry retry = properties.retry();

        ExponentialBackOffWithMaxRetries backOff =
                new ExponentialBackOffWithMaxRetries(retry.maxRetries());
        backOff.setInitialInterval(retry.initialInterval().toMillis());
        backOff.setMultiplier(retry.multiplier());
        backOff.setMaxInterval(retry.maxInterval().toMillis());

        DefaultErrorHandler errorHandler =
                new DefaultErrorHandler(recoverer, backOff);

        errorHandler.addNotRetryableExceptions(InvalidEventException.class);
        errorHandler.setRetryListeners(failureListener);
        // ConsumerFailureListener logs failures; avoid a second stack trace.
        errorHandler.setLogLevel(KafkaException.Level.DEBUG);

        return errorHandler;
    }

    @Bean
    public ContainerCustomizer<Object, Object,
            ConcurrentMessageListenerContainer<Object, Object>>
    containerCustomizer() {

        return container -> container.getContainerProperties()
                .setShutdownTimeout(CONTAINER_SHUTDOWN_TIMEOUT_MS);
    }
}
