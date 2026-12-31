# FinFlow — Backend Technical Design Document

## 1. Executive Summary

The FinFlow backend is composed of four decoupled Maven modules built on **Java 21** and **Spring Boot 3.5.16**:
1. `services/api-gateway`: Non-blocking reverse proxy and CORS gatekeeper using Spring Cloud Gateway Server WebFlux.
2. `services/auth-service`: Authentication, user registration, JWT generation, and session lifecycle management backed by PostgreSQL (`auth_db`).
3. `services/payment-service`: Transaction processing engine enforcing idempotent payment writes, Transactional Outbox event generation, and Redis read-through caching backed by PostgreSQL (`payment_db`) and Redis 7.
4. `services/fraud-service`: Asynchronous event-driven fraud assessment worker featuring an Idempotent Inbox consumer and threshold rule evaluation backed by PostgreSQL (`fraud_db`).

---

## 2. Module 1: `api-gateway`

### 2.1 Class: `ApiGatewayApplication`
- **File**: [services/api-gateway/src/main/java/com/finflow/apigateway/ApiGatewayApplication.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/api-gateway/src/main/java/com/finflow/apigateway/ApiGatewayApplication.java)
- **Annotations**:
  - `@SpringBootApplication`: Triggers Spring Boot auto-configuration, component scanning across `com.finflow.apigateway`, and configuration property binding.
- **Methods**:
  - `public static void main(String[] args)`: Launches the non-blocking Netty-based reactive server on port 8080.
- **Dependencies**: Uses `spring-cloud-starter-gateway-server-webflux`.

