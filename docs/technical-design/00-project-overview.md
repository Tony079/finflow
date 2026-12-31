# FinFlow — Project Overview and System Architecture

## 1. Executive Summary

**FinFlow** is an enterprise-grade, distributed digital payment platform built with an event-driven microservices architecture. It demonstrates modern financial transaction processing, distributed idempotency, asynchronous fraud evaluation, transactional messaging reliability (Transactional Outbox and Idempotent Inbox patterns), distributed caching, and a responsive modern React 19 single-page application.

The platform processes payment orders across sovereign microservices, each owning its independent database to ensure strict domain decoupling, strong encapsulation, and independent scalability.

```
       [ Client Browser ]
               │
               ▼
   [ FinFlow React Frontend ] (Port 5173 / Vite / React 19)
               │ (HTTP / JSON)
               ▼
    [ API Gateway (Spring Cloud Gateway) ] (Port 8080)
         │                           │
         │ /api/v1/auth/**           │ /api/v1/payments/**
         ▼                           ▼
[ Auth Service ] (Port 8083)   [ Payment Service ] (Port 8087)
  ├── PostgreSQL (auth_db:5432)   ├── PostgreSQL (payment_db:5433)
  └── JWT / Session Rotation      ├── Redis 7 Cache (:6379)
                                  └── Transactional Outbox
                                             │
                                             │
                                             ▼
                              [ Kafka topic: payment-events ] (:9092)
                                 │                        │
                                 ▼                        ▼
              [ Fraud Service ] (Port 8082)     [ Notification Service ] (Port 8084)
                ├── Idempotent Inbox Event        ├── Idempotent Processed Events
                ├── Rule-Based Risk Engine        └── PostgreSQL (notification_db:5435)
                └── PostgreSQL (fraud_db:5434)
```

---

## 2. Business Capabilities and User Journeys

FinFlow supports four primary business capabilities:

### 2.1 Identity and Access Management
- **User Registration**: Creation of user credentials with BCrypt password hashing and email uniqueness constraints.
- **Credential Verification & JWT Issuance**: Secure password checking with account lockout protection (5 failed attempts locks for 15 minutes), issuing signed HMAC-SHA256 JWT access tokens (15-minute expiration) and refresh token session tracking.
- **Identity Introspection**: Querying current user identity (`/api/v1/auth/me`).

### 2.2 Payment Initiation and Execution
- **Idempotent Payment Creation**: Enforcing strict payment uniqueness per user using client-supplied `Idempotency-Key` headers, preventing duplicate payment debits across network retries or double clicks.
- **Transactional Consistency**: Atomic persistence of payment ledger records and outbox events in a single database transaction.
- **Payment Retrieval & Caching**: High-throughput retrieval of historical payment records with Redis read-through caching (10-minute TTL).

### 2.3 Real-Time Asynchronous Fraud Screening
- **Decoupled Fraud Processing**: Background processing of transaction events decoupled from synchronous payment checkout.
- **Risk Evaluation Rules**: Multi-tier threshold evaluation:
  - Amount $\ge \$1,000,000$: Score 100, `REJECTED`
  - Amount $\ge \$100,000$: Score 60, `REVIEW`
  - Amount $<\$100,000$: Score 10, `APPROVED`
- **Idempotent Inbox Ingestion**: At-least-once delivery with idempotent processing, using PostgreSQL `ON CONFLICT (event_id) DO NOTHING` deduplication.

### 2.4 User Interface & Architectural Observability
- **Modern Fintech UI**: Responsive web application providing interactive payment simulation, instant status feedback, live metrics, currency filtering, and dynamic payment inspection.
- **System Topology Visualization**: In-app architecture and data-flow showcase explaining the distributed system patterns in real time.

---

## 3. High-Level Architecture & Service Topology

