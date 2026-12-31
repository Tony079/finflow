package com.finflow.notification.config;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import java.time.Duration;

@Validated
@ConfigurationProperties("app.kafka")
public record KafkaConsumerProperties(
        @NotNull @Valid DeadLetter deadLetter,
        @NotNull @Valid Retry retry
) {

    public record DeadLetter(
            @NotBlank String topic,
            @Min(1) int partitions,
            @Min(1) short replicas,
            @NotNull Duration retention
    ) {
    }

    public record Retry(
            @Min(0) int maxRetries,
            @NotNull Duration initialInterval,
            @DecimalMin("1.0") double multiplier,
            @NotNull Duration maxInterval
    ) {
    }
}
