package com.finflow.notification.observability;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.stereotype.Component;

/** Counters are registered at startup so dashboards see zeros, not gaps. */
@Component
public class NotificationMetrics {

    private final Counter consumed;
    private final Counter processed;
    private final Counter duplicates;
    private final Counter failures;
    private final Counter retries;
    private final Counter deadLettered;

    public NotificationMetrics(MeterRegistry registry) {

        this.consumed = counter(registry, "consumed",
                "Deliveries handed to the listener, including retries");
        this.processed = counter(registry, "processed",
                "Events that created a notification");
        this.duplicates = counter(registry, "duplicates",
                "Events skipped because they were already processed");
        this.failures = counter(registry, "failures",
                "Failed deliveries, including failed retries");
        this.retries = counter(registry, "retries",
                "Redeliveries of a record whose previous delivery failed");
        this.deadLettered = counter(registry, "dead.lettered",
                "Events published to the dead letter topic");
    }

    private static Counter counter(
            MeterRegistry registry,
            String name,
            String description) {

        return Counter.builder("finflow.notification.events." + name)
                .description(description)
                .register(registry);
    }

    public void eventConsumed() {
        consumed.increment();
    }

    public void eventProcessed() {
        processed.increment();
    }

    public void duplicateSkipped() {
        duplicates.increment();
    }

    public void processingFailed() {
        failures.increment();
    }

    public void retryAttempted() {
        retries.increment();
    }

    public void deadLettered() {
        deadLettered.increment();
    }
}
