package com.finflow.fraud.support;

import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.kafka.config.TopicBuilder;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.lifecycle.Startables;

/** Own containers, so tests never consume from the developer's local Kafka. */
@SpringBootTest(properties = {
        "app.kafka.retry.max-retries=2",
        "app.kafka.retry.initial-interval=50ms"
})
@Import(IntegrationTestSupport.Topics.class)
public abstract class IntegrationTestSupport {

    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES =
            new PostgreSQLContainer<>("postgres:17");

    @ServiceConnection
    static final KafkaContainer KAFKA =
            new KafkaContainer("apache/kafka:4.1.0");

    static {
        Startables.deepStart(POSTGRES, KAFKA).join();
    }

    @TestConfiguration
    static class Topics {

        // In a real environment payment-service creates this topic.
        @Bean
        NewTopic paymentEventsTopic() {
            return TopicBuilder.name("payment-events").partitions(3).build();
        }
    }
}
