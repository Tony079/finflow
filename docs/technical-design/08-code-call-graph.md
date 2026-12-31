# FinFlow — Class and Method Code-Level Call Graph

## 1. Overview

This document provides a method-by-method trace for every major execution flow across the FinFlow frontend and backend. Each call transition includes exact repository-relative file paths, line numbers, method signatures, argument types, and return values.

---

## 2. Call Graph 1: Frontend Startup and Route Resolution

```mermaid
flowchart TD
    A["index.html:10\n<script src='/src/main.tsx'>"] --> B["main.tsx:6\ncreateRoot(document.getElementById('root')!)"]
    B --> C["main.tsx:6-10\n.render(<StrictMode><App /></StrictMode>)"]
    C --> D["src/app/App.tsx:6-12\nApp()"]
    D --> E["src/app/providers.tsx:24-32\nAppProviders({ children })"]
    E --> F["src/lib/api-client.ts:45-64\ninitializeApiTokensFromStorage()"]
    F --> G["src/features/auth/context/auth-context.tsx:32-140\nAuthProvider()"]
    G --> H["src/app/router.tsx:30-106\nRouterProvider({ router })"]
    H --> I["src/features/auth/components/ProtectedRoute.tsx:1-25\nProtectedRoute()"]
    I --> J["src/components/layout/AppLayout.tsx:1-35\nAppLayout()"]
    J --> K["src/features/dashboard/pages/DashboardPage.tsx:1-120\nDashboardPage()"]
```

### Trace Table: Frontend Bootstrap
| Step | Calling Method / Location | Target Method / Location | Arguments | Return Value | Mechanism |
|---|---|---|---|---|---|
| 1 | `index.html:10` | `main.tsx:6` | `document.getElementById('root')` | `Root` | Browser Script Load |
| 2 | `main.tsx:6` | `createRoot.render()` | `<StrictMode><App /></StrictMode>` | `void` | React Concurrent Root Mount |
| 3 | `App.tsx:8` | `AppProviders()` | `{ children: <RouterProvider router={router} /> }` | `JSX.Element` | Component Composition |
| 4 | `providers.tsx:28` | `initializeApiTokensFromStorage()` | None | `{ accessToken, refreshToken, userId }` | Synchronous Local I/O |
| 5 | `router.tsx:30` | `createBrowserRouter()` | `RouteObject[]` | `Router` | Router Definition |
| 6 | `router.tsx:45` | `ProtectedRoute()` | `{ children: <AppLayout /> }` | `JSX.Element` | Auth Guard Evaluation |
| 7 | `AppLayout.tsx:15` | `<Outlet />` | None | Matched Route Element | Child Route Rendering |

---

## 3. Call Graph 2: User Login Flow

```mermaid
flowchart TD
    A["LoginPage.tsx:42\nhandleSubmit(onSubmit)"] --> B["auth-context.tsx:84\nlogin(credentials)"]
    B --> C["auth-api.ts:9\nauthApi.login(payload)"]
    C --> D["api-client.ts:66\napiClient.post('/api/v1/auth/login', payload)"]
    D --> E["Gateway: application.yaml:32\nRoute: /api/v1/auth/** -> :8083"]
    E --> F["AuthController.java:37\nlogin(@Valid @RequestBody LoginRequest)"]
    F --> G["AuthService.java:76\nauthenticate(LoginRequest)"]
    G --> H["AuthUserRepository.java\nfindByEmail(normalizedEmail)"]
    G --> I["BCryptPasswordEncoder.java\nmatches(rawPassword, hash)"]
    G --> J["LoginStateService.java:32\nrecordSuccess(userId, now)"]
    G --> K["JwtService.java:31\ngenerateAccessToken(userId)"]
    G --> L["AuthSessionService.java:35\ncreateSession(userId)"]
    L --> M["RefreshTokenService.java:23\ngenerateToken()"]
    L --> N["AuthSessionRepository.java\nsave(session)"]
```

### Trace Table: Authentication
| Step | Source Method | Target Method | Parameters | Returns |
|---|---|---|---|---|
| 1 | `LoginPage.tsx:42` | `auth-context.tsx:84` `login()` | `credentials: LoginRequest` | `Promise<void>` |
| 2 | `auth-context.tsx:85` | `auth-api.ts:9` `authApi.login()` | `credentials: LoginRequest` | `Promise<LoginResponse>` |
| 3 | `auth-api.ts:10` | `api-client.ts:66` `apiClient.post()` | `url: "/api/v1/auth/login", data` | `Promise<AxiosResponse<LoginResponse>>` |
| 4 | HTTP Client | `AuthController.java:37` `login()` | `LoginRequest request` | `ResponseEntity<LoginResponse>` |
| 5 | `AuthController.java:42` | `AuthService.java:76` `authenticate()` | `LoginRequest request` | `LoginResponse` |
| 6 | `AuthService.java:80` | `AuthUserRepository.java` `findByEmail()` | `String normalizedEmail` | `Optional<AuthUser>` |
| 7 | `AuthService.java:100` | `PasswordEncoder.java` `matches()` | `CharSequence raw, String hash` | `boolean` |
| 8 | `AuthService.java:109` | `LoginStateService.java:32` `recordSuccess()` | `UUID userId, LocalDateTime now` | `void` |
| 9 | `AuthService.java:112` | `JwtService.java:31` `generateAccessToken()` | `UUID userId` | `String` (JWT) |
| 10 | `AuthService.java:115` | `AuthSessionService.java:35` `createSession()` | `UUID userId` | `CreatedSession` |
| 11 | `AuthSessionService.java:40` | `RefreshTokenService.java:23` `generateToken()` | None | `String` (64-char hex) |
| 12 | `AuthSessionService.java:59` | `AuthSessionRepository.java` `save()` | `AuthSession session` | `AuthSession` |

