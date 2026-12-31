# FinFlow — Database and Persistence Design

## 1. Executive Summary

FinFlow adheres strictly to the **Database-per-Service Pattern**. The platform maintains three independent PostgreSQL 17 databases running on dedicated ports:
1. `auth_db` (Port `5432`): Owned by `auth-service`. Stores credentials, user lockout state, and hashed refresh sessions.
2. `payment_db` (Port `5433`): Owned by `payment-service`. Stores payment transactions and transactional outbox events.
3. `fraud_db` (Port `5434`): Owned by `fraud-service`. Stores inbox events for deduplication and evaluated fraud risk scores.

All database schema migrations are managed declaratively using **Liquibase XML changelogs**. Direct DDL by Hibernate is disabled across all environments (`ddl-auto: none` or `ddl-auto: validate`).

---

## 2. Microservice 1: `auth_db` Data Model

### 2.1 Entity-Relationship Diagram (Mermaid)

```mermaid
erDiagram
    auth_user ||--o{ auth_session : "has sessions"

    auth_user {
        UUID id PK
        varchar(255) email UK "uk_auth_user_email"
        varchar(255) password_hash
        varchar(20) status "CHECK: ACTIVE, LOCKED, DISABLED"
        boolean email_verified
        integer failed_login_attempts
        timestamp account_locked_until
        timestamp last_login_at
        timestamp created_at
        timestamp updated_at
    }

    auth_session {
        UUID id PK
        UUID user_id FK "fk_auth_session_user"
        varchar(64) token_hash UK "uk_auth_session_token_hash"
        UUID token_family_id "idx_auth_session_token_family_id"
        timestamp expires_at
        timestamp revoked_at
        UUID replaced_by_session_id FK "fk_auth_session_replacement"
        timestamp last_used_at
        timestamp created_at
    }
```

### 2.2 Liquibase Migration History
1. `001_auth_user` ([001-create-auth-user.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/resources/db/changelog/changes/auth/001-create-auth-user.xml)): Creates table `auth_user`, primary key `pk_auth_user`, unique constraint `uk_auth_user_email`.
2. `002-add-auth-user-status-check` ([002-add-auth-user-status-check.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/resources/db/changelog/changes/auth/002-add-auth-user-status-check.xml)): Adds check constraint `chk_auth_user_status` restricting status to `('ACTIVE','LOCKED','DISABLED')`.
3. `002` ([002-create-auth-session.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/resources/db/changelog/changes/auth/002-create-auth-session.xml)): Creates table `auth_session`, foreign key `fk_auth_session_user`, unique constraint `uk_auth_session_token_hash`, and indexes `idx_auth_session_user_id` and `idx_auth_session_token_family_id`.

### 2.3 Repositories and Queries
- **`AuthUserRepository`** ([AuthUserRepository.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/repository/AuthUserRepository.java)):
  - `Optional<AuthUser> findByEmail(String email)`
  - `boolean existsByEmail(String email)`
- **`AuthSessionRepository`** ([AuthSessionRepository.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/repository/AuthSessionRepository.java)):
  - `Optional<AuthSession> findByTokenHash(String tokenHash)`
  - `List<AuthSession> findByTokenFamilyId(UUID tokenFamilyId)`

---

## 3. Microservice 2: `payment_db` Data Model

### 3.1 Entity-Relationship Diagram (Mermaid)

```mermaid
erDiagram
    payment {
        UUID id PK
        UUID user_id "idx_payment_user_id"
        varchar(100) idempotency_key
        numeric(19_2) amount
        varchar(3) currency
        varchar(20) status "idx_payment_status"
        varchar(255) description
        timestamp created_at
        timestamp updated_at
    }

    outbox_event {
        UUID id PK
        varchar(50) aggregate_type
        UUID aggregate_id
        varchar(100) event_type
        text payload
        varchar(20) status "idx_outbox_event_status_created_at"
        timestamp created_at "idx_outbox_event_status_created_at"
        timestamp published_at
    }
```

### 3.2 Liquibase Migration History
1. `001` ([001-create-payment-table.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/resources/db/changelog/001-create-payment-table.xml)): Creates table `payment`, primary key `pk_payment`, compound unique constraint `uk_payment_user_idempotency_key` on `(user_id, idempotency_key)`, indexes on `user_id` and `status`.
2. `002` ([002-create-outbox-event-table.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/resources/db/changelog/002-create-outbox-event-table.xml)): Creates table `outbox_event`, primary key `pk_outbox_event`, compound index `idx_outbox_event_status_created_at` on `(status, created_at)`.

