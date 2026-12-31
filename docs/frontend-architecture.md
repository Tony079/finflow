# FinFlow Frontend Architecture & Integration Guide

This document details the architectural decisions, API integration mechanics, and security model of the FinFlow React frontend application.

---

## 1. System Communication Topology

```text
+-------------------------------------------------------------+
|                      React Frontend                         |
|  (Vite 8, TypeScript Strict, React Router, TanStack Query)  |
+-------------------------------------------------------------+
                               |
                               | HTTP REST (CORS enabled)
                               | Base: http://localhost:8080
                               v
+-------------------------------------------------------------+
|                     Spring Cloud Gateway                    |
|                        (Port: 8080)                         |
+-------------------------------------------------------------+
             /                                 \
            / Path: /api/v1/auth/**             \ Path: /api/v1/payments/**
           v                                     v
+-----------------------+             +-----------------------+
|     Auth Service      |             |    Payment Service    |
|     (Port: 8083)      |             |     (Port: 8081)      |
+-----------------------+             +-----------------------+
           |                                   |          |
           | JDBC                              | JDBC     | Redis (10m TTL)
           v                                   v          v
+-----------------------+             +------------+ +--------+
|   PostgreSQL 17       |             | PostgreSQL | | Redis  |
|     (auth_db)         |             | (payment)  | | (:6379)|
+-----------------------+             +------------+ +--------+
                                               |
                                               | Transactional Outbox
                                               v
                                      +-----------------------+
                                      |     Apache Kafka      |
                                      |    (payment-events)   |
                                      +-----------------------+
                                                  |
                                                  | Consumer group (fraud-service-group)
                                                  v
                                      +-----------------------+
                                      |     Fraud Service     |
                                      |  (Inbox Deduplication)|
                                      +-----------------------+
                                                  |
                                                  | JDBC
                                                  v
                                      +-----------------------+
                                      |   PostgreSQL 17       |
                                      |     (fraud_db)        |
                                      +-----------------------+
```

---

## 2. API Client Architecture (`src/lib/api-client.ts`)

### Interceptors
- **Request Interceptor**:
  - Automatically attaches `Authorization: Bearer <accessToken>` when a user session is active.
  - Automatically attaches `User-Id: <UUID>` header downstream. This is strictly required by `PaymentController.java` (`@RequestHeader("User-Id") UUID userId`).
- **Response Interceptor**:
  - Catches raw Axios errors and normalizes them into strongly typed `AppError` instances with fields matching Spring Boot's `ApiErrorResponse` (`status`, `error`, `message`, `validationErrors`, `path`).
  - Catches `401 Unauthorized` responses and fires an authenticated session revocation callback without creating navigation redirect loops.

### Caching and Query Strategy
- **TanStack Query** manages server state with a 2-minute `staleTime`.
- Mutations (specifically `createPayment`) explicitly disable automatic retries (`retry: false`) to avoid sending duplicate payments over unstable networks.

---

## 3. Idempotency Implementation

Payment operations require guaranteed idempotency:
1. Each payment form session generates a fresh UUID v4 as `Idempotency-Key`.
2. If network transmission fails, clicking "Submit" or "Retry" reuses the **exact same key**.
3. In `PaymentService.java`, the database query `findByUserIdAndIdempotencyKey(userId, idempotencyKey)` checks if the payment exists.
4. If found, it returns the existing payment DTO without re-executing business logic or firing duplicate Outbox events.
5. In case of concurrent identical requests, PostgreSQL table unique constraint `uk_payment_user_idempotency` raises `DataIntegrityViolationException`, which the service catches to return the existing record safely.

---

## 4. Asynchronous Fraud Pipeline Transparency

In accordance with FinFlow's microservice reality:
- `fraud-service` does not expose synchronous HTTP endpoints to the client.
- `payment-service` writes an `OutboxEvent` (`type: PaymentCreated`) atomically in `payment_db`.
- `OutboxPublisher` polls every 5 seconds and publishes the event to the Kafka topic `payment-events`.
- `fraud-service` consumes via `PaymentCreatedListener`, records in `inbox_event` to prevent duplicate processing, scores the transaction, and stores the evaluation in `fraud_db`.
- `notification-service` reads the same topic in its own consumer group and stores a notification in `notification_db`.
- The frontend Payment Details view illustrates this background progression to technical reviewers.

---

## 5. Security & Session Lifecycle

- **Tokens**: Access tokens are HMAC-SHA256 JWTs with a 15-minute expiration period, containing `sub` set to user UUID.
- **Storage**: In-memory token reference backed by browser session storage.
- **Production Trade-off**: The documentation notes that in production, using HttpOnly, SameSite cookies configured on the API Gateway provides superior protection against XSS exfiltration.
