/**
 * Exact TypeScript definitions matching FinFlow Java Spring Boot Microservice DTOs
 */

// ---------------------- Auth Service Types ----------------------

export interface LoginRequest {
  email: string
  password: string
}

export interface LoginResponse {
  accessToken: string
  refreshToken: string
  tokenType: string
  expiresIn: number // seconds
}

export interface RegisterRequest {
  email: string
  password: string
}

export type UserStatus = 'ACTIVE' | 'DISABLED' | 'LOCKED'

export interface RegisterResponse {
  userId: string
  email: string
  status: UserStatus
  emailVerified: boolean
  createdAt: string
}

export interface UserMeResponse {
  userId: string
}

// ---------------------- Payment Service Types ----------------------

export type PaymentStatus = 'PENDING' | 'PROCESSING' | 'SUCCESS' | 'FAILED'

export interface CreatePaymentRequest {
  amount: number
  currency: string
  description?: string
}

export interface PaymentResponse {
  paymentId: string
  userId: string
  amount: number
  currency: string
  status: PaymentStatus
  description: string | null
  createdAt: string
  updatedAt: string | null
}

// ---------------------- Fraud Service Types ----------------------
// Note: Fraud service processes asynchronously via RabbitMQ and persists to fraud_db.
// No REST endpoint is exposed by fraud-service in the current architecture.
export type FraudDecision = 'APPROVED' | 'REVIEW' | 'REJECTED'

export interface FraudEvaluationInfo {
  eventId: string
  paymentId: string
  riskScore: number
  decision: FraudDecision
  reason: string
}

// ---------------------- Error Response Types ----------------------

export interface ApiErrorResponse {
  timestamp: string
  status: number
  error: string
  message: string
  path: string
  validationErrors?: Record<string, string>
}

// ---------------------- Session & Auth Context ----------------------

export interface DecodedTokenPayload {
  sub: string // userId (UUID)
  iat?: number
  exp?: number
  [key: string]: unknown
}

export interface AuthSessionState {
  accessToken: string | null
  refreshToken: string | null
  userId: string | null
  expiresAt: number | null // epoch ms
  isAuthenticated: boolean
}