### 3.3 Idempotency Enforcement Mechanism
- The compound unique constraint `uk_payment_user_idempotency_key` guarantees that the combination of `(user_id, idempotency_key)` is globally unique across the database.
- If two identical requests arrive concurrently:
  1. Both execute `createNewPayment()`.
  2. The first inserts successfully.
  3. The second triggers a PostgreSQL unique violation, which Spring translates to `DataIntegrityViolationException`.
  4. `PaymentService.createPayment()` catches `DataIntegrityViolationException` and retries `findByUserIdAndIdempotencyKey`, cleanly returning the first payment ([PaymentService.java:66-76](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L66-L76)).

### 3.4 Repositories and Queries
- **`PaymentRepository`** ([PaymentRepository.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/repository/PaymentRepository.java)):
  - `Optional<Payment> findByUserIdAndIdempotencyKey(UUID userId, String idempotencyKey)`
  - `Optional<Payment> findById(UUID id)`
- **`OutboxEventRepository`** ([OutboxEventRepository.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/repository/OutboxEventRepository.java)):
  - `List<OutboxEvent> findTop100ByStatusOrderByCreatedAtAsc(OutboxStatus status)`: Used by the scheduled outbox publisher to retrieve batches of pending events efficiently using the compound index.

---

## 4. Microservice 3: `fraud_db` Data Model

### 4.1 Entity-Relationship Diagram (Mermaid)

```mermaid
erDiagram
    INBOX_EVENT {
        UUID id PK
        UUID event_id UK "UK_INBOX_EVENT_EVENT_ID"
        varchar(100) event_type
        varchar(50) aggregate_type
        UUID aggregate_id
        varchar(20) status
        timestamp received_at
        timestamp processed_at
    }

    FRAUD_RESULT {
        UUID id PK
        UUID event_id UK "UK_FRAUD_RESULT_EVENT_ID"
        UUID payment_id "IDX_FRAUD_RESULT_PAYMENT_ID"
        integer risk_score
        varchar(20) decision
        varchar(255) reason
        timestamp created_at
    }
```

### 4.2 Liquibase Migration History
1. `payment-service#2` ([001-create-inbox-event-table.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/resources/db/changelog/001-create-inbox-event-table.xml)): Creates `INBOX_EVENT` table with unique constraint `UK_INBOX_EVENT_EVENT_ID` on `event_id`.
2. `fraud-service#2` ([002-create-fraud-result-table.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/resources/db/changelog/002-create-fraud-result-table.xml)): Creates `FRAUD_RESULT` table with unique constraint `UK_FRAUD_RESULT_EVENT_ID` on `event_id` and index `IDX_FRAUD_RESULT_PAYMENT_ID` on `payment_id`.
3. `fraud-service#3` ([003-update-inbox-event-table.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/resources/db/changelog/003-update-inbox-event-table.xml)): Adds `status` and `received_at` columns.
4. `fraud-service#4` ([004-fix-inbox-processed-at.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/resources/db/changelog/004-fix-inbox-processed-at.xml)): Drops the `NOT NULL` constraint on `processed_at` so the column can remain null until fraud processing completes.

### 4.3 Native Idempotent Query in `InboxEventRepository`
- **File**: [services/fraud-service/src/main/java/com/finflow/fraud/repository/InboxEventRepository.java:20-40](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/repository/InboxEventRepository.java#L20-L40)
- **SQL**:
  ```sql
  INSERT INTO inbox_event (
      id,
      event_id,
      event_type,
      aggregate_type,
      aggregate_id,
      status,
      received_at
  )
  VALUES (
      :id,
      :eventId,
      :eventType,
      :aggregateType,
      :aggregateId,
      'RECEIVED',
      CURRENT_TIMESTAMP
  )
  ON CONFLICT (event_id) DO NOTHING
  ```
- **Rationale**:
  Avoids checking `existsByEventId()` first, which would be susceptible to race conditions under concurrent deliveries. By executing an atomic `INSERT ... ON CONFLICT DO NOTHING`, PostgreSQL handles locking natively at the disk page level.

---

## 5. Persistence Lifecycles: Trace by Entity

| Entity | Creation Trigger | Transaction Boundary | Status Transitions | Persistence Target |
|---|---|---|---|---|
| **Payment** | `POST /api/v1/payments` via `PaymentService.createPayment` | `@Transactional` in `PaymentService.createPayment` | `PENDING` | `payment_db` (`payment` table) |
| **OutboxEvent** | Atomic with Payment creation in `PaymentService.createNewPayment` | Same `@Transactional` boundary as Payment | `PENDING` $\to$ `PUBLISHED` (updated by `OutboxPublisher`) | `payment_db` (`outbox_event` table) |
| **InboxEvent** | `PaymentCreatedListener.consume` via Kafka record | `@Transactional` in `PaymentScreeningService.screen`, shared with `FraudResult` | `RECEIVED` $\to$ `PROCESSING` $\to$ `COMPLETED` | `fraud_db` (`inbox_event` table) |
| **FraudResult** | `FraudDetectionService.process` during listener consumption | `@Transactional` in `FraudDetectionService.process` | Immutable audit record created once | `fraud_db` (`fraud_result` table) |
