# FinFlow — Senior Full-Stack & Systems Architecture Interview Guide

## 1. Introduction

This study guide is specifically designed for a software engineer with approximately **three years of Java/Spring Boot experience** transitioning to **Senior Full-Stack & Distributed Systems Architecture**. 

Every concept in this guide is grounded in the actual FinFlow codebase. It explains not only the "how" and "why" of the design choices, but also the trade-offs, edge cases, and areas where the current implementation can be improved.

---

## 2. Topic 1: React Rendering, Lifecycle, and Hooks

### Interview Question
> *"In React, when does a component rerender, how do you prevent unnecessary renders, and how is state managed cleanly across unmounted and remounted components?"*

### Concise Interview Answer
> "In React, a component rerenders whenever its state updates, its parent component rerenders, or context values it subscribes to change. Rerendering produces a new Virtual DOM tree which React diffs against the prior fiber tree to execute minimal DOM mutations. Unnecessary child rerenders are mitigated using `React.memo` or by lifting state down. Unnecessary function allocations and recalculations inside renders are stabilized using `useCallback` and `useMemo`. In FinFlow, we memoize authentication cleanup handlers via `useCallback` to avoid re-registering Axios interceptor callbacks, and compute dashboard financial KPIs with `useMemo`."

### Detailed Technical Explanation
In React 19, the rendering phase is purely computational and free of side effects. Side effects must execute in `useEffect`. When state changes via `useState`, React schedules a rerender on the corresponding fiber node.