| Service / Subsystem | Runtime / Framework | HTTP Port | Primary Data Store | Messaging Role | Source Directory |
|---|---|---|---|---|---|
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4 | `5173` | Browser `sessionStorage` (Token & client cache) | None | `frontend/` |
| **API Gateway** | Spring Boot 3.5.16, Spring Cloud Gateway WebFlux | `8080` | None (Stateless routing & CORS proxy) | None | `services/api-gateway/` |
| **Auth Service** | Spring Boot 3.5.16, Spring Security 6, JJWT 0.12.6 | `8083` | PostgreSQL 17 (`auth_db`, port `5432`) | None | `services/auth-service/` |
| **Payment Service** | Spring Boot 3.5.16, Spring Data JPA, Redis, Spring Kafka | `8087` (local) / `8081` (docker) | PostgreSQL 17 (`payment_db`, port `5433`), Redis 7 (`6379`) | Kafka producer (topic: `payment-events`) | `services/payment-service/` |
| **Fraud Service** | Spring Boot 3.5.16, Spring Kafka, Spring Data JPA | `8082` | PostgreSQL 17 (`fraud_db`, port `5434`) | Kafka consumer (group: `fraud-service-group`) | `services/fraud-service/` |
| **Notification Service** | Spring Boot 3.5.16, Spring Kafka, Spring Data JPA | `8084` | PostgreSQL 17 (`notification_db`, port `5435`) | Kafka consumer (group: `notification-service-group`) | `services/notification-service/` |

---

## 4. Component Diagram (Mermaid)

```mermaid
flowchart TB
    subgraph Browser ["Client Tier (Browser)"]
        UI["React 19 SPA (Vite / TypeScript)\nhttp://localhost:5173"]
    end

    subgraph Edge ["Edge Tier"]
        GW["API Gateway (Spring Cloud Gateway WebFlux)\nhttp://localhost:8080"]
    end

    subgraph Microservices ["Core Microservices Tier"]
        AUTH["Auth Service\nhttp://localhost:8083"]
        PAY["Payment Service\nhttp://localhost:8087"]
        FRAUD["Fraud Service\nhttp://localhost:8082"]
        NOTIF["Notification Service\nhttp://localhost:8084"]
    end

    subgraph Storage ["Persistence & Middleware Tier"]
        AUTH_DB[("PostgreSQL 17\nauth_db :5432")]
        PAY_DB[("PostgreSQL 17\npayment_db :5433")]
        FRAUD_DB[("PostgreSQL 17\nfraud_db :5434")]
        NOTIF_DB[("PostgreSQL 17\nnotification_db :5435")]
        REDIS[("Redis 7\nCache :6379")]
        KAFKA[("Apache Kafka 4.1\npayment-events :9092")]
    end

    UI -->|HTTP / REST (CORS)| GW
    GW -->|/api/v1/auth/**| AUTH
    GW -->|/api/v1/payments/**| PAY
    AUTH -->|JDBC / Liquibase| AUTH_DB
    PAY -->|JDBC / Liquibase| PAY_DB
    PAY -->|Spring Data Redis| REDIS
    PAY -.->|OutboxPublisher| KAFKA
    KAFKA -.->|PaymentCreatedListener| FRAUD
    KAFKA -.->|PaymentEventConsumer| NOTIF
    FRAUD -->|JDBC / Liquibase| FRAUD_DB
    NOTIF -->|JDBC / Liquibase| NOTIF_DB
```

---

## 5. Deployment Diagram (Mermaid)

The FinFlow infrastructure runs locally using Docker Compose or independently in Kubernetes:

```mermaid
flowchart TB
    subgraph Host ["Developer Host / Kubernetes Cluster"]
        subgraph NetFrontend ["Frontend Network"]
            ViteDev["Vite Dev Server / Nginx Container\nPort 5173"]
        end

        subgraph NetGateway ["Gateway Network"]
            GatewayPod["api-gateway Container\nPort 8080"]
        end

        subgraph NetServices ["Microservices Network"]
            AuthPod["auth-service Container\nPort 8083"]
            PaymentPod["payment-service Container\nPort 8087 (Host) / 8081 (Docker)"]
            FraudPod["fraud-service Container\nPort 8082"]
            NotifPod["notification-service Container\nPort 8084"]
        end

        subgraph NetInfra ["Infrastructure Network"]
            AuthDB["finflow-auth-db (postgres:17)\nPort 5432:5432\nVolume: auth-db-data"]
            PaymentDB["finflow-payment-db (postgres:17)\nPort 5433:5432\nVolume: payment-db-data"]
            FraudDB["finflow-fraud-db (postgres:17)\nPort 5434:5432\nVolume: fraud-db-data"]
            NotifDB["finflow-notification-db (postgres:17)\nPort 5435:5432\nVolume: notification-db-data"]
            RedisInst["finflow-redis (redis:7)\nPort 6379:6379"]
            KafkaInst["finflow-kafka (apache/kafka:4.1.0)\nPort 9092:9092\nVolume: kafka-data"]
        end
    end

    ViteDev --> GatewayPod
    GatewayPod --> AuthPod
    GatewayPod --> PaymentPod
    AuthPod --> AuthDB
    PaymentPod --> PaymentDB
    PaymentPod --> RedisInst
    PaymentPod --> KafkaInst
    KafkaInst --> FraudPod
    KafkaInst --> NotifPod
    FraudPod --> FraudDB
    NotifPod --> NotifDB
```

