# FinFlow — API Integration and Request Lifecycle

## 1. Overview

This document provides complete, end-to-end execution traces and technical specifications for every HTTP interaction in the FinFlow ecosystem. Each flow traces execution from the browser UI event, through frontend API clients and interceptors, across the Spring Cloud API Gateway, through backend controllers, services, repositories, and down to the database and cache layers, and back.

---

## 2. Authentication Flow: User Login

### 2.1 Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User as User / Browser
    participant LoginPage as LoginPage.tsx
    participant AuthContext as auth-context.tsx
    participant AuthApi as auth-api.ts
    participant ApiClient as api-client.ts
    participant Gateway as API Gateway (8080)
    participant AuthCtrl as AuthController.java (8083)
    participant AuthSvc as AuthService.java
    participant UserRepo as AuthUserRepository.java
    participant Encoder as BCryptPasswordEncoder
    participant LoginState as LoginStateService.java
    participant JwtSvc as JwtService.java
    participant SessionSvc as AuthSessionService.java
    participant SessionRepo as AuthSessionRepository.java
    participant AuthDB as PostgreSQL (auth_db:5432)

    User->>LoginPage: Enters email and password, clicks "Sign In"
    LoginPage->>LoginPage: Zod validation runs (loginSchema)
    LoginPage->>AuthContext: login({ email, password })
    AuthContext->>AuthApi: authApi.login({ email, password })
    AuthApi->>ApiClient: apiClient.post("/api/v1/auth/login", payload)
    ApiClient->>ApiClient: Request Interceptors (Content-Type: application/json)
    ApiClient->>Gateway: POST http://localhost:8080/api/v1/auth/login
    Gateway->>AuthCtrl: Forward to http://localhost:8083/api/v1/auth/login
    AuthCtrl->>AuthCtrl: Jakarta @Valid runs on LoginRequest
    AuthCtrl->>AuthSvc: authService.authenticate(request)
    AuthSvc->>UserRepo: findByEmail(normalizedEmail)
    UserRepo->>AuthDB: SELECT * FROM auth_user WHERE email = ?
    AuthDB-->>UserRepo: Return AuthUser entity
    AuthSvc->>AuthSvc: Verify !user.isDisabled() && !user.isLockedAt(now)
    AuthSvc->>Encoder: passwordEncoder.matches(rawPassword, passwordHash)
    Encoder-->>AuthSvc: true (Credentials valid)
    AuthSvc->>LoginState: loginStateService.recordSuccess(userId, now)
    LoginState->>UserRepo: resetFailedAttemptsAndUnlock()
    UserRepo->>AuthDB: UPDATE auth_user SET failed_login_attempts = 0, ...
    AuthSvc->>JwtSvc: jwtService.generateAccessToken(userId)
    JwtSvc-->>AuthSvc: Return signed JWT string (15m expiry)
    AuthSvc->>SessionSvc: authSessionService.createSession(userId)
    SessionSvc->>SessionRepo: save(new AuthSession(userId, tokenHash, ...))
    SessionRepo->>AuthDB: INSERT INTO auth_session (...)
    SessionSvc-->>AuthSvc: Return CreatedSession (refreshToken)
    AuthSvc-->>AuthCtrl: Return LoginResponse DTO
    AuthCtrl-->>Gateway: HTTP 200 OK + JSON { accessToken, refreshToken, tokenType, expiresIn }
    Gateway-->>ApiClient: HTTP 200 OK + JSON
    ApiClient-->>AuthApi: Return AxiosResponse.data
    AuthApi-->>AuthContext: Resolve Promise<LoginResponse>
    AuthContext->>ApiClient: setApiAuthTokens({ accessToken, refreshToken })
    Note over AuthContext,ApiClient: Stores tokens in sessionStorage & memory
    AuthContext->>AuthContext: Decode JWT via decodeJwt(accessToken) -> extract sub (userId)
    AuthContext->>AuthContext: setSession({ accessToken, refreshToken, user, expiresAt })
    AuthContext-->>LoginPage: Resolution complete
    LoginPage->>User: navigate("/") -> Dashboard renders
