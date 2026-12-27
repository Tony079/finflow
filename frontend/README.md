# FinFlow — Frontend Web Application

Modern digital payments and financial operations dashboard engineered to interface with the FinFlow Java Spring Boot microservices ecosystem via the Spring Cloud API Gateway.

---

## 1. Prerequisites

- **Node.js**: v20+ (tested on Node v25.2.1)
- **npm**: v10+ (tested on npm 11.6.2)
- **API Gateway**: Spring Cloud Gateway running on port `8080` (or configured via `.env`)

---

## 2. Installation Instructions

Navigate to the `frontend/` directory and install dependencies:

```bash
cd frontend
npm install
```

---

## 3. Environment Variables

Create `.env` by copying the provided example:

```bash
cp .env.example .env
```

| Variable | Default Value | Description |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | `http://localhost:8080` | URL of the Spring Cloud API Gateway. All client requests route through this gateway. |

---

## 4. Running the React Application

### Development Mode
```bash
npm run dev
```
Starts the Vite development server at `http://localhost:5173`.
Includes local proxy forwarding for `/api` requests to `http://localhost:8080`.

### Production Build & Preview
```bash
npm run build
npm run preview
```
Type checks via `tsc -b` and produces optimized, chunk-split production assets in `dist/`.

---

## 5. Verified Backend API Contracts

All browser requests route through the **Spring Cloud API Gateway (`:8080`)**:

| Method | Endpoint | Downstream Target | Request Body / Headers | Response Body |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login` | `auth-service` (`:8083`) | Body: `{ email, password }` | `{ accessToken, refreshToken, tokenType: "Bearer", expiresIn: 900 }` |
| `POST` | `/api/v1/auth/register` | `auth-service` (`:8083`) | Body: `{ email, password }` | `{ userId, email, status: "ACTIVE", emailVerified, createdAt }` |
| `GET` | `/api/v1/auth/me` | `auth-service` (`:8083`) | Header: `Authorization: Bearer <token>` | `{ userId: "<UUID>" }` |
| `POST` | `/api/v1/payments` | `payment-service` (`:8081`) | Headers: `User-Id: <UUID>`, `Idempotency-Key: <string>`<br/>Body: `{ amount, currency, description }` | `{ paymentId, userId, amount, currency, status: "PENDING", description, createdAt, updatedAt }` |
| `GET` | `/api/v1/payments/{paymentId}` | `payment-service` (`:8081`) | Header: `User-Id: <UUID>` | `{ paymentId, userId, amount, currency, status, description, createdAt, updatedAt }` |

---

## 6. Known Backend API Gaps & Handling Strategy

1. **Payment Collection / List Endpoint (`GET /api/v1/payments`)**:
   - *Status*: Not currently implemented in `PaymentController.java`.
   - *Frontend Handling*: The frontend client session maintains an active transaction ledger scoped to the authenticated user ID and allows live UUID lookups via `GET /api/v1/payments/{id}`. This is transparently communicated to the user with an architectural banner.
2. **Refresh Token & Logout Endpoints**:
   - *Status*: `LoginResponse` returns a `refreshToken` and `RefreshTokenRequest` DTO exists, but `AuthController.java` exposes neither `/refresh` nor `/logout`.
   - *Frontend Handling*: The client clears in-memory and transient session tokens on sign-out and automatically redirects on 401 token expiration (15-minute standard lifecycle) without creating redirect loops.
3. **Fraud Service REST Endpoint**:
   - *Status*: `fraud-service` is an asynchronous event-driven consumer listening to RabbitMQ queue `payment.created`. It has no REST controller and persists directly to `fraud_db`.
   - *Frontend Handling*: The Payment Details view visualizes the asynchronous pipeline (Outbox &rarr; RabbitMQ &rarr; Inbox deduplication &rarr; Risk scoring) rather than falsifying synchronous data.

---

## 7. Running Tests & Quality Verification

```bash
# Run unit and integration tests (Vitest)
npm test

# Run strict linter (Oxlint)
npm run lint

# Run TypeScript type check and production bundling
npm run build
```

---

## 8. Technology Stack

- **Framework**: React 19 + TypeScript (Strict mode)
- **Build Tool**: Vite 8
- **Styling**: Tailwind CSS v4
- **Routing**: React Router v7 with route code splitting
- **Server State**: TanStack Query v5 (indiscriminate payment retries disabled)
- **HTTP Client**: Centralized Axios with Bearer and User-Id interceptors
- **Forms**: React Hook Form + Zod schema validation
- **Icons**: Lucide React
- **Charts**: Recharts
- **Testing**: Vitest + React Testing Library + jsdom