---

## 6. Technologies and Libraries Actually Used

### 6.1 Backend Ecosystem
- **Language**: Java 21 LTS (`<java.version>21</java.version>` in [pom.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/pom.xml#L36)).
- **Framework**: Spring Boot 3.5.16 (`<version>3.5.16</version>` in [pom.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/pom.xml#L14)).
- **API Gateway**: Spring Cloud Gateway Server WebFlux (Spring Cloud `2025.0.3` via [pom.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/pom.xml#L43)).
- **Security & JWT**: Spring Security 6, JJWT (`io.jsonwebtoken:jjwt-api:0.12.6`, `jjwt-impl`, `jjwt-jackson` in [auth-service/pom.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/pom.xml#L62-L78)).
- **Persistence**: Spring Data JPA / Hibernate 6, Liquibase Core (`org.liquibase:liquibase-core`).
- **Database Driver**: PostgreSQL JDBC Driver (`org.postgresql:postgresql:42.7.x`).
- **Distributed Caching**: Spring Data Redis (`spring-boot-starter-data-redis` in [payment-service/pom.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/pom.xml#L69-L72)).
- **Messaging**: Spring for Apache Kafka (`org.springframework.kafka:spring-kafka`).
- **Validation**: Jakarta Validation API & Hibernate Validator (`spring-boot-starter-validation`).
- **Observability**: Spring Boot Starter Actuator (present in [fraud-service/pom.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/pom.xml) and [notification-service/pom.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/notification-service/pom.xml)).
- **Boilerplate Reduction**: Project Lombok (`org.projectlombok:lombok`).

### 6.2 Frontend Ecosystem
- **Framework**: React 19.2.8 (`react`, `react-dom` in [frontend/package.json](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/package.json#L20-L21)).
- **Language & Build Tool**: TypeScript 6.0.2, Vite 8.3.0 (`@vitejs/plugin-react:6.1.1`).
- **Routing**: React Router DOM 7.18.4 (`createBrowserRouter`, `RouterProvider`, `useNavigate`, `useParams`).
- **State Management & Data Fetching**: TanStack React Query 5.104.1 (`@tanstack/react-query`).
- **HTTP Client**: Axios 1.20.0 (`axios` with request/response interceptors).
- **Styling**: Tailwind CSS v4.3.3 (`tailwindcss`, `@tailwindcss/vite`, `@import "tailwindcss"`).
- **Forms & Validation**: React Hook Form 7.89.0 (`react-hook-form`), Zod 3.25.76 (`zod`), `@hookform/resolvers` 5.9.1.
- **Icons & Visuals**: Lucide React 1.55.0 (`lucide-react`), Recharts 3.10.1 (`recharts`).
- **Testing**: Vitest 4.1.11, Testing Library React 16.3.3, JSDOM 29.1.1.
- **Linting**: Oxlint 1.81.0 (`oxlint`).

---

## 7. Implementation Status Matrix

| Capability / Feature | Implementation Status | Evidence in Codebase | Notes / Observations |
|---|---|---|---|
| **User Registration (`POST /api/v1/auth/register`)** | **Implemented** | [AuthController.java:26-35](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/controller/AuthController.java#L26-L35), [AuthService.java:46-74](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/service/AuthService.java#L46-L74) | Returns HTTP 201 with `RegisterResponse`. |
| **User Authentication (`POST /api/v1/auth/login`)** | **Implemented** | [AuthController.java:37-45](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/controller/AuthController.java#L37-L45), [AuthService.java:76-123](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/service/AuthService.java#L76-L123) | Emits JWT access token (15m) + refresh token. |
| **User Identity Introspection (`GET /api/v1/auth/me`)** | **Implemented** | [AuthController.java:47-56](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/controller/AuthController.java#L47-L56) | Reads `(UUID) authentication.getPrincipal()`. |
| **Account Lockout on Failed Login** | **Implemented** | [LoginStateService.java:24-42](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/service/LoginStateService.java#L24-L42), [AuthService.java:90-94](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/service/AuthService.java#L90-L94) | 5 failed attempts locks for 15 minutes. |
| **Refresh Token Rotation & Invalidation** | **Partially Implemented (Dead Code)** | [AuthSessionService.java:69-115](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/service/AuthSessionService.java#L69-L115), [RefreshTokenRequest.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/dto/request/RefreshTokenRequest.java) | Session rotation logic exists in service layer, but `AuthController.java` does **not** expose a `/refresh` endpoint. |
| **User Logout API** | **Not Implemented** | Missing in [AuthController.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/controller/AuthController.java) | Handled client-side only by clearing tokens from storage. |
| **Payment Creation (`POST /api/v1/payments`)** | **Implemented** | [PaymentController.java:21-32](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java#L21-L32), [PaymentService.java:43-77](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L43-L77) | Enforces idempotency key + user ID. |
| **Transactional Outbox Persistence** | **Implemented** | [PaymentService.java:173-212](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L173-L212), [002-create-outbox-event-table.xml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/resources/db/changelog/002-create-outbox-event-table.xml) | Outbox event saved in same `@Transactional` boundary. |
| **Scheduled Outbox Publisher** | **Implemented** | [OutboxPublisher.java:35-64](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/messaging/OutboxPublisher.java#L35-L64) | Polling every 5,000ms, sends to Kafka and waits for the broker acknowledgement. |
| **Payment Details Retrieval (`GET /api/v1/payments/{id}`)** | **Implemented** | [PaymentController.java:34-43](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java#L34-L43), [PaymentService.java:125-171](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L125-L171) | Redis read-through cache (10 min TTL). |
| **List Payments API (`GET /api/v1/payments`)** | **Architectural Gap** | Missing in [PaymentController.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java) | The backend does not expose a list payments endpoint. Mitigated by frontend client store ([payment-store.ts](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/payments/storage/payment-store.ts)). |
| **Fraud Screening Kafka Consumer** | **Implemented** | [PaymentCreatedListener.java:37-49](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/messaging/PaymentCreatedListener.java#L37-L49) | Consumes `payment-events` in group `fraud-service-group`, with retries and a dead letter topic. |
| **Payment Notifications** | **Partially Implemented** | [notification-service.md](file:///Users/tataji/Projects/FinFlow/FinFlow/docs/notification-service.md) | Stores one notification per payment; no email, SMS or push delivery yet. |
| **Idempotent Inbox Event Insertion** | **Implemented** | [InboxService.java:19-45](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/service/InboxService.java#L19-L45), [InboxEventRepository.java:19-47](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/repository/InboxEventRepository.java#L19-L47) | Native SQL `ON CONFLICT (event_id) DO NOTHING`. |
| **Fraud Evaluation Engine** | **Implemented** | [FraudDetectionService.java:29-90](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/service/FraudDetectionService.java#L29-L90) | Evaluates $100k and $1M thresholds, saves `FraudResult`. |
| **Fraud REST APIs** | **Not Implemented** | None in `services/fraud-service/` | Fraud service has zero REST controllers; purely event-driven Kafka consumer. |
| **Gateway Token Validation Filter** | **Architectural Gap** | [application.yaml:24-34](file:///Users/tataji/Projects/FinFlow/FinFlow/services/api-gateway/src/main/resources/application.yaml#L24-L34) | Gateway is a plain reverse proxy; does not decode JWT or authenticate callers. |
| **Downstream Payment Token Validation** | **Architectural Gap** | [PaymentController.java:23](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java#L23) | `PaymentController` blindly trusts `@RequestHeader("User-Id")` without verifying the JWT. |
| **Frontend Dashboard & Simulator** | **Implemented** | [DashboardPage.tsx](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/dashboard/pages/DashboardPage.tsx), [CreatePaymentPage.tsx](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/features/payments/pages/CreatePaymentPage.tsx) | Production-ready React 19 UI with simulated payments, idempotency generation, and architecture viewer. |
