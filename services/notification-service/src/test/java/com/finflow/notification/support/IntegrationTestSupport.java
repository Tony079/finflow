package com.finflow.notification.support;

import com.finflow.notification.service.NotificationMessageFactory;
import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.lifecycle.Startables;

/**
 * One PostgreSQL, one Kafka broker and one application context shared by all
 * integration tests. Tests stay independent by using their own random ids.
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.NONE,
        properties = {
                "app.kafka.retry.max-retries=3",
                "app.kafka.retry.initial-interval=50ms",
                "app.kafka.retry.max-interval=200ms"
        }
)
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

    /** The step between the event claim and the insert, used to inject faults. */
    @MockitoSpyBean
    protected NotificationMessageFactory messageFactory;

    @TestConfiguration
    static class Topics {

        // In a real environment payment-service creates this topic.
        @Bean
        NewTopic paymentEventsTopic() {
            return TopicBuilder.name("payment-events").partitions(3).build();
        }
    }
}