### 2.2 Configuration: `application.yaml`
- **File**: [services/api-gateway/src/main/resources/application.yaml](file:///Users/tataji/Projects/FinFlow/FinFlow/services/api-gateway/src/main/resources/application.yaml)
- **Server Port**: `8080`
- **CORS Configuration** (Lines 7-23):
  - `allowedOrigins`: `http://localhost:5173`, `http://localhost:3000`, `http://127.0.0.1:5173`, `http://127.0.0.1:3000`.
  - `allowedMethods`: `GET`, `POST`, `PUT`, `DELETE`, `OPTIONS`.
  - `allowedHeaders`: `*`.
  - `allowCredentials`: `true`.
  - `maxAge`: `3600` seconds.
- **Routes Configuration** (Lines 24-35):
  - `payment-service`: Predicate `Path=/api/v1/payments/**` $\to$ Forward to `http://localhost:8087`.
  - `auth-service`: Predicate `Path=/api/v1/auth/**` $\to$ Forward to `http://localhost:8083`.
- **Architectural Observations**:
  - The API Gateway does **not** configure any authentication filter. It operates purely as a reverse proxy, passing incoming headers (including `Authorization`, `User-Id`, and `Idempotency-Key`) transparently downstream.

---

## 3. Module 2: `auth-service`

### 3.1 Class: `AuthController`
- **File**: [services/auth-service/src/main/java/com/finflow/auth/controller/AuthController.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/controller/AuthController.java)
- **Package**: `com.finflow.auth.controller`
- **Annotations**:
  - `@RestController`: Marks the class as a Spring MVC controller where handler methods return serialized response bodies.
  - `@RequestMapping("/api/v1/auth")`: Maps base endpoint path.
- **Dependencies (Constructor Injected)**:
  - `AuthService authService`
- **Methods**:
  - `public ResponseEntity<RegisterResponse> register(@Valid @RequestBody RegisterRequest request)`:
    - Path: `POST /api/v1/auth/register`
    - Validates request body, calls `authService.register(request)`.
    - Returns: `ResponseEntity.status(HttpStatus.CREATED).body(response)` (HTTP 201).
  - `public ResponseEntity<LoginResponse> login(@Valid @RequestBody LoginRequest request)`:
    - Path: `POST /api/v1/auth/login`
    - Validates request body, calls `authService.authenticate(request)`.
    - Returns: `ResponseEntity.ok(response)` (HTTP 200).
  - `public ResponseEntity<Map<String, UUID>> me(Authentication authentication)`:
    - Path: `GET /api/v1/auth/me`
    - Extracts `UUID userId = (UUID) authentication.getPrincipal()`.
    - Returns: `ResponseEntity.ok(Map.of("userId", userId))` (HTTP 200).

### 3.2 Class: `AuthService`
- **File**: [services/auth-service/src/main/java/com/finflow/auth/service/AuthService.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/service/AuthService.java)
- **Package**: `com.finflow.auth.service`
- **Annotations**: `@Service`
- **Dependencies (Constructor Injected)**:
  - `AuthUserRepository authUserRepository`
  - `PasswordEncoder passwordEncoder` (BCrypt)
  - `LoginStateService loginStateService`
  - `JwtService jwtService`
  - `AuthSessionService authSessionService`
- **Methods**:
  - `public RegisterResponse register(RegisterRequest request)`:
    - Transaction Boundary: `@Transactional` (Lines 45-74).
    - Logic: Normalizes email $\to$ Checks `authUserRepository.existsByEmail` $\to$ Encodes password via `passwordEncoder.encode()` $\to$ Creates `AuthUser` entity $\to$ Saves to DB $\to$ Returns `RegisterResponse`.
    - Throws: `EmailAlreadyExistsException` if email exists.
  - `public LoginResponse authenticate(LoginRequest request)`:
    - Transaction Boundary: Implicit per repository call (No class-level `@Transactional` to ensure failed attempts are committed even when exceptions are thrown).
    - Logic:
      1. Normalizes email and finds user: `authUserRepository.findByEmail(normalizedEmail).orElseThrow(InvalidCredentialsException::new)`.
      2. If `user.isDisabled()`, throws `AccountDisabledException`.
      3. If `user.isLockedAt(now)`, throws `AccountLockedException(user.getAccountLockedUntil())`.
      4. If `user.hasExpiredLockAt(now)`, calls `loginStateService.clearExpiredLock(user.getId())`.
      5. Matches password: `passwordEncoder.matches(request.password(), user.getPasswordHash())`.
         - If false: Calls `loginStateService.recordFailure(user.getId(), now)` and throws `InvalidCredentialsException`.
         - If true: Calls `loginStateService.recordSuccess(user.getId(), now)`.
      6. Generates JWT: `jwtService.generateAccessToken(user.getId())`.
      7. Creates session: `authSessionService.createSession(user.getId())`.
      8. Returns `LoginResponse(accessToken, session.refreshToken(), "Bearer", jwtService.getAccessTokenExpirationSeconds())`.

### 3.3 Class: `LoginStateService`
- **File**: [services/auth-service/src/main/java/com/finflow/auth/service/LoginStateService.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/service/LoginStateService.java)
- **Constants**:
  - `MAX_FAILED_ATTEMPTS = 5`
  - `LOCK_DURATION_MINUTES = 15`
- **Methods**:
  - `@Transactional public void recordFailure(UUID userId, LocalDateTime now)`: Increments failed login count. If count $\ge 5$, sets status to `LOCKED` and `account_locked_until = now + 15m`.
  - `@Transactional public void recordSuccess(UUID userId, LocalDateTime now)`: Resets `failed_login_attempts = 0`, clears `account_locked_until`, updates `last_login_at = now`.
  - `@Transactional public void clearExpiredLock(UUID userId)`: Resets lock when `account_locked_until` has elapsed.

### 3.4 Class: `JwtService`
- **File**: [services/auth-service/src/main/java/com/finflow/auth/security/JwtService.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/security/JwtService.java)
- **Annotations**: `@Service`
- **Configuration**: Uses `JwtProperties` (`secret`, `accessTokenExpiration` = 15m).
- **Methods**:
  - `public String generateAccessToken(UUID userId)`: Builds HMAC-SHA256 signed JWT with `subject(userId.toString())`, `issuedAt(now)`, `expiration(now + 15m)`.
  - `public UUID extractUserId(String token)`: Parses claims using secret key and converts `claims.getSubject()` to `UUID`.
  - `public boolean isTokenValid(String token)`: Validates JWT signature and expiration, catching `JwtException`.

### 3.5 Class: `JwtAuthenticationFilter`
- **File**: [services/auth-service/src/main/java/com/finflow/auth/security/JwtAuthenticationFilter.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/security/JwtAuthenticationFilter.java)
- **Extends**: `OncePerRequestFilter`
- **Logic**:
  - `shouldNotFilter()`: Skips `/api/v1/auth/login` and `/api/v1/auth/register`.
  - `doFilterInternal()`: Parses `Authorization: Bearer <token>`. Validates via `jwtService.isTokenValid(token)`. Extracts `userId`, creates `UsernamePasswordAuthenticationToken(userId, null, List.of())`, and populates `SecurityContextHolder.getContext().setAuthentication(...)`.

### 3.6 Class: `AuthSessionService`
- **File**: [services/auth-service/src/main/java/com/finflow/auth/service/AuthSessionService.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/auth-service/src/main/java/com/finflow/auth/service/AuthSessionService.java)
- **Methods**:
  - `@Transactional public CreatedSession createSession(UUID userId)`: Generates raw 32-byte secure random token via `RefreshTokenService`, computes SHA-256 hash, creates `AuthSession` with unique `tokenFamilyId` and 30-day expiration, and saves to `AuthSessionRepository`.
  - `@Transactional public RotatedSession rotateSession(String rawRefreshToken)`: Looks up session by token hash. Verifies active state. Creates replacement session in the same token family, marks old session revoked, and returns new raw token. *(Note: Dead code—not exposed by any controller endpoint).*

---

## 4. Module 3: `payment-service`

### 4.1 Class: `PaymentController`
- **File**: [services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/controller/PaymentController.java)
- **Package**: `com.finflow.payment.controller`
- **Annotations**: `@RestController`, `@RequestMapping("/api/v1/payments")`
- **Dependencies**: `PaymentService paymentService`
- **Methods**:
  - `public PaymentResponse createPayment(@RequestHeader("User-Id") UUID userId, @RequestHeader("Idempotency-Key") String idempotencyKey, @Valid @RequestBody CreatePaymentRequest request)`:
    - Path: `POST /api/v1/payments`
    - Delegates to `paymentService.createPayment(userId, idempotencyKey, request)`.
  - `public PaymentResponse getPayment(@RequestHeader("User-Id") UUID userId, @PathVariable UUID paymentId)`:
    - Path: `GET /api/v1/payments/{paymentId}`
    - Delegates to `paymentService.getPayment(userId, paymentId)`.

### 4.2 Class: `PaymentService`
- **File**: [services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/PaymentService.java)
- **Package**: `com.finflow.payment.service`
- **Dependencies (Constructor Injected)**:
  - `PaymentRepository paymentRepository`
  - `OutboxEventRepository outboxEventRepository`
  - `ObjectMapper objectMapper`
  - `RedisService redisService`
- **Methods**:
  - `@Transactional public PaymentResponse createPayment(UUID userId, String idempotencyKey, CreatePaymentRequest request)`:
    - Lines 43-77.
    - Step 1: Queries `paymentRepository.findByUserIdAndIdempotencyKey(userId, idempotencyKey)`. If found, returns existing response immediately (idempotent replay).
    - Step 2: If not found, calls `createNewPayment(userId, idempotencyKey, request)`.
    - Step 3: Inside `createNewPayment`:
      - Normalizes currency to uppercase.
      - Instantiates `Payment` entity with status `PaymentStatus.PENDING`.
      - Persists `Payment` via `paymentRepository.save(payment)`.
      - Calls `createPaymentCreatedOutboxEvent(savedPayment, now)`:
        - Creates `PaymentCreatedEvent` DTO.
        - Serializes DTO to JSON using `objectMapper.writeValueAsString(event)`.
        - Creates `OutboxEvent` entity (`aggregateType = "PAYMENT"`, `eventType = "PaymentCreated"`, `status = OutboxStatus.PENDING`).
        - Persists `OutboxEvent` via `outboxEventRepository.save(outboxEvent)`.
    - Step 4: If a concurrent request executes simultaneously and throws `DataIntegrityViolationException`, catches it and safely retrieves the concurrently committed record.
  - `@Transactional(readOnly = true) public PaymentResponse getPayment(UUID userId, UUID paymentId)`:
    - Lines 125-171.
    - Step 1: Builds key `cacheKey = "payment:" + userId + ":" + paymentId`.
    - Step 2: Queries Redis via `redisService.getObject(cacheKey, PaymentResponse.class)`. If cache hit, returns cached object immediately.
    - Step 3: On cache miss, queries PostgreSQL via `paymentRepository.findById(paymentId)`. Filters by `existing.getUserId().equals(userId)` for tenant verification. Throws `PaymentNotFoundException` if not found or unauthorized.
    - Step 4: Stores response in Redis for 10 minutes (`Duration.ofMinutes(10)`). Returns response.

### 4.3 Class: `OutboxPublisher`
- **File**: [services/payment-service/src/main/java/com/finflow/payment/messaging/OutboxPublisher.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/messaging/OutboxPublisher.java)
- **Package**: `com.finflow.payment.messaging`
- **Annotations**: `@Component`
- **Dependencies**: `OutboxEventRepository outboxEventRepository`, `KafkaTemplate<String, String> kafkaTemplate`, `String topic`
- **Methods**:
  - `@Scheduled(fixedDelayString = "${outbox.publisher.fixed-delay:5000}") @Transactional public void publishPendingEvents()`:
    - Lines 35-64.
    - Queries `outboxEventRepository.findTop100ByStatusOrderByCreatedAtAsc(OutboxStatus.PENDING)`.
    - Iterates over pending events:
      - Sends via `kafkaTemplate.send(topic, event.getAggregateId().toString(), event.getPayload())`, so the record key is the payment ID.
      - Awaits the broker acknowledgement synchronously: `.get(10, TimeUnit.SECONDS)`.
      - On success, marks event published: `event.markPublished(LocalDateTime.now())`.
      - On failure or timeout, logs error to `System.err` and leaves the event `PENDING` for the next run. At end of method, Spring commits transaction, updating all marked events in DB.

### 4.4 Class: `RedisService`
- **File**: [services/payment-service/src/main/java/com/finflow/payment/service/RedisService.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/payment-service/src/main/java/com/finflow/payment/service/RedisService.java)
- **Dependencies**: `RedisTemplate<String, Object> redisTemplate`, `ObjectMapper objectMapper`
- **Methods**:
  - `public <T> T getObject(String key, Class<T> targetClass)`: Reads raw string from Redis and deserializes using Jackson.
  - `public void setObject(String key, Object value, Duration ttl)`: Serializes object to JSON string and writes to Redis with `ttl`.
  - `public void delete(String key)`: Removes key from Redis.

---

## 5. Module 4: `fraud-service`

### 5.1 Class: `PaymentCreatedListener`
- **File**: [services/fraud-service/src/main/java/com/finflow/fraud/messaging/PaymentCreatedListener.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/messaging/PaymentCreatedListener.java)
- **Package**: `com.finflow.fraud.messaging`
- **Annotations**: `@Component`
- **Dependencies**: `ObjectMapper objectMapper`, `Validator validator`, `PaymentScreeningService paymentScreeningService`
- **Methods**:
  - `@KafkaListener(topics = "${app.kafka.topics.payment-events}") public void consume(@Payload(required = false) byte[] payload)`:
    - Lines 37-49 (`consume` delegates to `handle`, which the dead letter replay also uses).
    - Deserializes the JSON bytes to `PaymentCreatedEvent` and validates it. Unreadable or invalid messages throw `InvalidEventException`, which goes to the dead letter topic without retries.
    - Calls `paymentScreeningService.screen(event)`. The offset is committed only after `consume` returns.
- **Error handling**: `KafkaConsumerConfig` retries other failures with exponential backoff, then publishes to `payment-events.fraud-service.DLT`.

### 5.2 Class: `PaymentScreeningService`
- **File**: [services/fraud-service/src/main/java/com/finflow/fraud/service/PaymentScreeningService.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/service/PaymentScreeningService.java)
- **Annotations**: `@Service`
- **Dependencies**: `InboxService inboxService`, `FraudDetectionService fraudDetectionService`
- **Methods**:
  - `@Transactional public boolean screen(PaymentCreatedEvent event)`: runs all four steps in one transaction, so a failed screening also rolls back the inbox row and can be retried.
    - Step 1: Calls `inboxService.createInboxEvent(event.eventId(), "PaymentCreated", "Payment", event.paymentId())`.
      - If returns `false` (duplicate event), skips processing immediately (`return;`).
    - Step 2: Calls `inboxService.markProcessing(event.eventId())`.
    - Step 3: Calls `fraudDetectionService.process(event)`.
    - Step 4: Calls `inboxService.markCompleted(event.eventId())`.

### 5.3 Class: `InboxService`
- **File**: [services/fraud-service/src/main/java/com/finflow/fraud/service/InboxService.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/service/InboxService.java)
- **Annotations**: `@Service`, `@RequiredArgsConstructor`
- **Dependencies**: `InboxEventRepository inboxEventRepository`
- **Methods**:
  - `@Transactional public boolean createInboxEvent(UUID eventId, String eventType, String aggregateType, UUID aggregateId)`:
    - Calls native SQL: `inboxEventRepository.insertIfNotExists(UUID.randomUUID(), eventId, eventType, aggregateType, aggregateId)`.
    - If affected rows == 0, prints `"Duplicate event ignored: " + eventId` and returns `false`.
    - Otherwise returns `true`.
  - `@Transactional public void markProcessing(UUID eventId)`: Finds inbox entity by `eventId` and updates status to `InboxStatus.PROCESSING`.
  - `@Transactional public void markCompleted(UUID eventId)`: Updates status to `InboxStatus.COMPLETED` and sets `processedAt = LocalDateTime.now()`.
  - `@Transactional public void markFailed(UUID eventId)`: Updates status to `InboxStatus.FAILED`.

### 5.4 Class: `FraudDetectionService`
- **File**: [services/fraud-service/src/main/java/com/finflow/fraud/service/FraudDetectionService.java](file:///Users/tataji/Projects/FinFlow/FinFlow/services/fraud-service/src/main/java/com/finflow/fraud/service/FraudDetectionService.java)
- **Threshold Constants**:
  - `REVIEW_THRESHOLD = new BigDecimal("100000")` ($100k)
  - `REJECT_THRESHOLD = new BigDecimal("1000000")` ($1M)
- **Methods**:
  - `@Transactional public void process(PaymentCreatedEvent event)`:
    - Guard: If `fraudResultRepository.existsByEventId(event.eventId())`, returns immediately.
    - Evaluates amount:
      - Amount $\ge 1,000,000 \to$ Risk Score: 100, Decision: `FraudDecision.REJECTED`.
      - Amount $\ge 100,000 \to$ Risk Score: 60, Decision: `FraudDecision.REVIEW`.
      - Amount $< 100,000 \to$ Risk Score: 10, Decision: `FraudDecision.APPROVED`.
    - Saves `FraudResult(event.eventId(), event.paymentId(), riskScore, decision, reason)` via `fraudResultRepository.save(...)`.
