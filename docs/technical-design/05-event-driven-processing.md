# FinFlow — Asynchronous Messaging and Event-Driven Processing

## 1. Executive Summary

FinFlow decouples payment checkout from fraud screening using an asynchronous, event-driven architecture powered by **RabbitMQ 4**, the **Transactional Outbox Pattern** in `payment-service`, and the **Idempotent Inbox Pattern** in `fraud-service`.

This architecture guarantees that payment persistence and message publication are atomically consistent, preventing distributed two-phase commit (2PC) bottlenecks while eliminating dual-write vulnerabilities.

---

## 2. Distributed Architecture: Outbox and Inbox Topology

```
[ payment-service ]                                       [ fraud-service ]
       │                                                         │
       ▼ (Atomically in 1 DB TX)                                 ▼
┌─────────────────────────────────┐                       ┌─────────────────────────────────┐
│ PostgreSQL (payment_db)         │                       │ PostgreSQL (fraud_db)           │
│ ├── payment (status = PENDING)  │                       │ ├── inbox_event (status = REC.) │
│ └── outbox_event (status=PEND.) │                       │ └── fraud_result (eval rules)   │
└─────────────────────────────────┘                       └─────────────────────────────────┘
       ▲                                                         ▲
       │ Polls every 5s                                          │ Consumes messages
[ OutboxPublisher ] ──────────────────────────────────────────► [ PaymentCreatedListener ]
                       Direct Exchange: finflow.payment.exchange
                       Routing Key:     payment.created
                       Queue:           fraud.payment.created.queue
```