In FinFlow:
1. **Stable Callbacks**: In [auth-context.tsx:64-75](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/auth/context/auth-context.tsx#L64-L75), `clearSession` is defined with `useCallback(..., [])`. Because `useEffect` on line 78 registers `clearSession` as a listener for 401 errors with the Axios client, a non-memoized callback would recreate a new function reference on every render, triggering infinite unregister/re-register cycles.
2. **Expensive Calculations**: In [DashboardPage.tsx](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/dashboard/pages/DashboardPage.tsx), financial metric aggregations (Total Volume, Pending Count, Success Rate) are wrapped in `useMemo(() => calculateMetrics(payments), [payments])`. This ensures that unrelated UI state changes (such as opening a modal or typing in a filter) do not re-aggregate transaction lists.

### FinFlow Code References
- [auth-context.tsx:64-82](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/auth/context/auth-context.tsx#L64-L82): `useCallback` stabilizing `clearSession`.
- [providers.tsx:6-22](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/app/providers.tsx#L6-L22): `QueryClient` initialization outside component scope to maintain singleton cache.

### Practical Scenario
> *Scenario: A user rapidly types search terms in the payments table. The entire dashboard flickers and lags.*
- **Diagnosis**: State is held at the parent level, causing the chart and stat cards to recalculate on every keystroke.
- **Solution**: Decouple the search input into an uncontrolled input or isolate search state into a child component, memoizing table rows with `React.memo`.

### Follow-up Questions & Trade-offs
- **Q**: *Why not wrap every single function in `useCallback`?*
  - **A**: `useCallback` incurs overhead: allocating a dependency array and comparing dependencies on every render. If the function is only passed to standard HTML elements (`<button onClick={...}>`), memoization provides zero performance benefit and degrades code readability.
- **Trade-off in FinFlow**: In `DashboardPage`, metrics are computed in-memory on the client because the backend lacks an aggregation endpoint. For high payment counts (> 10,000), this client-side calculation will block the main thread; an aggregate API (`GET /api/v1/payments/metrics`) is the scalable solution.

---

## 3. Topic 2: Distributed Idempotency and Dual-Write Prevention

### Interview Question
> *"How do you guarantee exactly-once payment creation when the client retries over an unreliable network, and how do you prevent the dual-write problem between database persistence and event publishing?"*

### Concise Interview Answer
> "We solve payment retries using client-generated idempotency keys backed by a compound database unique constraint `(user_id, idempotency_key)`. When a duplicate request arrives, the service detects the existing record and replays the original response without executing new business logic. To prevent dual-writes between our payment ledger and the message broker, we use the Transactional Outbox Pattern: the payment record and an outbox event are persisted atomically within the exact same database transaction. A separate scheduled poller relays outbox events to Kafka and marks each one published only after the broker acknowledges it."

### Detailed Technical Explanation
In financial systems, network timeouts often leave clients uncertain whether a payment was processed. Naive retries risk double-charging the customer.
1. **Idempotency Execution**:
   - The client generates a UUID (`crypto.randomUUID()`) and sends it in the `Idempotency-Key` header.
   - `PaymentService.createPayment` performs a lookup: `paymentRepository.findByUserIdAndIdempotencyKey(userId, idempotencyKey)`.
   - If present, it immediately returns the existing payment DTO.
   - If absent, it attempts to persist the new `Payment`.
   - **Race Condition Guard**: If two concurrent requests arrive simultaneously and both pass the initial check, PostgreSQL's unique constraint `uk_payment_user_idempotency_key` rejects the second write. `PaymentService` catches `DataIntegrityViolationException` and queries the winning record ([PaymentService.java:66-76](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L66-L76)).
2. **Preventing Dual-Writes**:
   - If a service writes to PostgreSQL and then immediately calls `kafkaTemplate.send()`, a network crash or application termination between the database commit and the broker call results in a lost message.
   - Conversely, sending the message first risks notifying downstream systems of a payment that fails to commit to the database.
   - **FinFlow's Solution**: `PaymentService.createNewPayment` saves the `Payment` and an `OutboxEvent` in the same `@Transactional` method ([PaymentService.java:101-203](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L101-L203)).

### FinFlow Code References
- [001-create-payment-table.xml:53-56](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/resources/db/changelog/001-create-payment-table.xml#L53-L56): `uk_payment_user_idempotency_key` constraint.
- [PaymentService.java:43-77](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L43-L77): Idempotency check, creation, and `DataIntegrityViolationException` catch.
- [OutboxPublisher.java:35-64](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/messaging/OutboxPublisher.java#L35-L64): Outbox polling and Kafka acknowledgement handling.

### Practical Scenario
> *Scenario: A mobile client submits a payment for $500. The cellular connection drops right after the server commits the transaction. The client app times out and resubmits.*
- **Outcome**: The server receives the identical `Idempotency-Key`, returns the existing `PaymentResponse`, and the customer is not double-charged.

### Follow-up Questions & Trade-offs
- **Q**: *What is the downside of polling the outbox table via `@Scheduled`?*
  - **A**: Polling introduces database read load and latency (up to 5 seconds delay in FinFlow). In ultra-high-throughput architectures, Change Data Capture (CDC) via Debezium reading the PostgreSQL WAL (Write-Ahead Log) is preferred.
- **Trade-off in FinFlow**: `OutboxPublisher.publishPendingEvents` is annotated with `@Transactional` on the entire polling loop. If event #99 fails or times out, the method catches the error, but long transactions hold locks.

---

## 5. Topic 3: The Idempotent Consumer (Inbox Pattern)

### Interview Question
> *"In an event-driven architecture with Kafka, consumers can receive the same message more than once. How do you guarantee idempotency on the consumer side?"*

### Concise Interview Answer
> "We implement the Idempotent Inbox Pattern in `fraud-service`. When a `PaymentCreated` message arrives, the listener executes a native atomic insert: `INSERT INTO inbox_event (...) ON CONFLICT (event_id) DO NOTHING`. If the row count affected is zero, we recognize the message as an in-flight duplicate, skip fraud processing, and let the consumer commit its offset. The inbox row and the fraud result share one transaction, so a failed screening leaves nothing behind and can be retried."

### Detailed Technical Explanation
Because FinFlow commits the Kafka offset only after processing, delivery is **at least once**. If a consumer commits its database work but crashes before committing the offset, Kafka delivers the record again to whichever consumer takes over the partition.

In FinFlow:
1. `PaymentCreatedListener.consume(payload)` receives the JSON bytes, parses them and validates the event.
2. It calls `paymentScreeningService.screen(event)`, which opens the transaction.
3. That calls `inboxService.createInboxEvent()`, which executes:
   ```sql
   INSERT INTO inbox_event (id, event_id, event_type, aggregate_type, aggregate_id, status, received_at)
   VALUES (:id, :eventId, :eventType, :aggregateType, :aggregateId, 'RECEIVED', CURRENT_TIMESTAMP)
   ON CONFLICT (event_id) DO NOTHING
   ```
4. If the record already exists, PostgreSQL triggers the `ON CONFLICT` clause and returns `0` affected rows.
5. `InboxService` returns `false` ([InboxService.java:41](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/service/InboxService.java#L41)), allowing `screen` to exit cleanly without re-executing fraud detection.

### FinFlow Code References
- [InboxEventRepository.java:19-47](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/repository/InboxEventRepository.java#L19-L47): Native query `ON CONFLICT (event_id) DO NOTHING`.
- [PaymentScreeningService.java:29-49](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/service/PaymentScreeningService.java#L29-L49): One transaction, and short-circuit on duplicate detection.
- [001-create-inbox-event-table.xml:43-47](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/resources/db/changelog/001-create-inbox-event-table.xml#L43-L47): `UK_INBOX_EVENT_EVENT_ID` unique constraint.

### Practical Scenario
> *Scenario: A consumer restarts before committing its offset, so Kafka redelivers a payment event that was already processed.*
- **Outcome**: The consumer attempts to insert the event ID, PostgreSQL returns 0 rows updated, and the listener logs `"Duplicate event ignored: <uuid>"` without generating duplicate fraud alerts.

### Follow-up Questions & Trade-offs
- **Q**: *Why use a native SQL query instead of Spring Data's `existsByEventId()`?*
  - **A**: `existsByEventId()` followed by `save()` creates a check-then-act race condition. Two consumer threads could both execute the `SELECT`, both see that the event does not exist, and both attempt an `INSERT`, causing an unhandled constraint violation. `INSERT ... ON CONFLICT DO NOTHING` is atomic.

---

## 6. Topic 4: Distributed Caching with Redis

### Interview Question
> *"How do you implement a read-through cache with Redis in Spring Boot, how do you manage cache invalidation, and how do you prevent cache penetration and cache stampede?"*

### Concise Interview Answer
> "In FinFlow, we implement read-through caching in `PaymentService.getPayment`. Requests first check Redis with key `payment:{userId}:{paymentId}`. On a cache hit, the deserialized DTO is returned directly, bypassing PostgreSQL. On a cache miss, we query PostgreSQL, verify tenant ownership, and store the result in Redis with a 10-minute TTL. To prevent cache penetration for unauthorized IDs, we throw a 404 immediately. Cache stampedes are mitigated in production using probabilistic early expiration or distributed locks."

### Detailed Technical Explanation
In high-volume payment platforms, querying the primary SQL database for transaction lookups strains I/O capacity.
1. **Cache Key Design**:
   - FinFlow designs cache keys with tenant namespacing: `"payment:" + userId + ":" + paymentId` ([PaymentService.java:130](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L130)).
   - This prevents key collisions across different users and prevents one user from inspecting another user's cached payment data.
2. **Read-Through Implementation**:
   - `RedisService.getObject(cacheKey, PaymentResponse.class)` uses Jackson `ObjectMapper` to parse the cached JSON.
   - If null, fallback to `paymentRepository.findById(paymentId)`.
   - Writes to Redis via `redisService.setObject(cacheKey, response, Duration.ofMinutes(10))` ([PaymentService.java:164-168](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L164-L168)).

### FinFlow Code References
- [PaymentService.java:125-171](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L125-L171): `getPayment` cache read-through logic.
- [RedisService.java:29-57](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/RedisService.java#L29-L57): Serialization and deserialization methods.

### Practical Scenario
> *Scenario: A user repeatedly refreshes their payment confirmation page.*
- **Outcome**: The first request hits PostgreSQL and populates Redis. Subsequent refreshes hit Redis directly with sub-5ms latency, keeping PostgreSQL connection pool utilization near zero.

### Follow-up Questions & Trade-offs
- **Q**: *What happens if a payment status changes from PENDING to COMPLETED while cached?*
  - **A**: The client would see stale data until the 10-minute TTL expires unless cache invalidation is explicitly implemented (`redisService.delete(cacheKey)`).
- **Trade-off in FinFlow**: `PaymentService.createPayment` does **not** populate the cache eagerly upon payment creation; caching occurs strictly on the first `GET` request.

---

## 7. Topic 5: Security Architecture & Token Lifecycle

### Interview Question
> *"Explain the trade-offs between storing JWTs in browser local storage versus cookies, how refresh token rotation prevents replay attacks, and what vulnerabilities arise when an API Gateway does not terminate authentication."*

### Concise Interview Answer
> "Storing JWTs in `sessionStorage` leaves them vulnerable to Cross-Site Scripting (XSS), whereas `HttpOnly` cookies mitigate XSS but introduce Cross-Site Request Forgery (CSRF) concerns. Refresh token rotation defends against compromised tokens by issuing a single-use token; if a reused token is presented, the entire token family is revoked. In FinFlow, the critical architectural vulnerability is that the API Gateway acts as a passthrough proxy without validating JWTs, and `payment-service` reads `User-Id` directly from request headers without cryptographic verification, enabling header spoofing."

### Detailed Technical Explanation
1. **Token Rotation Mechanics**:
   - In [AuthSessionService.java:69-115](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/service/AuthSessionService.java#L69-L115), each session belongs to a `tokenFamilyId`.
   - When a client presents a valid refresh token, it is marked `revoked_at = now`, linked to the replacement session via `replaced_by_session_id`, and a new refresh token is issued.
   - If an attacker intercepts and replays an already-used token, the server detects that `!currentSession.isActiveAt(now)` and rejects the request.
2. **Gateway Passthrough Vulnerability**:
   - `api-gateway` does not intercept JWTs ([application.yaml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/api-gateway/src/main/resources/application.yaml)).
   - `payment-service` relies on `@RequestHeader("User-Id") UUID userId` ([PaymentController.java:23](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java#L23)).
   - A caller can forge `User-Id: <victim-id>` on any request and bypass authentication entirely.
   - **Production Fix**: The Gateway must decode and verify the JWT signature, extract the subject, strip any incoming caller-provided `User-Id` header, and inject a verified `User-Id` downstream.

### FinFlow Code References
- [AuthSessionService.java:69-115](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/service/AuthSessionService.java#L69-L115): Refresh token rotation logic.
- [PaymentController.java:23](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java#L23): Unverified `User-Id` header injection point.
- [api-client.ts:83-88](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/lib/api-client.ts#L83-L88): Frontend request interceptor injecting `User-Id` header.