```

### 2.2 Technical Request Specification: Login

| Attribute | Specification | Source Citation |
|---|---|---|
| **HTTP Method** | `POST` | [AuthController.java:37](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/controller/AuthController.java#L37) |
| **Path (Gateway)** | `/api/v1/auth/login` | [application.yaml:34](file:///Users/tataji/Projects/FinFlow/FinFlow/services/api-gateway/src/main/resources/application.yaml#L34) |
| **Path (Service)** | `/api/v1/auth/login` | [AuthController.java:17, 37](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/controller/AuthController.java#L17) |
| **Headers** | `Content-Type: application/json` | [api-client.ts:70](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/lib/api-client.ts#L70) |
| **Request Body** | `{"email": "string", "password": "string"}` | [LoginRequest.java:1-8](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/dto/request/LoginRequest.java#L1-L8) |
| **Response Status** | `200 OK` | [AuthController.java:44](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/controller/AuthController.java#L44) |
| **Response Body** | `{"accessToken": "string", "refreshToken": "string", "tokenType": "Bearer", "expiresIn": 900}` | [LoginResponse.java:1-8](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/dto/response/LoginResponse.java#L1-L8) |
| **Auth Required** | None (`permitAll` in Spring Security) | [SecurityConfig.java:49](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/config/SecurityConfig.java#L49) |
| **Validation** | Frontend: Zod (`min(1)`, `email()`, `min(8)`). Backend: `@NotBlank`, `@Email`, `@Size(min = 8, max = 100)`. | [LoginRequest.java:5-8](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/dto/request/LoginRequest.java#L5-L8) |
| **Error Handling** | `401 Unauthorized` for bad credentials ([GlobalExceptionHandler.java:68](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/exception/GlobalExceptionHandler.java#L68)), `423 Locked` if account locked ([GlobalExceptionHandler.java:99](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/exception/GlobalExceptionHandler.java#L99)), `400 Bad Request` on invalid body. |

---

## 3. Payment Creation Flow (with Distributed Idempotency and Outbox)

### 3.1 Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User as User / Browser
    participant Form as CreatePaymentPage.tsx
    participant PaymentsApi as payments-api.ts
    participant ApiClient as api-client.ts
    participant Gateway as API Gateway (8080)
    participant PayCtrl as PaymentController.java (8087)
    participant PaySvc as PaymentService.java
    participant PayRepo as PaymentRepository.java
    participant OutboxRepo as OutboxEventRepository.java
    participant PayDB as PostgreSQL (payment_db:5433)
    participant OutboxPub as OutboxPublisher.java (@Scheduled)
    participant Kafka as Kafka (payment-events)

    User->>Form: Enters amount, currency, clicks "Submit Payment"
    Form->>Form: Generate crypto.randomUUID() as idempotencyKey
    Form->>PaymentsApi: paymentsApi.createPayment({ request, idempotencyKey, userId })
    PaymentsApi->>ApiClient: apiClient.post("/api/v1/payments", request, { headers })
    ApiClient->>ApiClient: Request Interceptors attach:
    Note over ApiClient: Authorization: Bearer <token><br/>User-Id: <userId><br/>Idempotency-Key: <key>
    ApiClient->>Gateway: POST http://localhost:8080/api/v1/payments
    Gateway->>PayCtrl: Forward to http://localhost:8087/api/v1/payments
    PayCtrl->>PayCtrl: Read headers @RequestHeader("User-Id"), @RequestHeader("Idempotency-Key")
    PayCtrl->>PayCtrl: Validate @Valid @RequestBody CreatePaymentRequest
    PayCtrl->>PaySvc: paymentService.createPayment(userId, idempotencyKey, request)
    Note over PaySvc,PayDB: Begin @Transactional Boundary
    PaySvc->>PayRepo: findByUserIdAndIdempotencyKey(userId, idempotencyKey)
    PayRepo->>PayDB: SELECT * FROM payment WHERE user_id = ? AND idempotency_key = ?
    alt Payment already exists (Idempotency Hit)
        PayDB-->>PayRepo: Return existing Payment
        PaySvc-->>PayCtrl: Return toResponse(existing)
    else Payment does not exist (Idempotency Miss)
        PayDB-->>PayRepo: Return Optional.empty()
        PaySvc->>PaySvc: Create Payment entity (status = PENDING)
        PaySvc->>PayRepo: paymentRepository.save(payment)
        PayRepo->>PayDB: INSERT INTO payment (...)
        PaySvc->>PaySvc: Construct PaymentCreatedEvent DTO & serialize JSON
        PaySvc->>OutboxRepo: outboxEventRepository.save(outboxEvent)
        OutboxRepo->>PayDB: INSERT INTO outbox_event (aggregate_type='PAYMENT', status='PENDING', ...)
        Note over PaySvc,PayDB: Commit @Transactional (Atomic Payment + Outbox)
        PaySvc-->>PayCtrl: Return PaymentResponse DTO
    end
    PayCtrl-->>Gateway: HTTP 200 OK + JSON PaymentResponse
    Gateway-->>ApiClient: HTTP 200 OK
    ApiClient-->>PaymentsApi: Return response.data
    PaymentsApi-->>Form: Return PaymentResponse
    Form->>Form: saveTrackedPayment(userId, payment) -> updates sessionStorage
    Form->>User: Navigate to /payments/{paymentId}

    Note over OutboxPub,Kafka: Asynchronous Outbox Relay (Every 5,000ms)
    OutboxPub->>PayDB: SELECT * FROM outbox_event WHERE status = 'PENDING' ORDER BY created_at ASC LIMIT 100
    OutboxPub->>Kafka: kafkaTemplate.send("payment-events", paymentId, payload)
    Kafka-->>OutboxPub: Broker acknowledgement (acks=all)
    OutboxPub->>PayDB: UPDATE outbox_event SET status = 'PUBLISHED', published_at = now WHERE id = ?
```