### 2.1 RabbitMQ Configuration Artifacts
- **Exchange**: `finflow.payment.exchange` (Type: `Direct`, Durable = true).
  - Defined in [payment-service/RabbitMqConfig.java:18](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/config/RabbitMqConfig.java#L18) and [fraud-service/RabbitMqConfig.java:19](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/config/RabbitMqConfig.java#L19).
- **Routing Key**: `payment.created`.
  - Defined in [payment-service/RabbitMqConfig.java:19](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/config/RabbitMqConfig.java#L19) and [fraud-service/RabbitMqConfig.java:20](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/config/RabbitMqConfig.java#L20).
- **Queue**: `fraud.payment.created.queue` (Durable = true).
  - Defined in [fraud-service/RabbitMqConfig.java:18](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/config/RabbitMqConfig.java#L18).
- **Binding**: Binds `fraud.payment.created.queue` to `finflow.payment.exchange` via `payment.created` ([fraud-service/RabbitMqConfig.java:37-43](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/config/RabbitMqConfig.java#L37-L43)).

---

## 3. Sequence Diagrams

### 3.1 Normal Flow: Successful Outbox to Inbox Processing

```mermaid
sequenceDiagram
    autonumber
    participant PaySvc as PaymentService.java
    participant PayDB as PostgreSQL (payment_db)
    participant Pub as OutboxPublisher.java
    participant Rabbit as RabbitMQ Exchange
    participant Queue as fraud.payment.created.queue
    participant Listener as PaymentCreatedListener.java
    participant InboxSvc as InboxService.java
    participant FraudSvc as FraudDetectionService.java
    participant FraudDB as PostgreSQL (fraud_db)

    Note over PaySvc,PayDB: 1. Payment Creation Phase
    PaySvc->>PayDB: BEGIN TRANSACTION
    PaySvc->>PayDB: INSERT INTO payment (...)
    PaySvc->>PayDB: INSERT INTO outbox_event (status='PENDING', ...)
    PaySvc->>PayDB: COMMIT TRANSACTION

    Note over Pub,Rabbit: 2. Outbox Relay Phase (Polled every 5s)
    Pub->>PayDB: SELECT * FROM outbox_event WHERE status='PENDING' ORDER BY created_at ASC LIMIT 100
    Pub->>Rabbit: convertAndSend("finflow.payment.exchange", "payment.created", payload, correlationData)
    Rabbit-->>Pub: Publisher Confirm ACK
    Pub->>PayDB: UPDATE outbox_event SET status='PUBLISHED', published_at=now() WHERE id=?

    Note over Queue,FraudDB: 3. Inbox Consumption & Fraud Screening Phase
    Rabbit->>Queue: Route message to queue
    Queue->>Listener: Dispatch message (consume(payload))
    Listener->>InboxSvc: createInboxEvent(eventId, "PaymentCreated", "Payment", paymentId)
    InboxSvc->>FraudDB: INSERT INTO inbox_event (...) ON CONFLICT (event_id) DO NOTHING
    FraudDB-->>InboxSvc: 1 row affected (New Event)
    Listener->>InboxSvc: markProcessing(eventId)
    InboxSvc->>FraudDB: UPDATE inbox_event SET status='PROCESSING' WHERE event_id=?
    Listener->>FraudSvc: process(event)
    FraudSvc->>FraudSvc: Evaluate rules ($100k, $1M thresholds)
    FraudSvc->>FraudDB: INSERT INTO fraud_result (...)
    Listener->>InboxSvc: markCompleted(eventId)
    InboxSvc->>FraudDB: UPDATE inbox_event SET status='PROCESSED', processed_at=now() WHERE event_id=?
    Listener-->>Queue: Auto ACK (Spring Rabbit listener container)
```

---

### 3.2 Duplicate Event Delivery Handling (Inbox Idempotency)

```mermaid
sequenceDiagram
    autonumber
    participant Queue as fraud.payment.created.queue
    participant Listener as PaymentCreatedListener.java
    participant InboxSvc as InboxService.java
    participant Repo as InboxEventRepository.java
    participant FraudDB as PostgreSQL (fraud_db)

    Queue->>Listener: Redeliver identical message (e.g. after network glitch or duplicate publish)
    Listener->>Listener: Deserializes payload (extracts eventId)
    Listener->>InboxSvc: createInboxEvent(eventId, "PaymentCreated", "Payment", paymentId)
    InboxSvc->>Repo: insertIfNotExists(id, eventId, eventType, aggregateType, aggregateId)
    Repo->>FraudDB: INSERT INTO inbox_event (...) ON CONFLICT (event_id) DO NOTHING
    FraudDB-->>Repo: 0 rows affected (Conflict triggered on UK_INBOX_EVENT_EVENT_ID)
    Repo-->>InboxSvc: Returns 0
    InboxSvc->>InboxSvc: Log "Duplicate event ignored: " + eventId
    InboxSvc-->>Listener: Return false
    Note over Listener: Duplicate detected! Short-circuit execution.
    Listener-->>Queue: Auto ACK message (removes duplicate from queue)
```

---

### 3.3 Failure & Error Handling Scenarios

```mermaid
sequenceDiagram
    autonumber
    participant Pub as OutboxPublisher.java
    participant Rabbit as RabbitMQ
    participant PayDB as PostgreSQL (payment_db)

    Note over Pub,PayDB: Scenario: RabbitMQ Broker Unavailable or NACK
    Pub->>Rabbit: convertAndSend(...)
    alt RabbitMQ Broker Unreachable
        Pub--xRabbit: Connection refused / SocketTimeoutException
        Pub->>Pub: Catches Exception (System.err.println)
        Note over PayDB: OutboxEvent remains status='PENDING' in database
    else Broker Rejects Message (NACK)
        Rabbit-->>Pub: Confirm NACK (confirm.isAck() == false)
        Pub->>Pub: Log rejection (System.err.println)
        Note over PayDB: OutboxEvent remains status='PENDING'
    end
    Note over Pub: Next scheduled run (5s later) re-polls and retries the event!
```

---

## 4. Rigorous Failure Analysis: Verified Answers

### Question 1: What happens if publishing fails?
**Evidence-based Answer**:
- In [OutboxPublisher.java:78-84](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/messaging/OutboxPublisher.java#L78-L84), exceptions during RabbitMQ publishing or confirmation timeouts (`correlationData.getFuture().get(5, TimeUnit.SECONDS)`) are caught in a `try-catch` block and printed to `System.err`.
- The event's status in `payment_db` remains `PENDING`.
- Because the method queries `findTop100ByStatusOrderByCreatedAtAsc(OutboxStatus.PENDING)` every 5,000ms, failed events are **automatically picked up on the next polling execution**.

### Question 2: What happens if a consumer fails before committing?
**Evidence-based Answer**:
- If `fraud-service` crashes during processing (e.g. in `fraudDetectionService.process(event)` before Spring completes the `@RabbitListener` method):
- Spring AMQP uses **container-managed message acknowledgments** by default. Because an unhandled exception propagates out of `consume(payload)`:
  - Spring rejects or requeues the message according to listener container policy.
  - Any uncommitted database transaction in `fraud_db` is rolled back.
  - RabbitMQ redelivers the unacknowledged message to another consumer instance (or the same instance upon restart).

### Question 3: What happens if a consumer commits and crashes before acknowledging?
**Evidence-based Answer**:
- The message remains unacknowledged in RabbitMQ.
- Upon consumer reconnection, RabbitMQ redelivers the message with the `redelivered = true` flag.
- The redelivered message enters `PaymentCreatedListener.consume()`.
- `inboxService.createInboxEvent()` runs the native query `ON CONFLICT (event_id) DO NOTHING`.
- The unique constraint `UK_INBOX_EVENT_EVENT_ID` causes the insert to affect `0` rows.
- The method immediately returns `false` ([InboxService.java:41](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/service/InboxService.java#L41)), and the listener short-circuits ([PaymentCreatedListener.java:45-47](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/messaging/PaymentCreatedListener.java#L45-L47)), acknowledging the message cleanly without re-running fraud evaluation.

### Question 4: What happens when multiple Fraud Service replicas consume from the same queue?
**Evidence-based Answer**:
- RabbitMQ distributes messages across all active consumer channels listening to `fraud.payment.created.queue` using **round-robin** delivery.
- If two consumers attempt to process messages for different payments, they execute completely in parallel.
- If two consumers somehow receive the same message concurrently (e.g. duplicate publish from outbox publisher), PostgreSQL's atomic unique constraint on `UK_INBOX_EVENT_EVENT_ID` acts as a distributed lock:
  - Exactly one replica succeeds in inserting the record.
  - The other replica receives 0 affected rows and safely drops the duplicate.

### Question 5: What happens if the same event is delivered twice?
**Evidence-based Answer**:
Handled idempotently via `insertIfNotExists` in [InboxEventRepository.java:39](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/repository/InboxEventRepository.java#L39) and `existsByEventId` in [FraudDetectionService.java:32](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/service/FraudDetectionService.java#L32). Duplicate events are completely ignored.

### Question 6: Are retries and dead-letter handling configured?
**Evidence-based Answer**:
**No.**
- Inspection of [fraud-service/RabbitMqConfig.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/config/RabbitMqConfig.java) and [fraud-service/application.yaml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/resources/application.yaml) confirms that **no Dead Letter Exchange (DLX), Dead Letter Queue (DLQ), or backoff retry interceptors** are declared.
- If a message contains unparseable JSON (poison pill), Jackson will throw an exception continuously, leading to immediate redelivery loops unless rejected.
- **Remediation**: Declare a Dead Letter Queue (`fraud.payment.created.dlq`) and configure `x-dead-letter-exchange` on `fraud.payment.created.queue`.

### Question 7: Are business processing and inbox insertion transactionally consistent?
**Evidence-based Answer**:
**Partially.**
- Notice that in [PaymentCreatedListener.java:38-53](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/messaging/PaymentCreatedListener.java#L38-L53), the listener invokes four separate service methods:
  1. `inboxService.createInboxEvent()` (Annotated `@Transactional`)
  2. `inboxService.markProcessing()` (Annotated `@Transactional`)
  3. `fraudDetectionService.process()` (Annotated `@Transactional`)
  4. `inboxService.markCompleted()` (Annotated `@Transactional`)
- The `consume()` method in `PaymentCreatedListener.java` is **not** annotated with `@Transactional`.
- Therefore, each step runs in its own separate transaction commit!
- If the system crashes after step 1 (`createInboxEvent`) but before step 3 (`fraudDetectionService.process`), the inbox event remains in status `PROCESSING` indefinitely, and `fraud_result` is never written.
- **Remediation**: Annotate `PaymentCreatedListener.consume()` with `@Transactional` or execute steps 1 through 4 inside a single transaction boundary so that inbox record creation and fraud result persistence commit atomically.
