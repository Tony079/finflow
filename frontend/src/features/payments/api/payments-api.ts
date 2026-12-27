import { apiClient } from '../../../lib/api-client'
import type { CreatePaymentRequest, PaymentResponse } from '../../../types/api'

export interface CreatePaymentParams {
  request: CreatePaymentRequest
  idempotencyKey: string
  userId?: string
}

export interface GetPaymentParams {
  paymentId: string
  userId?: string
}

export const paymentsApi = {
  /**
   * Submits a new payment request to Payment Service through API Gateway.
   * Enforces Idempotency-Key and User-Id headers as specified in PaymentController.
   * Contract: POST /api/v1/payments
   */
  async createPayment({ request, idempotencyKey, userId }: CreatePaymentParams): Promise<PaymentResponse> {
    const headers: Record<string, string> = {
      'Idempotency-Key': idempotencyKey,
    }

    if (userId) {
      headers['User-Id'] = userId
    }

    const response = await apiClient.post<PaymentResponse>('/api/v1/payments', request, {
      headers,
    })
    return response.data
  },

  /**
   * Retrieves single payment details by ID from Payment Service through API Gateway.
   * Requires User-Id header as specified in PaymentController.
   * Contract: GET /api/v1/payments/{paymentId}
   */
  async getPayment({ paymentId, userId }: GetPaymentParams): Promise<PaymentResponse> {
    const headers: Record<string, string> = {}
    if (userId) {
      headers['User-Id'] = userId
    }

    const response = await apiClient.get<PaymentResponse>(`/api/v1/payments/${paymentId}`, {
      headers,
    })
    return response.data
  },
}
