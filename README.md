# FinFlow — Digital Payment Platform & Microservices Showcase

FinFlow is an enterprise digital payments and financial operations platform engineered with Java Spring Boot microservices, Spring Cloud API Gateway, Kafka event-driven messaging, PostgreSQL, Redis caching, and a modern React TypeScript frontend.

---

## Architecture Overview

```text
React Frontend (Vite :5173)
       │
       ▼  HTTP REST
API Gateway (Spring Cloud Gateway :8080)
       ├──► /api/v1/auth/**     ──► Auth Service (:8083)    ──► PostgreSQL (auth_db :5432)
       └──► /api/v1/payments/** ──► Payment Service (:8081) ──► PostgreSQL (payment_db :5433)
                                                            ──► Redis 7 (:6379)
                                                            ──► Kafka (payment-events)
                                                                      │
                                                                      ▼
                                                                Fraud Service (:8082)
                                                                      └──► PostgreSQL (fraud_db :5434)
```

---

## Microservice Components

1. **`services/api-gateway` (Port 8080)**:
   - Spring Cloud Gateway (WebFlux reactive engine).
   - Global CORS configuration for local React clients.
   - Dynamic reverse proxy routing for `/api/v1/auth/**` and `/api/v1/payments/**`.

2. **`services/auth-service` (Port 8083)**:
   - User authentication and registration (`POST /api/v1/auth/login`, `POST /api/v1/auth/register`, `GET /api/v1/auth/me`).
   - HMAC-SHA256 JWT generation with 15-minute expiration.
   - Database ownership: `auth_db` (PostgreSQL 17) managed via Liquibase migrations.

3. **`services/payment-service` (Port 8081)**:
   - Idempotent payment creation (`POST /api/v1/payments`).
   - Payment retrieval with Redis caching (`GET /api/v1/payments/{paymentId}`).
   - **Transactional Outbox Pattern**: atomically persists `OutboxEvent` with payment insert, published by scheduled `OutboxPublisher` to Kafka.
   - Database ownership: `payment_db` (PostgreSQL 17).

4. **`services/fraud-service` (Port 8082)**:
   - Kafka consumer of `payment-events` (group `fraud-service-group`), with retries and a dead letter topic.
   - **Inbox Pattern**: prevents duplicate processing of at-least-once deliveries.
   - Evaluates fraud risk scoring tiers (<$100k: `APPROVED`, $100k-$1M: `REVIEW`, >=$1M: `REJECTED`).
   - Database ownership: `fraud_db` (PostgreSQL 17).

5. **`services/notification-service` (Port 8084)**:
   - Kafka consumer of `payment-events` (group `notification-service-group`).
   - Stores one notification per `PaymentCreated` event, with retries and a dead letter topic.
   - Database ownership: `notification_db` (PostgreSQL 17, port 5435).
   - Details: [docs/notification-service.md](docs/notification-service.md).

6. **`frontend/` (Port 5173)**:
   - Production React 19 + TypeScript frontend built with Vite 8 and Tailwind CSS v4.
   - Validated payment submissions with Idempotency-Key lifecycle.
   - Transaction ledger with search, filtering, sorting, and UUID query tool.
   - Interactive Architecture & Engineering showcase page with interview discussion topics.

---

## Quick Start

### 1. Start Infrastructure (Databases, Redis, Kafka)
First copy `docker/.env.example` to `docker/.env` and set `NOTIFICATION_DB_PASSWORD`.
The service images copy pre-built jars, so package the modules before starting everything.

```bash
mvn clean package -DskipTests
```

```bash
docker compose -f docker/docker-compose.yml up -d
```

### 2. Build and Run Backend Services
```bash
# Compile and package all Spring Boot modules
mvn clean package -DskipTests

# Run API Gateway
mvn spring-boot:run -pl services/api-gateway

# Run Auth Service
mvn spring-boot:run -pl services/auth-service

# Run Payment Service
mvn spring-boot:run -pl services/payment-service

# Run Fraud Service
mvn spring-boot:run -pl services/fraud-service
```

### 3. Run Frontend Web Application
```bash
cd frontend
npm install
npm run dev
```

Visit `http://localhost:5173` to explore the dashboard.

---

## Documentation

- [Frontend Architecture & Integration Guide](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/frontend-architecture.md)
- [Frontend README](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/README.md)
- [ADR-001: Microservice Database Ownership](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/adr/ADR-001-microservice-database-ownership.md)
