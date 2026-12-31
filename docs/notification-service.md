# Notification Service

Consumes `PaymentCreated` events from Kafka and stores one notification per event in its own PostgreSQL database. It records notifications only; nothing is sent by email, SMS or push yet.

## Architecture and event flow

```text
POST /api/v1/payments
      │
      ▼
payment-service ──(one DB transaction)──► payment + outbox_event (payment_db)
      │ OutboxPublisher polls every 5s
      ▼
Kafka topic payment-events (3 partitions, key = paymentId)
      │ group notification-service-group
      ▼
PaymentEventConsumer ──► NotificationService ──(one DB transaction)──►
      │                                processed_events + notifications (notification_db)
      │ invalid message, or retries used up
      ▼
payment-events.notification-service.DLT
```

1. Kafka delivers the raw bytes, and Jackson converts them to `PaymentCreatedEvent`.
2. The consumer validates the event.
3. `NotificationService` claims the event ID and inserts the notification in one transaction.
4. The offset is committed after that transaction commits.

### Event contract

The producer sends a plain JSON string with no type headers:

```json
{"eventId":"3026d412-7097-447a-888d-c7d3f2cecf91","paymentId":"741488f7-cfc6-47f2-b827-e4cc932c5a8f","userId":"550e8400-e29b-41d4-a716-446655440000","amount":1000.00,"currency":"INR","occurredAt":"2026-12-26T06:12:54.227767882"}
```

- `amount` keeps the scale the API caller sent (`15000` is possible). Messages always show two decimals, as `payment_db` stores them.
- `occurredAt` has no time zone.
- Unknown extra fields are ignored, so the producer can add fields safely.

## Package structure

| Package (`com.finflow.notification`) | Contents |
|---|---|
| `config` | Kafka converter, error handler, DLT topic, typed `app.kafka` properties |
| `consumer` | `PaymentEventConsumer`: validation and outcome logging |
| `domain` | `NotificationStatus` |
| `entity`, `repository` | JPA mappings and the idempotent insert |
| `event` | Consumer-side copy of the event contract |
| `exception` | `InvalidEventException` (never retried) |
| `observability` | Counters, failure logging, log context |
| `service` | Transactional processing and message text |

A future delivery channel can poll `PENDING` rows and mark them `SENT` or `FAILED` without touching the consumer.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `DB_URL` | `jdbc:postgresql://localhost:5435/notification_db` | Database URL |
| `DB_USERNAME` | `notification` | Database user |
| `DB_PASSWORD` | none | Database password, required |
| `KAFKA_BOOTSTRAP_SERVERS` | `localhost:9092` | Kafka brokers |
| `KAFKA_CONSUMER_GROUP` | `notification-service-group` | Consumer group |
| `KAFKA_CONSUMER_CONCURRENCY` | `3` | Consumer threads, one per partition |
| `PAYMENT_EVENTS_TOPIC` | `payment-events` | Source topic |
| `PAYMENT_EVENTS_DLT_TOPIC` | `payment-events.notification-service.DLT` | Dead letter topic |
| `PAYMENT_EVENTS_DLT_REPLICAS` | `1` | DLT replication factor; use 3 in production |
| `KAFKA_RETRY_MAX_RETRIES` | `5` | Retries after the first delivery |
| `KAFKA_RETRY_INITIAL_INTERVAL` | `1s` | First delay |
| `KAFKA_RETRY_MULTIPLIER` | `2.0` | Delay growth |
| `KAFKA_RETRY_MAX_INTERVAL` | `10s` | Longest delay |

Fixed consumer settings:

- Auto-commit is off and `ack-mode` is `record`, so each offset is committed only after its record is handled.
- `auto-offset-reset` is `earliest`. A new consumer group therefore creates notifications for every event still on the topic.
- On shutdown the consumer finishes its current record, commits it and stops.

## Database schema

Managed by Liquibase in `src/main/resources/db/changelog`.

**`processed_events`**: `event_id` (UUID, primary key), `event_type`, `processed_at` (timestamptz, indexed for clean-up).

**`notifications`**: `id` (UUID, primary key), `user_id`, `payment_id`, `message`, `status` (`PENDING`, `SENT` or `FAILED`, enforced by a check constraint), `created_at`, `updated_at` (timestamptz). Indexed on `(user_id, created_at desc)`, `payment_id` and `(status, created_at)`.

## Idempotency

Delivery is **at least once**, and the database effects are idempotent. This is not exactly-once delivery.

The transaction starts with:

```sql
INSERT INTO processed_events (...) VALUES (...) ON CONFLICT (event_id) DO NOTHING
```

- **1 row inserted:** the event is new, so the notification is inserted in the same transaction.
- **0 rows inserted:** the event was already processed, so it is skipped.
- **Two consumers at once:** the second insert waits on the primary key until the first transaction ends, so only one can create a notification.
- **Failure after the claim:** the claim rolls back with everything else, so a redelivery can succeed.

