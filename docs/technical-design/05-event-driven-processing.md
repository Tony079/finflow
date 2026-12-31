# FinFlow — Asynchronous Messaging and Event-Driven Processing

## 1. Summary

`payment-service` publishes `PaymentCreated` events to Kafka through a **transactional outbox**. `fraud-service` and `notification-service` each read the topic with their own consumer group, so both receive every event. Delivery is at least once, and both consumers are idempotent.

## 2. Topology

```text
payment-service: payment + outbox_event (one transaction in payment_db)
      │ OutboxPublisher, every 5s
      ▼
Kafka topic payment-events (3 partitions, key = paymentId)
      ├── fraud-service-group ────────► inbox_event + fraud_result (fraud_db)
      │        └── on failure ► payment-events.fraud-service.DLT
      └── notification-service-group ─► processed_events + notifications (notification_db)
               └── on failure ► payment-events.notification-service.DLT
```

See [Notification Service](../notification-service.md) for that consumer. The rest of this page covers the outbox and `fraud-service`.

## 3. Fraud screening flow

```mermaid
sequenceDiagram
    autonumber
    participant Pub as OutboxPublisher
    participant Kafka as payment-events
    participant Listener as PaymentCreatedListener
    participant Screen as PaymentScreeningService
    participant DB as fraud_db

    Pub->>Kafka: send(paymentId, payload), wait for ack
    Pub->>Pub: mark outbox_event PUBLISHED
    Kafka->>Listener: raw message
    Listener->>Listener: parse JSON and validate
    Listener->>Screen: screen(event)
    Screen->>DB: BEGIN
    Screen->>DB: INSERT inbox_event ON CONFLICT (event_id) DO NOTHING
    alt New event
        Screen->>DB: INSERT fraud_result, inbox status COMPLETED
    else Duplicate
        Screen->>Screen: skip
    end
    Screen->>DB: COMMIT
    Listener-->>Kafka: commit offset
```

## 4. Failure analysis

### What happens if publishing fails?
`OutboxPublisher` leaves the event `PENDING`, and the next run (5 seconds later) sends it again.

### What happens if the consumer fails before committing?
The database transaction rolls back and the offset is not committed, so Kafka delivers the event again.

### What happens if it commits and crashes before the offset is committed?
The event is redelivered. The insert hits `UK_INBOX_EVENT_EVENT_ID`, affects 0 rows, and the event is skipped.

### What happens with several Fraud Service replicas?
Kafka assigns each partition to one consumer in the group, so up to three threads share the work across all replicas. The unique constraint still protects against duplicates during a rebalance.

### Are the inbox row and the fraud result consistent?
Yes. `PaymentScreeningService.screen` writes both in one transaction. If they were separate, a failed check would leave an inbox row behind, and the retry would be skipped as a duplicate without screening the payment.

### Are retries and dead-letter handling configured?
Yes, in `KafkaConsumerConfig`:

| Failure | Behaviour |
|---|---|
| Unreadable, empty or invalid message | Straight to `payment-events.fraud-service.DLT` |
| Anything else, such as a database outage | Retried after 1, 2, 4, 8 and 10 seconds, then the DLT |

A payment in the DLT **has not been screened**. The service logs `Payment not screened` at error level with the payment ID.

### How are dead letters replayed?
After fixing the cause, run the one-off replay job:

```bash
docker compose -f docker/docker-compose.yml run --rm --no-deps fraud-service --spring.profiles.active=dlt-replay
```

It screens every event in `payment-events.fraud-service.DLT` and exits. Payments that were already screened are skipped, so it is safe to repeat. The last log line has the counts, and the exit code is 1 if any event failed again. Run it within the DLT's 14-day retention.

`notification-service` has the same job; see [Replaying dead letters](../notification-service.md#replaying-dead-letters).

## 5. Fraud Service configuration

| Variable | Default |
|---|---|
| `KAFKA_BOOTSTRAP_SERVERS` | `localhost:9092` |
| `KAFKA_CONSUMER_GROUP` | `fraud-service-group` |
| `KAFKA_CONSUMER_CONCURRENCY` | `3` |
| `PAYMENT_EVENTS_TOPIC` | `payment-events` |
| `PAYMENT_EVENTS_DLT_TOPIC` | `payment-events.fraud-service.DLT` |
| `PAYMENT_EVENTS_DLT_REPLICAS` | `1` |
| `KAFKA_RETRY_MAX_RETRIES`, `_INITIAL_INTERVAL`, `_MULTIPLIER`, `_MAX_INTERVAL` | `5`, `1s`, `2.0`, `10s` |

A new consumer group starts from the oldest event on the topic, so payments made while the service was down are screened when it starts.

The Kubernetes files for both `payment-service` and `fraud-service` point at `kafka:29092`, which `docker/kafka.yaml` provides.