---

## 4. Call Graph 3: Payment Creation with Distributed Idempotency and Outbox

```mermaid
flowchart TD
    A["CreatePaymentPage.tsx:58\nhandleSubmit()"] --> B["payments-api.ts:21\ncreatePayment({ request, idempotencyKey, userId })"]
    B --> C["api-client.ts:75\nRequest Interceptor: attaches Bearer & User-Id"]
    C --> D["Gateway: application.yaml:28\nRoute: /api/v1/payments/** -> :8087"]
    D --> E["PaymentController.java:21\ncreatePayment(userId, idempotencyKey, request)"]
    E --> F["PaymentService.java:43\ncreatePayment(userId, idempotencyKey, request)"]
    F --> G["PaymentRepository.java\nfindByUserIdAndIdempotencyKey(userId, key)"]
    G -- "Miss" --> H["PaymentService.java:79\ncreateNewPayment(userId, key, request)"]
    H --> I["Payment.java:50\nPayment.create(...)"]
    H --> J["PaymentRepository.java\nsave(payment)"]
    H --> K["PaymentService.java:173\ncreatePaymentCreatedOutboxEvent(payment, now)"]
    K --> L["ObjectMapper.java\nwriteValueAsString(event)"]
    K --> M["OutboxEventRepository.java\nsave(outboxEvent)"]
    G -- "Hit" --> N["PaymentService.java:111\ntoResponse(existing)"]
```

### Trace Table: Payment Creation
| Step | Source Method | Target Method | Parameters | Returns |
|---|---|---|---|---|
| 1 | `CreatePaymentPage.tsx:58` | `payments-api.ts:21` `createPayment()` | `CreatePaymentParams` | `Promise<PaymentResponse>` |
| 2 | `payments-api.ts:30` | `api-client.ts:66` `apiClient.post()` | `"/api/v1/payments", request, headers` | `Promise<AxiosResponse<PaymentResponse>>` |
| 3 | HTTP Client | `PaymentController.java:21` `createPayment()` | `UUID userId, String idempotencyKey, CreatePaymentRequest request` | `PaymentResponse` |
| 4 | `PaymentController.java:27` | `PaymentService.java:43` `createPayment()` | `UUID userId, String idempotencyKey, CreatePaymentRequest request` | `PaymentResponse` |
| 5 | `PaymentService.java:49` | `PaymentRepository.java` `findByUserIdAndIdempotencyKey()` | `UUID userId, String idempotencyKey` | `Optional<Payment>` |
| 6 | `PaymentService.java:61` | `PaymentService.java:79` `createNewPayment()` | `UUID userId, String idempotencyKey, CreatePaymentRequest request` | `PaymentResponse` |
| 7 | `PaymentService.java:101` | `PaymentRepository.java` `save()` | `Payment payment` | `Payment` |
| 8 | `PaymentService.java:103` | `PaymentService.java:173` `createPaymentCreatedOutboxEvent()` | `Payment payment, LocalDateTime now` | `void` |
| 9 | `PaymentService.java:192` | `ObjectMapper.java` `writeValueAsString()` | `Object value` | `String` (JSON) |
| 10 | `PaymentService.java:203` | `OutboxEventRepository.java` `save()` | `OutboxEvent outboxEvent` | `OutboxEvent` |

---

## 5. Call Graph 4: Payment Retrieval with Redis Caching

```mermaid
flowchart TD
    A["PaymentDetailPage.tsx:32\nuseQuery(...)"] --> B["payments-api.ts:41\ngetPayment({ paymentId, userId })"]
    B --> C["PaymentController.java:34\ngetPayment(userId, paymentId)"]
    C --> D["PaymentService.java:125\ngetPayment(userId, paymentId)"]
    D --> E["RedisService.java:29\ngetObject('payment:' + userId + ':' + paymentId, PaymentResponse.class)"]
    E -- "Hit" --> F["Return cached PaymentResponse"]
    E -- "Miss" --> G["PaymentRepository.java\nfindById(paymentId)"]
    G --> H["Optional.filter(existing -> existing.getUserId().equals(userId))"]
    H --> I["RedisService.java:48\nsetObject(cacheKey, response, Duration.ofMinutes(10))"]
    I --> J["Return fresh PaymentResponse"]
```