### 3.2 Technical Request Specification: Create Payment

| Attribute | Specification | Source Citation |
|---|---|---|
| **HTTP Method** | `POST` | [PaymentController.java:21](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java#L21) |
| **Path (Gateway)** | `/api/v1/payments` | [application.yaml:30](file:///Users/tataji/Projects/FinFlow/FinFlow/services/api-gateway/src/main/resources/application.yaml#L30) |
| **Path (Service)** | `/api/v1/payments` | [PaymentController.java:12, 21](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java#L12) |
| **Required Headers** | `User-Id: <UUID>`<br>`Idempotency-Key: <String>`<br>`Content-Type: application/json` | [PaymentController.java:23-24](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java#L23-L24) |
| **Optional Headers** | `Authorization: Bearer <token>` | [api-client.ts:80](file:///Users/tataji/Projects/FinFlow/FinFlow/frontend/src/lib/api-client.ts#L80) |
| **Request Body** | `{"amount": 1500.00, "currency": "USD", "description": "Invoice 104"}` | [CreatePaymentRequest.java:1-8](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/dto/request/CreatePaymentRequest.java#L1-L8) |
| **Response Status** | `200 OK` | [PaymentController.java:22](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java#L22) |
| **Response Body** | `{"paymentId": "<UUID>", "userId": "<UUID>", "amount": 1500.00, "currency": "USD", "status": "PENDING", "description": "...", "createdAt": "...", "updatedAt": "..."}` | [PaymentResponse.java:1-12](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/dto/response/PaymentResponse.java#L1-L12) |
| **Validation Rules** | `@NotNull @DecimalMin("0.01")` on amount; `@NotNull @Pattern(regexp = "[A-Za-z]{3}")` on currency; `@Size(max = 255)` on description. | [CreatePaymentRequest.java:11-20](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/dto/request/CreatePaymentRequest.java#L11-L20) |
| **Database Constraints** | Unique index on `(user_id, idempotency_key)`: constraint `uk_payment_user_idempotency_key`. | [001-create-payment-table.xml:53-56](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/resources/db/changelog/001-create-payment-table.xml#L53-L56) |
| **Concurrency Guard** | Catches `DataIntegrityViolationException` and falls back to `findByUserIdAndIdempotencyKey`. | [PaymentService.java:66-76](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L66-L76) |

---

## 4. Payment Retrieval Flow (with Redis Read-Through Caching)

### 4.1 Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User as User / Browser
    participant DetailsPage as PaymentDetailPage.tsx
    participant Query as TanStack useQuery
    participant PaymentsApi as payments-api.ts
    participant ApiClient as api-client.ts
    participant Gateway as API Gateway (8080)
    participant PayCtrl as PaymentController.java (8087)
    participant PaySvc as PaymentService.java
    participant Redis as Redis 7 (6379)
    participant PayRepo as PaymentRepository.java
    participant PayDB as PostgreSQL (payment_db:5433)

    User->>DetailsPage: Opens /payments/e3b0c442-...
    DetailsPage->>Query: useQuery(["payment", paymentId], () => ...)
    Query->>PaymentsApi: paymentsApi.getPayment({ paymentId, userId })
    PaymentsApi->>ApiClient: apiClient.get("/api/v1/payments/{paymentId}", { headers })
    ApiClient->>ApiClient: Injects User-Id: <userId> and Bearer token
    ApiClient->>Gateway: GET http://localhost:8080/api/v1/payments/{paymentId}
    Gateway->>PayCtrl: Forward to http://localhost:8087/api/v1/payments/{paymentId}
    PayCtrl->>PaySvc: paymentService.getPayment(userId, paymentId)
    PaySvc->>PaySvc: Construct cacheKey = "payment:" + userId + ":" + paymentId
    PaySvc->>Redis: redisService.getObject(cacheKey, PaymentResponse.class)
    alt Redis Cache HIT
        Redis-->>PaySvc: Return cached PaymentResponse JSON
        Note over PaySvc: System.out.println("Redis cache HIT: " + cacheKey)
    else Redis Cache MISS
        Redis-->>PaySvc: Return null
        Note over PaySvc: System.out.println("Redis cache MISS: " + cacheKey)
        PaySvc->>PayRepo: findById(paymentId)
        PayRepo->>PayDB: SELECT * FROM payment WHERE id = ?
        PayDB-->>PayRepo: Return Payment entity
        PaySvc->>PaySvc: Filter existing.getUserId().equals(userId) (Tenant check)
        PaySvc->>PaySvc: Map entity to PaymentResponse DTO
        PaySvc->>Redis: redisService.setObject(cacheKey, response, Duration.ofMinutes(10))
        Redis-->>PaySvc: Cache set OK (TTL = 600s)
    end
    PaySvc-->>PayCtrl: Return PaymentResponse
    PayCtrl-->>Gateway: HTTP 200 OK + JSON
    Gateway-->>ApiClient: HTTP 200 OK
    ApiClient-->>PaymentsApi: Return response.data
    PaymentsApi-->>Query: Return PaymentResponse
    Query-->>DetailsPage: Supply data to component, trigger rerender
```

### 4.2 Technical Request Specification: Get Payment by ID

| Attribute | Specification | Source Citation |
|---|---|---|
| **HTTP Method** | `GET` | [PaymentController.java:34](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java#L34) |
| **Path (Gateway)** | `/api/v1/payments/{paymentId}` | [application.yaml:30](file:///Users/tataji/Projects/FinFlow/FinFlow/services/api-gateway/src/main/resources/application.yaml#L30) |
| **Path (Service)** | `/api/v1/payments/{paymentId}` | [PaymentController.java:34](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java#L34) |
| **Required Headers** | `User-Id: <UUID>` | [PaymentController.java:36](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java#L36) |
| **Path Parameters** | `paymentId: UUID` | [PaymentController.java:37](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java#L37) |
| **Response Status** | `200 OK` on found, `404 Not Found` if missing or unowned | [PaymentService.java:158](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L158), [GlobalExceptionHandler.java:18](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/exception/GlobalExceptionHandler.java#L18) |
| **Response Body** | `{"paymentId": "<UUID>", "userId": "<UUID>", "amount": 1500.00, "currency": "USD", "status": "PENDING", "description": "...", "createdAt": "...", "updatedAt": "..."}` | [PaymentResponse.java:1-12](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/dto/response/PaymentResponse.java#L1-L12) |
| **Cache Key** | `"payment:" + userId + ":" + paymentId` | [PaymentService.java:130](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L130) |
| **Cache Expiration** | 10 Minutes (`Duration.ofMinutes(10)`) | [PaymentService.java:167](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L167) |
| **Tenant Isolation** | Evaluated via `.filter(existing -> existing.getUserId().equals(userId)).orElseThrow(PaymentNotFoundException::new)`. Returns 404 rather than 403 to prevent ID probing. | [PaymentService.java:156-158](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java#L156-L158) |

---

## 5. User Identity Introspection Flow

### 5.1 Technical Request Specification: Get Current User (`/me`)

| Attribute | Specification | Source Citation |
|---|---|---|
| **HTTP Method** | `GET` | [AuthController.java:47](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/controller/AuthController.java#L47) |
| **Path (Gateway)** | `/api/v1/auth/me` | [application.yaml:34](file:///Users/tataji/Projects/FinFlow/FinFlow/services/api-gateway/src/main/resources/application.yaml#L34) |
| **Path (Service)** | `/api/v1/auth/me` | [AuthController.java:47](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/controller/AuthController.java#L47) |
| **Required Headers** | `Authorization: Bearer <token>` | [JwtAuthenticationFilter.java:19-20](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/security/JwtAuthenticationFilter.java#L19-L20) |
| **Auth Processing** | `JwtAuthenticationFilter` intercepts request, verifies HMAC signature with `JwtService`, extracts `userId`, establishes `UsernamePasswordAuthenticationToken` in `SecurityContextHolder`. | [JwtAuthenticationFilter.java:52-84](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/security/JwtAuthenticationFilter.java#L52-L84) |
| **Response Status** | `200 OK` | [AuthController.java:53](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/controller/AuthController.java#L53) |
| **Response Body** | `{"userId": "<UUID>"}` | [AuthController.java:54](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/controller/AuthController.java#L54) |

---

## 6. Internal Service-to-Service Asynchronous Calls

Unlike the synchronous HTTP flows described above, `Payment Service` does **not** call downstream services over HTTP or REST. It publishes to the Kafka topic `payment-events` (3 partitions), and each consumer reads every event in its own group:

| Producer | Consumer | Consumer Group | Record Key | Dead Letter Topic | Serialization |
|---|---|---|---|---|---|
| `Payment Service` ([OutboxPublisher.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/messaging/OutboxPublisher.java)) | `Fraud Service` ([PaymentCreatedListener.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/messaging/PaymentCreatedListener.java)) | `fraud-service-group` | `paymentId` | `payment-events.fraud-service.DLT` | JSON string via Jackson `ObjectMapper` |
| `Payment Service` ([OutboxPublisher.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/messaging/OutboxPublisher.java)) | `Notification Service` ([PaymentEventConsumer.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/notification-service/src/main/java/com/finflow/notification/consumer/PaymentEventConsumer.java)) | `notification-service-group` | `paymentId` | `payment-events.notification-service.DLT` | JSON string via Jackson `ObjectMapper` |

Detailed message payload:
```json
{
  "eventId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "paymentId": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  "userId": "d290f1ee-6c54-4b01-90e6-d701748f0851",
  "amount": 1500.00,
  "currency": "USD",
  "occurredAt": "2026-10-11T12:00:00"
}
```
*Defined in [PaymentCreatedEvent.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/event/PaymentCreatedEvent.java) and [PaymentCreatedEvent.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/messaging/PaymentCreatedEvent.java).*