The claim comes before the notification insert because a separate "does it exist?" check would leave a race between the check and the insert.

## Retry and dead letter topic

| Failure | Behaviour |
|---|---|
| Malformed JSON, wrong types, empty record, JSON `null` | Straight to the DLT |
| Validation failure (`InvalidEventException`) | Straight to the DLT |
| Anything else, such as a database outage | Retried after 1, 2, 4, 8 and 10 seconds, then the DLT |

- Retries block the partition. This keeps event order, and a database outage would fail the following events anyway.
- The DLT record has the original key, bytes, headers and partition number, plus Spring's `kafka_dlt-*` headers with the original topic, offset, exception and stack trace.
- If the DLT write itself fails, the offset is not committed and the record is tried again.
- The DLT belongs to this consumer group, is created by the service, and keeps messages for 14 days.

Read the DLT:

```bash
docker exec finflow-kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic payment-events.notification-service.DLT --from-beginning --property print.key=true --property print.headers=true --timeout-ms 5000
```

### Replaying dead letters

Fix the cause first, rebuild the service if needed, then run the one-off replay job:

```bash
docker compose -f docker/docker-compose.yml run --rm --no-deps notification-service --spring.profiles.active=dlt-replay
```

- It runs every event in this service's DLT through normal processing, then exits. The regular service can keep running.
- It is safe to repeat: events that already have a notification are skipped by event ID.
- Invalid messages are logged and skipped. Events that fail again are logged, stay in the DLT, and do not stop the rest.
- The last log line has the counts: `processed`, `alreadyProcessed`, `invalid` and `failed`. The exit code is 1 if any event failed, or if the job could not run.
- It reads only this service's DLT and publishes nothing to `payment-events`, so other consumers are not affected.
- Events are gone after the DLT's 14-day retention.

## Running with Docker

`docker/docker-compose.yml` adds `notification-db` (host port 5435, volume `notification-db-data`) and `notification-service` (port 8084). Both have health checks, and the service uses the existing broker at `kafka:29092`.

Create `docker/.env` once and set a password. The file is git-ignored:

```bash
cp docker/.env.example docker/.env
```

PostgreSQL applies the password only when the volume is first created. Without a password `notification-db` refuses to start, which also makes a full `docker compose up` report an error.

Build the jar, then start the service:

```bash
mvn -pl services/notification-service clean package
```

```bash
docker compose -f docker/docker-compose.yml up -d --build notification-service
```

To run it outside Docker, start `notification-db` and `kafka` in Compose, export `DB_PASSWORD`, and run:

```bash
mvn spring-boot:run -pl services/notification-service
```

## Testing

Docker must be running, because the integration tests start PostgreSQL 17 and Kafka 4.1 with Testcontainers.

```bash
mvn -pl services/notification-service test
```

### End-to-end check

Create a payment through the existing API:

```bash
curl -X POST http://localhost:8081/api/v1/payments -H 'Content-Type: application/json' -H 'User-Id: 550e8400-e29b-41d4-a716-446655440000' -H "Idempotency-Key: notif-$(uuidgen)" -d '{"amount":1000.00,"currency":"INR","description":"Notification test"}'
```

After up to about 5 seconds (the outbox polling interval), read the notification:

```bash
docker exec finflow-notification-db psql -U notification -d notification_db -c "SELECT payment_id, message, status FROM notifications ORDER BY created_at DESC LIMIT 5"
```

Check the consumer group; `LAG` should be 0:

```bash
docker exec finflow-kafka /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group notification-service-group
```

## Observability

Actuator exposes `health`, `info`, `metrics` and `prometheus` on port 8084.

| Metric | Meaning |
|---|---|
| `finflow.notification.events.consumed` | Deliveries to the listener, including retries |
| `finflow.notification.events.processed` | Notifications created |
| `finflow.notification.events.duplicates` | Duplicates skipped |
| `finflow.notification.events.failures` | Failed deliveries, including failed retries |
| `finflow.notification.events.retries` | Redeliveries after a failure |
| `finflow.notification.events.dead.lettered` | Events published to the DLT |
| `kafka.consumer.fetch.manager.records.lag.max` | Consumer lag, from the Kafka client |

In Docker the logs are JSON (Elastic Common Schema) with the Kafka topic, partition and offset on processing lines. Logs contain event and payment IDs, but not user IDs, amounts, message text or payloads.

## Known limitations

- **Long outages end in the DLT.** An outage longer than the retry window (about 25 seconds, plus connection timeouts) dead-letters events. Replay is manual, so alert on the `dead.lettered` metric.
- **One event type per topic.** Messages carry no event type, so other event types on `payment-events` could not be told apart.
- **`processed_events` grows forever.** Any clean-up must keep rows longer than the topic's retention.
- **Local-only security.** Kafka uses plaintext with a single replica, and the Actuator endpoints are unauthenticated.
- **Kafka is not part of the health check.** Watch consumer lag instead.