### Trace Table: Payment Retrieval
| Step | Source Method | Target Method | Parameters | Returns |
|---|---|---|---|---|
| 1 | `PaymentDetailPage.tsx:32` | `payments-api.ts:41` `getPayment()` | `{ paymentId, userId }` | `Promise<PaymentResponse>` |
| 2 | HTTP Client | `PaymentController.java:34` `getPayment()` | `UUID userId, UUID paymentId` | `PaymentResponse` |
| 3 | `PaymentController.java:39` | `PaymentService.java:125` `getPayment()` | `UUID userId, UUID paymentId` | `PaymentResponse` |
| 4 | `PaymentService.java:135` | `RedisService.java:29` `getObject()` | `String key, Class<T> targetClass` | `PaymentResponse` (or null) |
| 5 | `PaymentService.java:154` | `PaymentRepository.java` `findById()` | `UUID paymentId` | `Optional<Payment>` |
| 6 | `PaymentService.java:164` | `RedisService.java:48` `setObject()` | `String key, Object value, Duration ttl` | `void` |

---

## 6. Call Graph 5: Asynchronous Outbox Publishing and Fraud Ingestion

```mermaid
flowchart TD
    A["OutboxPublisher.java:37\n@Scheduled publishPendingEvents()"] --> B["OutboxEventRepository.java\nfindTop100ByStatusOrderByCreatedAtAsc(PENDING)"]
    B --> C["KafkaTemplate.java\nsend(topic, paymentId, payload)"]
    C --> D["Broker acknowledgement\nget(10, TimeUnit.SECONDS)"]
    D --> E["OutboxEvent.java:64\nevent.markPublished(now)"]
    C -. "Kafka record" .-> F["PaymentCreatedListener.java:37\n@KafkaListener consume(payload)"]
    F --> G["ObjectMapper.java\nreadValue(payload, PaymentCreatedEvent.class)"]
    F --> S["PaymentScreeningService.java:29\n@Transactional screen(event)"]
    S --> H["InboxService.java:20\ncreateInboxEvent(eventId, type, aggregate, paymentId)"]
    H --> I["InboxEventRepository.java:41\ninsertIfNotExists(...) [ON CONFLICT DO NOTHING]"]
    I -- "Returned 0" --> J["Duplicate: return false -> Short-circuit"]
    I -- "Returned 1" --> K["InboxService.java:48\nmarkProcessing(eventId)"]
    K --> L["FraudDetectionService.java:30\nprocess(event)"]
    L --> M["FraudResultRepository.java\nsave(fraudResult)"]
    L --> N["InboxService.java:59\nmarkCompleted(eventId)"]
```

### Trace Table: Asynchronous Event Processing
| Step | Source Method | Target Method | Parameters | Returns |
|---|---|---|---|---|
| 1 | Spring Scheduler | `OutboxPublisher.java:37` `publishPendingEvents()` | None | `void` |
| 2 | `OutboxPublisher.java:41` | `OutboxEventRepository.java` `findTop100ByStatusOrderByCreatedAtAsc()` | `OutboxStatus.PENDING` | `List<OutboxEvent>` |
| 3 | `OutboxPublisher.java:47` | `KafkaTemplate.java` `send()` | `topic, paymentId, payload` | `CompletableFuture<SendResult>` |
| 4 | `OutboxPublisher.java:53` | `OutboxEvent.java` `markPublished()` | `LocalDateTime now` | `void` |
| 5 | Spring Kafka Container | `PaymentCreatedListener.java:37` `consume()` | `byte[] payload` | `void` |
| 6 | `PaymentCreatedListener.java:48` | `PaymentScreeningService.java:29` `screen()` | `PaymentCreatedEvent event` | `boolean` |
| 7 | `PaymentScreeningService.java:31` | `InboxService.java:20` `createInboxEvent()` | `UUID eventId, String type, String aggregate, UUID paymentId` | `boolean` |
| 8 | `InboxService.java:27` | `InboxEventRepository.java:41` `insertIfNotExists()` | `UUID id, UUID eventId, ...` | `int` (affected rows) |
| 9 | `PaymentScreeningService.java:42` | `InboxService.java:48` `markProcessing()` | `UUID eventId` | `void` |
| 10 | `PaymentScreeningService.java:44` | `FraudDetectionService.java:30` `process()` | `PaymentCreatedEvent event` | `void` |
| 11 | `FraudDetectionService.java:52` | `FraudResultRepository.java` `save()` | `FraudResult fraudResult` | `FraudResult` |
| 12 | `PaymentScreeningService.java:46` | `InboxService.java:59` `markCompleted()` | `UUID eventId` | `void` |
